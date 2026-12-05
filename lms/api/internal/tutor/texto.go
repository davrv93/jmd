package tutor

import (
	"slices"
	"sort"
	"strings"
	"unicode"
	"unicode/utf8"
)

// Normalización para la búsqueda léxica. Mismas decisiones que la búsqueda de Metrín (BM25 de
// s10-conocimiento): plegado sin tildes, palabras vacías del español más el relleno de las
// preguntas, y una raíz ligera propia en vez de Snowball (Snowball funde «skill» con «skin» y
// «modelo» con «moda»: aquí esas diferencias importan).

var plegados = map[rune]rune{
	'á': 'a', 'à': 'a', 'â': 'a', 'ä': 'a', 'é': 'e', 'è': 'e', 'ê': 'e', 'ë': 'e',
	'í': 'i', 'ì': 'i', 'î': 'i', 'ï': 'i', 'ó': 'o', 'ò': 'o', 'ô': 'o', 'ö': 'o',
	'ú': 'u', 'ù': 'u', 'û': 'u', 'ü': 'u', 'ñ': 'n', 'ç': 'c',
}

// Plegar devuelve s en minúsculas y sin diacríticos.
func Plegar(s string) string {
	var b strings.Builder
	b.Grow(len(s))
	for _, r := range s {
		r = unicode.ToLower(r)
		if p, ok := plegados[r]; ok {
			r = p
		}
		b.WriteRune(r)
	}
	return b.String()
}

// sinonimos: las formas en que se nombra lo mismo, las que escribe un alumno («wsp», «visual studio
// code») y las que deja el reconocimiento de voz de Zoom en las transcripciones («open code», «doker»,
// «jason»). Se aplican igual al índice y a la consulta, sobre los tokens ya plegados, así que son
// sinónimos exactos. Gana la frase más larga que empiece en cada posición.
var sinonimos = map[string][]string{
	"opencode":      {"open code", "opencode", "open cold"},
	"vscode":        {"visual studio code", "vs code", "vscode", "v s code", "visual code"},
	"whatsapp":      {"whats app", "whatsapp", "whatsap", "wasap", "guasap", "wsp", "wpp", "whasap"},
	"docker":        {"docker", "doker", "docke", "dockers"},
	"dockercompose": {"docker compose", "doker compose", "compose yaml", "compose yml"},
	"mcp":           {"model context protocol", "m c p", "mcp", "mcps"},
	"skill":         {"skill", "skills", "skil", "eskill", "eskills", "habilidad", "habilidades"},
	"evolution":     {"evolution api", "evolution", "evo go", "evogo"},
	"postgresql":    {"postgre sql", "postgresql", "postgres", "postgre", "post gres"},
	"ollama":        {"ollama", "o llama", "oyama", "olama"},
	"deepseek":      {"deep seek", "deepseek", "dipsik", "deepsik"},
	"json":          {"json", "jason", "yeison"},
	"webhook":       {"web hook", "web hooks", "webhook", "webhooks", "gancho web"},
	"llm":           {"modelo de lenguaje", "modelos de lenguaje", "llm", "llms"},
	"ia":            {"ia", "ai", "inteligencia artificial"},
	"edgeai":        {"edge ai", "edgeai", "edge ia", "ia en el borde", "ia local"},
	"python":        {"python", "paiton", "pyton"},
	"github":        {"git hub", "github"},
	"tts":           {"text to speech", "texto a voz", "tts"},
	"stt":           {"speech to text", "voz a texto", "stt", "whisper", "wisper"},
	"qr":            {"codigo qr", "qr"},
	"plantrabajo":   {"plan de trabajo", "planes de trabajo"},
	"descargar": {"bajar", "baja", "bajas", "bajan", "bajamos", "bajo", "descarga", "descargar", "descargas",
		"descargan", "descargamos", "descargo", "pull"},
	"piedra":   {"modo piedra", "piedra"},
	"dotenv":   {"variable de entorno", "variables de entorno", "env"},
	"apikey":   {"api key", "api keys", "apikey", "clave de api", "claves de api", "clave de la api", "clave api", "token de api"},
	"prompt":   {"prompt", "prompts", "promt", "pront"},
	"terminal": {"terminal", "consola", "powershell", "cmd", "linea de comandos"},
}

// frases: primer token → frases (en tokens) con su forma canónica, de la más larga a la más corta.
var frases = func() map[string][]frase {
	m := map[string][]frase{}
	for canon, fs := range sinonimos {
		for _, f := range fs {
			ts := strings.Fields(f)
			m[ts[0]] = append(m[ts[0]], frase{ts, canon})
		}
	}
	for k := range m {
		sort.Slice(m[k], func(i, j int) bool { return len(m[k][i].tokens) > len(m[k][j].tokens) })
	}
	return m
}()

type frase struct {
	tokens []string
	canon  string
}

// conNumero: «tarea 2», «clase 3», «sesión 1» se juntan en un solo término; el número suelto no
// distingue nada.
var conNumero = map[string]bool{"tarea": true, "clase": true, "sesion": true, "leccion": true}

