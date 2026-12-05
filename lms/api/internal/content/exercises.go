package content

import (
	"bytes"
	"errors"
	"fmt"
	"io"
	"math"
	"regexp"
	"strings"
	"time"

	"gopkg.in/yaml.v3"
)

// Ejercicios autocalificados: courses/<slug>/exercises/<id>.md. El formato y la API están en
// lms/api/EJERCICIOS.md; el contrato original, en lms/PLAN_EJERCICIOS_AUTOCALIFICADOS.md.
//
// Todo lo que sirve para calificar (answer, explain, grading, regex, ocr) lleva json:"-": ningún
// handler debe poder serializar un ejercicio entero hacia el alumno por descuido.

// Tipos de ejercicio.
const (
	KindQuiz     = "quiz"
	KindPractica = "practica"
)

// Tipos de pregunta.
const (
	QSingle   = "single"
	QMultiple = "multiple"
	QShort    = "short"
	QOpen     = "open"
)

// Modos de la evidencia (foto).
const (
	FotoRequerida = "required"
	FotoOpcional  = "optional"
	FotoNinguna   = "none"
)

// Exercise es un quiz o una práctica con simulador. El enunciado va en el cuerpo Markdown.
type Exercise struct {
	ID        string     `yaml:"id" json:"id"`
	Title     string     `yaml:"title" json:"title"`
	LessonID  string     `yaml:"lesson" json:"lesson_id"`
	Kind      string     `yaml:"kind" json:"kind"`         // quiz | practica
	Points    float64    `yaml:"points" json:"points"`     // total; 0 = suma de las partes
	Attempts  int        `yaml:"attempts" json:"attempts"` // 0 = sin límite; vale el mejor
	Published bool       `yaml:"published" json:"published"`
	DueAt     *time.Time `yaml:"due_at" json:"due_at"`
	Simulator *Simulator `yaml:"simulator" json:"simulator"`
	Questions []Question `yaml:"questions" json:"-"`
	Evidence  *Evidence  `yaml:"evidence" json:"-"`

	CourseID  string `yaml:"-" json:"course_id"`
	BodyMD    string `yaml:"-" json:"-"`
	BodyHTML  string `yaml:"-" json:"description_html"`
	SourceRel string `yaml:"-" json:"-"`
}

// Simulator es el simulador web que el alumno abre para hacer la práctica.
type Simulator struct {
	Name string `yaml:"name" json:"name"`
	URL  string `yaml:"url" json:"url"`
}

// Question es una pregunta. Answer, Explain y Grading no viajan nunca al alumno antes de calificar.
type Question struct {
	ID      string   `yaml:"id" json:"id"`
	Type    string   `yaml:"type" json:"type"` // single | multiple | short | open
	Prompt  string   `yaml:"prompt" json:"prompt"`
	Options []string `yaml:"options" json:"options,omitempty"`
	// Answer son índices desde 0 (single/multiple) o textos aceptados (short). yaml.v3 los lee como int o string.
	Answer  []any    `yaml:"answer" json:"-"`
	Regex   string   `yaml:"regex" json:"-"` // short: expresión regular que también vale (sobre el texto normalizado)
	Points  float64  `yaml:"points" json:"points"`
	Explain string   `yaml:"explain" json:"-"`
	Grading *Grading `yaml:"grading" json:"-"` // open

	// Respuestas ya tipadas al cargar.
	AnswerIdx  []int          `yaml:"-" json:"-"`
	AnswerText []string       `yaml:"-" json:"-"`
	RegexRE    *regexp.Regexp `yaml:"-" json:"-"`
}

// Grading configura la calificación de una pregunta abierta: tres motores y sus pesos.
type Grading struct {
	Reference []string `yaml:"reference" json:"-"` // respuestas modelo (embedding)
	Template  []string `yaml:"template" json:"-"`  // secciones o campos obligatorios, p. ej. «Problema:»
	Rules     []Rule   `yaml:"rules" json:"-"`
	Weights   *Weights `yaml:"weights" json:"-"` // nil = todos los motores presentes pesan igual
}

