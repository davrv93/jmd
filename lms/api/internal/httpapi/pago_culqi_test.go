package httpapi

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"sync"
	"testing"
)

// Llaves y tokens inventados con el formato de Culqi (no son de ninguna cuenta).
const (
	pkFalsa = "pk_test_AAAAAAAAAAAAAAAA"
	skFalsa = "sk_test_BBBBBBBBBBBBBBBB"
)

// culqiFalso imita POST /v2/charges y GET /v2/charges: cobra salvo los tokens que terminan en «REVIEW00» (pide 3DS
// mientras no venga authentication_3DS) o «RECHAZO0» (rechaza).
type culqiFalso struct {
	mu      sync.Mutex
	cargos  []map[string]any
	auth    string
	llamado int
}

func (c *culqiFalso) servir(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer "+skFalsa {
			w.WriteHeader(401)
			_, _ = w.Write([]byte(`{"object":"error","user_message":"llave"}`))
			return
		}
		if r.Method == "GET" {
			_, _ = w.Write([]byte(`{"data":[]}`))
			return
		}
		var in map[string]any
		_ = json.NewDecoder(r.Body).Decode(&in)
		c.mu.Lock()
		defer c.mu.Unlock()
		c.llamado++
		tok, _ := in["source_id"].(string)
		switch {
		case strings.HasSuffix(tok, "RECHAZO0"):
			w.WriteHeader(402)
			_, _ = w.Write([]byte(`{"object":"error","user_message":"Tu tarjeta fue rechazada."}`))
		case strings.HasSuffix(tok, "REVIEW00") && in["authentication_3DS"] == nil:
			_, _ = w.Write([]byte(`{"object":"charge","action_code":"REVIEW"}`))
		default:
			c.cargos = append(c.cargos, in)
			w.WriteHeader(201)
			_ = json.NewEncoder(w).Encode(map[string]any{"object": "charge", "id": "chr_test_" + strings.Repeat("C", 16), "amount": in["amount"], "currency_code": "PEN"})
		}
	}))
	t.Cleanup(srv.Close)
	viejo := culqiAPI
	culqiAPI = srv.URL
	t.Cleanup(func() { culqiAPI = viejo })
}

func envConPago(t *testing.T) (*env, *culqiFalso, string) {
	e := newEnv(t)
	c := &culqiFalso{}
	c.servir(t)
	e.s.Inscripcion = []string{"c1"}
	profe := e.login("profe@x.test", "profe1234")
	return e, c, profe
}

func TestAdminPagosLlavesYPrecios(t *testing.T) {
	e, _, profe := envConPago(t)
	if r := e.call("PUT", "/api/v1/admin/pagos", profe, false, map[string]any{"publica": pkFalsa, "secreta": "sk_live_BBBBBBBBBBBBBBBB"}, ""); r.code != 400 || errCode(r) != "llaves_mezcladas" {
		t.Fatalf("test con live: %d %s", r.code, r.raw)
	}
	if r := e.call("PUT", "/api/v1/admin/pagos", profe, false, map[string]any{"publica": pkFalsa, "secreta": "sk_test_CCCCCCCCCCCCCCCC"}, ""); r.code != 400 || errCode(r) != "llave_rechazada" {
		t.Fatalf("llave que Culqi no acepta: %d %s", r.code, r.raw)
	}
	if r := e.call("PUT", "/api/v1/admin/pagos", profe, false, map[string]any{"precios": map[string]int{"cerrado": 20}}, ""); r.code != 400 {
		t.Fatalf("precio a grupo cerrado: %d", r.code)
	}
	r := e.call("PUT", "/api/v1/admin/pagos", profe, false, map[string]any{"publica": pkFalsa, "secreta": skFalsa, "precios": map[string]int{"c1": 40}}, "")
	if r.code != 200 || r.body["modo"] != "prueba" || r.body["secreta_puesta"] != true {
		t.Fatalf("guardar: %d %s", r.code, r.raw)
	}
	if strings.Contains(string(r.raw), skFalsa) {
		t.Fatal("la llave secreta nunca vuelve al navegador")
	}
	// Cambiar solo el precio conserva las llaves.
	r = e.call("PUT", "/api/v1/admin/pagos", profe, false, map[string]any{"precios": map[string]int{"c1": 30}}, "")
	if r.code != 200 || r.body["modo"] != "prueba" {
		t.Fatalf("solo precio: %d %s", r.code, r.raw)
	}
	alumno := e.register("alumno@x.test")
	if r := e.call("GET", "/api/v1/admin/pagos", alumno, false, nil, ""); r.code != 403 {
		t.Fatalf("un alumno no ve los pagos: %d", r.code)
	}
	info := e.call("GET", "/api/v1/inscripcion/c1", "", false, nil, "")
	pago, _ := info.body["pago"].(map[string]any)
	if pago == nil || pago["precio"] != float64(30) || pago["culqi_publica"] != pkFalsa || strings.Contains(string(info.raw), "sk_") {
		t.Fatalf("portada: %s", info.raw)
	}
	if r := e.call("DELETE", "/api/v1/admin/pagos/culqi", profe, false, nil, ""); r.code != 200 || r.body["modo"] != "" {
		t.Fatalf("quitar llaves: %d %s", r.code, r.raw)
	}
	if info := e.call("GET", "/api/v1/inscripcion/c1", "", false, nil, ""); info.body["pago"] != nil {
		t.Fatalf("sin llaves no se cobra: %s", info.raw)
	}
}

