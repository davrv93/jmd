package codigo

import (
	"context"
	"fmt"
	"go/parser"
	"go/token"
	"regexp"
	"strings"
	"time"

	"github.com/davrv93/jmd/lms/api/internal/runner"
	"github.com/evanw/esbuild/pkg/api"
)

// Estados de una verificación.
const (
	EstadoOK           = "ok"
	EstadoFallo        = "fallo"
	EstadoSinVerificar = "sin_verificar"
)

// Cómo se comprobó el código.
const (
	ComoEjecutado = "ejecutado" // se corrió y terminó con código 0
	ComoCompilado = "compilado" // se compiló/transformó, sin ejecutar
	ComoSintaxis  = "sintaxis"  // solo se comprobó que la sintaxis sea válida
)

const (
	maxCodigo   = 40 << 10 // 40 KB: más que eso no se verifica
	maxExtracto = 600      // runas del detalle y de la salida
	maxErrores  = 3        // errores de esbuild que se reportan
)

// Ejecutor es lo que Verificar necesita del runner (*runner.Runner lo cumple).
type Ejecutor interface {
	Available() bool
	Run(ctx context.Context, lang, code string) (runner.Result, error)
}

// Verificacion es el resultado de comprobar un bloque de código.
type Verificacion struct {
	Estado  string `json:"estado"`            // "ok" | "fallo" | "sin_verificar"
	Como    string `json:"como"`              // "ejecutado" | "compilado" | "sintaxis" | ""
	Detalle string `json:"detalle,omitempty"` // explicación corta o extracto del error (≤600 runas)
	Salida  string `json:"salida,omitempty"`  // stdout si se ejecutó (≤600 runas)
	Ms      int64  `json:"ms"`
}

const msgNoSeComprueba = "Este lenguaje no se comprueba automáticamente."

// Verificar comprueba un bloque de código. Nunca entra en pánico. El tiempo total lo manda ctx
// (y el Timeout del runner para cada ejecución).
func Verificar(ctx context.Context, ej Ejecutor, lang, codigo string) (v Verificacion) {
	inicio := time.Now()
	defer func() {
		if r := recover(); r != nil {
			v = Verificacion{Estado: EstadoSinVerificar, Detalle: "La comprobación falló de forma inesperada."}
		}
		v.Ms = time.Since(inicio).Milliseconds()
	}()

	l := Normalizar(lang)
	if strings.TrimSpace(codigo) == "" {
		return sinVerificar("El bloque de código está vacío.")
	}
	if len(codigo) > maxCodigo {
		return sinVerificar(fmt.Sprintf("El código supera %d KB; es demasiado largo para comprobarlo automáticamente.", maxCodigo>>10))
	}
	if err := ctx.Err(); err != nil {
		return sinVerificar("Se agotó el tiempo antes de poder comprobar el código.")
	}

	switch l {
	case "go":
		return verificarGo(codigo)
	case "python", "javascript", "node", "bash", "php", "c":
		return verificarConRunner(ctx, ej, l, codigo)
	case "typescript":
		return esbuildTransform(codigo, api.LoaderTS, "main.ts", ComoCompilado, 0)
	case "jsx":
		return esbuildTransform(codigo, api.LoaderJSX, "main.jsx", ComoCompilado, 0)
	case "tsx":
		return esbuildTransform(codigo, api.LoaderTSX, "main.tsx", ComoCompilado, 0)
	case "vue":
		return verificarVue(codigo)
	}
	return sinVerificar(msgNoSeComprueba)
}

// verificarGo revisa la sintaxis de Go en el propio proceso (go/parser). No se usa el runner: en el
// servidor de producción, con 0,5 CPU y la caché de compilación vacía en cada contenedor, compilar
// un programa que importa net/http tarda 50 s y uno que solo imprime, 21 s, por encima del tope de
// 15 s; todo Go salía «falló» sin estar mal. Compilarlo de verdad necesita una imagen con la caché de
// la biblioteca estándar ya hecha.
func verificarGo(codigo string) Verificacion {
	fuente := codigo
	if !regexp.MustCompile(`(?m)^\s*package\s+\w+`).MatchString(fuente) {
		fuente = "package main\n" + fuente
	}
	if _, err := parser.ParseFile(token.NewFileSet(), "main.go", fuente, parser.AllErrors); err != nil {
		return Verificacion{Estado: EstadoFallo, Como: ComoSintaxis, Detalle: recortar(err.Error(), maxExtracto)}
	}
	return Verificacion{Estado: EstadoOK, Como: ComoSintaxis}
}

