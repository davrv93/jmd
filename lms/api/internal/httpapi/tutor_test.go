package httpapi

import (
	"path/filepath"
	"testing"

	"github.com/davrv93/jmd/lms/api/internal/tutor"
)

func TestTutorAccesoYRespuesta(t *testing.T) {
	e := newEnv(t)
	ruta := "/api/v1/tutor/curso/preguntar"

	// Sin tutor configurado: no existe.
	alumno := e.register("alumno@x.test")
	if r := e.call("POST", ruta, alumno, false, map[string]any{"pregunta": "tabla"}, ""); r.code != 404 {
		t.Fatalf("sin tutor debe dar 404: %d %s", r.code, r.raw)
	}

	e.s.Tutor = &tutor.Servicio{CursosDir: filepath.Join(e.s.Content.Dir(), "courses"), Familias: map[string]bool{"curso": true}}

	r := e.call("GET", "/api/v1/tutor/curso", alumno, false, nil, "")
	if r.code != 200 || r.body["disponible"] != true || r.body["redaccion"] != false {
		t.Fatalf("info: %d %s", r.code, r.raw)
	}

	r = e.call("POST", ruta, alumno, false, map[string]any{"pregunta": "¿qué contenido markdown tiene la tabla?"}, "")
	if r.code != 200 || r.body["responde"] != true {
		t.Fatalf("pregunta del curso: %d %s", r.code, r.raw)
	}
	fs := r.body["fuentes"].([]any)
	f0 := fs[0].(map[string]any)
	if f0["url"] != "/lessons/l1/" || f0["leccion"] != "l1" || f0["extracto"] == "" {
		t.Fatalf("cita: %v", f0)
	}

	// Fuera de tema y contenido en borrador: «no está en el curso».
	for _, q := range []string{"dame una receta de ceviche", "secreto"} {
		r = e.call("POST", ruta, alumno, false, map[string]any{"pregunta": q}, "")
		if r.code != 200 || r.body["responde"] != false || r.body["mensaje"] == "" {
			t.Fatalf("%q debe dar «no está»: %s", q, r.raw)
		}
	}

	// Pregunta vacía o demasiado larga.
	if r = e.call("POST", ruta, alumno, false, map[string]any{"pregunta": "  "}, ""); r.code != 400 {
		t.Fatalf("vacía: %d", r.code)
	}

	// Alumno de otra cohorte: 403. Personal: 200.
	otro := e.register("otro@x.test")
	u, _ := e.db.UserByEmail(t.Context(), "otro@x.test")
	_ = e.db.UpdateUserRoles(t.Context(), u.ID, []string{"student"}, []string{"c9"})
	if r = e.call("POST", ruta, otro, false, map[string]any{"pregunta": "tabla"}, ""); r.code != 403 {
		t.Fatalf("otra cohorte debe dar 403: %d %s", r.code, r.raw)
	}
	profe := e.login("profe@x.test", "profe1234")
	if r = e.call("POST", ruta, profe, false, map[string]any{"pregunta": "tabla markdown"}, ""); r.code != 200 {
		t.Fatalf("personal: %d %s", r.code, r.raw)
	}

	// Curso que no existe.
	if r = e.call("POST", "/api/v1/tutor/nada/preguntar", alumno, false, map[string]any{"pregunta": "tabla"}, ""); r.code != 404 {
		t.Fatalf("curso inexistente: %d", r.code)
	}
}
