package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

const claveProfe = "profe-0123456789abcdef"

func probar(t *testing.T, s *Server, metodo, ruta, cuerpo string, cab map[string]string) (*httptest.ResponseRecorder, map[string]any) {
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

func TestCrearVerEditar(t *testing.T) {
	dir := t.TempDir()
	s, err := nuevoServer(dir, claveProfe)
	if err != nil {
		t.Fatal(err)
	}
	w, m := probar(t, s, "POST", "/api/retos", `{"nombre":"José María","problema":"Mis clientes no pagan","quien":"Bodegueros"}`, nil)
	if w.Code != 201 {
		t.Fatalf("crear: %d %s", w.Code, w.Body)
	}
	slug, clave := m["slug"].(string), m["clave"].(string)
	if !strings.HasPrefix(slug, "jose-") || !reSlug.MatchString(slug) || len(clave) != 32 {
		t.Fatalf("slug o clave raros: %q %q", slug, clave)
	}
	w, m = probar(t, s, "GET", "/api/retos/"+slug, "", nil)
	if w.Code != 200 || m["clave"] != nil || m["problema"] != "Mis clientes no pagan" {
		t.Fatalf("ver: %d %s", w.Code, w.Body)
	}
	if w, _ = probar(t, s, "PUT", "/api/retos/"+slug, `{"problema":"otro"}`, map[string]string{"X-Clave": "mala"}); w.Code != 403 {
		t.Fatalf("editar con clave mala: %d", w.Code)
	}
	if w, _ = probar(t, s, "PUT", "/api/retos/"+slug, `{"problema":"otro"}`, nil); w.Code != 403 {
		t.Fatalf("editar sin clave: %d", w.Code)
	}
	w, m = probar(t, s, "PUT", "/api/retos/"+slug, `{"problema":"Me piden fiado","vi":"El sábado…"}`, map[string]string{"X-Clave": clave})
	if w.Code != 200 || m["problema"] != "Me piden fiado" || m["quien"] != "Bodegueros" || m["nombre"] != "José María" {
		t.Fatalf("editar: %d %s", w.Code, w.Body)
	}
	if w, _ = probar(t, s, "PUT", "/api/retos/"+slug, `{"problema":""}`, map[string]string{"X-Clave": clave}); w.Code != 400 {
		t.Fatalf("vaciar un obligatorio debería fallar: %d", w.Code)
	}
	// persiste: un servidor nuevo sobre la misma carpeta lo lee
	s2, _ := nuevoServer(dir, claveProfe)
	if _, m = probar(t, s2, "GET", "/api/retos/"+slug, "", nil); m["problema"] != "Me piden fiado" {
		t.Fatalf("no persistió: %v", m)
	}
	// lista del profe
	if w, _ = probar(t, s, "GET", "/api/todos?k=otra", "", nil); w.Code != 403 {
		t.Fatalf("lista sin clave: %d", w.Code)
	}
	w, _ = probar(t, s, "GET", "/api/todos?k="+claveProfe, "", nil)
	if w.Code != 200 || strings.Contains(w.Body.String(), clave) || !strings.Contains(w.Body.String(), slug) {
		t.Fatalf("lista: %d %s", w.Code, w.Body)
	}
}

func TestValidacionYPagina(t *testing.T) {
	s, _ := nuevoServer(t.TempDir(), claveProfe)
	if w, _ := probar(t, s, "POST", "/api/retos", `{"nombre":"Ana","problema":"","quien":"x"}`, nil); w.Code != 400 {
		t.Fatalf("falta problema: %d", w.Code)
	}
	if w, _ := probar(t, s, "POST", "/api/retos", `{"nombre":"Ana","problema":"`+strings.Repeat("a", 401)+`","quien":"x"}`, nil); w.Code != 400 {
		t.Fatalf("problema largo: %d", w.Code)
	}
	if w, _ := probar(t, s, "POST", "/api/retos", `no es json`, nil); w.Code != 400 {
		t.Fatalf("json malo: %d", w.Code)
	}
	_, m := probar(t, s, "POST", "/api/retos", `{"nombre":"<script>alert(1)</script>","problema":"\"><img src=x>","quien":"x"}`, nil)
	slug := m["slug"].(string)
	if !strings.HasPrefix(slug, "script-") {
		t.Fatalf("slug: %q", slug)
	}
	w, _ := probar(t, s, "GET", "/"+slug, "", nil)
	cuerpo := w.Body.String()
	if w.Code != 200 || strings.Contains(cuerpo, "<script>alert") || strings.Contains(cuerpo, `"><img`) {
		t.Fatalf("página sin escapar: %s", cuerpo)
	}
	if !strings.Contains(w.Header().Get("Content-Security-Policy"), "script-src 'self'") {
		t.Fatal("falta la CSP")
	}
	if w, _ = probar(t, s, "GET", "/nadie-zzzz", "", nil); w.Code != 404 {
		t.Fatalf("slug inexistente: %d", w.Code)
	}
	if w, _ = probar(t, s, "GET", "/../etc/passwd", "", nil); w.Code == 200 {
		t.Fatal("ruta rara respondió 200")
	}
	for _, f := range []string{"/", "/app.js", "/estilo.css", "/todos", "/todos.js", "/gsap.min.js", "/api/salud"} {
		if w, _ = probar(t, s, "GET", f, "", nil); w.Code != 200 {
			t.Fatalf("%s: %d", f, w.Code)
		}
	}
}

func TestLimitePorIP(t *testing.T) {
	s, _ := nuevoServer(t.TempDir(), claveProfe)
	cab := map[string]string{"X-Real-IP": "1.2.3.4"}
	for i := 0; i < creacionesIP; i++ {
		if w, _ := probar(t, s, "POST", "/api/retos", `{"nombre":"Ana","problema":"p","quien":"q"}`, cab); w.Code != 201 {
			t.Fatalf("creación %d: %d", i, w.Code)
		}
	}
	if w, _ := probar(t, s, "POST", "/api/retos", `{"nombre":"Ana","problema":"p","quien":"q"}`, cab); w.Code != 429 {
		t.Fatalf("debería limitar: %d", w.Code)
	}
}
