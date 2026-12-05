package httpapi

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"io"
	"mime/multipart"
	"net/http"
	"net/textproto"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/davrv93/jmd/lms/api/internal/calificador"
)

const ejQuiz = `---
id: ej-quiz
title: "Quiz de la demo"
lesson: l1
points: 10
attempts: 2
questions:
  - id: q1
    type: single
    prompt: "¿Qué abre el botón?"
    options: ["WhatsApp real", "El vendedor simulado", "Una factura"]
    answer: [1]
    points: 2
    explain: "EXPLICACION-SECRETA-q1"
  - id: q2
    type: short
    prompt: "¿Qué cupón da 20 % en hogar?"
    answer: ["HOGAR20"]
    points: 2
  - id: q3
    type: open
    prompt: "Explica por qué la boleta no vale."
    points: 6
    grading:
      reference: ["REFERENCIA-SECRETA no se firma con certificado ni se envía a SUNAT; es una maqueta de demostración."]
      template: ["Motivo:"]
      rules:
        - {any: ["SUNAT", "OSE"], points: 2, msg: "Menciona a SUNAT."}
      weights: {rules: 0.5, template: 0.1, embedding: 0.4}
---
Resuelve **el quiz**.
`

const ejPractica = `---
id: ej-practica
title: "Práctica con captura"
lesson: l1
points: 20
attempts: 0
simulator: {name: "Tienda demo", url: "https://davrv93.github.io/curso-tienda-virtual/tienda/"}
questions:
  - id: q1
    type: short
    prompt: "¿Cupón del 20 %?"
    answer: ["HOGAR20"]
    points: 10
evidence:
  photo: required
  prompt: "Captura del vendedor"
  points: 10
  ocr: {must: ["#KI-"], any: ["Kallpi", "Kallpa"]}
---
Haz la práctica.
`

const ejVencido = `---
id: ej-vencido
title: "Vencido"
due_at: 2020-01-01T00:00:00Z
questions:
  - {id: q1, type: short, prompt: p, answer: [x], points: 1}
---
x
`

const ejBorrador = `---
id: ej-borrador
title: "Borrador"
published: false
questions:
  - {id: q1, type: short, prompt: p, answer: [x], points: 1}
---
x
`

const ejLibre = `---
id: ej-libre
title: "Sin límite de intentos"
attempts: 0
questions:
  - {id: q1, type: short, prompt: p, answer: [x], points: 1}
---
x
`

type ocrFijo struct{ texto string }

func (o ocrFijo) Leer(context.Context, []byte) (string, error) { return o.texto, nil }

// envEjercicios arma el entorno con los ejercicios de arriba, una carpeta de datos propia y un OCR falso.
func envEjercicios(t *testing.T, ocr calificador.OCR) *env {
	t.Helper()
	e := newEnv(t)
	e.s.DataDir = t.TempDir()
	m := &calificador.Motor{}
	if ocr != nil {
		m.OCR = ocr
	}
	e.s.Calificador = m
	dir := filepath.Join(e.s.Content.Dir(), "courses", "curso", "exercises")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	for n, s := range map[string]string{"quiz": ejQuiz, "practica": ejPractica, "vencido": ejVencido, "borrador": ejBorrador, "libre": ejLibre} {
		if err := os.WriteFile(filepath.Join(dir, n+".md"), []byte(s), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	if err := e.s.Content.Reload(); err != nil {
		t.Fatal(err)
	}
	return e
}

func imagenPNG(w, h int) []byte {
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			img.Set(x, y, color.RGBA{uint8(x), uint8(y), 120, 255})
		}
	}
	var b bytes.Buffer
	_ = png.Encode(&b, img)
	return b.Bytes()
}

