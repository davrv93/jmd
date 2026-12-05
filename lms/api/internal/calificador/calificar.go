package calificador

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"strings"
	"time"

	"github.com/davrv93/jmd/lms/api/internal/content"
)

// semOCR limita las lecturas de tesseract simultáneas en todo el servidor; EsperaOCR es lo que se espera un cupo.
var semOCR = make(chan struct{}, 2)

const EsperaOCR = 25 * time.Second

// Motor reúne lo que necesita para calificar. Embedder y OCR pueden ser nil: sin Embedder las preguntas
// abiertas usan similitud léxica; sin OCR la captura queda «pendiente_revision».
type Motor struct {
	Embedder Embedder
	OCR      OCR
	// TiempoEmbedding es el tope de cada llamada al modelo (por defecto 15 s).
	TiempoEmbedding time.Duration
}

// CalificarAbierta califica una respuesta abierta con los tres motores y reparte los pesos entre los que
// estén presentes (el peso de un motor ausente o con peso 0 se reparte entre los demás). Los puntos van de
// 0 a q.Points. Sin grading la pregunta queda pendiente de revisión.
func (m *Motor) CalificarAbierta(ctx context.Context, q *content.Question, raw json.RawMessage) Criterio {
	c := Criterio{ID: q.ID, Max: q.Points}
	resp, _ := texto(raw)
	resp = strings.TrimSpace(resp)
	if resp == "" {
		c.Feedback = []string{"Sin respuesta."}
		c.cerrar()
		return c
	}
	g := q.Grading
	if g == nil {
		c.Pendiente = true
		c.Feedback = []string{"Esta respuesta la revisa el instructor."}
		c.cerrar()
		return c
	}

	notas := map[string]float64{}
	pesos := map[string]float64{}
	peso := func(motor string, def float64) float64 {
		if g.Weights == nil {
			return def
		}
		switch motor {
		case "rules":
			return g.Weights.Rules
		case "template":
			return g.Weights.Template
		}
		return g.Weights.Embedding
	}

	res := Reglas(g.Rules, resp)
	if res.Total > 0 {
		notas["rules"] = res.Fraccion()
		pesos["rules"] = peso("rules", 1)
	}
	c.Faltan = append(c.Faltan, res.Feedback...)

	if len(g.Template) > 0 {
		pl := Plantilla(g.Template, resp)
		notas["template"] = pl.Fraccion()
		pesos["template"] = peso("template", 1)
		c.Faltan = append(c.Faltan, feedbackPlantilla(pl)...)
	}

	if len(g.Reference) > 0 {
		ectx := ctx
		if m.Embedder != nil {
			d := m.TiempoEmbedding
			if d == 0 {
				d = 15 * time.Second
			}
			var cancel context.CancelFunc
			ectx, cancel = context.WithTimeout(ctx, d)
			defer cancel()
		}
		nota, fuente := Similitud(ectx, m.Embedder, g.Reference, resp)
		notas["embedding"] = nota
		pesos["embedding"] = peso("embedding", 1)
		c.Fuente = fuente
		switch {
		case nota >= 0.85:
			c.Feedback = append(c.Feedback, "Tu respuesta recoge muy bien la idea central.")
		case nota >= 0.4:
			c.Feedback = append(c.Feedback, "Tu respuesta se acerca a la idea central, pero le falta precisión o detalle.")
		default:
			c.Feedback = append(c.Feedback, "Tu respuesta se aleja de la idea central que se pedía.")
		}
	}

	// Pesos efectivos: solo los motores presentes con peso > 0; si ninguno pesa, todos por igual.
	var suma float64
	for k := range notas {
		suma += pesos[k]
	}
	if suma <= 0 {
		for k := range notas {
			pesos[k] = 1
			suma++
		}
	}
	var frac float64
	c.Motores = map[string]float64{}
	for k, n := range notas {
		frac += n * pesos[k] / suma
		c.Motores[k] = redondear(n)
	}
	if len(notas) == 0 {
		// Solo reglas de veto: sin nada que puntúe, queda para el instructor (salvo que el veto la anule).
		if !res.Veto {
			c.Pendiente = true
			c.Feedback = append(c.Feedback, "Esta respuesta la revisa el instructor.")
		}
	}
	if res.Veto {
		frac = 0
	}
	c.Points = q.Points * frac
	c.cerrar()
	return c
}

