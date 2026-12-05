// Package codigo verifica el código que Mime (el tutor del LMS) genera con un LLM antes de
// mostrárselo al alumno: extrae los bloques de un texto Markdown, normaliza su lenguaje y
// comprueba que el código al menos compile o tenga sintaxis válida (o, si se puede, que se ejecute).
//
// La ejecución real la hace internal/runner (contenedores aislados); aquí solo se decide QUÉ
// comprobar y cómo interpretar el resultado. Para TypeScript, JSX/TSX, Vue y, sin runner, JavaScript,
// se usa esbuild dentro del propio proceso (Go puro, sin Node).
package codigo

import (
	"regexp"
	"strings"
)

// Bloque es un bloque de código cercado (``` o ~~~) de un texto Markdown.
type Bloque struct {
	Lenguaje string // ya normalizado con Normalizar; "" si no se reconoce
	Codigo   string
}

// ExtraerBloques devuelve los bloques de código cercados del texto, en orden. Acepta cercas de
// ``` y ~~~ (3 o más), con o sin cadena de información («```tsx», «```vue title="x"»). Un bloque
// sin cerrar (respuesta truncada del modelo) se devuelve hasta el final del texto.
func ExtraerBloques(texto string) []Bloque {
	var out []Bloque
	texto = strings.ReplaceAll(texto, "\r\n", "\n")
	lineas := strings.Split(texto, "\n")

	var (
		dentro    bool
		marca     byte
		largo     int
		sangria   int
		info      string
		contenido []string
	)
	cerrar := func() {
		out = append(out, nuevoBloque(info, strings.Join(contenido, "\n")))
		dentro, contenido = false, nil
	}
	for _, ln := range lineas {
		sp := len(ln) - len(strings.TrimLeft(ln, " "))
		t := ln[sp:]
		if !dentro {
			if sp > 3 {
				continue // 4+ espacios = código indentado, no una cerca
			}
			m, n := cerca(t)
			if n < 3 {
				continue
			}
			resto := t[n:]
			if m == '`' && strings.Contains(resto, "`") {
				continue // «```js```» en una línea: código en línea, no un bloque
			}
			dentro, marca, largo, sangria = true, m, n, sp
			info = strings.TrimSpace(resto)
			contenido = nil
			continue
		}
		// ¿Cierra? Misma marca, al menos igual de larga, y nada más que espacios después.
		if sp <= 3 {
			m, n := cerca(t)
			if m == marca && n >= largo && strings.TrimSpace(t[n:]) == "" {
				cerrar()
				continue
			}
		}
		// Quita la sangría de la cerca de apertura (bloques dentro de listas).
		quitar := 0
		for quitar < sangria && quitar < len(ln) && ln[quitar] == ' ' {
			quitar++
		}
		contenido = append(contenido, ln[quitar:])
	}
	if dentro {
		cerrar()
	}
	return out
}

// cerca devuelve la marca (` o ~) y cuántas se repiten al inicio de t; n=0 si no hay.
func cerca(t string) (byte, int) {
	if t == "" || (t[0] != '`' && t[0] != '~') {
		return 0, 0
	}
	n := 0
	for n < len(t) && t[n] == t[0] {
		n++
	}
	return t[0], n
}

func nuevoBloque(info, codigo string) Bloque {
	crudo := primeraPalabra(info)
	lang := Normalizar(crudo)
	// «react» a secas es JSX, salvo que el código use tipos de TypeScript.
	if lang == "jsx" {
		if c := strings.ToLower(crudo); (c == "react" || c == "reactjs") && pareceTS(codigo) {
			lang = "tsx"
		}
	}
	return Bloque{Lenguaje: lang, Codigo: codigo}
}

// primeraPalabra toma el lenguaje de la cadena de información: «tsx title="a"» → «tsx»,
// «{.python .numberLines}» → «python», «js:app.js» → «js».
func primeraPalabra(info string) string {
	info = strings.TrimSpace(info)
	info = strings.TrimLeft(info, "{.")
	if i := strings.IndexAny(info, " \t{,:=;"); i >= 0 {
		info = info[:i]
	}
	return info
}

var reTS = regexp.MustCompile(`(?m)^\s*(interface\s+\w+|type\s+\w+(<[^>]*>)?\s*=|(export\s+)?enum\s+\w+)|\)\s*:\s*[A-Za-z_][\w.<>\[\]| ]*\s*(=>|\{)|\b(useState|useRef|useReducer)<|:\s*React\.\w+|\bas\s+(const|string|number|unknown|any)\b|\(\s*\w+\s*:\s*(string|number|boolean|any)\b`)

func pareceTS(codigo string) bool { return reTS.MatchString(codigo) }

// Normalizar lleva el nombre de un lenguaje (tal como lo escribe un modelo en una cerca) a uno de:
// php, javascript, typescript, jsx, tsx, vue, node, c, go, python, bash, sql, html, css, o "" si
// no se reconoce. «node» se conserva aparte (código de servidor) pero se verifica como javascript.
func Normalizar(lang string) string {
	l := strings.ToLower(strings.TrimSpace(lang))
	l = strings.TrimPrefix(l, "language-")
	l = strings.TrimPrefix(l, "lang-")
	switch l {
	case "php", "php8", "phtml":
		return "php"
	case "js", "javascript", "mjs", "cjs", "es6", "ecmascript":
		return "javascript"
	case "node", "nodejs", "node.js":
		return "node"
	case "ts", "typescript", "mts", "cts":
		return "typescript"
	case "jsx", "react", "reactjs", "react.js", "react-jsx":
		return "jsx"
	case "tsx", "react-tsx", "react-ts":
		return "tsx"
	case "vue", "vuejs", "vue.js", "sfc":
		return "vue"
	case "c", "gcc", "h":
		return "c"
	case "go", "golang":
		return "go"
	case "py", "py3", "python", "python3", "python2":
		return "python"
	case "bash", "sh", "shell", "zsh", "shellscript", "shell-script", "console":
		return "bash"
	case "sql", "mysql", "postgres", "postgresql", "psql", "sqlite", "plsql", "pgsql", "tsql":
		return "sql"
	case "html", "htm", "xhtml":
		return "html"
	case "css":
		return "css"
	}
	return ""
}
