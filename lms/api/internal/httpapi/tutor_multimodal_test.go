package httpapi

import (
	"bytes"
	"encoding/json"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/davrv93/jmd/lms/api/internal/calificador"
	"github.com/davrv93/jmd/lms/api/internal/tutor"
)

func envTutor(t *testing.T, ocr calificador.OCR) (*env, string) {
	t.Helper()
	e := newEnv(t)
	e.s.DataDir = t.TempDir()
	e.s.Calificador = &calificador.Motor{OCR: ocr}
	e.s.Tutor = &tutor.Servicio{CursosDir: filepath.Join(e.s.Content.Dir(), "courses"), Familias: map[string]bool{"curso": true}}
	return e, e.register("alumno@x.test")
}

func (e *env) captura(token string, img []byte, pregunta string) resp {
	e.t.Helper()
	var buf bytes.Buffer
	mw := multipart.NewWriter(&buf)
	if pregunta != "" {
		_ = mw.WriteField("pregunta", pregunta)
	}
	if img != nil {
		fw, _ := mw.CreateFormFile("imagen", "pantalla.png")
		_, _ = fw.Write(img)
	}
	_ = mw.Close()
	req, _ := http.NewRequest("POST", e.srv.URL+"/api/v1/tutor/curso/captura", &buf)
	req.Header.Set("Content-Type", mw.FormDataContentType())
	req.Header.Set("Authorization", "Bearer "+token)
	return e.hacer(req)
}

func TestTutorCaptura(t *testing.T) {
	// El OCR «lee» una pantalla con ruido de interfaz y una línea que habla del material del curso.
	e, alumno := envTutor(t, ocrFijo{texto: "Archivo  Editar  Ver\n|| = © ®\nError: no encuentro la tabla markdown del contenido\n12:41"})

	r := e.call("GET", "/api/v1/tutor/curso", alumno, false, nil, "")
	if r.code != 200 || r.body["captura"] != true || r.body["voz"] != false {
		t.Fatalf("info: %d %s", r.code, r.raw)
	}

	r = e.captura(alumno, imagenPNG(120, 80), "")
	if r.code != 200 || r.body["responde"] != true {
		t.Fatalf("captura del curso: %d %s", r.code, r.raw)
	}
	leido, _ := r.body["leido"].(string)
	if !strings.Contains(leido, "tabla markdown") || strings.Contains(leido, "©") {
		t.Fatalf("leído limpio: %q", leido)
	}
	if fs := r.body["fuentes"].([]any); fs[0].(map[string]any)["url"] != "/lessons/l1/" {
		t.Fatalf("cita: %v", fs[0])
	}

	// Con cookie: multipart desde la propia página sí; desde otro sitio no.
	for origen, want := range map[string]int{e.srv.URL: 200, "https://otro.example": 403} {
		var buf bytes.Buffer
		mw := multipart.NewWriter(&buf)
		fw, _ := mw.CreateFormFile("imagen", "p.png")
		_, _ = fw.Write(imagenPNG(60, 40))
		_ = mw.Close()
		req, _ := http.NewRequest("POST", e.srv.URL+"/api/v1/tutor/curso/captura", &buf)
		req.Header.Set("Content-Type", mw.FormDataContentType())
		req.Header.Set("Origin", origen)
		req.AddCookie(&http.Cookie{Name: cookieName, Value: alumno})
		if r = e.hacer(req); r.code != want {
			t.Fatalf("cookie con Origin %s: %d %s", origen, r.code, r.raw)
		}
	}

	// Sin imagen, imagen que no es imagen, y alumno de otra cohorte.
	if r = e.captura(alumno, nil, "hola"); r.code != 400 {
		t.Fatalf("sin imagen: %d %s", r.code, r.raw)
	}
	if r = e.captura(alumno, []byte("esto no es una imagen, es texto plano"), ""); r.code != 415 {
		t.Fatalf("no imagen: %d %s", r.code, r.raw)
	}
	otro := e.register("otro@x.test")
	u, _ := e.db.UserByEmail(t.Context(), "otro@x.test")
	_ = e.db.UpdateUserRoles(t.Context(), u.ID, []string{"student"}, []string{"c9"})
	if r = e.captura(otro, imagenPNG(60, 40), ""); r.code != 403 {
		t.Fatalf("otra cohorte: %d", r.code)
	}

	// Captura sin texto legible: responde que no pudo leer, sin buscar.
	e2, a2 := envTutor(t, ocrFijo{texto: "|| ©© ~~ 12"})
	if r = e2.captura(a2, imagenPNG(60, 40), ""); r.code != 200 || r.body["responde"] != false || r.body["mensaje"] == "" {
		t.Fatalf("captura vacía: %d %s", r.code, r.raw)
	}

	// Servidor sin OCR: la info lo dice y la ruta da 503.
	e3, a3 := envTutor(t, nil)
	if r = e3.call("GET", "/api/v1/tutor/curso", a3, false, nil, ""); r.body["captura"] != false {
		t.Fatalf("info sin OCR: %s", r.raw)
	}
	if r = e3.captura(a3, imagenPNG(60, 40), ""); r.code != 503 {
		t.Fatalf("sin OCR: %d", r.code)
	}
}

