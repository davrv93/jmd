package httpapi

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/davrv93/jmd/lms/api/internal/tutor"
)

// Tutor IA por curso (piloto: programacion-agentica y sus grupos). Busca en el material del curso
// (lecciones, escenas del LIVE, ejemplos, tareas y las transcripciones limpias de las grabaciones) y
// responde con fragmentos citados, sin LLM. Con LMS_TUTOR_REDACTAR=1 y la clave de DeepSeek del grupo,
// el alumno puede pedir además una redacción breve; la guarda de fidelidad la descarta si trae cifras o
// nombres que no están en los fragmentos. Ver internal/tutor.
//
//	GET  /api/v1/tutor/{curso}            → {disponible, redaccion, captura, voz}
//	POST /api/v1/tutor/{curso}/preguntar  {pregunta, redactar?} → tutor.Respuesta
//
// Solo alumnos del curso (sus cohortes) o personal.

const (
	tutorMaxPregunta = 400 // caracteres
	tutorModelo      = "deepseek-flash"
)

var errTutorTope = errors.New("tope diario de IA")

func (s *Server) tutorCurso(w http.ResponseWriter, r *http.Request, p *Principal) (cursoID string, ok bool) {
	c := s.Content.Get().Course(r.PathValue("curso"))
	if c == nil || !s.Tutor.Habilitado(c.ID) {
		notFound(w, "el tutor de este curso")
		return "", false
	}
	if !p.Staff() && (len(c.Cohorts) == 0 || !s.canSeeCourse(p, c)) {
		writeErr(w, 403, "forbidden", "El tutor solo responde a los alumnos inscritos en este curso.")
		return "", false
	}
	return c.ID, true
}

func (s *Server) tutorInfo(w http.ResponseWriter, r *http.Request, p *Principal) {
	if _, ok := s.tutorCurso(w, r, p); !ok {
		return
	}
	writeJSON(w, 200, map[string]any{"disponible": true, "redaccion": s.tutorPuedeRedactar(p),
		"captura": s.tutorOCR() != nil, "voz": s.tutorTieneVoz()})
}

func (s *Server) tutorPreguntar(w http.ResponseWriter, r *http.Request, p *Principal) {
	curso, ok := s.tutorCurso(w, r, p)
	if !ok {
		return
	}
	if !s.tutorLimite.allow(p.ID) {
		writeErr(w, 429, "rate_limited", "Muchas preguntas seguidas. Espera un minuto.")
		return
	}
	var req struct {
		Pregunta string `json:"pregunta"`
		Redactar bool   `json:"redactar"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 8<<10)).Decode(&req); err != nil {
		writeErr(w, 400, "json", "No pude leer la pregunta.")
		return
	}
	q := strings.TrimSpace(req.Pregunta)
	if q == "" || utf8.RuneCountInString(q) > tutorMaxPregunta {
		writeErr(w, 400, "pregunta", "Escribe una pregunta de hasta 400 caracteres.")
		return
	}
	var red tutor.Redactor
	if req.Redactar && s.tutorPuedeRedactar(p) {
		red = s.tutorRedactor(p)
	}
	res, err := s.Tutor.Preguntar(r.Context(), curso, q, red)
	if err != nil {
		slog.Error("tutor", "curso", curso, "err", err)
		writeErr(w, 500, "tutor", "El tutor no pudo buscar ahora. Prueba en un momento.")
		return
	}
	// Bitácora sin datos del alumno: sirve para la evaluación de la fase 2.
	slog.Info("tutor: pregunta", "curso", curso, "responde", res.Responde, "fuentes", len(res.Fuentes),
		"redaccion", res.Redaccion != "", "guarda", res.Guarda, "ms", res.Ms)
	writeJSON(w, 200, res)
}

// tutorPuedeRedactar: la redacción con DeepSeek está encendida y el grupo del alumno tiene clave.
func (s *Server) tutorPuedeRedactar(p *Principal) bool {
	if !s.TutorRedactar || s.IA == nil {
		return false
	}
	return s.tutorClave(p) != ""
}

func (s *Server) tutorClave(p *Principal) string {
	grupo := s.IA.GrupoCon(p.Cohorts)
	if grupo == "" && p.Staff() {
		for _, g := range s.IA.gruposOrdenados() {
			if g != "" {
				grupo = g
				break
			}
		}
	}
	if grupo == "" {
		return ""
	}
	return s.IA.claveDe(grupo)
}

// tutorRedactor llama a DeepSeek (chat/completions) con la clave del grupo, que nunca sale del
// servidor, y cuenta contra el mismo tope diario por alumno que el «Claude Web».
func (s *Server) tutorRedactor(p *Principal) tutor.Redactor {
	return s.tutorLLM(p, 1500, 25*time.Second, 0.2)
}

// tutorLLM es la llamada al modelo del tutor con su tope de tokens de salida y de tiempo. La usan la
// redacción con citas (corta), la conversación general, las pistas y el código (largo).
func (s *Server) tutorLLM(p *Principal, maxTokens int, plazo time.Duration, temperatura float64) tutor.Redactor {
	return func(ctx context.Context, sistema, usuario string) (string, error) {
		clave := s.tutorClave(p)
		if clave == "" {
			return "", errors.New("sin clave")
		}
		if !cwPermitido(p.ID, len(usuario)/3+maxTokens) {
			return "", errTutorTope
		}
		cuerpo, _ := json.Marshal(map[string]any{
			"model": tutorModelo,
			"messages": []map[string]string{
				{"role": "system", "content": sistema},
				{"role": "user", "content": usuario},
			},
			"temperature": temperatura,
			"max_tokens":  maxTokens,
			"stream":      false,
		})
		req, err := http.NewRequestWithContext(ctx, http.MethodPost, cwUpstream(), bytes.NewReader(cuerpo))
		if err != nil {
			return "", err
		}
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Authorization", "Bearer "+clave)
		s.IA.iniciar()
		cli := &http.Client{Transport: s.IA.transport, Timeout: plazo}
		resp, err := cli.Do(req)
		if err != nil {
			return "", err
		}
		defer resp.Body.Close()
		datos, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
		if resp.StatusCode != http.StatusOK {
			slog.Warn("tutor: DeepSeek rechazó la llamada", "estado", resp.StatusCode)
			return "", errors.New("upstream")
		}
		var out struct {
			Choices []struct {
				Message struct {
					Content string `json:"content"`
				} `json:"message"`
			} `json:"choices"`
		}
		if err := json.Unmarshal(datos, &out); err != nil || len(out.Choices) == 0 {
			return "", errors.New("respuesta ilegible")
		}
		// deepseek-flash razona antes de responder y el razonamiento cuenta en max_tokens: si lo agota,
		// el contenido llega vacío. Es un error, para que quien llama caiga a su respuesta sin IA.
		if strings.TrimSpace(out.Choices[0].Message.Content) == "" {
			slog.Warn("tutor: DeepSeek devolvió contenido vacío", "max_tokens", maxTokens)
			return "", errors.New("respuesta vacía")
		}
		return out.Choices[0].Message.Content, nil
	}
}