func TestInscripcionPagadaConCulqi(t *testing.T) {
	e, c, profe := envConPago(t)
	e.call("PUT", "/api/v1/admin/pagos", profe, false, map[string]any{"publica": pkFalsa, "secreta": skFalsa, "precios": map[string]int{"c1": 40}}, "")
	alta := map[string]any{"name": "Ana Torres", "email": "ana@x.test", "password": "ana-12345"}

	// El formulario gratuito ya no crea la cuenta: hay que pagar.
	if r := e.call("POST", "/api/v1/inscripcion/c1", "", false, alta, ""); r.code != 402 || errCode(r) != "pago_requerido" {
		t.Fatalf("gratis en grupo pagado: %d %s", r.code, r.raw)
	}
	// Token de producción con llaves de prueba: no se cobra.
	alta["token"] = "tkn_live_DDDDDDDDDDDDDDDD"
	if r := e.call("POST", "/api/v1/inscripcion/c1/pago", "", false, alta, ""); r.code != 400 || c.llamado != 0 {
		t.Fatalf("token de otro entorno: %d", r.code)
	}
	// Tarjeta rechazada: mensaje de Culqi y sin cuenta.
	alta["token"] = "tkn_test_XXXXXXXXRECHAZO0"
	if r := e.call("POST", "/api/v1/inscripcion/c1/pago", "", false, alta, ""); r.code != 402 || !strings.Contains(string(r.raw), "rechazada") {
		t.Fatalf("rechazo: %d %s", r.code, r.raw)
	}
	if _, err := e.db.UserByEmail(t.Context(), "ana@x.test"); err == nil {
		t.Fatal("un pago rechazado no crea la cuenta")
	}
	// 3DS: primero pide autenticación, luego cobra con el mismo token.
	alta["token"] = "tkn_test_XXXXXXXXREVIEW00"
	r := e.call("POST", "/api/v1/inscripcion/c1/pago", "", false, alta, "")
	if r.code != 200 || r.body["necesita_3ds"] != true {
		t.Fatalf("3DS: %d %s", r.code, r.raw)
	}
	alta["auth3ds"] = map[string]string{"eci": "05", "cavv": "AAAA", "xid": "x", "otro": "no-pasa"}
	r = e.call("POST", "/api/v1/inscripcion/c1/pago", "", false, alta, "")
	if r.code != 201 || r.body["token"] == nil || !strings.HasPrefix(r.body["cargo"].(string), "chr_test_") {
		t.Fatalf("pago con 3DS: %d %s", r.code, r.raw)
	}
	u, err := e.db.UserByEmail(t.Context(), "ana@x.test")
	if err != nil || !slices.Equal(u.Cohorts, []string{"c1"}) {
		t.Fatalf("cuenta tras pagar: %+v %v", u, err)
	}
	cargo := c.cargos[len(c.cargos)-1]
	if cargo["amount"] != float64(4000) || cargo["email"] != "ana@x.test" {
		t.Errorf("el monto lo pone el servidor (S/ 40 = 4000 céntimos): %v", cargo)
	}
	if a, _ := cargo["authentication_3DS"].(map[string]any); a["otro"] != nil || a["eci"] != "05" {
		t.Errorf("solo pasan los campos 3DS conocidos: %v", a)
	}
	// El mismo token no se cobra dos veces.
	n := c.llamado
	alta["email"] = "otra@x.test"
	if r := e.call("POST", "/api/v1/inscripcion/c1/pago", "", false, alta, ""); r.code != 409 || c.llamado != n {
		t.Fatalf("token repetido: %d (cobros %d→%d)", r.code, n, c.llamado)
	}
	// Correo ya registrado: 409 ANTES de cobrar.
	alta["email"], alta["token"] = "ana@x.test", "tkn_test_EEEEEEEEEEEEEEEE"
	if r := e.call("POST", "/api/v1/inscripcion/c1/pago", "", false, alta, ""); r.code != 409 || errCode(r) != "ya_registrado" || c.llamado != n {
		t.Fatalf("correo repetido: %d", r.code)
	}
	if r := e.call("GET", "/api/v1/admin/pagos", profe, false, nil, ""); len(r.body["recientes"].([]any)) != 2 || strings.Contains(string(r.raw), "tkn_test_") {
		t.Errorf("recientes (rechazado + pagado, sin tokens): %s", r.raw)
	}
}

