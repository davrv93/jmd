package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
)

func sorteoDePrueba(t *testing.T) *Sorteo {
	t.Helper()
	cfg, err := leerConfig(configPorDefecto)
	if err != nil {
		t.Fatal(err)
	}
	s, err := nuevoSorteo(cfg, filepath.Join(t.TempDir(), "cartas.json"), "clave-de-pruebas-123", azarSeguro)
	if err != nil {
		t.Fatal(err)
	}
	return s
}

func pedir(t *testing.T, h http.Handler, metodo, ruta string, cuerpo any, clave string) (*httptest.ResponseRecorder, map[string]any) {
	t.Helper()
	var b bytes.Buffer
	if cuerpo != nil {
		_ = json.NewEncoder(&b).Encode(cuerpo)
	}
	r := httptest.NewRequest(metodo, ruta, &b)
	r.Header.Set("X-Real-IP", "10.0.0.1")
	if clave != "" {
		r.Header.Set("X-Clave", clave)
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	var j map[string]any
	_ = json.Unmarshal(w.Body.Bytes(), &j)
	return w, j
}

func TestMazoEsUnaPermutacionDel1Al10(t *testing.T) {
	s := sorteoDePrueba(t)
	visto := map[int]bool{}
	for _, v := range s.e.Mazo {
		visto[v] = true
	}
	if len(s.e.Mazo) != 10 || len(visto) != 10 || !visto[1] || !visto[10] {
		t.Fatalf("mazo inválido: %v", s.e.Mazo)
	}
}

func TestNadieVeNumerosAntesDeVoltear(t *testing.T) {
	s := sorteoDePrueba(t)
	h := s.rutas()
	w, j := pedir(t, h, "POST", "/api/elegir", map[string]any{"nombre": "Ana Pérez", "whatsapp": "987 654 321", "carta": 3}, "")
	if w.Code != 200 || j["carta"].(float64) != 3 {
		t.Fatalf("elegir: %d %v", w.Code, j)
	}
	if _, ok := j["numero"]; ok {
		t.Fatal("la respuesta de elegir no debe traer el número")
	}
	w, _ = pedir(t, h, "GET", "/api/estado", nil, "")
	if strings.Contains(w.Body.String(), `"numero"`) || strings.Contains(w.Body.String(), `"sal"`) {
		t.Fatalf("el estado filtra números antes de voltear: %s", w.Body.String())
	}
	if !strings.Contains(w.Body.String(), `"nombre":"Ana"`) || strings.Contains(w.Body.String(), "987654321") {
		t.Fatal("el público debe ver solo el primer nombre, nunca el WhatsApp")
	}
}

func TestMismoWhatsAppNoTomaDosCartasYCartaTomada(t *testing.T) {
	s := sorteoDePrueba(t)
	h := s.rutas()
	pedir(t, h, "POST", "/api/elegir", map[string]any{"nombre": "Ana", "whatsapp": "987654321", "carta": 2}, "")
	_, j := pedir(t, h, "POST", "/api/elegir", map[string]any{"nombre": "Ana", "whatsapp": "+51 987654321", "carta": 5}, "")
	if j["carta"].(float64) != 2 || j["repetido"] != true {
		t.Fatalf("el mismo número debe conservar su carta: %v", j)
	}
	w, j := pedir(t, h, "POST", "/api/elegir", map[string]any{"nombre": "Luis", "whatsapp": "912345678", "carta": 2}, "")
	if w.Code != 409 || j["motivo"] != "tomada" {
		t.Fatalf("carta tomada: %d %v", w.Code, j)
	}
}

func TestLaDecimaCartaVolteaTodoYGanaElDiez(t *testing.T) {
	s := sorteoDePrueba(t)
	h := s.rutas()
	for i := 1; i <= 10; i++ {
		w, j := pedir(t, h, "POST", "/api/elegir", map[string]any{"nombre": fmt.Sprintf("Persona %c", 'A'+i-1), "whatsapp": fmt.Sprintf("9000000%02d", i), "carta": i}, "")
		if w.Code != 200 {
			t.Fatalf("carta %d: %d %v", i, w.Code, j)
		}
	}
	_, e := pedir(t, h, "GET", "/api/estado", nil, "")
	if e["revelado"] != true {
		t.Fatal("con la décima carta debe voltearse solo")
	}
	g := e["ganador"].(map[string]any)
	pos := int(g["carta"].(float64))
	if s.e.Mazo[pos-1] != 10 {
		t.Fatalf("el ganador debe tener el 10: posición %d tiene %d", pos, s.e.Mazo[pos-1])
	}
	if g["nombre"] != "Persona" { // primer nombre de «Persona X»
		t.Fatalf("nombre del ganador: %v", g["nombre"])
	}
	if e["huella"] != huella(s.e.Mazo, s.e.Sal) || e["texto_mazo"] != textoMazo(s.e.Mazo, s.e.Sal) {
		t.Fatal("la huella publicada debe salir del mazo y la sal publicados")
	}
	w, j := pedir(t, h, "POST", "/api/elegir", map[string]any{"nombre": "Tarde", "whatsapp": "955555555", "carta": 1}, "")
	if w.Code != 409 || j["motivo"] != "revelado" {
		t.Fatalf("tras voltear no se elige: %d %v", w.Code, j)
	}
}

func TestPanelPideClaveYReiniciaConConfirmacion(t *testing.T) {
	s := sorteoDePrueba(t)
	h := s.rutas()
	if w, _ := pedir(t, h, "POST", "/api/admin/revelar", map[string]any{}, "mala"); w.Code != 401 {
		t.Fatalf("sin clave: %d", w.Code)
	}
	pedir(t, h, "POST", "/api/elegir", map[string]any{"nombre": "Ana", "whatsapp": "987654321", "carta": 1}, "")
	huellaAntes := huella(s.e.Mazo, s.e.Sal)
	if w, _ := pedir(t, h, "POST", "/api/admin/reiniciar", map[string]any{"confirmar": "no"}, "clave-de-pruebas-123"); w.Code != 400 {
		t.Fatalf("reiniciar sin confirmar: %d", w.Code)
	}
	if w, _ := pedir(t, h, "POST", "/api/admin/reiniciar", map[string]any{"confirmar": "REINICIAR"}, "clave-de-pruebas-123"); w.Code != 200 {
		t.Fatalf("reiniciar: %d", w.Code)
	}
	if len(s.e.Participantes) != 0 || s.e.Ronda != 2 || huella(s.e.Mazo, s.e.Sal) == huellaAntes {
		t.Fatal("la nueva ronda debe empezar vacía, con otro mazo")
	}
	if w, _ := pedir(t, h, "POST", "/api/admin/revelar", map[string]any{}, "clave-de-pruebas-123"); w.Code != 200 || s.e.Revelado == nil {
		t.Fatal("revelar desde el panel")
	}
}

func TestEstadoSobreviveAlReinicio(t *testing.T) {
	cfg, _ := leerConfig(configPorDefecto)
	ruta := filepath.Join(t.TempDir(), "cartas.json")
	s, _ := nuevoSorteo(cfg, ruta, "clave-de-pruebas-123", azarSeguro)
	s.elegir("Ana", "987654321", "1.1.1.1", 4)
	s2, err := nuevoSorteo(cfg, ruta, "clave-de-pruebas-123", azarSeguro)
	if err != nil || len(s2.e.Participantes) != 1 || fmt.Sprint(s2.e.Mazo) != fmt.Sprint(s.e.Mazo) {
		t.Fatalf("al reiniciar el contenedor se conserva mazo y participantes: %v", err)
	}
}
