package httpapi

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/davrv93/jmd/lms/api/internal/auth"
	"github.com/davrv93/jmd/lms/api/internal/store"
)

// alumnoDeCohorte crea un alumno de otra cohorte (el registro con invitación siempre cae en c1).
func (e *env) alumnoDeCohorte(email, nombre, cohorte string) string {
	e.t.Helper()
	hash, _ := auth.HashPassword("alumno1234")
	if err := e.db.CreateUser(e.t.Context(), &store.User{Email: email, Name: nombre, PasswordHash: hash, Roles: []string{"student"}, Cohorts: []string{cohorte}}); err != nil {
		e.t.Fatal(err)
	}
	return e.login(email, "alumno1234")
}

func cwtNuevo(titulo string) map[string]any {
	return map[string]any{"titulo": titulo, "fase": "prototipo", "prompt": "hazme una app", "html": "<!doctype html><p>hola</p>", "modelo": "Sonnet 5.5"}
}

// Guardar, ver, compartir y borrar con la regla de visibilidad: lo mío, lo compartido con mi clase y,
// para el personal, todo. Lo que no veo es 404; lo que veo pero no es mío, al tocarlo, 403.
func TestClaudeWebTrabajosVisibilidad(t *testing.T) {
	e := newEnv(t)
	ana := e.alumnoCon("ana@x.test", "Ana María Torres")
	beto := e.alumnoCon("beto@x.test", "Beto")
	caro := e.alumnoDeCohorte("caro@x.test", "Caro", "c2")
	profe := e.login("profe@x.test", "profe1234")
	ruta := "/api/v1/claude-web/trabajos"

	if r := e.call("POST", ruta, "", false, cwtNuevo("x"), ""); r.code != 401 {
		t.Fatalf("sin sesión: %d %s", r.code, r.raw)
	}
	// El autor sale de la sesión: un campo de autor en el cuerpo se rechaza.
	falso := cwtNuevo("x")
	falso["autor"] = "Otro"
	if r := e.call("POST", ruta, ana, true, falso, ""); r.code != 400 {
		t.Fatalf("campo de autor: %d %s", r.code, r.raw)
	}
	r := e.call("POST", ruta, ana, true, cwtNuevo("  Citas   a tiempo "), "")
	if r.code != 201 || r.body["titulo"] != "Citas a tiempo" || r.body["autor"] != "Ana" || r.body["mio"] != true || r.body["compartido"] != false {
		t.Fatalf("crear: %d %s", r.code, r.raw)
	}
	id := r.body["id"].(string)
	if strings.Contains(string(r.raw), "ana@x.test") || strings.Contains(string(r.raw), "Torres") {
		t.Fatalf("la vista del alumno expone correo o apellido: %s", r.raw)
	}

	// Privado: Beto (misma clase) ni lo lista ni lo abre.
	if r := e.call("GET", ruta, beto, true, nil, ""); r.code != 200 || len(r.body["trabajos"].([]any)) != 0 {
		t.Fatalf("Beto no ve el privado: %d %s", r.code, r.raw)
	}
	if r := e.call("GET", ruta+"/"+id, beto, true, nil, ""); r.code != 404 {
		t.Fatalf("Beto abre el privado: %d %s", r.code, r.raw)
	}
	// Beto no puede compartirlo por Ana (no lo ve: 404).
	if r := e.call("PATCH", ruta+"/"+id, beto, true, map[string]any{"compartido": true}, ""); r.code != 404 {
		t.Fatalf("Beto comparte el ajeno: %d %s", r.code, r.raw)
	}
	if r := e.call("PATCH", ruta+"/"+id, ana, true, map[string]any{}, ""); r.code != 422 {
		t.Fatalf("PATCH sin compartido: %d %s", r.code, r.raw)
	}
	if r := e.call("PATCH", ruta+"/"+id, ana, true, map[string]any{"compartido": true}, ""); r.code != 200 || r.body["compartido"] != true {
		t.Fatalf("Ana comparte: %d %s", r.code, r.raw)
	}
	// Compartido: Beto lo ve con su HTML; Caro (otra clase) no.
	r = e.call("GET", ruta+"/"+id, beto, true, nil, "")
	if r.code != 200 || r.body["html"] != "<!doctype html><p>hola</p>" || r.body["mio"] != false || r.body["puede_editar"] != false {
		t.Fatalf("Beto abre el compartido: %d %s", r.code, r.raw)
	}
	if ct := r.hdr.Get("Content-Type"); !strings.HasPrefix(ct, "application/json") {
		t.Fatalf("el HTML nunca sale como página: %q", ct)
	}
	if r := e.call("GET", ruta, caro, true, nil, ""); r.code != 200 || len(r.body["trabajos"].([]any)) != 0 {
		t.Fatalf("Caro (c2) no ve lo de c1: %d %s", r.code, r.raw)
	}
	if r := e.call("GET", ruta+"/"+id, caro, true, nil, ""); r.code != 404 {
		t.Fatalf("Caro abre lo de c1: %d %s", r.code, r.raw)
	}
	// Lo ve pero no es suyo: 403 al tocarlo.
	if r := e.call("PATCH", ruta+"/"+id, beto, true, map[string]any{"compartido": false}, ""); r.code != 403 {
		t.Fatalf("Beto descomparte el de Ana: %d %s", r.code, r.raw)
	}
	if r := e.call("DELETE", ruta+"/"+id, beto, false, nil, ""); r.code != 403 {
		t.Fatalf("Beto borra el de Ana: %d %s", r.code, r.raw)
	}

	// Personal: ve todo (también lo privado), con el nombre completo, y filtra por cohorte.
	if r := e.call("POST", ruta, caro, true, cwtNuevo("De Caro"), ""); r.code != 201 {
		t.Fatalf("Caro guarda: %d %s", r.code, r.raw)
	}
	r = e.call("GET", ruta, profe, false, nil, "")
	if r.code != 200 || len(r.body["trabajos"].([]any)) != 2 || r.body["personal"] != true {
		t.Fatalf("personal ve todos: %d %s", r.code, r.raw)
	}
	r = e.call("GET", ruta+"?cohorte=c2", profe, false, nil, "")
	ls := r.body["trabajos"].([]any)
	if len(ls) != 1 || ls[0].(map[string]any)["autor"] != "Caro" {
		t.Fatalf("filtro por cohorte: %s", r.raw)
	}
	if r := e.call("GET", ruta+"/"+id, profe, false, nil, ""); r.code != 200 || r.body["autor"] != "Ana María Torres" {
		t.Fatalf("personal abre con nombre completo: %d %s", r.code, r.raw)
	}
	if r := e.call("DELETE", ruta+"/"+id, profe, false, nil, ""); r.code != 200 {
		t.Fatalf("personal borra: %d %s", r.code, r.raw)
	}
	if r := e.call("GET", ruta+"/"+id, ana, true, nil, ""); r.code != 404 {
		t.Fatalf("borrado: %d %s", r.code, r.raw)
	}
	if r := e.call("DELETE", ruta+"/"+id, ana, false, nil, ""); r.code != 404 {
		t.Fatalf("borrar dos veces: %d %s", r.code, r.raw)
	}
}