// jpegConEXIF es un JPEG válido con un segmento APP1/Exif que lleva una «ubicación» reconocible.
func jpegConEXIF(t *testing.T) []byte {
	t.Helper()
	var b bytes.Buffer
	_ = jpeg.Encode(&b, image.NewRGBA(image.Rect(0, 0, 40, 30)), nil)
	datos := b.Bytes()
	exif := []byte("Exif\x00\x00II*\x00\x08\x00\x00\x00UBICACION-GPS-12.04S-77.03W")
	seg := append([]byte{0xFF, 0xE1, byte((len(exif) + 2) >> 8), byte(len(exif) + 2)}, exif...)
	return append(append(append([]byte{}, datos[:2]...), seg...), datos[2:]...)
}

func multipartBody(t *testing.T, answers any, foto []byte, nombreFoto string) (*bytes.Buffer, string) {
	t.Helper()
	var buf bytes.Buffer
	mw := multipart.NewWriter(&buf)
	if answers != nil {
		b, _ := json.Marshal(answers)
		fw, _ := mw.CreateFormField("answers")
		_, _ = fw.Write(b)
	}
	if foto != nil {
		h := textproto.MIMEHeader{}
		h.Set("Content-Disposition", fmt.Sprintf(`form-data; name="photo"; filename="%s"`, nombreFoto))
		h.Set("Content-Type", "image/jpeg")
		fw, _ := mw.CreatePart(h)
		_, _ = fw.Write(foto)
	}
	_ = mw.Close()
	return &buf, mw.FormDataContentType()
}

// intento hace POST multipart con Bearer y devuelve la respuesta.
func (e *env) intento(token, ejercicio string, answers any, foto []byte) resp {
	e.t.Helper()
	return e.intentoCon(token, ejercicio, answers, foto, nil)
}

func (e *env) intentoCon(token, ejercicio string, answers any, foto []byte, cabeceras map[string]string) resp {
	e.t.Helper()
	body, ct := multipartBody(e.t, answers, foto, "captura.jpg")
	req, _ := http.NewRequest("POST", e.srv.URL+"/api/v1/exercises/"+ejercicio+"/attempts", body)
	req.Header.Set("Content-Type", ct)
	if cabeceras["cookie"] != "" {
		req.AddCookie(&http.Cookie{Name: cookieName, Value: cabeceras["cookie"]})
	} else {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	for k, v := range cabeceras {
		if k != "cookie" {
			req.Header.Set(k, v)
		}
	}
	return e.hacer(req)
}

func (e *env) hacer(req *http.Request) resp {
	e.t.Helper()
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		e.t.Fatal(err)
	}
	defer res.Body.Close()
	raw, _ := io.ReadAll(res.Body)
	r := resp{code: res.StatusCode, raw: raw, hdr: res.Header}
	_ = json.Unmarshal(raw, &r.body)
	_ = json.Unmarshal(raw, &r.list)
	return r
}

var respuestasBuenas = map[string]any{"q1": 1, "q2": "hogar20"}

