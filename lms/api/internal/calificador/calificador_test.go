package calificador

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"image"
	"image/color"
	"image/jpeg"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/davrv93/jmd/lms/api/internal/content"
)

const ejercicioMD = `---
id: tvi-e01
title: "Pedido de punta a punta"
lesson: l1
points: 20
attempts: 3
evidence:
  photo: required
  prompt: "Captura del vendedor con tu pedido"
  points: 10
  ocr:
    must: ["#KI-"]
    any: ["Kallpi", "Kallpa"]
    forbid: ["error fatal"]
questions:
  - id: q1
    type: single
    prompt: "¿Qué pasa al tocar «Pedir por WhatsApp»?"
    options: ["Se abre WhatsApp real", "Se abre el vendedor simulado", "Se emite una factura"]
    answer: [1]
    points: 2
    explain: "En la demo se abre el simulador del vendedor."
  - id: q2
    type: short
    prompt: "¿Qué cupón da 20 % en hogar?"
    answer: ["HOGAR20"]
    points: 2
  - id: q3
    type: multiple
    prompt: "¿Qué cupones existen?"
    options: ["KALLPA10", "HOGAR20", "VERANO99", "BIENVENIDA15"]
    answer: [0, 1, 3]
    points: 3
  - id: q4
    type: open
    prompt: "Explica por qué la boleta de la demo no tiene valor tributario."
    points: 3
    grading:
      reference:
        - "Porque no se firma con certificado digital ni se envía a SUNAT o a un OSE; es una maqueta de demostración."
      rules:
        - {any: ["SUNAT", "OSE"], points: 2, msg: "Menciona a SUNAT o al OSE."}
        - {any: ["certificado", "firma"], points: 1, msg: "Menciona la firma con certificado digital."}
        - {min_words: 12, points: 1, msg: "Explica con al menos 12 palabras."}
        - {forbid: ["no sé"], points: 0, msg: "Respuesta vacía."}
      weights: {rules: 0.5, template: 0, embedding: 0.5}
---
Enunciado.
`

