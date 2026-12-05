package tutor

import (
	"context"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

func escribir(t *testing.T, base string, archivos map[string]string) {
	t.Helper()
	for ruta, txt := range archivos {
		p := filepath.Join(base, ruta)
		if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(p, []byte(txt), 0o644); err != nil {
			t.Fatal(err)
		}
	}
}

const leccionMCP = `---
id: %s
title: "Clase 1 · Agentes"
published: true
---
## 1. MCP · Conceptos

En una frase: MCP es el enchufe estándar para conectar tu agente con herramientas y datos de fuera.
Un servidor MCP expone herramientas, recursos y prompts. Se registra en opencode.json.

## 2. Docker · Experiencia

Instala Docker Desktop y comprueba con docker run hello-world que el motor responde.
`

// fixture: familia «fam» con dos grupos que repiten la lección, una escena, un ejemplo solo en g2,
// una lección en borrador y la transcripción de la clase 1 del grupo 1.
func fixture(t *testing.T) (cursos, trans string) {
	t.Helper()
	dir := t.TempDir()
	cursos, trans = filepath.Join(dir, "courses"), filepath.Join(dir, "trans")
	escribir(t, cursos, map[string]string{
		"fam/lessons/01-agentes.md":    strings.Replace(leccionMCP, "%s", "f-01", 1),
		"fam/lessons/02-borrador.md":   "---\nid: f-02\ntitle: Borrador\npublished: false\n---\n## Secreto\n\nEl examen final trae preguntas sobre bases vectoriales y embeddings.\n",
		"fam-g2/lessons/01-agentes.md": strings.Replace(leccionMCP, "%s", "g2-01", 1),
		"fam-g2/live/g2-01/03-mcp/escena.yaml": "id: 03-mcp\ntitulo: \"MCP: darle manos al agente\"\nfase: conceptualizacion\n" +
			"comandos:\n  - {titulo: Ver los servidores MCP, cmd: \"opencode mcp list\"}\n",
		"fam-g2/live/g2-01/03-mcp/escena.html":    "<html><head><style>.x{}</style></head><body><main><h2>MCP</h2><p>El agente pide la herramienta y el servidor MCP la ejecuta.</p><script>var clave='no';</script></main></body></html>",
		"fam-g2/live/g2-01/04-oculta/escena.yaml": "id: 04-oculta\ntitulo: Oculta\nfase: experiencia\noculta: true\n",
		"fam-g2/live/g2-01/04-oculta/escena.html": "<p>Esta escena oculta habla de kubernetes y helm charts en producción.</p>",
		"fam-g2/examples/07-runner.md":            "---\nid: g2-ej-runner\ntitle: Probar código aquí mismo\nlesson: g2-01\n---\nEl runner ejecuta bloques de Python y Bash marcados con run en la página del ejemplo.\n",
		"fam-g2/assignments/tarea-01.md":          "---\nid: g2-tarea-01\ntitle: Tarea 1 · Tu primera skill\nlesson: g2-01\nrubric:\n  - criterion: La skill tiene SKILL.md con nombre y descripción\n---\nEntrega el repositorio con tu skill de saludo y una captura de opencode usándola.\n\n## Cómo entregar\n\nSe califica el commit exacto que entregues; si subes cambios después, vuelve a entregar el enlace.\n",
		"fam-g2/assignments/tarea-03.md":          "---\nid: g2-tarea-03\ntitle: Tarea 3 · WhatsApp\nlesson: g2-01\n---\nTu asistente responde por WhatsApp desde el número de pruebas vinculado.\n\n## Cómo entregar\n\nSe califica el commit exacto que entregues; si subes cambios después, vuelve a entregar el enlace.\n",
	})
	escribir(t, trans, map[string]string{
		"f-01.vtt": "WEBVTT\n\n1\n00:00:01.000 --> 00:00:05.000\nInstructor: Hola, bienvenidos.\n\n2\n00:12:00.000 --> 00:12:09.000\nInstructor: El modelo context protocol es como un cargador universal para las herramientas del agente.\n\n3\n00:12:10.000 --> 00:12:20.000\nAlumno: ¿Y el MCP funciona con cualquier modelo?\n",
	})
	return cursos, trans
}

func TestRecolectarDeduplicaYFiltra(t *testing.T) {
	cursos, trans := fixture(t)
	c, err := Recolectar(cursos, "fam", trans)
	if err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(c.Cursos, []string{"fam-g2", "fam"}) {
		t.Fatalf("orden de grupos: %v", c.Cursos)
	}
	var mcp *Fragmento
	for _, f := range c.Fragmentos {
		if strings.Contains(f.Texto, "Secreto") || strings.Contains(f.Texto, "examen final") {
			t.Fatal("una lección en borrador entró al índice")
		}
		if strings.Contains(f.Texto, "kubernetes") {
			t.Fatal("una escena oculta entró al índice")
		}
		if strings.Contains(f.Texto, "clave=") || strings.Contains(f.Texto, ".x{}") {
			t.Fatal("scripts o estilos de la escena entraron al índice")
		}
		if f.Tipo == TipoLeccion && strings.HasPrefix(f.Clave, "leccion/01/1-mcp") {
			mcp = f
		}
	}
	if mcp == nil || mcp.Lecciones["fam"] != "f-01" || mcp.Lecciones["fam-g2"] != "g2-01" {
		t.Fatalf("la sección repetida debe quedar una vez con los dos grupos: %+v", mcp)
	}
}

func TestResponderCitaLaLeccionDelAlumno(t *testing.T) {
	cursos, trans := fixture(t)
	c, err := Recolectar(cursos, "fam", trans)
	if err != nil {
		t.Fatal(err)
	}
	ix := NuevoIndice(c, nil, OpcionesPorDefecto())

	r := ix.Responder("fam", "mcp es el enchufe estandar?")
	if !r.Responde || len(r.Fuentes) == 0 {
		t.Fatalf("debe responder: %+v", r)
	}
	if r.Fuentes[0].Leccion != "f-01" || r.Fuentes[0].URL != "/lessons/f-01/" {
		t.Fatalf("la cita debe apuntar a la lección del grupo del alumno: %+v", r.Fuentes[0])
	}
	if !strings.Contains(r.Fuentes[0].Cita, "f-01 · 1. MCP") || strings.Contains(r.Fuentes[0].Cita, "Conceptos") {
		t.Fatalf("etiqueta de la cita: %q", r.Fuentes[0].Cita)
	}

	// La grabación es del grupo 1: para el grupo 2 se cita como «de otro grupo» y enlaza a SU lección.
	r = ix.Responder("fam-g2", "model context protocol cargador universal herramientas")
	var v *Fuente
	if r.Video != nil {
		v = r.Video
	} else {
		for i := range r.Fuentes {
			if r.Fuentes[i].Tipo == TipoVideo {
				v = &r.Fuentes[i]
			}
		}
	}
	if v == nil || v.Minuto == nil || *v.Minuto != 12 || !strings.Contains(v.Cita, "Grupo 1") || v.URL != "/lessons/g2-01/" {
		t.Fatalf("cita de la grabación: %+v", v)
	}

	// El ejemplo existe solo en g2: para el alumno de g1 se cita sin enlazar a otro grupo.
	r = ix.Responder("fam", "como pruebo codigo python en el runner")
	if !r.Responde || r.Fuentes[0].Tipo != TipoEjemplo || strings.Contains(r.Fuentes[0].URL, "/examples/") {
		t.Fatalf("ejemplo de otro grupo: %+v", r.Fuentes)
	}
	r = ix.Responder("fam-g2", "como pruebo codigo python en el runner")
	if r.Fuentes[0].URL != "/examples/g2-ej-runner/" {
		t.Fatalf("ejemplo propio: %+v", r.Fuentes[0])
	}

	// El mismo párrafo en dos tareas del mismo curso: la cita no puede mezclar el título de una con el
	// enlace de la otra.
	r = ix.Responder("fam-g2", "se califica el commit exacto que entregues")
	if !r.Responde || r.Fuentes[0].URL != "/assignments/g2-tarea-01/" || !strings.Contains(r.Fuentes[0].Cita, "Tarea 1") {
		t.Fatalf("párrafo repetido en dos tareas: %+v", r.Fuentes)
	}

	for _, q := range []string{"receta de ceviche", "examen final bases vectoriales", "kubernetes helm"} {
		if r := ix.Responder("fam", q); r.Responde || r.Mensaje == "" {
			t.Fatalf("%q debe dar «no está en el curso»: %+v", q, r.Fuentes)
		}
	}
}

func TestTokensSinonimos(t *testing.T) {
	casos := map[string][]string{
		"Instalé Open Code y VS Code":     {"instale", "opencode", "vscode"},
		"no me llega el wasap":            {"no", "me", "llega", "el", "whatsapp"},
		"¿Qué entrego en la Tarea 02?":    {"que", "entrego", "en", "la", "tarea2"},
		"el model context protocol (MCP)": {"el", "mcp", "mcp"},
		"ollama pull qwen3:1.7b":          {"ollama", "descargar", "qwen3", "1", "7b"},
	}
	for in, want := range casos {
		if got := Tokens(in); !slices.Equal(got, want) {
			t.Errorf("Tokens(%q) = %v, quiero %v", in, got, want)
		}
	}
	if Raiz("registrado") != Raiz("registrar") || Raiz("skills") != "skill" {
		t.Errorf("raíz ligera: %s %s %s", Raiz("registrado"), Raiz("registrar"), Raiz("skills"))
	}
}

func TestVentanasVTT(t *testing.T) {
	var b strings.Builder
	b.WriteString("WEBVTT\n\n")
	for i := 0; i < 40; i++ {
		b.WriteString("1\n00:" + dos(i/2) + ":" + dos(i%2*30) + ".000 --> 00:00:59.000\nInstructor: uno dos tres cuatro cinco seis siete ocho nueve diez\n\n")
	}
	vs := ventanasVTT(b.String(), 110)
	if len(vs) < 6 || vs[0].seg != 0 || vs[1].seg <= vs[0].seg {
		t.Fatalf("ventanas: %d %+v", len(vs), vs[:2])
	}
	if strings.Contains(vs[0].texto, "Instructor:") {
		t.Fatal("el rol no debe quedar en el texto")
	}
}

func dos(n int) string {
	s := "0" + strings.TrimSpace(strings.Repeat(" ", 0)) + string(rune('0'+n%10))
	if n >= 10 {
		s = string(rune('0'+n/10)) + string(rune('0'+n%10))
	}
	return s
}

func TestGuardaDeFidelidad(t *testing.T) {
	fuentes := "MCP es el enchufe estándar para conectar tu agente con herramientas. Se registra en opencode.json. Chat bajo 5 segundos; modelo sobre 15 tokens por segundo."
	citables := map[int]bool{1: true, 2: true}
	bien := []string{
		"MCP es el enchufe estándar que conecta tu agente con herramientas [1]. Se registra en `opencode.json` [2].",
		"El chat debe responder bajo 5 segundos y el modelo pasar de 15 tokens por segundo [2].",
	}
	for _, s := range bien {
		if m := Guarda(s, fuentes, citables); m != "" {
			t.Errorf("rechazó una respuesta fiel (%s): %s", m, s)
		}
	}
	mal := map[string]string{
		"El chat debe responder bajo 3 segundos [1].":              "cifra",
		"MCP lo creó Anthropic en 2024 [1].":                       "cifra",
		"MCP lo inventó Anthropic para conectar herramientas [1].": "Anthropic",
		"Regístralo en `claude_desktop_config.json` [1].":          "claude_desktop_config.json",
		"MCP conecta herramientas [3].":                            "[3]",
		"MCP conecta tu agente con herramientas.":                  "no cita",
		"NO_ESTA": "no está",
		"Mira https://modelcontextprotocol.io para más detalles [1].": "modelcontextprotocol",
	}
	for s, porque := range mal {
		m := Guarda(s, fuentes, citables)
		if m == "" {
			t.Errorf("aceptó %q (esperaba rechazo por %s)", s, porque)
		}
	}
}

func TestExtracto(t *testing.T) {
	txt := "Primero abre la terminal del aula y entra a la carpeta del proyecto. Luego instala Docker Desktop desde la web oficial. Comprueba con docker run hello-world que el motor responde. Al final cierra todo."
	e := Extracto("como compruebo que docker funciona", txt, 160)
	if !strings.Contains(e, "hello-world") {
		t.Fatalf("extracto: %q", e)
	}
}

func TestVozDelRedactor(t *testing.T) {
	if v := LeerVoz(""); !strings.Contains(v, "arpa") {
		t.Fatalf("voz embebida inesperada: %q", v)
	}
	ruta := filepath.Join(t.TempDir(), "voz.md")
	if err := os.WriteFile(ruta, []byte("  Habla como un faro sereno.  \n"), 0o600); err != nil {
		t.Fatal(err)
	}
	if v := LeerVoz(ruta); v != "Habla como un faro sereno." {
		t.Fatalf("voz del archivo: %q", v)
	}
	if v := LeerVoz(filepath.Join(t.TempDir(), "no-existe.md")); v != LeerVoz("") {
		t.Fatal("sin archivo debe quedar la voz embebida")
	}
	p := PromptSistema("Habla como un faro sereno.")
	if !strings.HasPrefix(p, sistemaTutor) || !strings.HasSuffix(p, "Habla como un faro sereno.") {
		t.Fatalf("las reglas van primero y la voz al final:\n%s", p)
	}
	if PromptSistema("  ") != sistemaTutor {
		t.Fatal("sin voz el prompt son solo las reglas")
	}
	// El redactor recibe la voz en el prompt de sistema.
	var visto string
	red := func(_ context.Context, sistema, _ string) (string, error) {
		visto = sistema
		return "Se vincula con el QR [1].", nil
	}
	fu := []Fuente{{N: 1, Cita: "f-01 · QR", Titulo: "QR", Extracto: "Se vincula con el QR del panel."}}
	if txt, motivo := redactarConGuarda(context.Background(), red, "Habla como un faro sereno.", "como vinculo", fu); motivo != "" || txt == "" {
		t.Fatalf("redacción descartada: %q", motivo)
	}
	if !strings.Contains(visto, "faro sereno") {
		t.Fatal("la voz no llegó al prompt de sistema")
	}
}