func TestEjerciciosDetalleNoFiltraRespuestas(t *testing.T) {
	e := envEjercicios(t, nil)
	alumno := e.register("ana@x.test")
	secretos := []string{"EXPLICACION-SECRETA", "REFERENCIA-SECRETA", "HOGAR20", `"answer"`, `"grading"`, `"reference"`, `"rules"`,
		`"explain"`, `"weights"`, "Menciona a SUNAT", "#KI-"}
	for _, ruta := range []string{"/api/v1/exercises/ej-quiz", "/api/v1/exercises/ej-practica", "/api/v1/courses/curso/exercises", "/api/v1/exercises/ej-quiz/attempts"} {
		r := e.call("GET", ruta, alumno, false, nil, "")
		if r.code != 200 {
			t.Fatalf("%s: %d %s", ruta, r.code, r.raw)
		}
		for _, s := range secretos {
			if strings.Contains(string(r.raw), s) {
				t.Errorf("%s filtra %q: %s", ruta, s, r.raw)
			}
		}
	}
	r := e.call("GET", "/api/v1/exercises/ej-quiz", alumno, false, nil, "")
	qs, _ := r.body["questions"].([]any)
	if len(qs) != 3 || r.body["points"].(float64) != 10 || r.body["attempts_left"].(float64) != 2 || r.body["status"] != "sin_empezar" {
		t.Errorf("detalle: %s", r.raw)
	}
	// La plantilla (qué secciones se piden) sí se muestra: el alumno necesita saber la estructura.
	q3 := qs[2].(map[string]any)
	if tpl, _ := q3["template"].([]any); len(tpl) != 1 || tpl[0] != "Motivo:" {
		t.Errorf("template de la abierta: %v", q3)
	}
	// Las respuestas tampoco salen en el POST (sí el explain y los msg, ya calificado, pero nunca answer ni reference).
	r = e.intento(alumno, "ej-quiz", map[string]any{"q1": 0, "q2": "nada", "q3": "algo"}, nil)
	if r.code != 201 {
		t.Fatalf("intento: %d %s", r.code, r.raw)
	}
	for _, s := range []string{"REFERENCIA-SECRETA", "HOGAR20", `"answer"`, `"reference"`} {
		if strings.Contains(string(r.raw), s) {
			t.Errorf("el intento calificado filtra %q: %s", s, r.raw)
		}
	}
	// Con intentos por delante el intento no enseña qué acertó ni la explicación: eso lo copiaría en el siguiente.
	if strings.Contains(string(r.raw), "EXPLICACION-SECRETA-q1") || strings.Contains(string(r.raw), "Menciona a SUNAT") {
		t.Errorf("con intentos pendientes no debe verse el explain ni los msg: %s", r.raw)
	}
	// Al usar el último intento, sí se revela la corrección completa.
	r = e.intento(alumno, "ej-quiz", map[string]any{"q1": 0, "q2": "nada", "q3": "algo"}, nil)
	if r.code != 201 || !strings.Contains(string(r.raw), "EXPLICACION-SECRETA-q1") {
		t.Errorf("sin intentos por delante debe verse el explain: %d %s", r.code, r.raw)
	}
	for _, s := range []string{"REFERENCIA-SECRETA", `"answer"`, `"reference"`} {
		if strings.Contains(string(r.raw), s) {
			t.Errorf("el intento revelado filtra %q: %s", s, r.raw)
		}
	}
}

