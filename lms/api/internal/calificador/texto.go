// Package calificador califica ejercicios del LMS sin intervención humana: preguntas cerradas, reglas,
// plantilla, embedding (con respaldo léxico) y OCR de la captura. Son funciones puras salvo las llamadas
// a Embedder y OCR, que se inyectan, de modo que todo se prueba sin red ni tesseract.
package calificador

import (
	"regexp"
	"strings"
	"unicode"

	"golang.org/x/text/unicode/norm"
)

// Normalizar pasa a minúsculas, quita tildes y diéresis (la ñ queda n) y colapsa los espacios.
func Normalizar(s string) string {
	var b strings.Builder
	b.Grow(len(s))
	for _, r := range norm.NFD.String(s) {
		switch {
		case unicode.Is(unicode.Mn, r):
			continue
		case unicode.IsSpace(r) || r == ' ':
			b.WriteRune(' ')
		default:
			b.WriteRune(unicode.ToLower(r))
		}
	}
	return strings.Join(strings.Fields(b.String()), " ")
}

// sinEspacios quita todos los espacios (para comparar «hogar 20» con «hogar20»).
func sinEspacios(s string) string {
	return strings.Map(func(r rune) rune {
		if unicode.IsSpace(r) {
			return -1
		}
		return r
	}, s)
}

// contiene dice si el texto ya normalizado trae el término (normalizado) al comienzo de una palabra:
// «certificado» encuentra «certificados», pero «ose» no encuentra «rose». Si el término empieza con un
// símbolo (#KI-) no se exige límite a la izquierda.
func contiene(texto, termino string) bool {
	if termino == "" {
		return false
	}
	suelta := !esAlfanum([]rune(termino)[0])
	desde := 0
	for {
		i := strings.Index(texto[desde:], termino)
		if i < 0 {
			return false
		}
		i += desde
		if suelta || i == 0 {
			return true
		}
		if prev := []rune(texto[:i]); !esAlfanum(prev[len(prev)-1]) {
			return true
		}
		desde = i + 1
		if desde >= len(texto) {
			return false
		}
	}
}

func esAlfanum(r rune) bool { return unicode.IsLetter(r) || unicode.IsDigit(r) }

// palabras cuenta las palabras reales (con alguna letra o número).
func palabras(s string) int {
	n := 0
	for _, w := range strings.Fields(s) {
		for _, r := range w {
			if esAlfanum(r) {
				n++
				break
			}
		}
	}
	return n
}

var guiones = strings.NewReplacer("–", "-", "—", "-", "−", "-", "‐", "-", "‑", "-", "‒", "-")

// plegarOCR normaliza un texto para compararlo con lo que lee el OCR, que confunde i/l/1/|, o/0 y los
// guiones largos, y a veces parte o une palabras: se pliegan esas confusiones y se quitan los espacios.
func plegarOCR(s string) string {
	s = guiones.Replace(Normalizar(s))
	s = strings.Map(func(r rune) rune {
		switch r {
		case 'l', '1', '|', '!':
			return 'i'
		case '0':
			return 'o'
		case ' ', '\n', '\t':
			return -1
		}
		return r
	}, s)
	return s
}

var reSeparador = regexp.MustCompile(`[^\p{L}\p{N}]+`)

var paradas = func() map[string]bool {
	m := map[string]bool{}
	for _, w := range strings.Fields(`a al algo ante aqui as asi aun aunque cada como con contra cual cuando de del desde donde durante e el ella ellas ellos en entre era eran es esa esas ese eso esos esta estan estar este esto estos fue fueron ha han hasta hay la las le les lo los mas me mi mis mucho muy ni no nos nuestro o otra otro para pero poco por porque que quien se sea ser si sin sobre son su sus tambien tan te tiene tienen todo tu tus un una unas uno unos y ya yo`) {
		m[w] = true
	}
	return m
}()

// fichas parte un texto normalizado en raíces: sin palabras vacías y recortadas a 5 letras, lo bastante
// para que «certificado» y «certificación», o «firma» y «firmar», cuenten como la misma.
func fichas(texto string) []string {
	var out []string
	for _, w := range reSeparador.Split(Normalizar(texto), -1) {
		if len(w) < 2 || paradas[w] {
			continue
		}
		if r := []rune(w); len(r) > 5 {
			w = string(r[:5])
		}
		out = append(out, w)
	}
	return out
}

func redondear(v float64) float64 {
	if v < 0 {
		return -redondear(-v)
	}
	return float64(int64(v*100+0.5)) / 100
}
