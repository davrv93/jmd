package tutor

import (
	"fmt"
	"testing"
	"time"
)

func TestClasificar(t *testing.T) {
	casos := []struct {
		msg  string
		ej   bool
		want Intencion
	}{
		{"hola", false, IntSaludo},
		{"¡Gracias, Mime!", false, IntSaludo},
		{"¿Qué hago ahora?", false, IntGuia},
		{"¿cuándo es mi próxima clase?", false, IntGuia},
		{"¿qué me falta para terminar?", false, IntGuia},
		{"genera un CRUD en PHP con PDO", false, IntCodigo},
		{"hazme un componente de React que muestre una lista", false, IntCodigo},
		{"escribe en C un programa que sume dos números", false, IntCodigo},
		{"dame un endpoint en Go", false, IntCodigo},
		{"const a = 1;\nfunction f() {\n  return a;\n}", false, IntCodigo},
		{"¿cómo registro un servidor MCP en OpenCode?", false, IntCurso},
		{"¿qué es un agente de IA?", false, IntCurso},
		{"¿cuál es la respuesta de la pregunta 2?", true, IntPista},
		{"resuélvelo por mí", true, IntPista},
		{"escribe el código de este ejercicio en Python", true, IntPista},
		{"no entiendo qué pide la pregunta 1", true, IntCurso},
	}
	for _, c := range casos {
		if got := Clasificar(c.msg, c.ej); got != c.want {
			t.Errorf("Clasificar(%q, %v) = %s, quiero %s", c.msg, c.ej, got, c.want)
		}
	}
}

func TestClasificarCon(t *testing.T) {
	codigo := []Turno{{Rol: "alumno", Intencion: IntCodigo, Lenguaje: "javascript"}, {Rol: "mime"}}
	curso := []Turno{{Rol: "alumno", Intencion: IntCurso}, {Rol: "mime"}}
	casos := []struct {
		msg     string
		previos []Turno
		want    Intencion
	}{
		{"ahora en PHP", codigo, IntCodigo},
		{"agrégale validación de tipos", codigo, IntCodigo},
		{"¿y con async?", codigo, IntCodigo},
		{"¿qué es un servidor MCP y para qué sirve en OpenCode?", codigo, IntCurso},
		{"ahora en PHP", curso, IntCurso},
		{"gracias", codigo, IntSaludo},
	}
	for _, c := range casos {
		if got := ClasificarCon(c.msg, false, c.previos); got != c.want {
			t.Errorf("ClasificarCon(%q) = %s, quiero %s", c.msg, got, c.want)
		}
	}
}

func TestLenguajePedido(t *testing.T) {
	previos := []Turno{{Rol: "alumno", Lenguaje: "react"}}
	for msg, want := range map[string]string{
		"hazlo en PHP":                 "php",
		"un servidor con Express":      "node",
		"ahora en golang":              "go",
		"escríbelo en C":               "c",
		"mejóralo":                     "react",
		"una consulta para PostgreSQL": "sql",
	} {
		if got := LenguajePedido(msg, previos); got != want {
			t.Errorf("LenguajePedido(%q) = %q, quiero %q", msg, got, want)
		}
	}
}

func TestReformular(t *testing.T) {
	previos := []Turno{
		{Rol: "alumno", Texto: "¿cómo instalo OpenCode?", Consulta: "¿cómo instalo OpenCode?"},
		{Rol: "mime", Texto: "…"},
	}
	if got := Reformular("¿y en Windows?", previos); got != "¿cómo instalo OpenCode? ¿y en Windows?" {
		t.Errorf("seguimiento: %q", got)
	}
	if got := Reformular("¿Qué es un servidor MCP y para qué sirve?", previos); got != "¿Qué es un servidor MCP y para qué sirve?" {
		t.Errorf("pregunta completa: %q", got)
	}
	if got := Reformular("¿y en Windows?", nil); got != "¿y en Windows?" {
		t.Errorf("sin historia: %q", got)
	}
}

func TestMemoria(t *testing.T) {
	m := &Memoria{MaxTurnos: 4, MaxHilos: 3}
	for i := 0; i < 6; i++ {
		m.Agregar("a", Turno{Rol: "alumno", Texto: fmt.Sprint(i)})
	}
	ts := m.Turnos("a")
	if len(ts) != 4 || ts[0].Texto != "2" || ts[3].Texto != "5" {
		t.Fatalf("recorte: %+v", ts)
	}
	// Caducidad.
	m.TTL = time.Millisecond
	time.Sleep(3 * time.Millisecond)
	if ts = m.Turnos("a"); ts != nil {
		t.Fatalf("debía caducar: %+v", ts)
	}
	// Tope de conversaciones: se va la más vieja.
	m.TTL = time.Hour
	for _, k := range []string{"x", "y", "z", "w"} {
		m.Agregar(k, Turno{Texto: k})
		time.Sleep(time.Millisecond)
	}
	if m.Turnos("x") != nil || m.Turnos("w") == nil {
		t.Fatalf("debía irse la más vieja")
	}
	m.Borrar("w")
	if m.Turnos("w") != nil {
		t.Fatal("Borrar")
	}
}
