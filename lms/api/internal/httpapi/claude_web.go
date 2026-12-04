package httpapi

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"
)

// Chat del «Claude Web» del taller.
//
// El navegador del alumno manda sus mensajes y el LMS habla con DeepSeek usando la CLAVE DE LA CLASE (la misma
// del relé de IA), que nunca sale del servidor. Se cobra contra el tope diario del alumno igual que el relé, y
// solo si su cohorte tiene clave asignada.
//
//	POST /api/v1/claude-web/chat   (sesión de alumno)
//	{ "modelo": "deepseek-v4-pro", "mensajes": [{ "rol": "yo", "texto": "…" }] }
//	→ { "texto": "…", "uso": { "entrada": 812, "salida": 240 } }

const (
	cwMaxMensajes  = 24
	cwMaxTexto     = 4000
	cwMaxSalida    = 1200
	cwMaxCuerpo    = 256 << 10
	cwPorDefecto   = "deepseek-v4-pro"
	cwRutaPorDefec = "https://api.deepseek.com/chat/completions"
)

type cwMensaje struct {
	Rol   string `json:"rol"`
	Texto string `json:"texto"`
}

type cwPeticion struct {
	Modelo   string      `json:"modelo"`
	Mensajes []cwMensaje `json:"mensajes"`
	Sistema  string      `json:"sistema,omitempty"`
}

type cwUso struct {
	Entrada int `json:"entrada"`
	Salida  int `json:"salida"`
}

type cwRespuesta struct {
	Texto string `json:"texto"`
	Uso   cwUso  `json:"uso"`
}

// Contador diario por alumno (hora de Lima), en memoria. Se reinicia al cambiar el día.
type cwContador struct {
	dia string
	pet int
	tok int
}

var (
	cwMu    sync.Mutex
	cwUsoDia = map[string]*cwContador{}
)

var cwLima, _ = time.LoadLocation("America/Lima")

func cwHoy() string {
	zona := cwLima
	if zona == nil {
		zona = time.UTC
	}
	return time.Now().In(zona).Format("2006-01-02")
}

func cwPermitido(sub string, tokens int) bool {
	cwMu.Lock()
	defer cwMu.Unlock()
	c := cwUsoDia[sub]
	hoy := cwHoy()
	if c == nil || c.dia != hoy {
		c = &cwContador{dia: hoy}
		cwUsoDia[sub] = c
	}
	if c.pet >= 600 || c.tok+tokens > 4_000_000 {
		return false
	}
	c.pet++
	c.tok += tokens
	return true
}

