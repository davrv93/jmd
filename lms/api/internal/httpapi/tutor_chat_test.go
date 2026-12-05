package httpapi

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/davrv93/jmd/lms/api/internal/tutor"
)

// modeloMimeFalso responde según el prompt de sistema: redacción con citas, respuesta general, código
// (roto la primera vez si se pide React, para probar la corrección) y pistas (una mala, que la guarda
// debe tapar, y luego una buena).
func modeloMimeFalso(t *testing.T) (*httptest.Server, *atomic.Int32) {
	t.Helper()
	var llamadas atomic.Int32
	var reactPedidos, pistas atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		llamadas.Add(1)
		var req struct {
			Messages []struct{ Role, Content string } `json:"messages"`
		}
		_ = json.NewDecoder(r.Body).Decode(&req)
		sis, usr := req.Messages[0].Content, req.Messages[1].Content
		var out string
		switch {
		case strings.Contains(sis, "CALIFICADO"):
			if pistas.Add(1) == 1 {
				out = "La respuesta es HOGAR20, escríbela tal cual."
			} else {
				out = "Fíjate en la categoría del cupón y en el porcentaje. ¿Qué cupón menciona la demo para hogar?"
			}
		case strings.Contains(sis, "tutora de programación"):
			if strings.Contains(usr, "React") || strings.Contains(usr, "falló al probarlo") {
				if strings.Contains(usr, "falló al probarlo") {
					out = "```tsx\nexport function Lista({ items }: { items: string[] }) {\n  return <ul>{items.map((i) => <li key={i}>{i}</li>)}</ul>;\n}\n```"
				} else {
					reactPedidos.Add(1)
					out = "Un componente que muestra una lista.\n\n```tsx\nexport function Lista({ items }: { items: string[] }) {\n  return <ul>{items.map((i) => <li key={i}>{i}</li>}</ul>;\n}\n```\n\nCómo probarlo: impórtalo en tu app."
				}
			} else {
				out = "Una función que suma dos números.\n\n```js\nfunction sumar(a, b) {\n  return a + b;\n}\nconsole.log(sumar(2, 3));\n```\n\nCómo probarlo: node suma.js"
			}
		case strings.Contains(sis, "NO está en el material"):
			if strings.Contains(usr, "ceviche") {
				out = "NO_ES_TEMA"
			} else {
				out = "Un closure es una función que recuerda las variables del lugar donde se creó."
			}
		default: // redacción con citas
			out = "Está explicado en la lección [1]."
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"choices": []any{map[string]any{"message": map[string]any{"content": out}}}})
	}))
	t.Cleanup(srv.Close)
	return srv, &llamadas
}

func (e *env) chat(token, msg, ejercicio string) resp {
	e.t.Helper()
	return e.call("POST", "/api/v1/tutor/curso/chat", token, false, map[string]any{"mensaje": msg, "ejercicio": ejercicio}, "")
}