func sinVerificar(detalle string) Verificacion {
	return Verificacion{Estado: EstadoSinVerificar, Detalle: detalle}
}

// comoCheck dice cómo se describe la comprobación sin ejecutar de cada lenguaje.
func comoCheck(l string) string {
	if l == "go" || l == "c" {
		return ComoCompilado
	}
	return ComoSintaxis
}

func verificarConRunner(ctx context.Context, ej Ejecutor, l, codigo string) Verificacion {
	if ej == nil || !ej.Available() {
		if l == "javascript" || l == "node" {
			return esbuildTransform(codigo, api.LoaderJS, "main.js", ComoSintaxis, 0)
		}
		return sinVerificar("El servidor no ejecuta código, así que no se pudo comprobar este bloque.")
	}

	rl := l
	if l == "javascript" {
		rl = "node"
	}
	como := ComoEjecutado
	if PareceServidor(l, codigo) {
		// Servidor de larga duración o programa que pide datos: no se ejecuta, solo se compila.
		rl += "-check"
		como = comoCheck(l)
	}
	res, err := ej.Run(ctx, rl, codigo)
	if err != nil {
		if l == "javascript" || l == "node" {
			return esbuildTransform(codigo, api.LoaderJS, "main.js", ComoSintaxis, 0)
		}
		return sinVerificar("No se pudo ejecutar la comprobación: " + recortar(err.Error(), 200))
	}

	v := Verificacion{Como: como}
	if como == ComoEjecutado {
		v.Salida = recortar(res.Stdout, maxExtracto)
	}
	switch {
	case res.TimedOut:
		v.Estado = EstadoFallo
		v.Detalle = recortar("Se agotó el tiempo de ejecución. "+limpiarRutas(res.Stderr), maxExtracto)
	case res.ExitCode != 0:
		v.Estado = EstadoFallo
		msg := limpiarRutas(res.Stderr)
		if strings.TrimSpace(msg) == "" {
			msg = limpiarRutas(res.Stdout)
		}
		if strings.TrimSpace(msg) == "" {
			msg = fmt.Sprintf("Terminó con código de salida %d.", res.ExitCode)
		}
		v.Detalle = recortar(msg, maxExtracto)
	default:
		v.Estado = EstadoOK
	}
	return v
}

// limpiarRutas quita las rutas internas del contenedor (/tmp/) de los mensajes de error.
func limpiarRutas(s string) string { return strings.ReplaceAll(s, "/tmp/", "") }

// recortar deja el texto sin espacios en los bordes y con a lo sumo n runas.
func recortar(s string, n int) string {
	s = strings.TrimSpace(s)
	r := []rune(s)
	if len(r) <= n {
		return s
	}
	return strings.TrimSpace(string(r[:n])) + "…"
}

// ---------------------------------------------------------------------------------------------
// ¿Servidor o programa interactivo?

// Patrones que delatan un programa que no termina solo (servidor) o que espera entrada del usuario.
var patronesServidor = []*regexp.Regexp{
	regexp.MustCompile(`\.listen\s*\(`),
	regexp.MustCompile(`\bListenAndServe(TLS)?\s*\(`),
	regexp.MustCompile(`\bcreateServer\s*\(`),
	regexp.MustCompile(`\bBun\.serve\s*\(`),
	regexp.MustCompile(`\bDeno\.serve\s*\(`),
	regexp.MustCompile(`\buvicorn\.run\s*\(`),
	regexp.MustCompile(`\bapp\.run\s*\(`),
	regexp.MustCompile(`(?i)\b(flask|fastapi)\b`),
	regexp.MustCompile(`\bserve_forever\s*\(|\bHTTPServer\s*\(|\bhttp\.server\b`),
	regexp.MustCompile(`(?i)\bsocket\s*\(|\bimport\s+socket\b|\bsocket\.|\bstream_socket_server\b|\bsocket_create\b`),
	regexp.MustCompile(`require\s*\(\s*['"](node:)?net['"]\s*\)`),
	regexp.MustCompile(`\baccept\s*\(`),
	regexp.MustCompile(`\bphp\s+-S\b`),
}