// Weights son los pesos de los tres motores (≥ 0). Un peso 0, o un motor ausente, reparte su peso.
type Weights struct {
	Rules     float64 `yaml:"rules" json:"-"`
	Template  float64 `yaml:"template" json:"-"`
	Embedding float64 `yaml:"embedding" json:"-"`
}

// Rule es una condición sobre el texto. Se cumple si se cumplen TODAS las que lleva:
// any (al menos una), must (todas), forbid (ninguna), regex y min_words. Cumplida suma Points
// (relativos a los demás puntos de reglas de la pregunta); si no, muestra Msg. Con Points 0 la
// regla es un veto: si no se cumple, la pregunta entera vale 0 (p. ej. «no sé» → «respuesta vacía»).
type Rule struct {
	Any      []string       `yaml:"any" json:"-"`
	Must     []string       `yaml:"must" json:"-"`
	Forbid   []string       `yaml:"forbid" json:"-"`
	Regex    string         `yaml:"regex" json:"-"`
	MinWords int            `yaml:"min_words" json:"-"`
	Points   float64        `yaml:"points" json:"-"`
	Msg      string         `yaml:"msg" json:"-"`
	RegexRE  *regexp.Regexp `yaml:"-" json:"-"`
}

// Evidence es la captura del sistema que el alumno adjunta y las reglas que se le aplican al texto del OCR.
type Evidence struct {
	Photo  string   `yaml:"photo" json:"photo"` // required | optional | none
	Prompt string   `yaml:"prompt" json:"prompt"`
	Points float64  `yaml:"points" json:"points"`
	OCR    *OCRRule `yaml:"ocr" json:"-"`
	// Review: auto (por defecto) califica solo; fail deja la práctica «pendiente de revisión» si el OCR
	// no encontró todo (útil con interfaces oscuras, donde el OCR es ruidoso); always siempre la revisa el instructor.
	Review string `yaml:"review" json:"-"`
}

// OCRRule son los textos que debe mostrar la captura (se comparan sin tildes, sin mayúsculas y tolerando
// las confusiones típicas del OCR: l/1/| por i, 0 por o, guiones largos).
type OCRRule struct {
	Must   []string `yaml:"must" json:"-"`   // todas
	Any    []string `yaml:"any" json:"-"`    // al menos una
	Forbid []string `yaml:"forbid" json:"-"` // ninguna
}

// Vacía dice si no hay ninguna regla de OCR.
func (o *OCRRule) Vacia() bool {
	return o == nil || (len(o.Must) == 0 && len(o.Any) == 0 && len(o.Forbid) == 0)
}

// MaxPoints es el total del ejercicio: Points si viene, o la suma de las partes.
func (e *Exercise) MaxPoints() float64 {
	if e.Points > 0 {
		return e.Points
	}
	return e.SumaPartes()
}

// SumaPartes suma los puntos de las preguntas y de la evidencia (si se pide foto).
func (e *Exercise) SumaPartes() float64 {
	var t float64
	for _, q := range e.Questions {
		t += q.Points
	}
	if e.Evidence != nil && e.Evidence.Photo != FotoNinguna {
		t += e.Evidence.Points
	}
	return t
}

// PideFoto dice si el ejercicio admite captura (obligatoria u opcional).
func (e *Exercise) PideFoto() bool {
	return e.Evidence != nil && e.Evidence.Photo != FotoNinguna
}

// Question busca una pregunta por id.
func (e *Exercise) Question(id string) *Question {
	for i := range e.Questions {
		if e.Questions[i].ID == id {
			return &e.Questions[i]
		}
	}
	return nil
}