// CalificarFoto califica la captura: la mitad de los puntos por una imagen válida y la otra mitad por lo
// que el OCR encuentra. foto es el JPEG ya validado (nil = no se adjuntó). Devuelve el criterio y el texto
// leído por el OCR (vacío si no hubo lectura).
func (m *Motor) CalificarFoto(ctx context.Context, ev *content.Evidence, foto []byte, puntos float64) (Criterio, string) {
	c := Criterio{ID: "photo", Max: puntos}
	if foto == nil {
		c.Feedback = []string{"No adjuntaste la captura."}
		c.cerrar()
		return c, ""
	}
	if ev.OCR.Vacia() && ev.Review != "always" {
		c.Points = puntos
		c.Feedback = []string{"Captura recibida."}
		c.cerrar()
		return c, ""
	}
	base := puntos / 2
	if ev.OCR.Vacia() {
		base = puntos
	}
	c.Points = base
	c.Feedback = []string{"Captura recibida."}
	var leido string
	if !ev.OCR.Vacia() {
		if m.OCR == nil {
			c.Pendiente = true
			c.Feedback = append(c.Feedback, "La lectura automática no está disponible: el instructor revisará la captura.")
			c.cerrar()
			return c, ""
		}
		// Cupo global de lecturas: tesseract gasta CPU y el LMS comparte máquina con el LIVE.
		esperar, cancelEspera := context.WithTimeout(ctx, EsperaOCR)
		select {
		case semOCR <- struct{}{}:
			cancelEspera()
			defer func() { <-semOCR }()
		case <-esperar.Done():
			cancelEspera()
			slog.Warn("OCR: demasiadas lecturas a la vez; la captura queda pendiente de revisión")
			c.Pendiente = true
			c.Feedback = append(c.Feedback, "Hay muchas capturas en lectura: el instructor revisará la tuya.")
			c.cerrar()
			return c, ""
		}
		lctx, cancel := context.WithTimeout(ctx, TiempoOCR+2*time.Second)
		defer cancel()
		var err error
		leido, err = m.OCR.Leer(lctx, foto)
		if err != nil {
			slog.Warn("OCR: no se pudo leer la captura; queda pendiente de revisión", "error", err)
			c.Pendiente = true
			c.Feedback = append(c.Feedback, "No se pudo leer la captura automáticamente: el instructor la revisará.")
			c.cerrar()
			return c, ""
		}
		frac, fb := reglasOCR(ev.OCR, leido)
		c.Points = base + (puntos-base)*frac
		c.Feedback = append(c.Feedback, fb...)
		if frac < 1 && ev.Review == "fail" {
			c.Pendiente = true
			c.Feedback = append(c.Feedback, "La lectura de capturas no es perfecta: el instructor la revisará y puede ajustar tu puntaje.")
		}
	}
	if ev.Review == "always" {
		c.Pendiente = true
		c.Feedback = append(c.Feedback, "El instructor revisará la captura.")
	}
	c.cerrar()
	return c, leido
}

// Calificar califica un intento completo. respuestas es el JSON del alumno por id de pregunta; foto es el
// JPEG validado o nil. Los puntos de cada parte se escalan para que el máximo sea ex.MaxPoints().
func (m *Motor) Calificar(ctx context.Context, ex *content.Exercise, respuestas map[string]json.RawMessage, foto []byte) *Resultado {
	escala := FactorEscala(ex)
	res := &Resultado{Max: ex.MaxPoints(), Status: EstadoCalificado}
	// Valor de cada parte (las preguntas y, al final, la captura) ya escalado. El residuo del redondeo va a la
	// última, para que las partes sumen exactamente el total y el alumno pueda sacar el máximo.
	valores := make([]float64, 0, len(ex.Questions)+1)
	var suma float64
	for _, q := range ex.Questions {
		v := redondear(q.Points * escala)
		valores = append(valores, v)
		suma += v
	}
	if ex.PideFoto() {
		v := redondear(ex.Evidence.Points * escala)
		valores = append(valores, v)
		suma += v
	}
	if n := len(valores); n > 0 && ex.SumaPartes() > 0 {
		if resto := redondear(res.Max - suma); resto != 0 && valores[n-1]+resto > 0 {
			valores[n-1] = redondear(valores[n-1] + resto)
		}
	}
	for i := range ex.Questions {
		q := ex.Questions[i]
		q.Points = valores[i]
		var c Criterio
		switch q.Type {
		case content.QSingle:
			c = CalificarUnica(&q, respuestas[q.ID])
		case content.QMultiple:
			c = CalificarMultiple(&q, respuestas[q.ID])
		case content.QShort:
			c = CalificarCorta(&q, respuestas[q.ID])
		default:
			c = m.CalificarAbierta(ctx, &q, respuestas[q.ID])
		}
		res.Detail = append(res.Detail, c)
	}
	if ex.PideFoto() {
		c, leido := m.CalificarFoto(ctx, ex.Evidence, foto, valores[len(valores)-1])
		res.OCRText = leido
		res.Detail = append(res.Detail, c)
	}
	ordenar(res.Detail, ex)
	for _, c := range res.Detail {
		res.Score += c.Points
		if c.Pendiente {
			res.Status = EstadoPendiente
		}
	}
	res.Score = redondear(res.Score)
	if res.Score > res.Max {
		res.Score = res.Max
	}
	// Un intento pendiente no guarda texto en Feedback: el «puntaje provisional» se deduce del estado. Ese
	// campo es solo el comentario del instructor.
	return res
}

func num(v float64) string {
	return strings.TrimRight(strings.TrimRight(fmt.Sprintf("%.2f", v), "0"), ".")
}

// FactorEscala es lo que se multiplica el valor de cada parte (pregunta o captura) para que el ejercicio
// sume exactamente ex.MaxPoints(): 1 si «points» coincide con la suma de las partes o falta.
func FactorEscala(ex *content.Exercise) float64 {
	if partes := ex.SumaPartes(); partes > 0 {
		return ex.MaxPoints() / partes
	}
	return 1
}
