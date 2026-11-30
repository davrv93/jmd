package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

const claveAdmin = "admin-0123456789abcdef"

type reloj struct{ t time.Time }

func (r *reloj) ahora() time.Time { return r.t }

func servidor(t *testing.T) (*Server, *reloj) {
	t.Helper()
	s, err := nuevoServer(t.TempDir(), claveAdmin, 60*time.Second)
	if err != nil {
		t.Fatal(err)
	}
	rj := &reloj{t: time.Date(2026, 11, 27, 15, 0, 0, 0, lima)}
	s.ahora = rj.ahora
	return s, rj
}

func pedir(t *testing.T, s *Server, metodo, ruta, cuerpo string, cab map[string]string) (*httptest.ResponseRecorder, map[string]any) {
	t.Helper()
	var r *http.Request
	if cuerpo == "" {
		r = httptest.NewRequest(metodo, ruta, nil)
	} else {
		r = httptest.NewRequest(metodo, ruta, strings.NewReader(cuerpo))
	}
	for k, v := range cab {
		r.Header.Set(k, v)
	}
	w := httptest.NewRecorder()
	s.Handler().ServeHTTP(w, r)
	var m map[string]any
	json.Unmarshal(w.Body.Bytes(), &m)
	return w, m
}

func jug(n int) string { return strings.Repeat(string(rune('a'+n)), 32) }

// jugar abre una partida, adelanta el reloj y la cierra.
func jugar(t *testing.T, s *Server, rj *reloj, jugador, nombre string, dur time.Duration, motivo string, puntos, ideas, audaces, combo int) (*httptest.ResponseRecorder, map[string]any) {
	t.Helper()
	w, m := pedir(t, s, "POST", "/api/partidas", `{"jugador":"`+jugador+`"}`, nil)
	if w.Code != 201 {
		t.Fatalf("empezar: %d %s", w.Code, w.Body)
	}
	rj.t = rj.t.Add(dur)
	b, _ := json.Marshal(map[string]any{"id": m["id"], "secreto": m["secreto"], "jugador": jugador, "nombre": nombre, "motivo": motivo,
		"puntos": puntos, "ideas": ideas, "audaces": audaces, "combo": combo})
	return pedir(t, s, "POST", "/api/partidas/fin", string(b), nil)
}

func TestPartidaNormalYTabla(t *testing.T) {
	s, rj := servidor(t)
	w, m := jugar(t, s, rj, jug(0), "  Ana   María ", 63*time.Second, "tiempo", 900, 40, 2, 25)
	if w.Code != 200 || m["puesto"].(float64) != 1 || m["record"] != true || m["nombre"] != "Ana María" {
		t.Fatalf("fin: %d %s", w.Code, w.Body)
	}
	jugar(t, s, rj, jug(1), "Beto", 61*time.Second, "tiempo", 1500, 50, 3, 30)
	// Ana juega peor: no baja su marca, pero cambia de nombre
	w, m = jugar(t, s, rj, jug(0), "Anita", 62*time.Second, "tiempo", 300, 20, 0, 5)
	if w.Code != 200 || m["record"] != false || m["puesto"].(float64) != 2 {
		t.Fatalf("segunda partida: %d %s", w.Code, w.Body)
	}
	// Carla pierde sus vidas pronto: vale si pasó el mínimo
	if w, _ = jugar(t, s, rj, jug(2), "Carla", 9*time.Second, "vidas", 120, 6, 0, 6); w.Code != 200 {
		t.Fatalf("vidas: %d %s", w.Code, w.Body)
	}
	for _, periodo := range []string{"hoy", "siempre"} {
		w, m = pedir(t, s, "GET", "/api/tabla?periodo="+periodo+"&j="+jug(0), "", nil)
		filas := m["filas"].([]any)
		if w.Code != 200 || len(filas) != 3 {
			t.Fatalf("tabla %s: %s", periodo, w.Body)
		}
		nombres := []string{}
		for _, f := range filas {
			nombres = append(nombres, f.(map[string]any)["nombre"].(string))
		}
		if strings.Join(nombres, ",") != "Beto,Anita,Carla" {
			t.Fatalf("orden %s: %v", periodo, nombres)
		}
		if filas[1].(map[string]any)["yo"] != true || filas[1].(map[string]any)["puntos"].(float64) != 900 {
			t.Fatalf("marca de Ana: %v", filas[1])
		}
		if strings.Contains(w.Body.String(), jug(0)) {
			t.Fatal("la tabla pública no debe mostrar el token del jugador")
		}
	}
	// al día siguiente (Lima) «hoy» empieza vacío y «siempre» se conserva
	rj.t = rj.t.Add(24 * time.Hour)
	if _, m = pedir(t, s, "GET", "/api/tabla?periodo=hoy", "", nil); len(m["filas"].([]any)) != 0 {
		t.Fatalf("hoy debería estar vacío: %v", m)
	}
	if _, m = pedir(t, s, "GET", "/api/tabla?periodo=siempre", "", nil); len(m["filas"].([]any)) != 3 {
		t.Fatalf("siempre: %v", m)
	}
	// persiste en disco
	s2, err := nuevoServer(s.t.dir, claveAdmin, time.Minute)
	if err != nil || len(s2.t.d.Siempre) != 3 {
		t.Fatalf("recarga: %v %d", err, len(s2.t.d.Siempre))
	}
}

