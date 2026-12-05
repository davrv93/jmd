package content

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func cursoConEjercicios(t *testing.T, ejercicios map[string]string) (string, error) {
	t.Helper()
	dir := t.TempDir()
	c := filepath.Join(dir, "courses", "curso")
	for _, d := range []string{"lessons", "exercises", "assignments"} {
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
	w("assignments/t1.md", "---\nid: t1\ntitle: Tarea\nmax_score: 5\n---\nx\n")
	for n, s := range ejercicios {
		w("exercises/"+n+".md", s)
	}
	_, err := Load(dir)
	return dir, err
}

const ejBueno = `---
id: e1
title: "Quiz"
lesson: l1
points: 10
attempts: 2
due_at: 2026-12-13T23:59:00-05:00
simulator: {name: Sim, url: "https://jmd-learn.online/claude-sim/"}
questions:
  - id: q1
    type: single
    prompt: "p"
    options: ["a", "b", "c"]
    answer: [1]
    points: 2
    explain: "porque sí"
  - id: q2
    type: multiple
    prompt: "p"
    options: ["a", "b", "c"]
    answer: [0, 2]
    points: 3
  - id: q3
    type: short
    prompt: "p"
    answer: ["HOGAR20", 20]
    points: 2
  - id: q4
    type: open
    prompt: "p"
    points: 3
    grading:
      reference: ["x"]
      template: ["Problema:"]
      rules:
        - {any: ["a"], points: 1, msg: "m"}
      weights: {rules: 0.5, template: 0, embedding: 0.5}
evidence:
  photo: required
  prompt: "foto"
  points: 5
  ocr: {must: ["#KI-"], any: ["a"]}
---
Enunciado **claro**.
`

func TestEjercicioValido(t *testing.T) {
	dir, err := cursoConEjercicios(t, map[string]string{"e1": ejBueno})
	if err != nil {
		t.Fatal(err)
	}
	cat, _ := Load(dir)
	e := cat.Exercise("e1")
	if e == nil || e.CourseID != "curso" || e.Kind != KindPractica || !e.Published || e.Attempts != 2 {
		t.Fatalf("ejercicio: %+v", e)
	}
	if got := len(cat.Exercises("curso")); got != 1 {
		t.Errorf("ejercicios del curso: %d", got)
	}
	if !strings.Contains(e.BodyHTML, "<strong>claro</strong>") {
		t.Errorf("enunciado sin renderizar: %q", e.BodyHTML)
	}
	if q := e.Questions[0]; len(q.AnswerIdx) != 1 || q.AnswerIdx[0] != 1 {
		t.Errorf("answer tipado: %+v", q.AnswerIdx)
	}
	if q := e.Questions[2]; len(q.AnswerText) != 2 || q.AnswerText[1] != "20" {
		t.Errorf("answer corto (un número sin comillas vale como texto): %+v", q.AnswerText)
	}
	if e.SumaPartes() != 15 || e.MaxPoints() != 10 {
		t.Errorf("puntos: suma %v, total %v", e.SumaPartes(), e.MaxPoints())
	}
	if !e.PideFoto() || e.Evidence.Review != "auto" {
		t.Errorf("evidencia: %+v", e.Evidence)
	}
	if e.Question("q4") == nil || e.Question("zz") != nil {
		t.Error("Question(id)")
	}
}

func TestEjercicioPuntosPorDefecto(t *testing.T) {
	dir, err := cursoConEjercicios(t, map[string]string{"e": `---
id: e9
title: T
questions:
  - {id: a, type: short, prompt: p, answer: [x], points: 2}
  - {id: b, type: short, prompt: p, answer: [x]}
evidence: {prompt: foto}
---
x
`})
	if err != nil {
		t.Fatal(err)
	}
	cat, _ := Load(dir)
	e := cat.Exercise("e9")
	// Sin points: 2 + 1 (pregunta sin puntos vale 1) + 10 (captura sin puntos vale 10).
	if e.MaxPoints() != 13 || e.Evidence.Photo != FotoRequerida {
		t.Errorf("%v %+v", e.MaxPoints(), e.Evidence)
	}
}

func TestEjercicioInvalido(t *testing.T) {
	cambia := func(de, a string) string { return strings.Replace(ejBueno, de, a, 1) }
	casos := map[string]struct{ md, quiere string }{
		"kind":                {cambia("lesson: l1", "lesson: l1\nkind: examen"), "kind"},
		"sesión":              {cambia("lesson: l1", "lesson: nada"), "no existe"},
		"answer fuera":        {cambia("answer: [1]", "answer: [7]"), "fuera de rango"},
		"single con dos":      {cambia("answer: [1]", "answer: [0, 1]"), "un solo índice"},
		"answer no entero":    {cambia("answer: [1]", `answer: ["b"]`), "índice entero"},
		"multiple todas":      {cambia("answer: [0, 2]", "answer: [0, 1, 2]"), "no discrimina"},
		"sin answer":          {cambia("answer: [1]", "answer: []"), "falta answer"},
		"pregunta repetida":   {cambia("id: q2", "id: q1"), "repetido"},
		"id reservado":        {cambia("id: q2", "id: photo"), "reservado"},
		"tipo":                {cambia("type: short", "type: larga"), "no válido"},
		"peso negativo":       {cambia("embedding: 0.5", "embedding: -1"), "negativos"},
		"puntos negativos":    {cambia("points: 3\n  - id: q3", "points: -3\n  - id: q3"), "negativo"},
		"regla vacía":         {cambia(`- {any: ["a"], points: 1, msg: "m"}`, `- {points: 1, msg: "m"}`), "ninguna condición"},
		"regex mala":          {cambia(`- {any: ["a"], points: 1, msg: "m"}`, `- {regex: "(", points: 1}`), "regex"},
		"clave mal escrita":   {cambia("template: [", "plantilla: ["), "plantilla"},
		"foto":                {cambia("photo: required", "photo: siempre"), "photo"},
		"review":              {cambia("photo: required", "photo: required\n  review: nunca"), "review"},
		"url simulador":       {cambia("https://jmd-learn.online/claude-sim/", "javascript:alert(1)"), "simulator.url"},
		"sin nada":            {"---\nid: vacio\ntitle: T\n---\nx\n", "nada que calificar"},
		"abierta sin motores": {cambia("reference: [\"x\"]\n      template: [\"Problema:\"]\n      rules:\n        - {any: [\"a\"], points: 1, msg: \"m\"}\n      weights: {rules: 0.5, template: 0, embedding: 0.5}", "weights: {rules: 1}"), "sin reference"},
	}
	for nombre, c := range casos {
		_, err := cursoConEjercicios(t, map[string]string{"e1": c.md})
		if err == nil {
			t.Errorf("%s: debía fallar al cargar", nombre)
			continue
		}
		if !strings.Contains(err.Error(), c.quiere) {
			t.Errorf("%s: el error %q no menciona %q", nombre, err, c.quiere)
		}
	}
}

func TestEjercicioIdsUnicos(t *testing.T) {
	otro := strings.Replace(ejBueno, "title: \"Quiz\"", "title: \"Otro\"", 1)
	if _, err := cursoConEjercicios(t, map[string]string{"a": ejBueno, "b": otro}); err == nil || !strings.Contains(err.Error(), "repetido") {
		t.Errorf("dos archivos con el mismo id: %v", err)
	}
	choca := strings.Replace(ejBueno, "id: e1", "id: t1", 1)
	if _, err := cursoConEjercicios(t, map[string]string{"a": choca}); err == nil || !strings.Contains(err.Error(), "tarea") {
		t.Errorf("id igual al de una tarea: %v", err)
	}
}

func TestEjercicioNoSerializaRespuestas(t *testing.T) {
	// Defensa en profundidad: aunque un handler serializara un Exercise entero, no saldrían las respuestas.
	dir, err := cursoConEjercicios(t, map[string]string{"e1": ejBueno})
	if err != nil {
		t.Fatal(err)
	}
	cat, _ := Load(dir)
	b, _ := jsonMarshal(cat.Exercise("e1"))
	for _, secreto := range []string{"HOGAR20", "porque sí", "reference", "grading", "rules", "#KI-", "answer"} {
		if strings.Contains(b, secreto) {
			t.Errorf("el JSON de un Exercise filtra %q: %s", secreto, b)
		}
	}
}

func jsonMarshal(v any) (string, error) {
	b, err := json.Marshal(v)
	return string(b), err
}