var patronesEntrada = []*regexp.Regexp{
	regexp.MustCompile(`\binput\s*\(`),
	regexp.MustCompile(`\breadline\b`),
	regexp.MustCompile(`\.question\s*\(`),
	regexp.MustCompile(`\bscanf\s*\(|\bfscanf\s*\(|\bgets\s*\(|\bgetchar\s*\(`),
	regexp.MustCompile(`\bfgets\s*\([^)]*\bstdin\b`),
	regexp.MustCompile(`\bScanln\b|\bScanf\b|\bfmt\.Scan\s*\(`),
	regexp.MustCompile(`\bos\.Stdin\b|\bsys\.stdin\b|\bprocess\.stdin\b|\bSTDIN\b|\bcin\s*>>`),
}

var (
	reReadBash = regexp.MustCompile(`(?m)^\s*read\s+(-\w+\s+)*[A-Za-z_]`)
	// Bucles sin fin: while(true), while(1), for(;;), «for {» de Go, «while True:» de Python.
	reBucleInfinito = regexp.MustCompile(`\bwhile\s*\(\s*(true|1)\s*\)|\bfor\s*\(\s*;\s*;\s*\)|\bfor\s*\{|\bwhile\s+True\s*:|\bwhile\s*:|\bloop\s*\{`)
	// Cualquier forma de salir de un bucle o del programa.
	reSalida = regexp.MustCompile(`\bbreak\b|\bexit\b|\bExit\b|\bdie\s*\(|process\.exit|sys\.exit|\bquit\s*\(`)
)

// PareceServidor dice si el código parece un servidor de larga duración, un bucle sin salida o un
// programa que espera entrada del usuario: no tiene sentido ejecutarlo (se agotaría el tiempo),
// solo comprobar que compila o que su sintaxis es válida.
func PareceServidor(lang, code string) bool {
	for _, re := range patronesServidor {
		if re.MatchString(code) {
			return true
		}
	}
	for _, re := range patronesEntrada {
		if re.MatchString(code) {
			return true
		}
	}
	if Normalizar(lang) == "bash" && reReadBash.MatchString(code) {
		return true
	}
	if reBucleInfinito.MatchString(code) && !reSalida.MatchString(code) {
		return true
	}
	return false
}

// ---------------------------------------------------------------------------------------------
// esbuild (en proceso)

// esbuildTransform transforma el código con esbuild para comprobar que se analiza bien.
// desfase se suma a los números de línea (para scripts incrustados en un .vue).
func esbuildTransform(codigo string, loader api.Loader, archivo, como string, desfase int) Verificacion {
	res := api.Transform(codigo, api.TransformOptions{
		Loader:     loader,
		Sourcefile: archivo,
		Target:     api.ESNext,
		LogLevel:   api.LogLevelSilent,
		JSX:        api.JSXPreserve,
	})
	if len(res.Errors) == 0 {
		return Verificacion{Estado: EstadoOK, Como: como}
	}
	return Verificacion{
		Estado:  EstadoFallo,
		Como:    como,
		Detalle: recortar(erroresEsbuild(res.Errors, desfase), maxExtracto),
	}
}

// erroresEsbuild da formato «línea:col mensaje» a los primeros errores.
func erroresEsbuild(msgs []api.Message, desfase int) string {
	var b strings.Builder
	for i, m := range msgs {
		if i >= maxErrores {
			fmt.Fprintf(&b, "\n… y %d error(es) más", len(msgs)-maxErrores)
			break
		}
		if i > 0 {
			b.WriteByte('\n')
		}
		if m.Location != nil {
			fmt.Fprintf(&b, "%d:%d %s", m.Location.Line+desfase, m.Location.Column+1, m.Text)
		} else {
			b.WriteString(m.Text)
		}
	}
	return b.String()
}

// ---------------------------------------------------------------------------------------------
// Vue (archivo de un solo componente)

var (
	reVueScript   = regexp.MustCompile(`(?is)<script\b([^>]*)>(.*?)</script\s*>`)
	reVueTemplate = regexp.MustCompile(`(?is)<template\b[^>]*>(.*)</template\s*>`)
	reVueLang     = regexp.MustCompile(`(?i)\blang\s*=\s*["']?([A-Za-z]+)`)
)