func loadExercise(path string) (*Exercise, error) {
	fm, body, err := readFrontMatter(path)
	if err != nil {
		return nil, err
	}
	// published vale true si falta la clave (como los ejemplos).
	e := Exercise{Published: true}
	// Estricto: una clave mal escrita en reglas o pesos cambiaría la nota en silencio.
	dec := yaml.NewDecoder(bytes.NewReader(fm))
	dec.KnownFields(true)
	if err := dec.Decode(&e); err != nil && !errors.Is(err, io.EOF) {
		return nil, fmt.Errorf("front matter: %w", err)
	}
	if e.ID == "" || e.Title == "" {
		return nil, errors.New("front matter: faltan id o title")
	}
	if err := e.validar(); err != nil {
		return nil, fmt.Errorf("ejercicio %s: %w", e.ID, err)
	}
	e.BodyMD = string(body)
	e.BodyHTML, err = render(body)
	if err != nil {
		return nil, err
	}
	return &e, nil
}

// validar revisa el ejercicio y deja tipadas las respuestas.
func (e *Exercise) validar() error {
	switch e.Kind {
	case "":
		if e.Evidence != nil || e.Simulator != nil {
			e.Kind = KindPractica
		} else {
			e.Kind = KindQuiz
		}
	case KindQuiz, KindPractica:
	default:
		return fmt.Errorf("kind %q no válido (quiz · practica)", e.Kind)
	}
	if e.Points < 0 || math.IsNaN(e.Points) {
		return errors.New("points no puede ser negativo")
	}
	if e.Attempts < 0 {
		return errors.New("attempts no puede ser negativo (0 = sin límite)")
	}
	if e.Simulator != nil && !strings.HasPrefix(e.Simulator.URL, "https://") && !strings.HasPrefix(e.Simulator.URL, "http://") && !strings.HasPrefix(e.Simulator.URL, "/") {
		return fmt.Errorf("simulator.url %q debe ser http(s) o una ruta absoluta", e.Simulator.URL)
	}
	if len(e.Questions) == 0 && !e.PideFoto() {
		return errors.New("sin preguntas ni evidencia: no hay nada que calificar")
	}
	seen := map[string]bool{}
	for i := range e.Questions {
		q := &e.Questions[i]
		if q.ID == "" {
			return fmt.Errorf("la pregunta %d no tiene id", i+1)
		}
		if seen[q.ID] {
			return fmt.Errorf("id de pregunta repetido: %s", q.ID)
		}
		seen[q.ID] = true
		if q.ID == "photo" {
			return errors.New(`el id de pregunta «photo» está reservado para la captura`)
		}
		if err := q.validar(); err != nil {
			return fmt.Errorf("pregunta %s: %w", q.ID, err)
		}
	}
	if ev := e.Evidence; ev != nil {
		switch ev.Photo {
		case "":
			ev.Photo = FotoRequerida
		case FotoRequerida, FotoOpcional, FotoNinguna:
		default:
			return fmt.Errorf("evidence.photo %q no válido (required · optional · none)", ev.Photo)
		}
		if ev.Points < 0 {
			return errors.New("evidence.points no puede ser negativo")
		}
		if ev.Points == 0 && ev.Photo != FotoNinguna {
			ev.Points = 10
		}
		switch ev.Review {
		case "":
			ev.Review = "auto"
		case "auto", "fail", "always":
		default:
			return fmt.Errorf("evidence.review %q no válido (auto · fail · always)", ev.Review)
		}
		if ev.OCR != nil {
			for _, grupo := range [][]string{ev.OCR.Must, ev.OCR.Any, ev.OCR.Forbid} {
				for _, t := range grupo {
					if strings.TrimSpace(t) == "" {
						return errors.New("evidence.ocr: hay un texto vacío")
					}
				}
			}
		}
	}
	return nil
}

