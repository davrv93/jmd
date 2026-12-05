package calificador

import (
	"encoding/json"
	"fmt"
	"sort"
	"strings"

	"github.com/davrv93/jmd/lms/api/internal/content"
)

// indices lee la respuesta de una pregunta de opciones: 1 o [1] o [0,2]. ok=false si no es eso.
func indices(raw json.RawMessage) (out []int, ok bool) {
	if len(raw) == 0 || string(raw) == "null" {
		return nil, true
	}
	var uno int
	if json.Unmarshal(raw, &uno) == nil {
		return []int{uno}, true
	}
	var varios []int
	if json.Unmarshal(raw, &varios) == nil {
		return varios, true
	}
	return nil, false
}

// texto lee la respuesta de una pregunta corta o abierta.
func texto(raw json.RawMessage) (string, bool) {
	if len(raw) == 0 || string(raw) == "null" {
		return "", true
	}
	var s string
	if json.Unmarshal(raw, &s) == nil {
		return s, true
	}
	var n json.Number
	if json.Unmarshal(raw, &n) == nil {
		return n.String(), true
	}
	return "", false
}

// MaxCaracteres es el largo máximo de una respuesta de texto.
const MaxCaracteres = 8000

// ValidarRespuesta dice si la respuesta tiene la forma que pide la pregunta (índices en rango, texto).
func ValidarRespuesta(q *content.Question, raw json.RawMessage) error {
	switch q.Type {
	case content.QSingle, content.QMultiple:
		idx, ok := indices(raw)
		if !ok {
			return fmt.Errorf("la respuesta de %s debe ser un índice o una lista de índices", q.ID)
		}
		if q.Type == content.QSingle && len(idx) > 1 {
			return fmt.Errorf("%s admite una sola opción", q.ID)
		}
		for _, i := range idx {
			if i < 0 || i >= len(q.Options) {
				return fmt.Errorf("%s: la opción %d no existe", q.ID, i)
			}
		}
	default:
		t, ok := texto(raw)
		if !ok {
			return fmt.Errorf("la respuesta de %s debe ser un texto", q.ID)
		}
		if len([]rune(t)) > MaxCaracteres {
			return fmt.Errorf("la respuesta de %s es demasiado larga (máximo %d caracteres)", q.ID, MaxCaracteres)
		}
	}
	return nil
}

// CalificarUnica: todo o nada.
func CalificarUnica(q *content.Question, raw json.RawMessage) Criterio {
	c := Criterio{ID: q.ID, Max: q.Points}
	idx, _ := indices(raw)
	switch {
	case len(idx) == 0:
		c.Feedback = []string{"Sin respuesta."}
	case idx[0] == q.AnswerIdx[0]:
		c.Points = q.Points
		c.Feedback = []string{"Correcto."}
	default:
		c.Feedback = []string{"Incorrecto."}
	}
	agregarExplicacion(&c, q)
	c.cerrar()
	return c
}

// CalificarMultiple es proporcional: suma cada correcta marcada y resta cada incorrecta marcada, sin bajar de 0.
func CalificarMultiple(q *content.Question, raw json.RawMessage) Criterio {
	c := Criterio{ID: q.ID, Max: q.Points}
	idx, _ := indices(raw)
	if len(idx) == 0 {
		c.Feedback = []string{"Sin respuesta."}
		agregarExplicacion(&c, q)
		c.cerrar()
		return c
	}
	buenas := map[int]bool{}
	for _, i := range q.AnswerIdx {
		buenas[i] = true
	}
	marcadas := map[int]bool{}
	var aciertos, errores int
	for _, i := range idx {
		if marcadas[i] {
			continue
		}
		marcadas[i] = true
		if buenas[i] {
			aciertos++
		} else {
			errores++
		}
	}
	faltan := len(buenas) - aciertos
	frac := float64(aciertos-errores) / float64(len(buenas))
	if frac < 0 {
		frac = 0
	}
	c.Points = q.Points * frac
	if errores == 0 && faltan == 0 {
		c.Feedback = []string{"Correcto: marcaste todas las opciones que eran."}
	} else {
		partes := []string{fmt.Sprintf("Acertaste %d de %d.", aciertos, len(buenas))}
		if errores > 0 {
			partes = append(partes, fmt.Sprintf("Marcaste %d que no eran y cada una resta.", errores))
		}
		if faltan > 0 {
			partes = append(partes, fmt.Sprintf("Te faltó marcar %d.", faltan))
		}
		c.Feedback = []string{strings.Join(partes, " ")}
	}
	agregarExplicacion(&c, q)
	c.cerrar()
	return c
}

// CalificarCorta compara contra las respuestas aceptadas sin tildes, mayúsculas ni espacios de más
// (también sin espacios del todo: «hogar 20» vale «HOGAR20») o contra la regex de la pregunta, que se
// aplica al texto normalizado.
func CalificarCorta(q *content.Question, raw json.RawMessage) Criterio {
	c := Criterio{ID: q.ID, Max: q.Points}
	resp, _ := texto(raw)
	n := Normalizar(resp)
	if n == "" {
		c.Feedback = []string{"Sin respuesta."}
		agregarExplicacion(&c, q)
		c.cerrar()
		return c
	}
	n = strings.Trim(n, " .,;:!¡¿?\"'«»")
	ok := false
	for _, a := range q.AnswerText {
		an := strings.Trim(Normalizar(a), " .,;:!¡¿?\"'«»")
		if n == an || sinEspacios(n) == sinEspacios(an) {
			ok = true
			break
		}
	}
	if !ok && q.RegexRE != nil && q.RegexRE.MatchString(n) {
		ok = true
	}
	if ok {
		c.Points = q.Points
		c.Feedback = []string{"Correcto."}
	} else {
		c.Feedback = []string{"Incorrecto."}
	}
	agregarExplicacion(&c, q)
	c.cerrar()
	return c
}

// agregarExplicacion añade el «explain» de la pregunta (ya calificada; nunca la respuesta).
func agregarExplicacion(c *Criterio, q *content.Question) {
	if e := strings.TrimSpace(q.Explain); e != "" {
		c.Feedback = append(c.Feedback, e)
	}
}

// ordenar deja los criterios en el orden de las preguntas del ejercicio y la captura al final.
func ordenar(detalle []Criterio, ex *content.Exercise) {
	pos := map[string]int{"photo": len(ex.Questions)}
	for i, q := range ex.Questions {
		pos[q.ID] = i
	}
	sort.SliceStable(detalle, func(i, j int) bool { return pos[detalle[i].ID] < pos[detalle[j].ID] })
}