func TestEjerciciosAutorizacion(t *testing.T) {
	e := envEjercicios(t, nil)
	alumno := e.register("ana@x.test")
	profe := e.login("profe@x.test", "profe1234")

	if r := e.call("GET", "/api/v1/exercises/ej-quiz", "", false, nil, ""); r.code != 401 {
		t.Errorf("sin sesión: %d", r.code)
	}
	// Un alumno de otra cohorte no está inscrito: 404, no 403 (no se revela que existe).
	otro := e.register("beto@x.test")
	u, _ := e.db.UserByEmail(context.Background(), "beto@x.test")
	if err := e.db.UpdateUserRoles(context.Background(), u.ID, u.Roles, []string{"otra"}); err != nil {
		t.Fatal(err)
	}
	for _, c := range []struct{ m, p string }{{"GET", "/api/v1/exercises/ej-quiz"}, {"GET", "/api/v1/courses/curso/exercises"}, {"GET", "/api/v1/exercises/ej-quiz/attempts"}} {
		if r := e.call(c.m, c.p, otro, false, nil, ""); r.code != 404 {
			t.Errorf("%s %s sin inscripción: %d", c.m, c.p, r.code)
		}
	}
	if r := e.intento(otro, "ej-quiz", respuestasBuenas, nil); r.code != 404 {
		t.Errorf("intento sin inscripción: %d %s", r.code, r.raw)
	}
	// El borrador solo lo ve el personal.
	if r := e.call("GET", "/api/v1/exercises/ej-borrador", alumno, false, nil, ""); r.code != 404 {
		t.Errorf("borrador para el alumno: %d", r.code)
	}
	if r := e.call("GET", "/api/v1/exercises/ej-borrador", profe, false, nil, ""); r.code != 200 {
		t.Errorf("borrador para el profe: %d", r.code)
	}
	lista := e.call("GET", "/api/v1/courses/curso/exercises", alumno, false, nil, "")
	for _, it := range lista.list {
		if it["id"] == "ej-borrador" {
			t.Error("la lista del alumno trae el borrador")
		}
	}
	if len(lista.list) != 4 {
		t.Errorf("el alumno ve 4 ejercicios publicados: %d", len(lista.list))
	}
	// Ejercicios y cursos que no existen.
	if r := e.call("GET", "/api/v1/exercises/nada", alumno, false, nil, ""); r.code != 404 {
		t.Errorf("inexistente: %d", r.code)
	}
	// Revisar es solo del personal.
	r := e.intento(alumno, "ej-quiz", respuestasBuenas, nil)
	id := r.body["id"].(string)
	if rr := e.call("POST", "/api/v1/attempts/"+id+"/review", alumno, false, map[string]any{"score": 10}, ""); rr.code != 403 {
		t.Errorf("review del alumno: %d", rr.code)
	}
	// El personal ve los intentos de todos y puede filtrar por alumno.
	todos := e.call("GET", "/api/v1/exercises/ej-quiz/attempts", profe, false, nil, "")
	if todos.code != 200 || len(todos.list) != 1 || todos.list[0]["user"] == nil || todos.list[0]["ocr_text"] == nil {
		t.Errorf("intentos para el profe: %s", todos.raw)
	}
	ana, _ := e.db.UserByEmail(context.Background(), "ana@x.test")
	if f := e.call("GET", "/api/v1/exercises/ej-quiz/attempts?user=nadie", profe, false, nil, ""); len(f.list) != 0 {
		t.Errorf("filtro por otro alumno: %s", f.raw)
	}
	if f := e.call("GET", "/api/v1/exercises/ej-quiz/attempts?user="+ana.ID, profe, false, nil, ""); len(f.list) != 1 {
		t.Errorf("filtro por Ana: %s", f.raw)
	}
	// El alumno no ve «user» ni el OCR de su intento.
	mio := e.call("GET", "/api/v1/exercises/ej-quiz/attempts", alumno, false, nil, "")
	if _, hay := mio.list[0]["user"]; hay || mio.list[0]["ocr_text"] != nil {
		t.Errorf("el alumno ve campos del personal: %s", mio.raw)
	}
}

func TestEjerciciosIntentoYMejorPuntaje(t *testing.T) {
	e := envEjercicios(t, nil)
	alumno := e.register("ana@x.test")

	r := e.intento(alumno, "ej-quiz", map[string]any{"q1": 0, "q2": "mal", "q3": "no sé"}, nil)
	if r.code != 201 || r.body["score"].(float64) != 0 || r.body["max_score"].(float64) != 10 || r.body["status"] != "calificado" || r.body["attempts_left"].(float64) != 1 {
		t.Fatalf("primer intento: %d %s", r.code, r.raw)
	}
	// El segundo intento, perfecto en lo cerrado y bueno en la abierta.
	buena := map[string]any{"q1": 1, "q2": "Hogar 20", "q3": "Motivo: no se firma con certificado digital ni se envía a la SUNAT; es una maqueta de demostración."}
	r = e.intento(alumno, "ej-quiz", buena, nil)
	if r.code != 201 || r.body["score"].(float64) < 9 || r.body["attempts_left"].(float64) != 0 {
		t.Fatalf("segundo intento: %d %s", r.code, r.raw)
	}
	mejor := r.body["score"].(float64)
	detalle, _ := r.body["detail"].([]any)
	if len(detalle) != 3 || detalle[0].(map[string]any)["id"] != "q1" {
		t.Errorf("detalle: %v", detalle)
	}
	// Se acabaron los intentos.
	if r = e.intento(alumno, "ej-quiz", buena, nil); r.code != 403 || errCode(r) != "sin_intentos" {
		t.Errorf("tercer intento: %d %s", r.code, r.raw)
	}
	// Vale el mejor: la lista y las notas muestran el 2.º, no el último.
	det := e.call("GET", "/api/v1/exercises/ej-quiz", alumno, false, nil, "")
	if det.body["best_score"].(float64) != mejor || det.body["attempts_used"].(float64) != 2 || det.body["attempts_left"].(float64) != 0 || len(det.body["my_attempts"].([]any)) != 2 {
		t.Errorf("detalle tras los intentos: %s", det.raw)
	}
	notas := e.call("GET", "/api/v1/grades?course=curso", alumno, false, nil, "")
	var item map[string]any
	for _, n := range notas.list {
		if n["assignment_id"] == "ej-quiz" {
			item = n
		}
	}
	if item == nil || item["kind"] != "ejercicio" || item["status"] != "graded" || item["score"].(float64) != mejor || item["max_score"].(float64) != 10 {
		t.Errorf("nota en /grades: %v (todas: %s)", item, notas.raw)
	}
	// Preguntas desconocidas o con forma inválida: 400 y no gastan intento.
	otro := e.register("beto@x.test")
	for nombre, ans := range map[string]map[string]any{
		"pregunta inexistente": {"q9": 1},
		"opción fuera":         {"q1": 7},
		"objeto en short":      {"q2": map[string]any{"a": 1}},
	} {
		if r := e.intento(otro, "ej-quiz", ans, nil); r.code != 400 {
			t.Errorf("%s: %d %s", nombre, r.code, r.raw)
		}
	}
	if d := e.call("GET", "/api/v1/exercises/ej-quiz", otro, false, nil, ""); d.body["attempts_used"].(float64) != 0 {
		t.Error("un 400 no debe gastar intento")
	}
}