func TestAntitrampa(t *testing.T) {
	s, rj := servidor(t)
	casos := []struct {
		nombre  string
		dur     time.Duration
		motivo  string
		puntos  int
		ideas   int
		audaces int
		combo   int
	}{
		{"terminó antes de tiempo", 20 * time.Second, "tiempo", 100, 10, 0, 10},
		{"vidas en 2 s", 2 * time.Second, "vidas", 10, 1, 0, 1},
		{"demasiadas ideas", 61 * time.Second, "tiempo", 5000, 500, 0, 10},
		{"puntaje sobre el techo", 61 * time.Second, "tiempo", 99999, 40, 2, 20},
		{"puntaje bajo el piso", 61 * time.Second, "tiempo", 10, 40, 0, 20},
		{"racha imposible", 61 * time.Second, "tiempo", 400, 40, 0, 99},
		{"demasiadas audaces", 61 * time.Second, "tiempo", 2000, 10, 30, 10},
		{"motivo raro", 61 * time.Second, "trampa", 100, 10, 0, 1},
		{"negativos", 61 * time.Second, "tiempo", -5, 0, 0, 0},
	}
	for _, c := range casos {
		if w, _ := jugar(t, s, rj, jug(3), "Tramposo", c.dur, c.motivo, c.puntos, c.ideas, c.audaces, c.combo); w.Code != 422 {
			t.Errorf("%s: esperaba 422, vino %d %s", c.nombre, w.Code, w.Body)
		}
	}
	// la partida se usa una sola vez y exige su secreto
	w, m := pedir(t, s, "POST", "/api/partidas", `{"jugador":"`+jug(4)+`"}`, nil)
	if w.Code != 201 || m["ronda"].(float64) != 60 {
		t.Fatalf("empezar: %s", w.Body)
	}
	rj.t = rj.t.Add(61 * time.Second)
	malo, _ := json.Marshal(map[string]any{"id": m["id"], "secreto": "x", "jugador": jug(4), "nombre": "Dani", "motivo": "tiempo", "puntos": 10, "ideas": 1})
	if w, _ = pedir(t, s, "POST", "/api/partidas/fin", string(malo), nil); w.Code != 403 {
		t.Fatalf("secreto malo: %d", w.Code)
	}
	bueno, _ := json.Marshal(map[string]any{"id": m["id"], "secreto": m["secreto"], "jugador": jug(4), "nombre": "Dani", "motivo": "tiempo", "puntos": 10, "ideas": 1, "combo": 1})
	if w, _ = pedir(t, s, "POST", "/api/partidas/fin", string(bueno), nil); w.Code != 200 {
		t.Fatalf("bueno: %d %s", w.Code, w.Body)
	}
	if w, _ = pedir(t, s, "POST", "/api/partidas/fin", string(bueno), nil); w.Code != 403 {
		t.Fatalf("repetir la misma partida: %d", w.Code)
	}
	// otro jugador no puede cerrar la partida ajena
	w, m = pedir(t, s, "POST", "/api/partidas", `{"jugador":"`+jug(5)+`"}`, nil)
	rj.t = rj.t.Add(61 * time.Second)
	ajeno, _ := json.Marshal(map[string]any{"id": m["id"], "secreto": m["secreto"], "jugador": jug(6), "nombre": "Eva", "motivo": "tiempo", "puntos": 10, "ideas": 1, "combo": 1})
	if w, _ = pedir(t, s, "POST", "/api/partidas/fin", string(ajeno), nil); w.Code != 403 {
		t.Fatalf("partida ajena: %d", w.Code)
	}
	if w, _ = pedir(t, s, "POST", "/api/partidas", `{"jugador":"no-es-hex"}`, nil); w.Code != 400 {
		t.Fatalf("jugador inválido: %d", w.Code)
	}
	if len(s.t.d.Siempre) != 1 {
		t.Fatalf("solo Dani debería estar en la tabla: %d", len(s.t.d.Siempre))
	}
}