func TestMimeChatSinIA(t *testing.T) {
	e := envEjercicios(t, nil)
	e.s.Tutor = &tutor.Servicio{CursosDir: filepath.Join(e.s.Content.Dir(), "courses"), Familias: map[string]bool{"*": true}}
	alumno := e.register("ana@x.test")

	r := e.chat(alumno, "hola", "")
	if r.code != 200 || r.body["intencion"] != "saludo" || !strings.Contains(r.body["texto"].(string), "Mime") {
		t.Fatalf("saludo: %d %s", r.code, r.raw)
	}
	// Guía: el quiz publicado y sin intento aparece como pendiente, con su enlace.
	r = e.chat(alumno, "¿qué hago ahora?", "")
	if r.body["intencion"] != "guia" || !strings.Contains(r.body["texto"].(string), "Quiz de la demo") ||
		strings.Contains(r.body["texto"].(string), "Vencido") || !strings.Contains(r.body["texto"].(string), "Tarea 1") {
		t.Fatalf("guía: %s", r.raw)
	}
	if !strings.Contains(string(r.raw), "/exercises/ej-quiz/") {
		t.Fatalf("guía sin enlace al ejercicio: %s", r.raw)
	}
	// Pregunta del curso y seguimiento reformulado.
	r = e.chat(alumno, "¿qué contenido markdown tiene la tabla?", "")
	if r.body["intencion"] != "curso" || len(r.body["fuentes"].([]any)) == 0 {
		t.Fatalf("curso: %s", r.raw)
	}
	r = e.chat(alumno, "¿y eso?", "")
	if c, _ := r.body["consulta"].(string); !strings.Contains(c, "markdown") {
		t.Fatalf("seguimiento sin reformular: %s", r.raw)
	}
	// Código sin IA: lo dice, sin inventar.
	r = e.chat(alumno, "escribe en PHP una función que sume", "")
	if r.body["intencion"] != "codigo" || !strings.Contains(r.body["texto"].(string), "necesito la IA") || r.body["codigo"] != nil {
		t.Fatalf("código sin IA: %s", r.raw)
	}
	// Historial y olvido.
	r = e.call("GET", "/api/v1/tutor/curso/chat", alumno, false, nil, "")
	if n := len(r.body["turnos"].([]any)); n != 10 {
		t.Fatalf("historial: %d turnos %s", n, r.raw)
	}
	if r = e.call("DELETE", "/api/v1/tutor/curso/chat", alumno, false, nil, ""); r.code != 200 {
		t.Fatalf("olvidar: %d", r.code)
	}
	if r = e.call("GET", "/api/v1/tutor/curso/chat", alumno, false, nil, ""); len(r.body["turnos"].([]any)) != 0 {
		t.Fatalf("debía quedar vacío: %s", r.raw)
	}
	// Contexto de la pantalla.
	r = e.call("GET", "/api/v1/tutor-contexto?ruta=/lessons/l1/", alumno, false, nil, "")
	if r.body["curso"] != "curso" || r.body["leccion"] != "l1" || r.body["codigo"] != false {
		t.Fatalf("contexto lección: %s", r.raw)
	}
	r = e.call("GET", "/api/v1/tutor-contexto?ruta=/exercises/ej-quiz/", alumno, false, nil, "")
	if r.body["ejercicio"] != "ej-quiz" {
		t.Fatalf("contexto ejercicio: %s", r.raw)
	}
	r = e.call("GET", "/api/v1/tutor-contexto?ruta=/", alumno, false, nil, "")
	if r.body["disponible"] != true || r.body["curso"] != "curso" {
		t.Fatalf("contexto inicio: %s", r.raw)
	}
}