func TestTutorVoz(t *testing.T) {
	var recibido []byte
	var auth, tipo string
	stt := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		recibido, _ = io.ReadAll(r.Body)
		auth, tipo = r.Header.Get("Authorization"), r.Header.Get("Content-Type")
		if bytes.Contains(recibido, []byte("ROTO")) {
			w.WriteHeader(400)
			return
		}
		_, _ = w.Write([]byte(`{"texto":" ¿qué contenido markdown tiene la tabla? ","idioma":"es","recortado":false}`))
	}))
	defer stt.Close()

	e, alumno := envTutor(t, nil)
	audio := bytes.Repeat([]byte("A"), 200)
	voz := func(tok string, ct string, b []byte) resp {
		req, _ := http.NewRequest("POST", e.srv.URL+"/api/v1/tutor/curso/voz", bytes.NewReader(b))
		req.Header.Set("Content-Type", ct)
		req.Header.Set("Authorization", "Bearer "+tok)
		return e.hacer(req)
	}

	// Sin STT configurado: 503.
	if r := voz(alumno, "audio/webm", audio); r.code != 503 {
		t.Fatalf("sin stt: %d", r.code)
	}

	e.s.STTURL, e.s.STTToken = stt.URL, "tok-clase"
	if r := e.call("GET", "/api/v1/tutor/curso", alumno, false, nil, ""); r.body["voz"] != true {
		t.Fatalf("info con voz: %s", r.raw)
	}
	r := voz(alumno, "audio/webm;codecs=opus", audio)
	if r.code != 200 || r.body["texto"] != "¿qué contenido markdown tiene la tabla?" {
		t.Fatalf("voz: %d %s", r.code, r.raw)
	}
	if auth != "Bearer tok-clase" || tipo != "audio/webm" || len(recibido) != len(audio) {
		t.Fatalf("reenvío al stt: auth=%q tipo=%q bytes=%d", auth, tipo, len(recibido))
	}

	// Con cookie (el navegador): solo desde la propia página.
	conCookie := func(origen string) resp {
		req, _ := http.NewRequest("POST", e.srv.URL+"/api/v1/tutor/curso/voz", bytes.NewReader(audio))
		req.Header.Set("Content-Type", "audio/webm")
		req.AddCookie(&http.Cookie{Name: cookieName, Value: alumno})
		if origen != "" {
			req.Header.Set("Origin", origen)
		}
		return e.hacer(req)
	}
	if r = conCookie("https://otro.example"); r.code != 403 {
		t.Fatalf("cookie de otro sitio: %d", r.code)
	}
	if r = conCookie(e.srv.URL); r.code != 200 {
		t.Fatalf("cookie desde la página: %d %s", r.code, r.raw)
	}

	// Tipo no admitido, audio vacío y audio que el stt no entiende.
	if r = voz(alumno, "text/plain", audio); r.code != 415 {
		t.Fatalf("tipo: %d", r.code)
	}
	if r = voz(alumno, "audio/webm", []byte("x")); r.code != 400 {
		t.Fatalf("vacío: %d", r.code)
	}
	if r = voz(alumno, "audio/ogg", append(audio, []byte("ROTO")...)); r.code != 400 {
		t.Fatalf("ilegible: %d %s", r.code, r.raw)
	}
}

