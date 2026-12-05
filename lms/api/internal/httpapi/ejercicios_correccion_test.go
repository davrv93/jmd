package httpapi

import (
	"bytes"
	"context"
	"image"
	"image/png"
	"strings"
	"testing"
	"time"
)

// Un instructor de otra cohorte no es dueño de este curso: no ve el ejercicio ni sus intentos ni sus capturas.
func TestEjerciciosPersonalAjenoAlCurso(t *testing.T) {
	e := envEjercicios(t, ocrFijo{"#KI-1 Kallpi"})
	alumno := e.register("ana@x.test")
	r := e.intento(alumno, "ej-practica", map[string]any{"q1": "hogar20"}, imagenPNG(80, 60))
	if r.code != 201 {
		t.Fatalf("intento: %d %s", r.code, r.raw)
	}
	id := r.body["id"].(string)

	externo := e.register("ext@x.test")
	u, _ := e.db.UserByEmail(context.Background(), "ext@x.test")
	if err := e.db.UpdateUserRoles(context.Background(), u.ID, []string{"instructor"}, []string{"otra"}); err != nil {
		t.Fatal(err)
	}
	for _, c := range []struct{ m, p string }{
		{"GET", "/api/v1/exercises/ej-practica"},
		{"GET", "/api/v1/exercises/ej-practica/attempts"},
		{"GET", "/api/v1/courses/curso/exercises"},
		{"GET", "/api/v1/attempts/" + id + "/photo"},
	} {
		if rr := e.call(c.m, c.p, externo, false, nil, ""); rr.code != 404 {
			t.Errorf("%s %s para un instructor ajeno: %d %s", c.m, c.p, rr.code, rr.raw)
		}
	}
	if rr := e.call("POST", "/api/v1/attempts/"+id+"/review", externo, false, map[string]any{"score": 1}, ""); rr.code != 404 {
		t.Errorf("review de un instructor ajeno: %d %s", rr.code, rr.raw)
	}
	// El del curso sí.
	profe := e.login("profe@x.test", "profe1234")
	if rr := e.call("GET", "/api/v1/attempts/"+id+"/photo", profe, false, nil, ""); rr.code != 200 {
		t.Errorf("foto para el profe: %d", rr.code)
	}
}

func TestEjerciciosCorreccionPorNiveles(t *testing.T) {
	e := envEjercicios(t, nil)
	alumno := e.register("ana@x.test")
	r := e.intento(alumno, "ej-quiz", map[string]any{"q1": 1, "q2": "hogar20", "q3": "Motivo: no se envía a SUNAT"}, nil)
	if r.code != 201 {
		t.Fatalf("%d %s", r.code, r.raw)
	}
	if r.body["correccion"] != "oculta" {
		t.Errorf("correccion: %v", r.body["correccion"])
	}
	// Ve el total (score) pero no qué preguntas acertó.
	if r.body["score"] == nil {
		t.Error("el total debe verse")
	}
	for _, d := range r.body["detail"].([]any) {
		c := d.(map[string]any)
		if c["points"].(float64) != 0 || c["oculto"] != true || len(c["feedback"].([]any)) != 0 {
			t.Errorf("criterio sin ocultar: %v", c)
		}
	}
	for _, s := range []string{`"motores"`, `"fuente"`, `"faltan":["`} {
		if strings.Contains(string(r.raw), s) {
			t.Errorf("filtra %s: %s", s, r.raw)
		}
	}
	// Lo mismo en el listado y en el detalle.
	for _, ruta := range []string{"/api/v1/exercises/ej-quiz/attempts", "/api/v1/exercises/ej-quiz"} {
		rr := e.call("GET", ruta, alumno, false, nil, "")
		if strings.Contains(string(rr.raw), `"oculto":true`) == false {
			t.Errorf("%s no oculta el desglose: %s", ruta, rr.raw)
		}
	}
	// El personal lo ve todo.
	profe := e.login("profe@x.test", "profe1234")
	todos := e.call("GET", "/api/v1/exercises/ej-quiz/attempts", profe, false, nil, "")
	if strings.Contains(string(todos.raw), `"oculto"`) {
		t.Errorf("el personal debe ver el desglose completo: %s", todos.raw)
	}
	// Sin tope de intentos: ve el desglose, sin motores ni fuente.
	rl := e.intento(alumno, "ej-libre", map[string]any{"q1": "x"}, nil)
	if rl.code != 201 || rl.body["correccion"] != "sin_motores" || strings.Contains(string(rl.raw), `"oculto"`) {
		t.Errorf("sin tope de intentos: %d %s", rl.code, rl.raw)
	}
}

func TestEjerciciosFotoDuplicadaDeOtroAlumno(t *testing.T) {
	e := envEjercicios(t, ocrFijo{"#KI-1 Kallpi"})
	ana := e.register("ana@x.test")
	beto := e.register("beto@x.test")
	foto := imagenPNG(120, 80)
	r1 := e.intento(ana, "ej-practica", map[string]any{"q1": "hogar20"}, foto)
	if r1.code != 201 || r1.body["status"] != "calificado" {
		t.Fatalf("primer envío: %d %s", r1.code, r1.raw)
	}
	// Ana puede reusar su propia captura.
	if r := e.intento(ana, "ej-practica", map[string]any{"q1": "hogar20"}, foto); r.body["status"] != "calificado" {
		t.Errorf("la propia captura no es copia: %s", r.raw)
	}
	r2 := e.intento(beto, "ej-practica", map[string]any{"q1": "hogar20"}, foto)
	if r2.code != 201 || r2.body["status"] != "pendiente_revision" || !strings.Contains(string(r2.raw), "idéntica") {
		t.Errorf("la captura de otro alumno debe quedar pendiente: %s", r2.raw)
	}
}

func TestEjerciciosFotoGigante(t *testing.T) {
	// 9000×10 pesa poco en PNG pero se pasa del lado máximo.
	if _, fe := procesarFoto(imagenPNG(9000, 10)); fe == nil || fe.status != 400 {
		t.Errorf("lado de 9000 px: %v", fe)
	}
	// 5000×4000 = 20 MP: pasa el lado pero no los megapíxeles. Gris y plano para que pese poco.
	g := image.NewGray(image.Rect(0, 0, 5000, 4000))
	for i := range g.Pix {
		g.Pix[i] = 200
	}
	var b bytes.Buffer
	_ = png.Encode(&b, g)
	if _, fe := procesarFoto(b.Bytes()); fe == nil || fe.status != 400 {
		t.Errorf("20 MP: %v", fe)
	}
	// Una de 4 MP sí.
	if _, fe := procesarFoto(imagenPNG(2000, 2000)); fe != nil {
		t.Errorf("4 MP: %v", fe)
	}
	// Si el cupo global está lleno, responde 503 sin colgarse.
	for i := 0; i < cap(semFotos); i++ {
		semFotos <- struct{}{}
	}
	defer func() {
		for i := 0; i < cap(semFotos); i++ {
			<-semFotos
		}
	}()
	esperaFoto = 20 * time.Millisecond
	defer func() { esperaFoto = 10 * time.Second }()
	if _, fe := procesarFoto(imagenPNG(40, 30)); fe == nil || fe.status != 503 {
		t.Errorf("cupo lleno: %v", fe)
	}
}