// cargar escribe el ejercicio en un curso mínimo y lo carga con el cargador real (así se prueba también la validación).
func cargar(t *testing.T, md string) *content.Exercise {
	t.Helper()
	dir := t.TempDir()
	c := filepath.Join(dir, "courses", "curso")
	for _, d := range []string{"lessons", "exercises"} {
		if err := os.MkdirAll(filepath.Join(c, d), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	w := func(rel, s string) {
		if err := os.WriteFile(filepath.Join(c, rel), []byte(s), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	w("course.yaml", "id: curso\ntitle: Curso\nmodules:\n  - {id: m1, title: M, lessons: [l1]}\n")
	w("lessons/01.md", "---\nid: l1\ntitle: Uno\npublished: true\n---\nhola\n")
	w("exercises/e.md", md)
	cat, err := content.Load(dir)
	if err != nil {
		t.Fatalf("cargar: %v", err)
	}
	e := cat.Exercises("curso")
	if len(e) != 1 {
		t.Fatalf("ejercicios: %d", len(e))
	}
	return e[0]
}

func jpg(t *testing.T) []byte {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, 64, 64))
	for i := range img.Pix {
		img.Pix[i] = 200
	}
	img.Set(3, 3, color.Black)
	var b bytes.Buffer
	if err := jpeg.Encode(&b, img, nil); err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}

type ocrFalso struct {
	texto string
	err   error
}

func (o ocrFalso) Leer(context.Context, []byte) (string, error) { return o.texto, o.err }

func resp(t *testing.T, kv map[string]any) map[string]json.RawMessage {
	t.Helper()
	out := map[string]json.RawMessage{}
	for k, v := range kv {
		b, _ := json.Marshal(v)
		out[k] = b
	}
	return out
}

func porID(r *Resultado, id string) Criterio {
	for _, c := range r.Detail {
		if c.ID == id {
			return c
		}
	}
	return Criterio{ID: "?"}
}

func TestNormalizar(t *testing.T) {
	for in, want := range map[string]string{
		"  HOGÁR   20 ": "hogar 20",
		"Sesión ÑANDÚ":  "sesion nandu",
		"a b\tc":        "a b c",
	} {
		if got := Normalizar(in); got != want {
			t.Errorf("Normalizar(%q) = %q, quiero %q", in, got, want)
		}
	}
}

func TestContieneInicioDePalabra(t *testing.T) {
	if !contiene("firmas con certificados digitales", "certificado") {
		t.Error("«certificado» debe encontrar «certificados»")
	}
	if contiene("una rosa roja", "ose") {
		t.Error("«ose» no debe encontrarse dentro de «rosa»")
	}
	if !contiene("pedido #ki-261205-4821 listo", "#ki-") {
		t.Error("un término con símbolo no exige límite a la izquierda")
	}
}

func TestCerradas(t *testing.T) {
	ex := cargar(t, ejercicioMD)
	q1, q2, q3 := &ex.Questions[0], &ex.Questions[1], &ex.Questions[2]

	if c := CalificarUnica(q1, json.RawMessage(`[1]`)); c.Points != q1.Points || !c.OK {
		t.Errorf("single correcta: %+v", c)
	}
	if c := CalificarUnica(q1, json.RawMessage(`1`)); c.Points != q1.Points {
		t.Errorf("single como número suelto: %+v", c)
	}
	if c := CalificarUnica(q1, json.RawMessage(`[0]`)); c.Points != 0 || c.OK {
		t.Errorf("single incorrecta: %+v", c)
	}
	for _, f := range CalificarUnica(q1, json.RawMessage(`[0]`)).Feedback {
		if f == "Se abre el vendedor simulado" {
			t.Error("el feedback no debe revelar la opción correcta")
		}
	}

	for _, s := range []string{"HOGAR20", " hogar 20 ", "Hogar20.", "hógar20"} {
		if c := CalificarCorta(q2, json.RawMessage(`"`+s+`"`)); c.Points != q2.Points {
			t.Errorf("short %q debería valer: %+v", s, c)
		}
	}
	if c := CalificarCorta(q2, json.RawMessage(`"KALLPA10"`)); c.Points != 0 {
		t.Errorf("short incorrecta: %+v", c)
	}

	// multiple: proporcional y cada incorrecta resta.
	casos := []struct {
		marca string
		want  float64
	}{
		{`[0,1,3]`, 3},
		{`[0,1]`, 2},   // 2 de 3
		{`[0,1,2]`, 1}, // 2 buenas − 1 mala = 1 de 3
		{`[2]`, 0},     // solo mala: no baja de 0
		{`[0,0,0]`, 1}, // repetidas no suman de más
		{`[]`, 0},
	}
	for _, c := range casos {
		if got := CalificarMultiple(q3, json.RawMessage(c.marca)); got.Points != c.want {
			t.Errorf("multiple %s = %v, quiero %v", c.marca, got.Points, c.want)
		}
	}
}

func TestValidarRespuesta(t *testing.T) {
	ex := cargar(t, ejercicioMD)
	if err := ValidarRespuesta(&ex.Questions[0], json.RawMessage(`[9]`)); err == nil {
		t.Error("una opción fuera de rango debe rechazarse")
	}
	if err := ValidarRespuesta(&ex.Questions[0], json.RawMessage(`[0,1]`)); err == nil {
		t.Error("single con dos opciones debe rechazarse")
	}
	if err := ValidarRespuesta(&ex.Questions[1], json.RawMessage(`{"a":1}`)); err == nil {
		t.Error("short con un objeto debe rechazarse")
	}
}

func TestReglas(t *testing.T) {
	rules := []content.Rule{
		{Any: []string{"SUNAT", "OSE"}, Points: 2, Msg: "m1"},
		{Must: []string{"certificado", "firma"}, Points: 1, Msg: "m2"},
		{Forbid: []string{"no sé"}, Points: 0, Msg: "vacía"},
	}
	r := Reglas(rules, "Se firma con certificado y se envía a la SUNAT")
	if r.Ganado != 3 || r.Total != 3 || r.Veto || len(r.Feedback) != 0 {
		t.Errorf("todas cumplidas: %+v", r)
	}
	r = Reglas(rules, "Es una maqueta, no sé más")
	if r.Ganado != 0 || !r.Veto || len(r.Feedback) != 3 {
		t.Errorf("ninguna cumplida y veto: %+v", r)
	}
	re := content.Rule{Points: 1}
	if got := Reglas([]content.Rule{{MinWords: 3, Points: 1, Msg: "corta"}}, "dos palabras"); got.Ganado != 0 || re.Points != 1 {
		t.Errorf("min_words: %+v", got)
	}
}

func TestPlantilla(t *testing.T) {
	etq := []string{"Problema:", "Solución:", "Prueba"}
	buena := "Problema: el stock no baja al vender\nSolución: descontar en la misma transacción\nPrueba: vender 2 y revisar"
	if r := Plantilla(etq, buena); r.Hay != 3 || len(r.Faltan) != 0 {
		t.Errorf("completa: %+v", r)
	}
	if r := Plantilla(etq, "Problema: algo malo. SOLUCION - arreglarlo"); r.Hay != 2 || len(r.Faltan) != 1 || r.Faltan[0] != "Prueba" {
		t.Errorf("sin prueba: %+v", r)
	}
	if r := Plantilla(etq, "Problema:\nSolución: sí\nPrueba: ok"); r.Hay != 2 || r.Faltan[0] != "Problema:" {
		t.Errorf("sección vacía no cuenta: %+v", r)
	}
	if r := Plantilla(etq, "texto libre sin estructura"); r.Hay != 0 || r.Fraccion() != 0 {
		t.Errorf("sin nada: %+v", r)
	}
}

func TestEscala(t *testing.T) {
	for _, c := range []struct{ in, want float64 }{{0.2, 0}, {0.55, 0}, {0.70, 0.5}, {0.85, 1}, {0.99, 1}} {
		if got := Escala(c.in, TramoEmbedding); got < c.want-1e-9 || got > c.want+1e-9 {
			t.Errorf("Escala(%v) = %v, quiero %v", c.in, got, c.want)
		}
	}
}

// Tres respuestas a la misma pregunta abierta: la nota debe ordenarlas bien, con el respaldo léxico (sin Embedder).
func TestAbiertaOrdenaBuenaRegularMala(t *testing.T) {
	ex := cargar(t, ejercicioMD)
	q := ex.Questions[3]
	m := &Motor{}
	buena := "Porque la boleta de la demo no está firmada con un certificado digital ni se envía a la SUNAT ni a un OSE: es solo una maqueta de demostración."
	regular := "La boleta es de demostración y no se manda a la SUNAT."
	mala := "Porque el sistema todavía no tiene los colores del logo bien puestos y se ve feo en el celular del cliente."
	vacia := "no sé qué decir"

	nb := m.CalificarAbierta(context.Background(), &q, resp(t, map[string]any{"q4": buena})["q4"])
	nr := m.CalificarAbierta(context.Background(), &q, resp(t, map[string]any{"q4": regular})["q4"])
	nm := m.CalificarAbierta(context.Background(), &q, resp(t, map[string]any{"q4": mala})["q4"])
	nv := m.CalificarAbierta(context.Background(), &q, resp(t, map[string]any{"q4": vacia})["q4"])
	t.Logf("buena=%v regular=%v mala=%v vacía=%v", nb.Points, nr.Points, nm.Points, nv.Points)
	if !(nb.Points > nr.Points && nr.Points > nm.Points && nm.Points >= nv.Points) {
		t.Fatalf("orden incorrecto: buena=%v regular=%v mala=%v vacía=%v", nb.Points, nr.Points, nm.Points, nv.Points)
	}
	if nb.Points < 0.8*q.Points {
		t.Errorf("la buena debería sacar al menos 80%%: %v de %v", nb.Points, q.Points)
	}
	if nm.Points > 0.2*q.Points {
		t.Errorf("la mala no debería pasar del 20%%: %v", nm.Points)
	}
	if nv.Points != 0 {
		t.Errorf("el veto («no sé») debe dejar 0: %v", nv.Points)
	}
	if nb.Fuente != FuenteLexico {
		t.Errorf("sin Embedder la fuente es léxica: %q", nb.Fuente)
	}
}

type embFalso struct {
	vs  map[string][]float64
	err error
}

func (e embFalso) Modelo() string { return "falso" }
func (e embFalso) Embed(_ context.Context, ts []string) ([][]float64, error) {
	if e.err != nil {
		return nil, e.err
	}
	out := make([][]float64, len(ts))
	for i, t := range ts {
		v, ok := e.vs[t]
		if !ok {
			v = []float64{0, 1}
		}
		out[i] = v
	}
	return out, nil
}

func TestAbiertaConEmbeddingYRespaldo(t *testing.T) {
	ex := cargar(t, ejercicioMD)
	q := ex.Questions[3]
	ref := q.Grading.Reference[0]
	raw := json.RawMessage(`"Se firma con certificado y va a la SUNAT, pero es una maqueta de demostración sin valor."`)

	// Embedding casi idéntico (coseno 1): sube al tope en ese motor.
	e := embFalso{vs: map[string][]float64{ref: {1, 0}, "Se firma con certificado y va a la SUNAT, pero es una maqueta de demostración sin valor.": {1, 0}}}
	c := (&Motor{Embedder: e}).CalificarAbierta(context.Background(), &q, raw)
	if c.Fuente != FuenteEmbedding || c.Motores["embedding"] != 1 {
		t.Errorf("con embedding: %+v", c)
	}
	// Vector ortogonal: el motor de embedding da 0 y solo quedan las reglas (50 %).
	c0 := (&Motor{Embedder: embFalso{vs: map[string][]float64{ref: {1, 0}}}}).CalificarAbierta(context.Background(), &q, raw)
	if c0.Motores["embedding"] != 0 || c0.Points >= c.Points {
		t.Errorf("embedding ortogonal: %+v vs %+v", c0, c)
	}
	// El Embedder falla: respaldo léxico, sin error.
	cf := (&Motor{Embedder: embFalso{err: errors.New("sin red")}}).CalificarAbierta(context.Background(), &q, raw)
	if cf.Fuente != FuenteLexico || cf.Points <= 0 {
		t.Errorf("respaldo: %+v", cf)
	}
}

func TestRepartoDePesos(t *testing.T) {
	// Sin reference: el peso del embedding se reparte; solo cuentan reglas y plantilla (pesos 1 y 1).
	ex := cargar(t, `---
id: e2
title: T
questions:
  - id: a
    type: open
    prompt: p
    points: 10
    grading:
      template: ["Problema:", "Solución:"]
      rules:
        - {any: ["stock"], points: 1, msg: "stock"}
      weights: {rules: 0.2, template: 0.2, embedding: 0.6}
---
x
`)
	q := ex.Questions[0]
	c := (&Motor{}).CalificarAbierta(context.Background(), &q, json.RawMessage(`"Problema: el stock no baja. Solución: descontar"`))
	if c.Points != 10 || c.Fuente != "" {
		t.Errorf("reglas y plantilla completas deben dar el total (embedding ausente repartido): %+v", c)
	}
	c = (&Motor{}).CalificarAbierta(context.Background(), &q, json.RawMessage(`"Problema: el stock no baja"`))
	if c.Points != 7.5 {
		t.Errorf("reglas 1 y plantilla 1/2 con pesos iguales = 75 %%: %v", c.Points)
	}
}

func TestAbiertaSinGradingQuedaPendiente(t *testing.T) {
	ex := cargar(t, `---
id: e3
title: T
questions:
  - {id: a, type: open, prompt: p, points: 4}
---
x
`)
	r := (&Motor{}).Calificar(context.Background(), ex, resp(t, map[string]any{"a": "algo"}), nil)
	if r.Status != EstadoPendiente || r.Score != 0 || r.Max != 4 {
		t.Errorf("%+v", r)
	}
}

func TestFotoOCR(t *testing.T) {
	ex := cargar(t, ejercicioMD)
	buenas := resp(t, map[string]any{"q1": 1, "q2": "hogar20", "q3": []int{0, 1, 3},
		"q4": "Porque la boleta de la demo no está firmada con un certificado digital ni se envía a la SUNAT ni a un OSE: es solo una maqueta de demostración."})
	img := jpg(t)

	// El OCR lee todo (con confusiones típicas: «#Kl-» y guion largo).
	m := &Motor{OCR: ocrFalso{texto: "Kallpi · Pedido registrado #Kl—261205-4821 Total S/ 99"}}
	r := m.Calificar(context.Background(), ex, buenas, img)
	ph := porID(r, "photo")
	if ph.Points != ph.Max || ph.Max != 10 || r.Status != EstadoCalificado {
		t.Errorf("OCR completo: %+v status=%s", ph, r.Status)
	}
	if r.Max != 20 || r.Score < 17 {
		t.Errorf("total: %v de %v", r.Score, r.Max)
	}
	if r.OCRText == "" {
		t.Error("debe guardar el texto leído")
	}

	// El OCR no encuentra «#KI-»: la mitad de la imagen + parte de las reglas (any sí está).
	m = &Motor{OCR: ocrFalso{texto: "Kallpa Ventas  Pedido en curso"}}
	ph = porID(m.Calificar(context.Background(), ex, buenas, img), "photo")
	if !(ph.Points > 5 && ph.Points < 10) {
		t.Errorf("OCR parcial: %+v", ph)
	}
	if len(ph.Feedback) < 2 || ph.Feedback[1] != "No se lee «#KI-» en la captura." {
		t.Errorf("feedback: %v", ph.Feedback)
	}

	// Texto prohibido en la captura.
	m = &Motor{OCR: ocrFalso{texto: "#KI-1 Kallpa error fatal"}}
	ph = porID(m.Calificar(context.Background(), ex, buenas, img), "photo")
	if ph.Points >= ph.Max {
		t.Errorf("forbid debe restar: %+v", ph)
	}

	// Sin OCR: pendiente de revisión, con la mitad por la imagen válida.
	r = (&Motor{}).Calificar(context.Background(), ex, buenas, img)
	ph = porID(r, "photo")
	if r.Status != EstadoPendiente || !ph.Pendiente || ph.Points != 5 || r.Feedback != "" {
		t.Errorf("sin OCR: %+v status=%s", ph, r.Status)
	}
	// OCR que falla (tiempo agotado): igual.
	r = (&Motor{OCR: ocrFalso{err: context.DeadlineExceeded}}).Calificar(context.Background(), ex, buenas, img)
	if r.Status != EstadoPendiente {
		t.Errorf("OCR con error: %s", r.Status)
	}
	// Sin foto: 0 en la captura.
	ph = porID((&Motor{}).Calificar(context.Background(), ex, buenas, nil), "photo")
	if ph.Points != 0 || ph.Pendiente {
		t.Errorf("sin foto: %+v", ph)
	}
}

func TestReviewFail(t *testing.T) {
	ex := cargar(t, `---
id: e4
title: T
evidence:
  photo: required
  points: 10
  review: fail
  ocr: {must: ["Select model"]}
---
x
`)
	m := &Motor{OCR: ocrFalso{texto: "ruido ilegible"}}
	r := m.Calificar(context.Background(), ex, nil, jpg(t))
	if r.Status != EstadoPendiente || r.Score != 5 {
		t.Errorf("review: fail con OCR incompleto debe quedar pendiente: %+v", r)
	}
	r = (&Motor{OCR: ocrFalso{texto: "Select model: deepseek"}}).Calificar(context.Background(), ex, nil, jpg(t))
	if r.Status != EstadoCalificado || r.Score != 10 {
		t.Errorf("OCR completo: %+v", r)
	}
}

func TestEscalaDePuntos(t *testing.T) {
	// points: 10 con partes que suman 5: cada parte vale el doble.
	ex := cargar(t, `---
id: e5
title: T
points: 10
questions:
  - {id: a, type: short, prompt: p, answer: [x], points: 2}
  - {id: b, type: short, prompt: p, answer: [y], points: 3}
---
x
`)
	r := (&Motor{}).Calificar(context.Background(), ex, resp(t, map[string]any{"a": "x", "b": "y"}), nil)
	if r.Score != 10 || r.Max != 10 || r.Detail[0].Max != 4 || r.Detail[1].Max != 6 {
		t.Errorf("%+v", r)
	}
}

func TestElegirIdioma(t *testing.T) {
	if got := elegirIdioma("List of available languages (3):\neng\nosd\nspa\n"); got != "spa+eng" {
		t.Error(got)
	}
	if got := elegirIdioma("List of available languages (2):\neng\nosd\n"); got != "eng" {
		t.Error(got)
	}
	if got := elegirIdioma("osd"); got != "" {
		t.Error(got)
	}
}

func TestConCacheNoRepiteTextos(t *testing.T) {
	llamadas := 0
	e := contador{n: &llamadas}
	c := &ConCache{E: e}
	for i := 0; i < 3; i++ {
		if _, err := c.Embed(context.Background(), []string{"uno", "dos"}); err != nil {
			t.Fatal(err)
		}
	}
	if llamadas != 1 {
		t.Errorf("el caché debe evitar repetir la llamada: %d", llamadas)
	}
}

type contador struct{ n *int }

func (c contador) Modelo() string { return "c" }
func (c contador) Embed(_ context.Context, ts []string) ([][]float64, error) {
	*c.n++
	out := make([][]float64, len(ts))
	for i := range ts {
		out[i] = []float64{1, float64(i)}
	}
	return out, nil
}

func TestEscalaConResiduoDeRedondeo(t *testing.T) {
	// points: 10 con tres partes de 1 punto: 3,33 × 3 = 9,99. El residuo va a la última y el máximo es alcanzable.
	ex := cargar(t, `---
id: e7
title: T
points: 10
questions:
  - {id: a, type: short, prompt: p, answer: [x], points: 1}
  - {id: b, type: short, prompt: p, answer: [y], points: 1}
  - {id: c, type: short, prompt: p, answer: [z], points: 1}
---
x
`)
	r := (&Motor{}).Calificar(context.Background(), ex, resp(t, map[string]any{"a": "x", "b": "y", "c": "z"}), nil)
	var suma float64
	for _, d := range r.Detail {
		suma += d.Max
	}
	if r.Score != 10 || redondear(suma) != 10 {
		t.Errorf("score %v, suma de máximos %v: %+v", r.Score, suma, r.Detail)
	}
}

func TestReglasOCRIgnoraAlmohadilla(t *testing.T) {
	frac, fb := reglasOCR(&content.OCRRule{Must: []string{"#KI-"}, Any: []string{"BOLETA DE VENTA"}}, "Pedido KI-2612 ... boleta de venta (demostración)")
	if frac != 1 || len(fb) != 0 {
		t.Errorf("%v %v", frac, fb)
	}
	_, fb = reglasOCR(&content.OCRRule{Must: []string{"#KI-"}}, "nada que ver")
	if len(fb) != 1 || !strings.Contains(fb[0], "#KI-") {
		t.Errorf("el aviso debe mostrar el término como se ve en pantalla: %v", fb)
	}
}