func TestEjerciciosVencidoYSinLimite(t *testing.T) {
	e := envEjercicios(t, nil)
	alumno := e.register("ana@x.test")
	profe := e.login("profe@x.test", "profe1234")
	if r := e.intento(alumno, "ej-vencido", map[string]any{"q1": "x"}, nil); r.code != 403 || errCode(r) != "vencido" {
		t.Errorf("vencido: %d %s", r.code, r.raw)
	}
	if d := e.call("GET", "/api/v1/exercises/ej-vencido", alumno, false, nil, ""); d.body["closed"] != true {
		t.Errorf("closed: %s", d.raw)
	}
	if r := e.intento(profe, "ej-vencido", map[string]any{"q1": "x"}, nil); r.code != 201 {
		t.Errorf("el personal puede probar un vencido: %d %s", r.code, r.raw)
	}
	// attempts: 0 = sin límite → attempts_left null.
	r := e.intento(alumno, "ej-libre", map[string]any{"q1": "x"}, nil)
	if r.code != 201 || r.body["attempts_left"] != nil {
		t.Errorf("sin límite: %d %s", r.code, r.raw)
	}
}

func TestEjerciciosTopePorHora(t *testing.T) {
	e := envEjercicios(t, nil)
	alumno := e.register("ana@x.test")
	for i := 1; i <= topeIntentosPorHora; i++ {
		if r := e.intento(alumno, "ej-libre", map[string]any{"q1": "x"}, nil); r.code != 201 {
			t.Fatalf("intento %d: %d %s", i, r.code, r.raw)
		}
	}
	if r := e.intento(alumno, "ej-libre", map[string]any{"q1": "x"}, nil); r.code != 429 || errCode(r) != "tope" {
		t.Errorf("el intento 21 debe toparse: %d %s", r.code, r.raw)
	}
}