func verificarVue(codigo string) Verificacion {
	scripts := reVueScript.FindAllStringSubmatchIndex(codigo, -1)
	tpl := reVueTemplate.FindStringSubmatchIndex(codigo)
	if len(scripts) == 0 && tpl == nil {
		return Verificacion{Estado: EstadoFallo, Como: ComoSintaxis,
			Detalle: "El componente Vue no tiene ni <template> ni <script>."}
	}

	// Los <script> se transforman con esbuild (TS o JS según lang=).
	for _, m := range scripts {
		attrs := codigo[m[2]:m[3]]
		inicio := m[4]
		loader, archivo := api.LoaderJS, "componente.js"
		if lm := reVueLang.FindStringSubmatch(attrs); lm != nil {
			switch strings.ToLower(lm[1]) {
			case "ts", "typescript":
				loader, archivo = api.LoaderTS, "componente.ts"
			case "tsx":
				loader, archivo = api.LoaderTSX, "componente.tsx"
			case "jsx":
				loader, archivo = api.LoaderJSX, "componente.jsx"
			}
		}
		desfase := strings.Count(codigo[:inicio], "\n")
		v := esbuildTransform(codigo[m[4]:m[5]], loader, archivo, ComoCompilado, desfase)
		if v.Estado == EstadoFallo {
			v.Detalle = recortar("En <script>, línea "+v.Detalle, maxExtracto)
			return v
		}
	}

	// La plantilla se revisa con una pila de etiquetas.
	if tpl != nil {
		if msg := etiquetasDesbalanceadas(codigo, tpl[2], tpl[3]); msg != "" {
			return Verificacion{Estado: EstadoFallo, Como: ComoSintaxis, Detalle: recortar("En <template>, "+msg, maxExtracto)}
		}
	}
	if len(scripts) == 0 {
		return Verificacion{Estado: EstadoOK, Como: ComoSintaxis}
	}
	return Verificacion{Estado: EstadoOK, Como: ComoCompilado}
}

var (
	reComentarioHTML = regexp.MustCompile(`(?s)<!--.*?-->`)
	// Etiqueta: <nombre atributos> con comillas respetadas (un «>» entre comillas no cierra).
	reEtiqueta = regexp.MustCompile(`<(/?)([A-Za-z][\w.:-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>`)
)

var voidHTML = map[string]bool{
	"area": true, "base": true, "br": true, "col": true, "embed": true, "hr": true, "img": true,
	"input": true, "link": true, "meta": true, "param": true, "source": true, "track": true, "wbr": true,
}

// etiquetasDesbalanceadas devuelve "" si las etiquetas de codigo[ini:fin] están balanceadas, o una
// descripción del primer problema con su línea dentro del archivo completo.
func etiquetasDesbalanceadas(codigo string, ini, fin int) string {
	cuerpo := codigo[ini:fin]
	// Los comentarios se rellenan con espacios (conservando saltos de línea) para no mover las líneas.
	cuerpo = reComentarioHTML.ReplaceAllStringFunc(cuerpo, func(c string) string {
		return strings.Map(func(r rune) rune {
			if r == '\n' {
				return r
			}
			return ' '
		}, c)
	})
	lineaDe := func(pos int) int { return strings.Count(codigo[:ini], "\n") + strings.Count(cuerpo[:pos], "\n") + 1 }

	type abierta struct {
		nombre string
		linea  int
	}
	var pila []abierta
	for _, m := range reEtiqueta.FindAllStringSubmatchIndex(cuerpo, -1) {
		cierre := cuerpo[m[2]:m[3]] == "/"
		nombre := cuerpo[m[4]:m[5]]
		attrs := cuerpo[m[6]:m[7]]
		if !cierre && (strings.HasSuffix(strings.TrimSpace(attrs), "/") || voidHTML[strings.ToLower(nombre)]) {
			continue // autocerrada o void
		}
		if !cierre {
			pila = append(pila, abierta{nombre, lineaDe(m[0])})
			continue
		}
		if voidHTML[strings.ToLower(nombre)] {
			continue
		}
		if len(pila) == 0 {
			return fmt.Sprintf("línea %d: </%s> no tiene etiqueta de apertura.", lineaDe(m[0]), nombre)
		}
		tope := pila[len(pila)-1]
		if tope.nombre != nombre {
			return fmt.Sprintf("línea %d: se esperaba </%s> (abierta en la línea %d) y aparece </%s>.", lineaDe(m[0]), tope.nombre, tope.linea, nombre)
		}
		pila = pila[:len(pila)-1]
	}
	if len(pila) > 0 {
		a := pila[len(pila)-1]
		return fmt.Sprintf("línea %d: <%s> no se cierra.", a.linea, a.nombre)
	}
	return ""
}

// *runner.Runner debe cumplir Ejecutor.
var _ Ejecutor = (*runner.Runner)(nil)