// Validación estricta: título, fase, HTML vacío o de más de 200 KB, y el tope de 50 trabajos por alumno.
func TestClaudeWebTrabajosValidacion(t *testing.T) {
	e := newEnv(t)
	ana := e.alumnoCon("ana@x.test", "Ana")
	ruta := "/api/v1/claude-web/trabajos"
	caso := func(nombre string, cambia func(m map[string]any), codigo int) {
		t.Helper()
		m := cwtNuevo("ok")
		cambia(m)
		if r := e.call("POST", ruta, ana, true, m, ""); r.code != codigo {
			t.Fatalf("%s: %d %s", nombre, r.code, r.raw)
		}
	}
	caso("sin título", func(m map[string]any) { m["titulo"] = "   " }, 422)
	caso("título largo", func(m map[string]any) { m["titulo"] = strings.Repeat("a", 121) }, 422)
	caso("fase rara", func(m map[string]any) { m["fase"] = "hackear" }, 422)
	caso("sin html", func(m map[string]any) { m["html"] = " " }, 422)
	caso("html grande", func(m map[string]any) { m["html"] = strings.Repeat("a", 200<<10+1) }, 413)
	caso("prompt largo", func(m map[string]any) { m["prompt"] = strings.Repeat("p", 4001) }, 422)
	caso("cuerpo enorme", func(m map[string]any) { m["html"] = strings.Repeat("\"", 300<<10) }, 413)
	caso("fase vacía es libre", func(m map[string]any) { m["fase"] = "" }, 201)
	for i := 1; i < 50; i++ {
		caso("relleno", func(m map[string]any) {}, 201)
	}
	caso("tope por alumno", func(m map[string]any) {}, 409)
	// Escritura con cookie sin JSON: rechazada (CSRF).
	if r := e.call("DELETE", ruta+"/nada", ana, true, nil, ""); r.code != 403 {
		t.Fatalf("DELETE con cookie sin Content-Type: %d %s", r.code, r.raw)
	}
}

