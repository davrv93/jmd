package httpapi

import (
	"net/http/httptest"
	"net/url"
	"testing"
)

// Con el proveedor «cola», el relé reenvía a la cola de Claude con la clave compartida (nunca la de DeepSeek) y le
// dice de qué alumno es el encargo. Volver a «deepseek» restablece el destino, en caliente.
func TestIAReleProveedorCola(t *testing.T) {
	ds := &deepseekFalso{}
	e, f, _, _, idAna := releEnv(t, ds)
	cola := &deepseekFalso{}
	srvCola := httptest.NewServer(cola)
	t.Cleanup(srvCola.Close)
	admin := e.login("profe@x.test", "profe1234")
	ruta := "/api/v1/admin/ia/proveedor"

	// Sin configurar, la opción «cola» no se puede elegir.
	if c, m := jsonReq(t, e, "PUT", ruta, admin, true, nil, map[string]any{"proveedor": "cola"}); c != 409 || codigoErr(m) != "cola_sin_configurar" {
		t.Fatalf("sin configurar: %d %v", c, m)
	}
	e.s.IA.Cola, e.s.IA.ColaClave = srvCola.URL+"/cola-claude/anthropic", "clave-cola"
	if c, m := jsonReq(t, e, "PUT", ruta, admin, true, nil, map[string]any{"proveedor": "otro"}); c != 400 {
		t.Fatalf("proveedor inválido: %d %v", c, m)
	}
	ua, _ := e.db.UserByEmail(t.Context(), "ana@x.test")
	anaTok := e.login("ana@x.test", "ana-1234")
	if c, _ := jsonReq(t, e, "PUT", ruta, anaTok, true, nil, map[string]any{"proveedor": "cola"}); c != 403 {
		t.Fatalf("un alumno no cambia el proveedor: %d", c)
	}
	if c, m := jsonReq(t, e, "PUT", ruta, admin, true, nil, map[string]any{"proveedor": "cola"}); c != 200 || m["proveedor"] != "cola" {
		t.Fatalf("poner cola: %d %v", c, m)
	}
	if v, _ := e.db.Setting(t.Context(), keyIAProveedor); v != "cola" {
		t.Fatalf("no se guardó en settings: %q", v)
	}

	tok := e.s.IA.Token(idAna, f.inicio)
	res, _ := releReq(t, e, "POST", "v1/messages", tok, nil, `{"stream":true}`)
	if res.StatusCode != 200 {
		t.Fatalf("relé a la cola: %d", res.StatusCode)
	}
	cola.mu.Lock()
	n := len(cola.pedidos)
	var p = cola.pedidos[0]
	cola.mu.Unlock()
	if n != 1 || p.URL.Path != "/cola-claude/anthropic/v1/messages" {
		t.Fatalf("pedidos a la cola: %d %s", n, p.URL.Path)
	}
	if p.Header.Get("X-Api-Key") != "clave-cola" || p.Header.Get("X-Cola-Sub") != idAna || p.Header.Get("X-Cola-Alumno") != url.PathEscape(ua.Name) {
		t.Errorf("cabeceras hacia la cola: %v", p.Header)
	}
	ds.mu.Lock()
	if len(ds.pedidos) != 0 {
		t.Errorf("con la cola no debe ir nada a DeepSeek: %d", len(ds.pedidos))
	}
	ds.mu.Unlock()

	// GET muestra el proveedor y que la cola está lista.
	if c, m := jsonReq(t, e, "GET", "/api/v1/admin/ia/deepseek", admin, true, nil, nil); c != 200 || m["proveedor"] != "cola" || m["cola_lista"] != true {
		t.Fatalf("vista: %d %v", c, m)
	}

	// De vuelta a DeepSeek: las cabeceras de la cola no salen hacia DeepSeek.
	if c, _ := jsonReq(t, e, "PUT", ruta, admin, true, nil, map[string]any{"proveedor": "deepseek"}); c != 200 {
		t.Fatal("volver a deepseek")
	}
	releReq(t, e, "POST", "v1/messages", tok, nil, `{"stream":true}`)
	ds.mu.Lock()
	defer ds.mu.Unlock()
	if len(ds.pedidos) != 1 || ds.pedidos[0].Header.Get("X-Api-Key") != claveClase || ds.pedidos[0].Header.Get("X-Cola-Sub") != "" {
		t.Errorf("después de volver a DeepSeek: %d %v", len(ds.pedidos), ds.pedidos)
	}
}
