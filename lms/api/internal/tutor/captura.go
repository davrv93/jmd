package tutor

import (
	"regexp"
	"strings"
	"unicode"
	"unicode/utf8"
)

// Captura de pantalla → consulta. El OCR de una interfaz devuelve mucho ruido (menús, iconos leídos como
// letras, rutas, la hora del sistema). Aquí se queda lo que sirve para buscar en el curso: primero las
// líneas que parecen un error o un comando, después las líneas con palabras de verdad, hasta un tope.

// MaxConsultaCaptura es el tope de caracteres que la captura aporta a la consulta.
const MaxConsultaCaptura = 420

// MaxLeidoVisible es cuánto del texto leído se le devuelve al alumno para que vea qué entendió Mime.
const MaxLeidoVisible = 700

var (
	reSenal     = regexp.MustCompile(`(?i)\b(error|errno|exception|traceback|failed|fail|fatal|denied|refused|not found|no such|cannot|can't|unable|invalid|undefined|missing|timeout|warning|warn|panic|syntaxerror|typeerror|referenceerror|modulenotfounderror|importerror|permission|unauthorized|forbidden|econnrefused|enoent|eacces|exit code|status [45]\d\d|not configured|configured|required|no se pudo|no se encontr|no existe|denegado|fall[oó]|inv[aá]lid)`)
	reComando   = regexp.MustCompile(`(?i)^\s*(\$|>|#|PS [A-Z]:|❯|➜)?\s*(npm|npx|pnpm|bun|node|pip|pip3|python|python3|uv|go|git|docker|curl|ssh|claude|opencode|ollama|deepseek|dsh|cd|ls|mkdir|chmod|brew|apt|winget)\b`)
	reBlancoOCR = regexp.MustCompile(`\s+`)
)

// LimpiarOCR deja las líneas legibles del texto que leyó el OCR (sin duplicados ni basura).
func LimpiarOCR(leido string) []string {
	var out []string
	vistas := map[string]bool{}
	for _, l := range strings.Split(leido, "\n") {
		l = strings.TrimSpace(reBlancoOCR.ReplaceAllString(l, " "))
		if !legible(l) {
			continue
		}
		k := Plegar(l)
		if vistas[k] {
			continue
		}
		vistas[k] = true
		out = append(out, l)
	}
	return out
}

// legible: al menos dos palabras de 3+ letras, o un comando, y más letras que símbolos.
func legible(l string) bool {
	if utf8.RuneCountInString(l) < 4 {
		return false
	}
	letras, otros, palabras, run := 0, 0, 0, 0
	for _, r := range l {
		switch {
		case unicode.IsLetter(r):
			letras++
			run++
			continue
		case unicode.IsDigit(r), unicode.IsSpace(r):
		default:
			otros++
		}
		if run >= 3 {
			palabras++
		}
		run = 0
	}
	if run >= 3 {
		palabras++
	}
	if letras < otros {
		return false
	}
	return palabras >= 2 || (palabras >= 1 && reComando.MatchString(l))
}

func unir(q string, lineas []string) string {
	var b strings.Builder
	for _, l := range lineas {
		if b.Len()+len(l)+1 > MaxConsultaCaptura {
			if b.Len() == 0 { // una sola línea larguísima: se corta
				b.WriteString(recortar(l, MaxConsultaCaptura))
			}
			break
		}
		if b.Len() > 0 {
			b.WriteByte('\n')
		}
		b.WriteString(l)
	}
	switch {
	case b.Len() == 0:
		return q
	case q == "":
		return b.String()
	}
	return q + "\n" + b.String()
}

// LeidoVisible es el texto limpio de la captura que se le muestra al alumno.
func LeidoVisible(leido string) string {
	return recortar(strings.Join(LimpiarOCR(leido), "\n"), MaxLeidoVisible)
}

// SoloConocidas deja de la consulta las palabras que aparecen en el material del curso. Sirve para las
// capturas: nombres de archivo, rutas y basura del OCR no están en ningún fragmento y, como pesan con el
// IDF máximo, hunden la cobertura de lo que sí importa. Devuelve "" si quedan menos de dos términos, para
// no responder por una sola palabra suelta. No se usa con preguntas escritas: ahí lo desconocido es la
// señal de que el tema no está en el curso.
func (ix *Indice) SoloConocidas(q string) string { return ix.soloConocidas(q, 2) }

func (ix *Indice) soloConocidas(q string, minimo int) string {
	var lineas []string
	terminos := map[string]bool{}
	for _, l := range strings.Split(q, "\n") {
		var ws []string
		for _, w := range strings.Fields(l) {
			conocida := false
			for _, t := range Terminos(w) {
				if len(ix.texto.post[t]) > 0 || len(ix.titulo.post[t]) > 0 {
					conocida = true
					terminos[t] = true
				}
			}
			if conocida {
				ws = append(ws, w)
			}
		}
		if len(ws) > 0 {
			lineas = append(lineas, strings.Join(ws, " "))
		}
	}
	if len(terminos) < minimo {
		return ""
	}
	return strings.Join(lineas, "\n")
}

// MejorConsultaCaptura elige con qué buscar a partir de una captura: prueba el bloque de errores y
// comandos, todo el texto, cada línea suelta y cada par de líneas vecinas (siempre solo con palabras que
// existen en el curso) y se queda con la primera que el índice respalda, en ese orden. "" = ninguna
// alcanza el umbral de respuesta. La pregunta escrita, si hay, acompaña a cada intento.
//
// Una línea suelta de interfaz («Escribe un mensaje», «Iniciar sesión») coincide con cualquier curso, así
// que sin pregunta escrita pide al menos 3 términos conocidos; los errores y comandos bastan con 2.
func (ix *Indice) MejorConsultaCaptura(pregunta, leido string) string {
	lineas := LimpiarOCR(leido)
	var prio, resto []string
	for _, l := range lineas {
		if reSenal.MatchString(l) || reComando.MatchString(l) {
			prio = append(prio, l)
		} else {
			resto = append(resto, l)
		}
	}
	orden := append(append([]string{}, prio...), resto...)
	q := strings.TrimSpace(pregunta)
	type intento struct {
		ls     []string
		minimo int
	}
	flojo := 3
	if q != "" {
		flojo = 2
	}
	var cand []intento
	if len(prio) > 0 {
		cand = append(cand, intento{prio, 2})
	}
	cand = append(cand, intento{orden, flojo})
	for _, l := range prio {
		cand = append(cand, intento{[]string{l}, 2})
	}
	for _, l := range resto {
		cand = append(cand, intento{[]string{l}, flojo})
	}
	for i := 0; i+1 < len(lineas); i++ {
		cand = append(cand, intento{lineas[i : i+2], flojo})
	}
	vistas := map[string]bool{}
	for _, it := range cand {
		c := ix.soloConocidas(unir("", it.ls), it.minimo)
		if c == "" || vistas[c] {
			continue
		}
		vistas[c] = true
		if q != "" {
			c = q + "\n" + c
		}
		// Solo si responde el material escrito: las grabaciones hablan de todo (contraseñas, Windows,
		// visualizaciones) y una interfaz cualquiera siempre encuentra un minuto parecido.
		if con := ix.Consultar(c, 3); con.Responde && len(con.Escritos) > 0 {
			return c
		}
	}
	return ""
}