// Modo código: el servidor añade sus reglas, sube el tope de salida a 6000 y la petición cuenta en el tope
// diario del alumno (el mismo contador del relé). Un modo desconocido es 400.
func TestClaudeWebChatModoCodigo(t *testing.T) {
	var recibido map[string]any
	ds := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		raw, _ := io.ReadAll(r.Body)
		_ = json.Unmarshal(raw, &recibido)
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"choices":[{"message":{"content":"` + "```html\\n<p>hola</p>\\n```" + `"}}],"usage":{"prompt_tokens":100,"completion_tokens":2500}}`))
	}))
	t.Cleanup(ds.Close)
	t.Setenv("CLAUDE_WEB_UPSTREAM", ds.URL)

	e := newEnv(t)
	e.s.IA = iaConfig("http://deepseek.invalid/anthropic", map[string]string{"c1": claveClase})
	ana := e.alumnoCon("ana@x.test", "Ana")
	cuerpo := map[string]any{"modelo": "deepseek-v4-pro", "mensajes": []any{map[string]any{"rol": "yo", "texto": "una app"}}}

	if r := e.call("POST", "/api/v1/claude-web/chat", ana, true, map[string]any{"modelo": "x", "mensajes": cuerpo["mensajes"], "modo": "raro"}, ""); r.code != 400 {
		t.Fatalf("modo raro: %d %s", r.code, r.raw)
	}
	r := e.call("POST", "/api/v1/claude-web/chat", ana, true, cuerpo, "")
	if r.code != 200 || recibido["max_tokens"] != float64(1200) {
		t.Fatalf("chat normal: %d %s · %v", r.code, r.raw, recibido["max_tokens"])
	}
	cuerpo["modo"] = "codigo"
	r = e.call("POST", "/api/v1/claude-web/chat", ana, true, cuerpo, "")
	if r.code != 200 || !strings.Contains(r.body["texto"].(string), "<p>hola</p>") || recibido["max_tokens"] != float64(6000) {
		t.Fatalf("modo código: %d %s · %v", r.code, r.raw, recibido["max_tokens"])
	}
	sis := recibido["messages"].([]any)[0].(map[string]any)["content"].(string)
	if !strings.Contains(sis, "MODO CÓDIGO") {
		t.Fatalf("sin las reglas de código: %q", sis)
	}
	_, uso := e.s.IA.Uso()
	var k IAContador
	for _, v := range uso {
		k = v
	}
	if len(uso) != 1 || k.Peticiones != 2 || k.Salida != 5000 || k.Entrada != 200 {
		t.Fatalf("uso del día: %+v", uso)
	}
	// Con el tope lleno, 429.
	e.s.IA.TopePeticiones = 2
	if r := e.call("POST", "/api/v1/claude-web/chat", ana, true, cuerpo, ""); r.code != 429 {
		t.Fatalf("tope: %d %s", r.code, r.raw)
	}
}