func TestEjerciciosFotoYOCR(t *testing.T) {
	e := envEjercicios(t, ocrFijo{"Kallpa Ventas · Pedido registrado #KI-261205-4821"})
	alumno := e.register("ana@x.test")
	otro := e.register("beto@x.test")
	profe := e.login("profe@x.test", "profe1234")

	// La foto es obligatoria.
	if r := e.intento(alumno, "ej-practica", map[string]any{"q1": "hogar20"}, nil); r.code != 400 || errCode(r) != "foto_requerida" {
		t.Errorf("sin foto: %d %s", r.code, r.raw)
	}
	// Un PNG: se acepta, se recodifica y el OCR da el total.
	r := e.intento(alumno, "ej-practica", map[string]any{"q1": "hogar20"}, imagenPNG(120, 80))
	if r.code != 201 || r.body["score"].(float64) != 20 || r.body["status"] != "calificado" || r.body["has_photo"] != true {
		t.Fatalf("intento con foto: %d %s", r.code, r.raw)
	}
	id := r.body["id"].(string)

	// Se guardó en LMS_DATA_DIR/exercises/<user>/<intento>.jpg con permisos 0600 y es un JPEG.
	ana, _ := e.db.UserByEmail(context.Background(), "ana@x.test")
	ruta := filepath.Join(e.s.DataDir, "exercises", ana.ID, id+".jpg")
	st, err := os.Stat(ruta)
	if err != nil {
		t.Fatal(err)
	}
	if st.Mode().Perm() != 0o600 {
		t.Errorf("permisos de la foto: %v", st.Mode().Perm())
	}
	guardada, _ := os.ReadFile(ruta)
	if http.DetectContentType(guardada) != "image/jpeg" {
		t.Errorf("la foto guardada no es JPEG: %s", http.DetectContentType(guardada))
	}

	// La ven su autor y el personal; otro alumno, no.
	if g := e.call("GET", "/api/v1/attempts/"+id+"/photo", alumno, false, nil, ""); g.code != 200 || g.hdr.Get("Content-Type") != "image/jpeg" || !bytes.Equal(g.raw, guardada) {
		t.Errorf("foto del autor: %d %s", g.code, g.hdr.Get("Content-Type"))
	}
	if g := e.call("GET", "/api/v1/attempts/"+id+"/photo", profe, false, nil, ""); g.code != 200 {
		t.Errorf("foto para el personal: %d", g.code)
	}
	if g := e.call("GET", "/api/v1/attempts/"+id+"/photo", otro, false, nil, ""); g.code != 404 {
		t.Errorf("foto de otro alumno: %d", g.code)
	}
	if g := e.call("GET", "/api/v1/attempts/"+id+"/photo", "", false, nil, ""); g.code != 401 {
		t.Errorf("foto sin sesión: %d", g.code)
	}

	// El EXIF se elimina al recodificar.
	con := jpegConEXIF(t)
	if !bytes.Contains(con, []byte("UBICACION-GPS")) {
		t.Fatal("el JPEG de prueba debía traer EXIF")
	}
	r = e.intento(alumno, "ej-practica", map[string]any{"q1": "hogar20"}, con)
	if r.code != 201 {
		t.Fatalf("jpeg con EXIF: %d %s", r.code, r.raw)
	}
	limpia, _ := os.ReadFile(filepath.Join(e.s.DataDir, "exercises", ana.ID, r.body["id"].(string)+".jpg"))
	if bytes.Contains(limpia, []byte("UBICACION-GPS")) || bytes.Contains(limpia, []byte("Exif")) {
		t.Error("la foto guardada conserva el EXIF")
	}
}