func (q *Question) validar() error {
	if strings.TrimSpace(q.Prompt) == "" {
		return errors.New("falta prompt")
	}
	if q.Points < 0 || math.IsNaN(q.Points) {
		return errors.New("points no puede ser negativo")
	}
	if q.Points == 0 {
		q.Points = 1
	}
	switch q.Type {
	case QSingle, QMultiple:
		if len(q.Options) < 2 {
			return errors.New("necesita al menos dos options")
		}
		for _, o := range q.Options {
			if strings.TrimSpace(o) == "" {
				return errors.New("hay una opción vacía")
			}
		}
		if len(q.Answer) == 0 {
			return errors.New("falta answer (índices desde 0)")
		}
		if q.Type == QSingle && len(q.Answer) != 1 {
			return errors.New("una pregunta single lleva un solo índice en answer")
		}
		dup := map[int]bool{}
		for _, a := range q.Answer {
			n, ok := a.(int)
			if !ok {
				return fmt.Errorf("answer %v: debe ser un índice entero (desde 0)", a)
			}
			if n < 0 || n >= len(q.Options) {
				return fmt.Errorf("answer %d fuera de rango (hay %d opciones)", n, len(q.Options))
			}
			if dup[n] {
				return fmt.Errorf("answer %d repetido", n)
			}
			dup[n] = true
			q.AnswerIdx = append(q.AnswerIdx, n)
		}
		if q.Type == QMultiple && len(q.AnswerIdx) == len(q.Options) {
			return errors.New("answer marca todas las opciones: la pregunta no discrimina")
		}
	case QShort:
		for _, a := range q.Answer {
			s, ok := a.(string)
			if !ok {
				// «20» o 20 sin comillas: se acepta como texto.
				s = fmt.Sprint(a)
			}
			if strings.TrimSpace(s) == "" {
				return errors.New("answer vacío")
			}
			q.AnswerText = append(q.AnswerText, s)
		}
		if q.Regex != "" {
			re, err := regexp.Compile(q.Regex)
			if err != nil {
				return fmt.Errorf("regex no válida: %w", err)
			}
			q.RegexRE = re
		}
		if len(q.AnswerText) == 0 && q.RegexRE == nil {
			return errors.New("falta answer (textos aceptados) o regex")
		}
	case QOpen:
		if q.Grading != nil {
			if err := q.Grading.validar(); err != nil {
				return fmt.Errorf("grading: %w", err)
			}
		}
	case "":
		return errors.New("falta type (single · multiple · short · open)")
	default:
		return fmt.Errorf("type %q no válido (single · multiple · short · open)", q.Type)
	}
	return nil
}

func (g *Grading) validar() error {
	for _, r := range g.Reference {
		if strings.TrimSpace(r) == "" {
			return errors.New("hay una reference vacía")
		}
	}
	for _, t := range g.Template {
		if strings.TrimSpace(t) == "" {
			return errors.New("hay una sección de template vacía")
		}
	}
	for i := range g.Rules {
		r := &g.Rules[i]
		if r.Points < 0 || math.IsNaN(r.Points) {
			return fmt.Errorf("regla %d: points no puede ser negativo", i+1)
		}
		if r.MinWords < 0 {
			return fmt.Errorf("regla %d: min_words no puede ser negativo", i+1)
		}
		if len(r.Any) == 0 && len(r.Must) == 0 && len(r.Forbid) == 0 && r.Regex == "" && r.MinWords == 0 {
			return fmt.Errorf("regla %d: no tiene ninguna condición (any, must, forbid, regex, min_words)", i+1)
		}
		if r.Regex != "" {
			re, err := regexp.Compile(r.Regex)
			if err != nil {
				return fmt.Errorf("regla %d: regex no válida: %w", i+1, err)
			}
			r.RegexRE = re
		}
	}
	if w := g.Weights; w != nil {
		if w.Rules < 0 || w.Template < 0 || w.Embedding < 0 {
			return errors.New("weights no pueden ser negativos")
		}
	}
	if len(g.Reference) == 0 && len(g.Template) == 0 && len(g.Rules) == 0 {
		return errors.New("sin reference, template ni rules: no hay con qué calificar (quita grading para revisión manual)")
	}
	return nil
}