// Tokens: texto plegado partido en palabras (letras y dígitos: «qwen3:1.7b» → qwen3, 1, 7b) con los
// sinónimos ya aplicados.
func Tokens(s string) []string {
	crudos := strings.FieldsFunc(Plegar(s), func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsDigit(r) })
	out := make([]string, 0, len(crudos))
	for i := 0; i < len(crudos); {
		w := crudos[i]
		if conNumero[w] && i+1 < len(crudos) && esNumeroCorto(crudos[i+1]) {
			out = append(out, w+strings.TrimLeft(crudos[i+1], "0"))
			i += 2
			continue
		}
		avance := 1
		for _, f := range frases[w] {
			if i+len(f.tokens) <= len(crudos) && slices.Equal(crudos[i:i+len(f.tokens)], f.tokens) {
				w, avance = f.canon, len(f.tokens)
				break
			}
		}
		i += avance
		if utf8.RuneCountInString(w) < 2 && !unicode.IsDigit([]rune(w)[0]) {
			continue
		}
		out = append(out, w)
	}
	return out
}

func esNumeroCorto(w string) bool {
	if len(w) == 0 || len(w) > 2 {
		return false
	}
	for _, r := range w {
		if r < '0' || r > '9' {
			return false
		}
	}
	return w != "0" && w != "00"
}

var vacias = conjunto(`de la que el en y a los del se las por un para con no una su al lo como mas pero sus le ya o
este si porque esta entre cuando muy sin sobre tambien me hasta hay donde quien desde todo nos durante todos uno les
ni contra otros ese eso ante ellos e esto mi antes algunos unos yo otro otras otra tanto esa estos mucho
quienes nada muchos cual poco ella estar estas algunas algo nosotros mis tu te ti tus ellas
esos esas estoy estamos estan estaba he has ha hemos han haya habia hubo soy eres es somos son sea sera seria era eran
fue fueron tengo tienes tiene tenemos tienen tenga tenia
hago hace hacer haces hacemos puedo puede puedes pueden podria quiero quisiera necesito necesita saber sabes alguien
ayuda ayudame ayudar porfa favor gracias hola oye bueno pues osea tipo cosa cosas forma manera q k xq pq
cuales cuanto cuanta cuantos cuantas que como cual donde cuando quien por porque para sirve sirven significa
explica explicame dime decir dijo dice vimos vemos ver vi clase sesion curso profe profesor tutor instructor
entonces okay ok aqui ahi alli aca alla vamos voy va van ir esto eh mm mhm ah digamos verdad bien si no ya listo
algun alguna debo debe deberia tengo usar uso usa utilizar`)

func conjunto(s string) map[string]bool {
	m := map[string]bool{}
	for _, w := range strings.Fields(s) {
		m[w] = true
	}
	return m
}

// Raiz reduce una palabra plegada a su raíz ligera: plural, género, «-mente», «-ación», gerundio,
// infinitivo y participio, con longitudes mínimas. Lo que lleva dígitos no se toca.
func Raiz(w string) string {
	for _, r := range w {
		if !unicode.IsLetter(r) {
			return w
		}
	}
	largo := utf8.RuneCountInString
	if largo(w) <= 3 {
		return w
	}
	quitar := func(s, suf string, min int) (string, bool) {
		if strings.HasSuffix(s, suf) && largo(s)-largo(suf) >= min {
			return s[:len(s)-len(suf)], true
		}
		return s, false
	}
	if s, ok := quitar(w, "mente", 4); ok {
		w = s
	}
	switch {
	case strings.HasSuffix(w, "ces") && largo(w) > 4:
		w = w[:len(w)-3] + "z"
	case strings.HasSuffix(w, "iones") && largo(w) > 6:
		w = w[:len(w)-2]
	case strings.HasSuffix(w, "es") && largo(w) > 4 && esConsonante(w[len(w)-3]):
		w = w[:len(w)-2]
	case strings.HasSuffix(w, "s") && largo(w) > 3 && !strings.HasSuffix(w, "ss") && !strings.HasSuffix(w, "us"):
		w = w[:len(w)-1]
	}
	for _, r := range []struct {
		suf string
		min int
	}{
		{"aciones", 4}, {"acion", 4}, {"amiento", 4}, {"imiento", 4},
		{"ando", 4}, {"iendo", 4},
		{"ado", 5}, {"ada", 5}, {"ido", 5}, {"ida", 5},
		{"ar", 4}, {"er", 4}, {"ir", 4},
	} {
		if s, ok := quitar(w, r.suf, r.min); ok {
			return s
		}
	}
	for _, v := range []string{"a", "o", "e"} {
		if s, ok := quitar(w, v, 4); ok {
			return s
		}
	}
	return w
}

func esConsonante(b byte) bool {
	return b >= 'a' && b <= 'z' && !strings.ContainsRune("aeiou", rune(b))
}

// Terminos es el analizador del índice y de la consulta: tokens sin palabras vacías, en raíz.
func Terminos(s string) []string {
	var out []string
	for _, w := range Tokens(s) {
		if vacias[w] {
			continue
		}
		out = append(out, Raiz(w))
	}
	return out
}
