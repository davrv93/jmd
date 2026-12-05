package calificador

import (
	"fmt"
	"regexp"
	"sort"
	"strings"

	"github.com/davrv93/jmd/lms/api/internal/content"
)

// ResReglas es lo que sacó un texto frente a una lista de reglas.
type ResReglas struct {
	Ganado   float64 // puntos de las reglas cumplidas
	Total    float64 // puntos de todas las reglas (los vetos no suman)
	Veto     bool    // alguna regla de 0 puntos no se cumplió: la pregunta vale 0
	Feedback []string
}

// Fraccion es lo ganado sobre el total (0 si no hay reglas que puntúen).
func (r ResReglas) Fraccion() float64 {
	if r.Total <= 0 {
		return 0
	}
	return r.Ganado / r.Total
}

// cumple evalúa todas las condiciones de una regla sobre el texto original y el normalizado.
func cumple(r content.Rule, original, norm string) bool {
	if len(r.Any) > 0 {
		hay := false
		for _, t := range r.Any {
			if contiene(norm, Normalizar(t)) {
				hay = true
				break
			}
		}
		if !hay {
			return false
		}
	}
	for _, t := range r.Must {
		if !contiene(norm, Normalizar(t)) {
			return false
		}
	}
	for _, t := range r.Forbid {
		if prohibido(original, norm, t) {
			return false
		}
	}
	if r.RegexRE != nil && !r.RegexRE.MatchString(norm) {
		return false
	}
	if r.MinWords > 0 && palabras(original) < r.MinWords {
		return false
	}
	return true
}

// prohibido dice si el texto trae el término vetado. Si el término lleva tildes («no sé») se exige la
// misma tilde en el texto: sin ella, «no se manda» contaría como «no sé» y vetaría una respuesta buena.
func prohibido(original, norm, termino string) bool {
	if n := Normalizar(termino); strings.ToLower(strings.Join(strings.Fields(termino), " ")) != n {
		return contiene(strings.ToLower(strings.Join(strings.Fields(original), " ")), strings.ToLower(strings.Join(strings.Fields(termino), " ")))
	}
	return contiene(norm, Normalizar(termino))
}

// Reglas aplica las reglas (any/must/forbid/regex/min_words) a un texto. Las expresiones regulares y los
// términos se comparan contra el texto normalizado (minúsculas, sin tildes).
func Reglas(rules []content.Rule, original string) ResReglas {
	norm := Normalizar(original)
	var res ResReglas
	for _, r := range rules {
		ok := cumple(r, original, norm)
		if r.Points > 0 {
			res.Total += r.Points
			if ok {
				res.Ganado += r.Points
			}
		}
		if ok {
			continue
		}
		if r.Points == 0 {
			res.Veto = true
		}
		msg := strings.TrimSpace(r.Msg)
		if msg == "" {
			msg = "No se cumple una de las condiciones pedidas."
		}
		res.Feedback = append(res.Feedback, msg)
	}
	return res
}

// ResPlantilla es el resultado de revisar las secciones obligatorias.
type ResPlantilla struct {
	Hay, Total int
	Faltan     []string
}

// Fraccion es la parte de secciones presentes y con contenido.
func (r ResPlantilla) Fraccion() float64 {
	if r.Total == 0 {
		return 0
	}
	return float64(r.Hay) / float64(r.Total)
}

func patronSeccion(etiqueta string) *regexp.Regexp {
	n := guiones.Replace(Normalizar(etiqueta))
	conDosPuntos := strings.HasSuffix(n, ":")
	n = strings.TrimRight(n, ": ")
	pre := `(?:^|[^\p{L}\p{N}])`
	core := regexp.QuoteMeta(n)
	if conDosPuntos {
		return regexp.MustCompile(pre + `(` + core + `)\s*[:\-]`)
	}
	return regexp.MustCompile(pre + `(` + core + `)(?:[^\p{L}\p{N}]|$)`)
}

// Plantilla revisa que cada sección pedida («Problema:», «Solución:») aparezca y traiga algo escrito
// después, hasta la siguiente sección o el final. Sin tildes ni mayúsculas.
func Plantilla(etiquetas []string, original string) ResPlantilla {
	norm := guiones.Replace(Normalizar(original))
	type hallazgo struct{ ini, fin int }
	halladas := make([]*hallazgo, len(etiquetas))
	for i, e := range etiquetas {
		if m := patronSeccion(e).FindStringSubmatchIndex(norm); m != nil {
			halladas[i] = &hallazgo{ini: m[2], fin: m[1]}
		}
	}
	var inicios []int
	for _, h := range halladas {
		if h != nil {
			inicios = append(inicios, h.ini)
		}
	}
	sort.Ints(inicios)
	res := ResPlantilla{Total: len(etiquetas)}
	for i, h := range halladas {
		if h == nil {
			res.Faltan = append(res.Faltan, etiquetas[i])
			continue
		}
		fin := len(norm)
		for _, ini := range inicios {
			if ini > h.ini {
				fin = ini
				break
			}
		}
		cuerpo := ""
		if h.fin < fin {
			cuerpo = norm[h.fin:fin]
		}
		// «Problema: -» no cuenta: hace falta alguna palabra de verdad.
		if palabras(strings.TrimLeft(cuerpo, ": -")) == 0 {
			res.Faltan = append(res.Faltan, etiquetas[i])
			continue
		}
		res.Hay++
	}
	return res
}

func feedbackPlantilla(r ResPlantilla) []string {
	if len(r.Faltan) == 0 {
		return nil
	}
	var etq []string
	for _, f := range r.Faltan {
		etq = append(etq, "«"+f+"»")
	}
	return []string{fmt.Sprintf("Falta escribir %s con su contenido.", strings.Join(etq, ", "))}
}
