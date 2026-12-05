package tutor

import (
	"context"
	_ "embed"
	"fmt"
	"os"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
)

// Redacción opcional con un LLM y su guarda de fidelidad. El modelo solo ve los fragmentos citados y
// la pregunta; lo que escribe se descarta (y queda la respuesta extractiva) si:
//   - trae una cifra que no está en los fragmentos ni en la pregunta («casi 24 años» cuando el
//     fragmento dice «23 años y 10 meses»: así se hizo en el chatbot v2);
//   - nombra algo (Mayúscula a media frase, código entre `…`, archivo, comando, palabra con dígitos,
//     URL) que no aparece en los fragmentos ni en la pregunta;
//   - cita un fragmento [n] que no existe, o no cita ninguno;
//   - dice que no lo sabe (NO_ESTA) o se pasa de largo.

const (
	maxRedaccion   = 900 // caracteres
	plazoRedaccion = 12 * time.Second
)

const sistemaTutor = `Eres el tutor de un curso de JMD Learning. Respondes la pregunta de un alumno SOLO con lo que dicen los fragmentos numerados del material del curso.
Reglas:
- Español claro, de 2 a 4 frases, sin saludos ni relleno.
- Después de cada dato, cita su fragmento entre corchetes: [1], [2].
- No agregues cifras, comandos, nombres de archivos, herramientas ni personas que no estén en los fragmentos.
- Si los fragmentos no responden la pregunta, escribe exactamente: NO_ESTA`

// La «voz» (personalidad de la mascota) va en un archivo aparte para cambiarla sin tocar las reglas:
// voz.md embebido por defecto, o <datos>/tutor/voz.md si existe. Solo cambia el tono; las reglas de
// sistemaTutor van antes y mandan, y la guarda de fidelidad se aplica igual.
//
//go:embed voz.md
var vozPorDefecto string

const maxVoz = 2000 // caracteres; una voz más larga se recorta

// LeerVoz devuelve la voz de ruta, o la embebida si ruta está vacía o no existe.
func LeerVoz(ruta string) string {
	v := vozPorDefecto
	if ruta != "" {
		if b, err := os.ReadFile(ruta); err == nil {
			v = string(b)
		}
	}
	v = strings.TrimSpace(v)
	if utf8.RuneCountInString(v) > maxVoz {
		v = string([]rune(v)[:maxVoz])
	}
	return v
}

// PromptSistema arma el prompt del redactor: reglas primero y, si hay, la voz.
func PromptSistema(voz string) string {
	voz = strings.TrimSpace(voz)
	if voz == "" {
		return sistemaTutor
	}
	return sistemaTutor + "\n\nVoz (solo cambia el tono; si choca con las reglas de arriba, mandan las reglas):\n" + voz
}

func redactarConGuarda(ctx context.Context, red Redactor, voz, pregunta string, fuentes []Fuente) (string, string) {
	var b strings.Builder
	fmt.Fprintf(&b, "Pregunta del alumno: %s\n\nFragmentos:\n", strings.TrimSpace(pregunta))
	var fuenteTexto strings.Builder
	for _, f := range fuentes {
		fmt.Fprintf(&b, "[%d] (%s) %s\n%s\n\n", f.N, f.Cita, f.Titulo, f.Extracto)
		fuenteTexto.WriteString(f.Titulo + "\n" + f.Extracto + "\n" + f.Cita + "\n")
	}
	ctx, cancelar := context.WithTimeout(ctx, plazoRedaccion)
	defer cancelar()
	texto, err := red(ctx, PromptSistema(voz), b.String())
	if err != nil {
		return "", "el modelo no respondió"
	}
	texto = strings.TrimSpace(texto)
	nums := map[int]bool{}
	for _, f := range fuentes {
		nums[f.N] = true
	}
	if motivo := Guarda(texto, pregunta+"\n"+fuenteTexto.String(), nums); motivo != "" {
		return "", motivo
	}
	return texto, ""
}

var (
	reCifra    = regexp.MustCompile(`\d+(?:[.,:]\d+)*`)
	reCita     = regexp.MustCompile(`\[(\d+)\]`)
	reCodigo   = regexp.MustCompile("`([^`]+)`")
	reURL      = regexp.MustCompile(`https?://[^\s)\]»"]+`)
	reArchivo  = regexp.MustCompile(`\b[\w.-]+\.(?:md|json|py|js|ts|tsx|yaml|yml|sh|env|html|css|go|txt|zip|pdf|png)\b`)
	reConDigit = regexp.MustCompile(`\b[\p{L}_-]*\d[\p{L}\d_.:-]*\b`)
)

// Guarda devuelve "" si el texto es fiel a las fuentes, o el motivo para descartarlo.
func Guarda(texto, fuentes string, citables map[int]bool) string {
	if texto == "" || strings.Contains(texto, "NO_ESTA") {
		return "el modelo dijo que no está en los fragmentos"
	}
	if utf8.RuneCountInString(texto) > maxRedaccion {
		return "respuesta demasiado larga"
	}
	citas := reCita.FindAllStringSubmatch(texto, -1)
	if len(citas) == 0 {
		return "la respuesta no cita ningún fragmento"
	}
	for _, c := range citas {
		n, _ := strconv.Atoi(c[1])
		if !citables[n] {
			return fmt.Sprintf("cita el fragmento [%d], que no existe", n)
		}
	}
	sinCitas := reCita.ReplaceAllString(texto, " ")
	base := Plegar(fuentes)
	baseCompacta := compactar(base)
	esta := func(s string) bool {
		p := Plegar(strings.TrimSpace(s))
		return p == "" || strings.Contains(base, p) || strings.Contains(baseCompacta, compactar(p))
	}
	cifrasFuente := map[string]bool{}
	for _, c := range reCifra.FindAllString(base, -1) {
		cifrasFuente[normalCifra(c)] = true
	}
	for _, c := range reCifra.FindAllString(sinCitas, -1) {
		if !cifrasFuente[normalCifra(c)] {
			return fmt.Sprintf("la cifra «%s» no está en las fuentes", c)
		}
	}
	for _, re := range []*regexp.Regexp{reURL, reCodigo, reArchivo, reConDigit} {
		for _, m := range re.FindAllStringSubmatch(sinCitas, -1) {
			v := m[len(m)-1]
			if !esta(v) {
				return fmt.Sprintf("«%s» no está en las fuentes", v)
			}
		}
	}
	for _, n := range nombresPropios(sinCitas) {
		if !esta(n) {
			return fmt.Sprintf("«%s» no está en las fuentes", n)
		}
	}
	return ""
}

func normalCifra(c string) string { return strings.ReplaceAll(strings.TrimRight(c, ".,:"), ",", ".") }

func compactar(s string) string {
	return strings.Map(func(r rune) rune {
		if unicode.IsLetter(r) || unicode.IsDigit(r) {
			return r
		}
		return -1
	}, s)
}

// nombresPropios: palabras con mayúscula que no abren frase (OpenCode, Evolution, Lit…) y siglas.
func nombresPropios(t string) []string {
	var out []string
	inicio := true
	for _, w := range strings.Fields(t) {
		limpia := strings.Trim(w, "¿¡.,;:!?()«»\"'*-")
		r, _ := utf8.DecodeRuneInString(limpia)
		if limpia != "" && unicode.IsUpper(r) && !inicio && utf8.RuneCountInString(limpia) > 1 {
			out = append(out, limpia)
		}
		inicio = strings.HasSuffix(w, ".") || strings.HasSuffix(w, ":") || strings.HasSuffix(w, "?") || strings.HasSuffix(w, "!")
	}
	return out
}
