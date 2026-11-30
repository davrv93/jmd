package main

import (
	"compress/gzip"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"
)

func servidor(t *testing.T, ia IA) *httptest.Server {
	t.Helper()
	s, err := nuevoServidor(ia)
	if err != nil {
		t.Fatal(err)
	}
	ts := httptest.NewServer(s.Handler())
	t.Cleanup(ts.Close)
	return ts
}

func post(t *testing.T, url, cuerpo string) (*http.Response, map[string]any) {
	t.Helper()
	res, err := http.Post(url, "application/json", strings.NewReader(cuerpo))
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	var m map[string]any
	json.NewDecoder(res.Body).Decode(&m)
	return res, m
}

func TestEstaticosYCabeceras(t *testing.T) {
	ts := servidor(t, nil)
	res, err := http.Get(ts.URL + "/")
	if err != nil {
		t.Fatal(err)
	}
	b, _ := io.ReadAll(res.Body)
	res.Body.Close()
	if res.StatusCode != 200 || !strings.Contains(string(b), "Personaje ficticio de práctica") {
		t.Fatalf("index: %d", res.StatusCode)
	}
	csp := res.Header.Get("Content-Security-Policy")
	if !strings.Contains(csp, "script-src 'self'") || strings.Contains(csp, "unsafe") {
		t.Fatalf("CSP inesperada: %s", csp)
	}
	if !strings.Contains(res.Header.Get("Permissions-Policy"), "microphone=(self)") {
		t.Fatal("falta permiso de micrófono")
	}
	// el modelo 3D: con Content-Length, caché larga y sin gzip
	req, _ := http.NewRequest("GET", ts.URL+"/rosa.glb", nil)
	req.Header.Set("Accept-Encoding", "identity")
	res, err = http.DefaultTransport.RoundTrip(req)
	if err != nil {
		t.Fatal(err)
	}
	n, _ := io.Copy(io.Discard, res.Body)
	res.Body.Close()
	cl, _ := strconv.Atoi(res.Header.Get("Content-Length"))
	if res.StatusCode != 200 || cl < 1<<20 || int64(cl) != n || !strings.Contains(res.Header.Get("Cache-Control"), "max-age=604800") {
		t.Fatalf("glb: %d %d %d %s", res.StatusCode, cl, n, res.Header.Get("Cache-Control"))
	}
	// el motor llega comprimido a quien lo acepta
	req, _ = http.NewRequest("GET", ts.URL+"/rosa3d-motor.js", nil)
	req.Header.Set("Accept-Encoding", "gzip")
	res, err = http.DefaultTransport.RoundTrip(req)
	if err != nil {
		t.Fatal(err)
	}
	if res.Header.Get("Content-Encoding") != "gzip" {
		t.Fatal("el motor no vino con gzip")
	}
	zr, err := gzip.NewReader(res.Body)
	if err != nil {
		t.Fatal(err)
	}
	plano, _ := io.ReadAll(zr)
	res.Body.Close()
	if len(plano) < 500000 {
		t.Fatalf("motor descomprimido muy chico: %d", len(plano))
	}
	// ETag → 304
	etag := res.Header.Get("ETag")
	req, _ = http.NewRequest("GET", ts.URL+"/rosa3d-motor.js", nil)
	req.Header.Set("If-None-Match", etag)
	res, _ = http.DefaultTransport.RoundTrip(req)
	res.Body.Close()
	if res.StatusCode != http.StatusNotModified {
		t.Fatalf("ETag: %d", res.StatusCode)
	}
	for _, f := range []string{"app.js", "rosa.js", "clasificador.js", "modelo.bin", "estilo.css", "rosa3d.js", "jmd-logo.svg", "jmd-logo-blanco.svg", "tema.js"} {
		res, err := http.Get(ts.URL + "/" + f)
		if err != nil || res.StatusCode != 200 {
			t.Fatalf("%s: %v %v", f, err, res.StatusCode)
		}
		res.Body.Close()
	}
	res, _ = http.Get(ts.URL + "/no-existe.js")
	res.Body.Close()
	if res.StatusCode != 404 {
		t.Fatalf("404 esperado, vino %d", res.StatusCode)
	}
}

func TestRosaSinLlave(t *testing.T) {
	ts := servidor(t, nil)
	res, m := post(t, ts.URL+"/api/rosa", `{"pregunta":"hola"}`)
	if res.StatusCode != http.StatusOK || m["error"] != "sin_ia" || m["respuesta"] != noTeEntendi {
		t.Fatalf("sin llave: %d %v", res.StatusCode, m)
	}
}