func TestLimitePorIP(t *testing.T) {
	s, _ := servidor(t)
	s.limIni = nuevoLimite(3)
	for i := 0; i < 3; i++ {
		if w, _ := pedir(t, s, "POST", "/api/partidas", `{"jugador":"`+jug(0)+`"}`, nil); w.Code != 201 {
			t.Fatalf("partida %d: %d", i, w.Code)
		}
	}
	if w, _ := pedir(t, s, "POST", "/api/partidas", `{"jugador":"`+jug(0)+`"}`, nil); w.Code != 429 {
		t.Fatalf("esperaba 429: %d", w.Code)
	}
}

func TestNombres(t *testing.T) {
	buenos := map[string]string{
		"  José  María ":        "José María",
		"Ana\x00\x07Lu":         "AnaLu",
		"Ki​m":                  "Kim",
		"Computación 3":         "Computación 3",
		"<b>Leo</b>":            "<b>Leo</b>",
		"Maricarmen":            "Maricarmen",
		"Grupo 9 de los jueves": "Grupo 9 de los jueves",
	}
	for in, want := range buenos {
		got, msg := limpiarNombre(in)
		if msg != "" || got != want {
			t.Errorf("%q → %q (%s), esperaba %q", in, got, msg, want)
		}
	}
	for _, malo := range []string{"", "a", " x ", "!!", strings.Repeat("n", 25), "Puta madre", "mierdita", "HUEVÓN", "ctm", "Pend3jo", "conchatumadre"} {
		if got, msg := limpiarNombre(malo); msg == "" {
			t.Errorf("%q debería rechazarse (quedó %q)", malo, got)
		}
	}
	s, _ := servidor(t)
	if w, m := pedir(t, s, "POST", "/api/nombre", `{"nombre":"  Lu  "}`, nil); w.Code != 200 || m["nombre"] != "Lu" {
		t.Fatalf("nombre: %d %s", w.Code, w.Body)
	}
	if w, _ := pedir(t, s, "POST", "/api/nombre", `{"nombre":"mierda"}`, nil); w.Code != 400 {
		t.Fatalf("grosería: %d", w.Code)
	}
}

func TestNombreEscapadoEnJSON(t *testing.T) {
	s, rj := servidor(t)
	if w, _ := jugar(t, s, rj, jug(0), `<script>x</script>`, 61*time.Second, "tiempo", 100, 10, 0, 10); w.Code != 200 {
		t.Fatalf("fin: %d %s", w.Code, w.Body)
	}
	w, m := pedir(t, s, "GET", "/api/tabla?periodo=hoy", "", nil)
	if strings.Contains(w.Body.String(), "<script>") || !strings.Contains(w.Body.String(), `\u003cscript\u003e`) {
		t.Fatalf("el nombre debe ir escapado en el JSON: %s", w.Body)
	}
	if m["filas"].([]any)[0].(map[string]any)["nombre"] != "<script>x</script>" {
		t.Fatalf("el nombre debe conservarse como texto: %v", m)
	}
	if ct := w.Header().Get("Content-Type"); !strings.HasPrefix(ct, "application/json") {
		t.Fatalf("content-type: %s", ct)
	}
	// el HTML no incrusta nombres y el juego los pinta con textContent
	w, _ = pedir(t, s, "GET", "/", "", nil)
	if strings.Contains(w.Body.String(), "<script>x") {
		t.Fatal("index.html no debe contener nombres")
	}
	js, _ := pedir(t, s, "GET", "/juego.js", "", nil)
	if strings.Contains(js.Body.String(), "f.nombre;") && !strings.Contains(js.Body.String(), "n.textContent = f.nombre") {
		t.Fatal("la tabla debe pintar el nombre con textContent")
	}
	if strings.Contains(js.Body.String(), "innerHTML = f.") {
		t.Fatal("no usar innerHTML con datos de jugadores")
	}
}