// Foto de la pantalla: el OCR no lee nada y la mira el modelo de visión (un llama-server falso).
func TestTutorCapturaConVision(t *testing.T) {
	var llamadas atomic.Int32
	var sinTexto atomic.Bool
	vis := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		llamadas.Add(1)
		var req struct {
			Messages []struct {
				Content []struct {
					Type     string `json:"type"`
					ImageURL struct {
						URL string `json:"url"`
					} `json:"image_url"`
				} `json:"content"`
			} `json:"messages"`
		}
		_ = json.NewDecoder(r.Body).Decode(&req)
		if r.URL.Path != "/v1/chat/completions" || len(req.Messages) != 1 || !strings.HasPrefix(req.Messages[0].Content[0].ImageURL.URL, "data:image/jpeg;base64,") {
			http.Error(w, "pedido raro", 400)
			return
		}
		contenido, _ := json.Marshal(map[string]any{"texto": []string{"Error: no encuentro la tabla markdown del contenido", "", "Error: no encuentro la tabla markdown del contenido"}, "que_es": "una terminal con un error"})
		if sinTexto.Load() {
			contenido, _ = json.Marshal(map[string]any{"texto": []string{}, "que_es": "un perro dibujado"})
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"choices": []any{map[string]any{"message": map[string]string{"content": string(contenido)}}}})
	}))
	defer vis.Close()

	e, alumno := envTutor(t, ocrFijo{texto: "|| ©© ~~ 12"})
	e.s.VisionURL = vis.URL
	r := e.captura(alumno, imagenPNG(900, 700), "")
	if r.code != 200 || r.body["responde"] != true || r.body["vista"] != true {
		t.Fatalf("foto con visión: %d %s", r.code, r.raw)
	}
	if leido, _ := r.body["leido"].(string); leido != "Error: no encuentro la tabla markdown del contenido\n\n(una terminal con un error)" {
		t.Fatalf("leído de la visión (sin vacías ni repetidas, con qué es): %q", leido)
	}

	// Con texto legible por OCR no se llama a la visión.
	antes := llamadas.Load()
	e2, a2 := envTutor(t, ocrFijo{texto: "Error: no encuentro la tabla markdown del contenido"})
	e2.s.VisionURL = vis.URL
	if r = e2.captura(a2, imagenPNG(120, 80), ""); r.code != 200 || r.body["vista"] != false || llamadas.Load() != antes {
		t.Fatalf("OCR suficiente: %d %s (llamadas %d)", r.code, r.raw, llamadas.Load()-antes)
	}

	// Imagen sin texto: dice lo que ve y no busca con la descripción.
	e4, a4 := envTutor(t, ocrFijo{texto: "|| ©© ~~ 12"})
	e4.s.VisionURL = vis.URL
	sinTexto.Store(true)
	if r = e4.captura(a4, imagenPNG(60, 40), ""); r.code != 200 || r.body["vista"] != true || r.body["responde"] != false ||
		!strings.Contains(r.body["mensaje"].(string), "un perro dibujado") {
		t.Fatalf("imagen sin texto: %d %s", r.code, r.raw)
	}

	sinTexto.Store(false)

	// Visión caída: sigue como antes, sin romper.
	e3, a3 := envTutor(t, ocrFijo{texto: "|| ©© ~~ 12"})
	e3.s.VisionURL = "http://127.0.0.1:1"
	if r = e3.captura(a3, imagenPNG(60, 40), ""); r.code != 200 || r.body["vista"] != false || r.body["responde"] != false {
		t.Fatalf("visión caída: %d %s", r.code, r.raw)
	}
}

func TestLeerVision(t *testing.T) {
	v, err := leerVision(`{"texto": [], "que_es": "Un robot de juguete"}`)
	if err != nil || len(v.Texto) != 0 || v.Mostrar() != "(Un robot de juguete)" {
		t.Fatalf("sin texto: %+v %v", v, err)
	}
	if _, err = leerVision("La imagen muestra un robot"); err == nil {
		t.Fatal("texto libre debía ser error")
	}
	if _, err = leerVision(`{"texto": ["  "], "que_es": ""}`); err == nil {
		t.Fatal("vacío debía ser error")
	}
}