func (s *Server) claudeWebChat(w http.ResponseWriter, r *http.Request, p *Principal) {
	t0 := time.Now()
	if s.IA == nil || !s.IA.Activo() {
		writeErr(w, 503, "sin_clave", "Este servidor no tiene la clave de DeepSeek de la clase.")
		return
	}
	grupo := s.IA.GrupoCon(p.Cohorts)
	if grupo == "" && p.Staff() {
		// El instructor puede probar el chat sin pertenecer al cohorte de la clase.
		for _, g := range s.IA.gruposOrdenados() {
			if g != "" {
				grupo = g
				break
			}
		}
	}
	if grupo == "" {
		writeErr(w, 403, "sin_grupo", "Tu grupo no tiene la clave de la clase. Pídesela al instructor.")
		return
	}

	var req cwPeticion
	dec := json.NewDecoder(io.LimitReader(r.Body, cwMaxCuerpo))
	if err := dec.Decode(&req); err != nil {
		writeErr(w, 400, "json", "No pude leer la petición.")
		return
	}
	if len(req.Mensajes) == 0 || len(req.Mensajes) > cwMaxMensajes {
		writeErr(w, 400, "mensajes", "Manda entre 1 y 24 mensajes.")
		return
	}

	modelo := strings.TrimSpace(req.Modelo)
	if !cwModeloValido(modelo) {
		modelo = cwPorDefecto
	}

	mensajes := make([]map[string]string, 0, len(req.Mensajes)+1)
	sistema := strings.TrimSpace(req.Sistema)
	if sistema == "" {
		sistema = "Eres Claude en un taller de Design Thinking. Respondes en español neutro, claro y práctico, con tablas y listas cortas. Máximo 250 palabras salvo que pidan una tabla."
	}
	mensajes = append(mensajes, map[string]string{"role": "system", "content": cwRecorta(sistema, 2000)})
	entradaTexto := 0
	for _, m := range req.Mensajes {
		texto := strings.TrimSpace(m.Texto)
		if texto == "" {
			continue
		}
		rol := "user"
		if strings.EqualFold(m.Rol, "claude") {
			rol = "assistant"
		}
		texto = cwRecorta(texto, cwMaxTexto)
		entradaTexto += len(texto)
		mensajes = append(mensajes, map[string]string{"role": rol, "content": texto})
	}

	clave := s.IA.claveDe(grupo)
	if clave == "" {
		writeErr(w, 503, "sin_clave", "El grupo tiene clave configurada pero está vacía.")
		return
	}
	if !cwPermitido(p.ID, entradaTexto) {
		writeErr(w, 429, "tope", "Llegaste al tope de hoy. Mañana se reinicia.")
		return
	}

	cuerpo, _ := json.Marshal(map[string]any{
		"model":       modelo,
		"messages":    mensajes,
		"temperature": 0.6,
		"max_tokens":  cwMaxSalida,
		"stream":      false,
	})

	ctx, cancelar := context.WithTimeout(r.Context(), 90*time.Second)
	defer cancelar()

	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, cwUpstream(), bytes.NewReader(cuerpo))
	if err != nil {
		writeErr(w, 500, "peticion", "No pude preparar la llamada.")
		return
	}
	httpReq.Header.Set("Content-Type", "application/json")
	httpReq.Header.Set("Authorization", "Bearer "+clave)

	cliente := &http.Client{Transport: s.IA.transport}
	resp, err := cliente.Do(httpReq)
	if err != nil {
		slog.Warn("claude-web", "error", "conexion", "detalle", err.Error())
		writeErr(w, 502, "upstream", "No pude hablar con el modelo. Inténtalo otra vez.")
		return
	}
	defer resp.Body.Close()

	datos, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if resp.StatusCode != http.StatusOK {
		slog.Warn("claude-web", "estado", resp.StatusCode, "alumno", p.ID, "grupo", grupo)
		msg := "El modelo rechazó la petición."
		if resp.StatusCode == 401 || resp.StatusCode == 403 {
			msg = "La clave de la clase no es válida. Avisa al instructor."
		}
		if resp.StatusCode == 402 {
			msg = "La cuenta de la clase se quedó sin saldo. Avisa al instructor."
		}
		writeErr(w, 502, "modelo", msg)
		return
	}

	var salida struct {
		Choices []struct {
			Message struct {
				Content string `json:"content"`
			} `json:"message"`
		} `json:"choices"`
		Usage struct {
			Prompt     int `json:"prompt_tokens"`
			Completion int `json:"completion_tokens"`
		} `json:"usage"`
	}
	if err := json.Unmarshal(datos, &salida); err != nil || len(salida.Choices) == 0 {
		writeErr(w, 502, "formato", "El modelo respondió algo que no entendí.")
		return
	}

	texto := strings.TrimSpace(salida.Choices[0].Message.Content)
	slog.Info("claude-web", "alumno", p.ID, "grupo", grupo, "modelo", modelo,
		"ms", time.Since(t0).Milliseconds(), "tokens_entrada", salida.Usage.Prompt, "tokens_salida", salida.Usage.Completion)

	writeJSON(w, 200, cwRespuesta{
		Texto: texto,
		Uso:   cwUso{Entrada: salida.Usage.Prompt, Salida: salida.Usage.Completion},
	})
}

func cwModeloValido(m string) bool {
	switch m {
	case "deepseek-v4-pro", "deepseek-flash", "deepseek-reasoner":
		return true
	}
	return false
}

func cwRecorta(t string, max int) string {
	if len(t) <= max {
		return t
	}
	return t[:max]
}

func cwUpstream() string {
	if v := strings.TrimSpace(os.Getenv("CLAUDE_WEB_UPSTREAM")); v != "" {
		return v
	}
	return cwRutaPorDefec
}