func TestRosaConIA(t *testing.T) {
	var vistoSis, vistoUsu string
	ia := func(ctx context.Context, sis, usu string) (string, error) {
		vistoSis, vistoUsu = sis, usu
		return "```json\n{\"respuesta\":\"Me da vergüenza pedir permiso, ya pe.\",\"gesto\":\"Avergonzada\",\"revelo\":\"sí\"}\n```", nil
	}
	ts := servidor(t, ia)
	// sin permiso para revelar: el servidor baja «si» a «pista»
	res, m := post(t, ts.URL+"/api/rosa", `{"pregunta":"¿y eso?","historial":[{"p":"cuéntame","r":"fue en agosto"}],"repreguntas":1,"puede_revelar":false}`)
	if res.StatusCode != 200 || m["gesto"] != "avergonzada" || m["revelo"] != "pista" || strings.Contains(m["respuesta"].(string), "ya pe") {
		t.Fatalf("respuesta: %d %v", res.StatusCode, m)
	}
	if !strings.Contains(vistoSis, "Rosa Huamán") || strings.Contains(vistoSis, "IMPORTANTE:") || strings.Contains(vistoSis, "En titulo") {
		t.Fatal("el sistema no se armó desde el escenario")
	}
	if !strings.Contains(vistoUsu, "NO cuentes el secreto") || !strings.Contains(vistoUsu, "«¿y eso?»") || !strings.Contains(vistoUsu, "fue en agosto") {
		t.Fatalf("mensaje del usuario: %s", vistoUsu)
	}
	// con permiso, se respeta «si»
	_, m = post(t, ts.URL+"/api/rosa", `{"pregunta":"¿por qué?","repreguntas":2,"puede_revelar":true}`)
	if m["revelo"] != "si" {
		t.Fatalf("revelo: %v", m)
	}
}

func TestRosaIAFallaOJSONMalo(t *testing.T) {
	ts := servidor(t, func(ctx context.Context, s, u string) (string, error) { return "", errors.New("caída") })
	res, m := post(t, ts.URL+"/api/rosa", `{"pregunta":"hola rosa"}`)
	if res.StatusCode != http.StatusOK || m["error"] != "ia" || m["respuesta"] != noTeEntendi {
		t.Fatalf("falla: %d %v", res.StatusCode, m)
	}
	ts2 := servidor(t, func(ctx context.Context, s, u string) (string, error) { return "no es json", nil })
	_, m = post(t, ts2.URL+"/api/rosa", `{"pregunta":"hola rosa"}`)
	if m["error"] != "ia" {
		t.Fatalf("json malo: %v", m)
	}
	res, _ = post(t, ts2.URL+"/api/rosa", `{"pregunta":""}`)
	if res.StatusCode != http.StatusBadRequest {
		t.Fatalf("pregunta vacía: %d", res.StatusCode)
	}
}

func TestLimitePorIP(t *testing.T) {
	l := nuevoLimite(3, time.Hour)
	t0 := time.Now()
	for i := 0; i < 3; i++ {
		if !l.permitir("1.2.3.4", t0) {
			t.Fatal("debió permitir")
		}
	}
	if l.permitir("1.2.3.4", t0) {
		t.Fatal("debió frenar")
	}
	if !l.permitir("5.6.7.8", t0) || !l.permitir("1.2.3.4", t0.Add(61*time.Minute)) {
		t.Fatal("otra IP o pasada la hora: debió permitir")
	}
}

func TestTurnosYEstadisticas(t *testing.T) {
	ts := servidor(t, nil)
	for _, v := range []string{"local", "local", "local", "ia", "otra"} {
		res, err := http.Post(ts.URL+"/api/turno", "application/json", strings.NewReader(`{"via":"`+v+`"}`))
		if err != nil || res.StatusCode != http.StatusNoContent {
			t.Fatal("turno")
		}
		res.Body.Close()
	}
	res, _ := http.Get(ts.URL + "/api/estadisticas")
	var m map[string]any
	json.NewDecoder(res.Body).Decode(&m)
	res.Body.Close()
	if m["turnos_local"].(float64) != 3 || m["turnos_ia"].(float64) != 1 || m["parte_ia"].(float64) != 0.25 {
		t.Fatalf("estadísticas: %v", m)
	}
}

func TestValidarGestoDesconocido(t *testing.T) {
	r, err := validar(`{"respuesta":"Hola","gesto":"feliz","revelo":"tal vez"}`, PedidoRosa{})
	if err != nil || r.Gesto != "pensativa" || r.Revelo != "no" {
		t.Fatalf("%v %v", r, err)
	}
	if _, err := validar(`{"respuesta":"","gesto":"seria"}`, PedidoRosa{}); err == nil {
		t.Fatal("respuesta vacía debió fallar")
	}
}