func TestEjerciciosFotoInvalida(t *testing.T) {
	e := envEjercicios(t, ocrFijo{"#KI- Kallpa"})
	alumno := e.register("ana@x.test")
	casos := map[string]struct {
		datos []byte
		code  int
	}{
		"texto con nombre .jpg": {[]byte("<html><script>alert(1)</script></html>"), 415},
		"gif":                   {[]byte("GIF89a\x01\x00\x01\x00\x80\x00\x00\xff\xff\xff,\x00\x00\x00\x00\x01\x00\x01\x00\x00\x02\x02D\x01\x00;"), 415},
		"jpeg truncado":         {append([]byte{0xFF, 0xD8, 0xFF, 0xE0}, bytes.Repeat([]byte{1}, 50)...), 400},
		"vacía":                 {[]byte{}, 400},
		"más de 5 MB":           {append([]byte{0xFF, 0xD8, 0xFF}, make([]byte, 6<<20)...), 413},
	}
	for nombre, c := range casos {
		body, ct := multipartBody(t, map[string]any{"q1": "hogar20"}, c.datos, "x.jpg")
		if len(c.datos) == 0 { // multipartBody omite una foto nil, no una vacía
			body, ct = multipartBody(t, map[string]any{"q1": "hogar20"}, []byte{}, "x.jpg")
		}
		req, _ := http.NewRequest("POST", e.srv.URL+"/api/v1/exercises/ej-practica/attempts", body)
		req.Header.Set("Content-Type", ct)
		req.Header.Set("Authorization", "Bearer "+alumno)
		if r := e.hacer(req); r.code != c.code {
			t.Errorf("%s: %d (quería %d) %s", nombre, r.code, c.code, r.raw)
		}
	}
	// Nada de eso quedó guardado.
	if d := e.call("GET", "/api/v1/exercises/ej-practica", alumno, false, nil, ""); d.body["attempts_used"].(float64) != 0 {
		t.Errorf("las fotos rechazadas no deben crear intentos: %s", d.raw)
	}
	if _, err := os.Stat(filepath.Join(e.s.DataDir, "exercises")); err == nil {
		entradas, _ := os.ReadDir(filepath.Join(e.s.DataDir, "exercises"))
		for _, en := range entradas {
			if en.Name() != ".ocr" {
				t.Errorf("quedó algo guardado: %s", en.Name())
			}
		}
	}
	// Bomba de descompresión: PNG diminuto en bytes y enorme en píxeles.
	var b bytes.Buffer
	_ = png.Encode(&b, image.NewGray(image.Rect(0, 0, 9000, 9000)))
	if b.Len() < maxFotoBytes {
		body, ct := multipartBody(t, map[string]any{"q1": "hogar20"}, b.Bytes(), "bomba.png")
		req, _ := http.NewRequest("POST", e.srv.URL+"/api/v1/exercises/ej-practica/attempts", body)
		req.Header.Set("Content-Type", ct)
		req.Header.Set("Authorization", "Bearer "+alumno)
		if r := e.hacer(req); r.code != 400 {
			t.Errorf("imagen de 81 megapíxeles: %d %s", r.code, r.raw)
		}
	}
}

func TestEjerciciosSinOCRPendienteYRevision(t *testing.T) {
	e := envEjercicios(t, nil) // sin tesseract
	alumno := e.register("ana@x.test")
	profe := e.login("profe@x.test", "profe1234")
	r := e.intento(alumno, "ej-practica", map[string]any{"q1": "hogar20"}, imagenPNG(60, 40))
	if r.code != 201 || r.body["status"] != "pendiente_revision" || r.body["score"].(float64) != 15 {
		t.Fatalf("sin OCR: %d %s", r.code, r.raw)
	}
	id := r.body["id"].(string)
	notas := e.call("GET", "/api/v1/grades", alumno, false, nil, "")
	var st any
	for _, n := range notas.list {
		if n["assignment_id"] == "ej-practica" {
			st = n["status"]
		}
	}
	if st != "pendiente_revision" {
		t.Errorf("la nota pendiente debe salir como pendiente_revision: %v", st)
	}
	// Puntaje fuera de rango y sin puntaje.
	for _, body := range []map[string]any{{"score": 21}, {"score": -1}, {"feedback_md": "x"}} {
		if rr := e.call("POST", "/api/v1/attempts/"+id+"/review", profe, false, body, ""); rr.code != 400 {
			t.Errorf("review %v: %d", body, rr.code)
		}
	}
	rr := e.call("POST", "/api/v1/attempts/"+id+"/review", profe, false, map[string]any{"score": 18.5, "feedback_md": "La captura se ve bien."}, "")
	if rr.code != 200 || rr.body["score"].(float64) != 18.5 || rr.body["status"] != "calificado" || rr.body["reviewed_at"] == nil {
		t.Fatalf("review: %d %s", rr.code, rr.raw)
	}
	notas = e.call("GET", "/api/v1/grades", alumno, false, nil, "")
	for _, n := range notas.list {
		if n["assignment_id"] == "ej-practica" && (n["status"] != "graded" || n["score"].(float64) != 18.5 || n["feedback_md"] != "La captura se ve bien.") {
			t.Errorf("nota tras la revisión: %v", n)
		}
	}
	if rr := e.call("POST", "/api/v1/attempts/nada/review", profe, false, map[string]any{"score": 1}, ""); rr.code != 404 {
		t.Errorf("review de un intento inexistente: %d", rr.code)
	}
}

