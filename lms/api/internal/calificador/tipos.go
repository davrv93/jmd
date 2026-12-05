package calificador

// Estados de un intento.
const (
	EstadoCalificado = "calificado"
	EstadoPendiente  = "pendiente_revision"
)

// Criterio es el resultado de una pregunta o de la captura: puntos, máximo y frases de retroalimentación.
type Criterio struct {
	ID       string   `json:"id"`
	Points   float64  `json:"points"`
	Max      float64  `json:"max"`
	OK       bool     `json:"ok"`
	Feedback []string `json:"feedback"`
	// Faltan: lo que le faltó a una abierta (reglas no cumplidas y secciones sin escribir), aparte de Feedback
	// para que la pantalla lo presente como «te faltó» y no como un logro.
	Faltan []string `json:"faltan,omitempty"`
	// Pendiente: falta la revisión del instructor (captura sin OCR o abierta sin motores).
	Pendiente bool `json:"pendiente,omitempty"`
	// Motores: lo que sacó cada motor de una pregunta abierta, de 0 a 1 (rules, template, embedding).
	Motores map[string]float64 `json:"motores,omitempty"`
	// Fuente de la similitud de una abierta: «bge-m3» o «lexico» (respaldo en CPU).
	Fuente string `json:"fuente,omitempty"`
}

func (c *Criterio) cerrar() {
	c.Points = redondear(c.Points)
	c.OK = c.Max > 0 && c.Points >= c.Max-0.005
	if c.Feedback == nil {
		c.Feedback = []string{}
	}
}

// Resultado es un intento calificado.
type Resultado struct {
	Score   float64
	Max     float64
	Status  string
	Detail  []Criterio
	OCRText string // texto que leyó el OCR de la captura (solo para el instructor)
	// Feedback es un resumen en Markdown para el campo feedback_md (vacío si no hace falta).
	Feedback string
}