func TestUnirsePagandoConCuenta(t *testing.T) {
	e, c, profe := envConPago(t)
	e.call("PUT", "/api/v1/admin/pagos", profe, false, map[string]any{"publica": pkFalsa, "secreta": skFalsa, "precios": map[string]int{"c1": 25}}, "")
	tok := e.register("viejo@x.test")
	u, _ := e.db.UserByEmail(t.Context(), "viejo@x.test")
	_ = e.db.UpdateUserRoles(t.Context(), u.ID, []string{"student"}, []string{"grupo-2", "c1-pago"})
	if r := e.call("POST", "/api/v1/inscripcion/c1/unirme", tok, false, nil, ""); r.code != 402 {
		t.Fatalf("unirse gratis a grupo pagado: %d %s", r.code, r.raw)
	}
	r := e.call("POST", "/api/v1/inscripcion/c1/pago/unirme", tok, false, map[string]any{"token": "ype_test_FFFFFFFFFFFFFFFF"}, "")
	if r.code != 200 || r.body["cargo"] == nil {
		t.Fatalf("pagar con Yape: %d %s", r.code, r.raw)
	}
	u, _ = e.db.UserByEmail(t.Context(), "viejo@x.test")
	if !slices.Equal(u.Cohorts, []string{"grupo-2", "c1"}) {
		t.Fatalf("debe quedar en c1 y salir de c1-pago: %v", u.Cohorts)
	}
	n := c.llamado
	if r := e.call("POST", "/api/v1/inscripcion/c1/pago/unirme", tok, false, map[string]any{"token": "ype_test_GGGGGGGGGGGGGGGG"}, ""); r.code != 200 || r.body["ya_inscrito"] != true || c.llamado != n {
		t.Fatalf("ya inscrito no paga otra vez: %d %s", r.code, r.raw)
	}
}

// Con vacantes gratuitas, se cobra recién cuando se acaban.
func TestPagoDespuesDeCuposGratis(t *testing.T) {
	e, _, profe := envConPago(t)
	e.s.CuposGratis = map[string]int{"c1": 1}
	e.call("PUT", "/api/v1/admin/pagos", profe, false, map[string]any{"publica": pkFalsa, "secreta": skFalsa, "precios": map[string]int{"c1": 40}}, "")
	if info := e.call("GET", "/api/v1/inscripcion/c1", "", false, nil, ""); info.body["pago"] != nil {
		t.Fatalf("con vacante libre no se cobra: %s", info.raw)
	}
	if r := e.call("POST", "/api/v1/inscripcion/c1", "", false, map[string]any{"name": "Uno Gratis", "email": "uno@x.test", "password": "uno-12345"}, ""); r.code != 201 {
		t.Fatalf("vacante gratuita: %d %s", r.code, r.raw)
	}
	if info := e.call("GET", "/api/v1/inscripcion/c1", "", false, nil, ""); info.body["pago"] == nil {
		t.Fatalf("sin vacantes, cobra: %s", info.raw)
	}
}