func TestAdmin(t *testing.T) {
	s, rj := servidor(t)
	jugar(t, s, rj, jug(0), "Ana", 61*time.Second, "tiempo", 100, 10, 0, 10)
	jugar(t, s, rj, jug(1), "Beto", 61*time.Second, "tiempo", 200, 20, 0, 10)
	jugar(t, s, rj, jug(2), "beto", 61*time.Second, "tiempo", 300, 30, 0, 10)
	if w, _ := pedir(t, s, "GET", "/admin?k=mala", "", nil); w.Code != 403 || strings.Contains(w.Body.String(), "admin.js") {
		t.Fatalf("admin con clave mala: %d", w.Code)
	}
	if w, _ := pedir(t, s, "GET", "/admin", "", nil); w.Code != 403 {
		t.Fatalf("admin sin clave: %d", w.Code)
	}
	if w, _ := pedir(t, s, "GET", "/admin?k="+claveAdmin, "", nil); w.Code != 200 || !strings.Contains(w.Body.String(), "admin.js") {
		t.Fatalf("admin: %d", w.Code)
	}
	for _, ruta := range []string{"/api/admin/marcas"} {
		if w, _ := pedir(t, s, "GET", ruta, "", map[string]string{"X-Clave": "mala"}); w.Code != 403 {
			t.Fatalf("%s sin clave: %d", ruta, w.Code)
		}
	}
	if w, _ := pedir(t, s, "POST", "/api/admin/borrar", `{"nombre":"Ana"}`, nil); w.Code != 403 {
		t.Fatalf("borrar sin clave: %d", w.Code)
	}
	if w, _ := pedir(t, s, "POST", "/api/admin/reiniciar-hoy", `{}`, map[string]string{"X-Clave": claveAdmin + "x"}); w.Code != 403 {
		t.Fatalf("reiniciar con clave mala: %d", w.Code)
	}
	ok := map[string]string{"X-Clave": claveAdmin}
	w, m := pedir(t, s, "GET", "/api/admin/marcas", "", ok)
	if w.Code != 200 || len(m["hoy"].([]any)) != 3 {
		t.Fatalf("lista: %s", w.Body)
	}
	if w, m = pedir(t, s, "POST", "/api/admin/borrar", `{"nombre":"BETO"}`, ok); w.Code != 200 || m["borradas"].(float64) != 4 {
		t.Fatalf("borrar por nombre: %s", w.Body)
	}
	if w, m = pedir(t, s, "POST", "/api/admin/reiniciar-hoy", `{}`, ok); w.Code != 200 || m["borradas"].(float64) != 1 {
		t.Fatalf("reiniciar: %s", w.Body)
	}
	_, m = pedir(t, s, "GET", "/api/tabla?periodo=siempre", "", nil)
	if f := m["filas"].([]any); len(f) != 1 || f[0].(map[string]any)["nombre"] != "Ana" {
		t.Fatalf("siempre tras borrar: %v", m)
	}
	if w, m = pedir(t, s, "POST", "/api/admin/borrar", `{"jugador":"`+jug(0)+`"}`, ok); w.Code != 200 || m["borradas"].(float64) != 1 {
		t.Fatalf("borrar por jugador: %s", w.Body)
	}
}

func TestEstaticos(t *testing.T) {
	s, _ := servidor(t)
	w, _ := pedir(t, s, "GET", "/", "", nil)
	if w.Code != 200 || !strings.Contains(w.Body.String(), "og:image") || !strings.Contains(w.Header().Get("Content-Security-Policy"), "script-src 'self'") {
		t.Fatalf("index: %d", w.Code)
	}
	tipos := map[string]string{"juego.js": "javascript", "dibujo.js": "javascript", "estilo.css": "text/css", "og.png": "image/png",
		"jmd-logo.svg": "image/svg+xml", "jmd-logo-blanco.svg": "image/svg+xml", "icono.svg": "image/svg+xml", "admin.js": "javascript"}
	for f, tipo := range tipos {
		w, _ := pedir(t, s, "GET", "/"+f, "", nil)
		if w.Code != 200 || !strings.Contains(w.Header().Get("Content-Type"), tipo) {
			t.Errorf("%s: %d %s", f, w.Code, w.Header().Get("Content-Type"))
		}
	}
	for _, f := range []string{"/admin.html", "/index.html", "/../main.go", "/nada"} {
		if w, _ := pedir(t, s, "GET", f, "", nil); w.Code == 200 && f != "/index.html" {
			t.Errorf("%s no debería servirse: %d", f, w.Code)
		}
	}
	if w, _ := pedir(t, s, "GET", "/admin.html", "", nil); w.Code == 200 {
		t.Error("admin.html no debe servirse sin clave")
	}
}