// Con cookie, un formulario multipart solo vale si viene de esta misma página (defensa CSRF).
func TestEjerciciosMultipartConCookieExigeOrigen(t *testing.T) {
	e := envEjercicios(t, nil)
	e.register("ana@x.test")
	tok := e.login("ana@x.test", "alumno1234")
	ans := map[string]any{"q1": "x"}
	casos := []struct {
		nombre string
		cab    map[string]string
		code   int
	}{
		{"sin Origin ni Sec-Fetch-Site", map[string]string{}, 403},
		{"Origin ajeno", map[string]string{"Origin": "https://malo.example"}, 403},
		{"Sec-Fetch-Site cross-site", map[string]string{"Sec-Fetch-Site": "cross-site"}, 403},
		{"Origin propio", map[string]string{"Origin": e.srv.URL}, 201},
		{"Sec-Fetch-Site same-origin", map[string]string{"Sec-Fetch-Site": "same-origin"}, 201},
	}
	for _, c := range casos {
		cab := map[string]string{"cookie": tok}
		for k, v := range c.cab {
			cab[k] = v
		}
		if r := e.intentoCon("", "ej-libre", ans, nil, cab); r.code != c.code {
			t.Errorf("%s: %d (quería %d) %s", c.nombre, r.code, c.code, r.raw)
		}
	}
	// Con cookie y JSON sigue valiendo como en el resto de la API.
	r := e.call("POST", "/api/v1/exercises/ej-libre/attempts", tok, true, map[string]any{"answers": ans}, "")
	if r.code != 201 {
		t.Errorf("JSON con cookie: %d %s", r.code, r.raw)
	}
	// Con cookie, un tipo que no es JSON ni multipart (texto/plano, el truco clásico de CSRF) se rechaza.
	req, _ := http.NewRequest("POST", e.srv.URL+"/api/v1/exercises/ej-libre/attempts", strings.NewReader(`{"answers":{}}`))
	req.Header.Set("Content-Type", "text/plain")
	req.AddCookie(&http.Cookie{Name: cookieName, Value: tok})
	if r := e.hacer(req); r.code != 403 {
		t.Errorf("text/plain con cookie: %d", r.code)
	}
}

func TestEjerciciosRutaDelFront(t *testing.T) {
	if got := shellFor("/exercises/ej-quiz", true); got != "exercises/_/index.html" {
		t.Errorf("shellFor(/exercises/x/) = %q: sin esto F5 en un ejercicio da 404", got)
	}
}

func TestEjerciciosOrientacionEXIF(t *testing.T) {
	// Un TIFF mínimo little-endian con Orientation=6 (girar 90° a la derecha).
	tiff := []byte("II*\x00\x08\x00\x00\x00\x01\x00\x12\x01\x03\x00\x01\x00\x00\x00\x06\x00\x00\x00")
	exif := append([]byte("Exif\x00\x00"), tiff...)
	var b bytes.Buffer
	_ = jpeg.Encode(&b, image.NewRGBA(image.Rect(0, 0, 40, 20)), nil)
	d := b.Bytes()
	seg := append([]byte{0xFF, 0xE1, byte((len(exif) + 2) >> 8), byte(len(exif) + 2)}, exif...)
	con := append(append(append([]byte{}, d[:2]...), seg...), d[2:]...)
	if o := orientacionEXIF(con); o != 6 {
		t.Fatalf("orientación leída: %d", o)
	}
	out, fe := procesarFoto(con)
	if fe != nil {
		t.Fatal(fe)
	}
	img, _, err := image.Decode(bytes.NewReader(out))
	if err != nil {
		t.Fatal(err)
	}
	if img.Bounds().Dx() != 20 || img.Bounds().Dy() != 40 {
		t.Errorf("tras la orientación 6 una imagen de 40×20 debe quedar de 20×40: %v", img.Bounds())
	}
}