func TestMimeChatConIA(t *testing.T) {
	ds, llamadas := modeloMimeFalso(t)
	t.Setenv("CLAUDE_WEB_UPSTREAM", ds.URL+"/v1/chat/completions")
	e := envEjercicios(t, nil)
	e.s.Tutor = &tutor.Servicio{CursosDir: filepath.Join(e.s.Content.Dir(), "courses"), Familias: map[string]bool{"curso": true}}
	e.s.IA = iaConfig(ds.URL+"/anthropic", map[string]string{"c1": "sk-clase-de-prueba"})
	e.s.TutorRedactar = true
	alumno := e.register("beto@x.test")

	// Código: se genera, se separa del texto y se comprueba (sin runner: esbuild revisa la sintaxis).
	r := e.chat(alumno, "escribe en JavaScript una función que sume dos números", "")
	cods, _ := r.body["codigo"].([]any)
	if r.code != 200 || len(cods) != 1 {
		t.Fatalf("código: %d %s", r.code, r.raw)
	}
	c0 := cods[0].(map[string]any)
	v := c0["verificacion"].(map[string]any)
	if c0["lenguaje"] != "javascript" || v["estado"] != "ok" || strings.Contains(r.body["texto"].(string), "```") {
		t.Fatalf("bloque JS: %v / texto %q", c0, r.body["texto"])
	}
	// React roto la primera vez: Mime lo corrige con el error y lo vuelve a comprobar.
	r = e.chat(alumno, "hazme un componente de React con una lista", "")
	c0 = r.body["codigo"].([]any)[0].(map[string]any)
	if c0["corregido"] != true || c0["verificacion"].(map[string]any)["estado"] != "ok" {
		t.Fatalf("corrección: %s", r.raw)
	}
	// «Ahora en …» sigue el lenguaje de la conversación.
	turnos := mimeMemoria.Turnos(mimeClave(&Principal{ID: idDe(e, "beto@x.test")}, "curso"))
	if len(turnos) < 2 || turnos[len(turnos)-2].Lenguaje != "react" {
		t.Fatalf("lenguaje en memoria: %+v", turnos)
	}

	// Pista: la primera respuesta del modelo revela «HOGAR20» y se descarta; la segunda pasa.
	r = e.chat(alumno, "¿cuál es la respuesta de la pregunta 2?", "ej-quiz")
	if r.body["intencion"] != "pista" || strings.Contains(r.body["texto"].(string), "HOGAR20") ||
		!strings.Contains(r.body["texto"].(string), "la resuelves tú") {
		t.Fatalf("pista que revela: %s", r.raw)
	}
	r = e.chat(alumno, "dame la solución", "ej-quiz")
	if !strings.Contains(r.body["texto"].(string), "categoría del cupón") || !strings.Contains(string(r.raw), "/lessons/l1/") {
		t.Fatalf("pista buena: %s", r.raw)
	}

	// Fuera del curso: técnica → respuesta general marcada; no técnica → «no está».
	r = e.chat(alumno, "¿qué es un closure en JavaScript?", "")
	if r.body["general"] != true || !strings.Contains(r.body["texto"].(string), "closure") {
		t.Fatalf("general: %s", r.raw)
	}
	r = e.chat(alumno, "dame una receta de ceviche", "")
	if r.body["general"] == true || r.body["texto"] != tutor.MensajeNoEsta {
		t.Fatalf("no técnica: %s", r.raw)
	}

	// Opiniones: se guardan anonimizadas; solo el personal las lee.
	e.chat(alumno, "mi correo es beto@x.test y mi cel 987 654 321, ¿qué es un closure en JavaScript?", "")
	ts := mimeMemoria.Turnos(mimeClave(&Principal{ID: idDe(e, "beto@x.test")}, "curso"))
	id := ts[len(ts)-1].ID
	if r = e.call("POST", "/api/v1/tutor/curso/opinion", alumno, false, map[string]any{"id": id, "util": true}, ""); r.code != 200 {
		t.Fatalf("opinión: %d %s", r.code, r.raw)
	}
	datos, _ := os.ReadFile(filepath.Join(e.s.DataDir, "tutor", "opiniones.jsonl"))
	if !strings.Contains(string(datos), "[correo]") || strings.Contains(string(datos), "beto@x.test") || strings.Contains(string(datos), "987 654 321") {
		t.Fatalf("opinión sin anonimizar: %s", datos)
	}
	if r = e.call("GET", "/api/v1/tutor-opiniones", alumno, false, nil, ""); r.code != 403 {
		t.Fatalf("alumno no debe leer opiniones: %d", r.code)
	}
	profe := e.login("profe@x.test", "profe1234")
	if r = e.call("GET", "/api/v1/tutor-opiniones", profe, false, nil, ""); r.code != 200 || len(r.list) != 1 {
		t.Fatalf("personal: %d %s", r.code, r.raw)
	}
	if llamadas.Load() == 0 {
		t.Fatal("no llamó al modelo")
	}
}

func TestPistaRevelaRespuesta(t *testing.T) {
	e := envEjercicios(t, nil)
	ej := e.s.Content.Get().Exercise("ej-quiz")
	for pista, revela := range map[string]bool{
		"Escribe HOGAR20 y listo.":                          true,
		"Es la opción B, el vendedor simulado.":             true,
		"Marca «El vendedor simulado».":                     true,
		"```\nHOGAR20\n```":                                 true,
		"Piensa en qué ve el cliente al tocar el botón.":    false,
		"Repasa la parte del cupón en la clase 1. ¿Lo ves?": false,
	} {
		if got := pistaRevelaRespuesta(ej, pista); got != revela {
			t.Errorf("pistaRevelaRespuesta(%q) = %v", pista, got)
		}
	}
}

func idDe(e *env, email string) string {
	e.t.Helper()
	u, err := e.db.UserByEmail(e.t.Context(), email)
	if err != nil {
		e.t.Fatal(err)
	}
	return u.ID
}
