package tutor

import (
	"strings"
	"testing"
)

func TestLimpiarOCR(t *testing.T) {
	leido := strings.Join([]string{
		"File  Edit  Selection  View",
		"© | = ® ~",
		"12:41",
		"$ npm   run dev",
		"Error: Cannot find module 'express'",
		"Error: Cannot find module 'express'", // repetida por las dos pasadas del OCR
	}, "\n")
	got := LimpiarOCR(leido)
	want := []string{"File Edit Selection View", "$ npm run dev", "Error: Cannot find module 'express'"}
	if strings.Join(got, "|") != strings.Join(want, "|") {
		t.Fatalf("LimpiarOCR = %q", got)
	}
	if v := LeidoVisible(strings.Repeat("palabra larga ", 200)); len([]rune(v)) > MaxLeidoVisible+1 {
		t.Fatalf("tope visible: %d", len([]rune(v)))
	}
}

func TestMejorConsultaCaptura(t *testing.T) {
	c := &Corpus{Fragmentos: []*Fragmento{
		{Tipo: TipoEjemplo, Titulo: "Registrar un servidor MCP en OpenCode", Texto: "Agrega el servidor MCP en opencode.json y prueba con opencode mcp list."},
		{Tipo: TipoLeccion, Titulo: "Instalar Ollama", Texto: "Si ollama dice model not found, descarga el modelo con ollama pull antes de ollama run."},
	}}
	ix := NuevoIndice(c, nil, OpcionesPorDefecto())

	q := ix.MejorConsultaCaptura("", "Archivo Editar Ver\n$ ollama run qwen2.5-coder\nError: model not found\nproyecto-final-2026.zip")
	if q == "" || strings.Contains(q, "Archivo") || strings.Contains(q, "proyecto-final") {
		t.Fatalf("captura del tema: %q", q)
	}
	if r := ix.Responder("x", q); !r.Responde || r.Fuentes[0].Titulo != "Instalar Ollama" {
		t.Fatalf("cita: %+v", r)
	}
	// Una interfaz cualquiera no responde aunque comparta una palabra con el curso.
	if q = ix.MejorConsultaCaptura("", "WhatsApp\nEscribe un mensaje\nRegistrar"); q != "" {
		t.Fatalf("fuera de tema: %q", q)
	}
}
