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
//	{ "modelo": "deepseek-v4-pro", "mensajes": [{ "rol": "yo", "texto": "…" }], "modo": "chat"|"codigo" }
//	→ { "texto": "…", "uso": { "entrada": 812, "salida": 240 } }
//
// modo "codigo" (fase Prototipo y «Pídele código»): el servidor añade sus instrucciones para que el modelo
// devuelva UN archivo HTML autocontenido y sube el tope de salida a cwMaxSalidaCod. Cuenta igual contra el
// tope diario del alumno (el mismo contador del relé de IA: peticiones y tokens de entrada y salida).

const (
	cwMaxMensajes  = 24
	cwMaxTexto     = 4000
	cwMaxSalida    = 1200
	cwMaxSalidaCod = 6000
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
	Modo     string      `json:"modo,omitempty"`
}

// cwSistemaCodigo se suma al sistema en modo "codigo". Va en el servidor para que manden estas reglas y no
// las del navegador.
const cwSistemaCodigo = `MODO CÓDIGO. Entrega UN solo archivo HTML completo dentro de un bloque ` + "```html" + `, autocontenido:
CSS en <style> y JavaScript en <script> dentro del mismo archivo; sin librerías, fuentes, imágenes ni datos
externos (nada de http:// ni https://; si hace falta una imagen, dibújala con SVG o CSS). Pensado primero
para el celular (360 px) y que también se vea bien en pantalla grande. Todos los textos de la interfaz en
español. No uses alert, confirm ni prompt: muestra los mensajes dentro de la página. Usa datos de ejemplo
realistas. Después del bloque escribe 2 o 3 líneas: qué hace y qué probar primero con un usuario.`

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
	cwMu     sync.Mutex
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

	modo := strings.TrimSpace(req.Modo)
	if modo != "" && modo != "chat" && modo != "codigo" {
		writeErr(w, 400, "modo", "El modo debe ser chat o codigo.")
		return
	}
	maxSalida, espera := cwMaxSalida, 90*time.Second
	if modo == "codigo" {
		maxSalida, espera = cwMaxSalidaCod, 4*time.Minute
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
	sistema = cwRecorta(sistema, 2000)
	if modo == "codigo" {
		sistema += "\n\n" + cwSistemaCodigo
	}
	mensajes = append(mensajes, map[string]string{"role": "system", "content": sistema})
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
	if !s.cwCobrarPeticion(p, grupo) {
		writeErr(w, 429, "tope", "Llegaste al tope de hoy de la clave de la clase. Mañana se renueva.")
		return
	}

	cuerpo, _ := json.Marshal(map[string]any{
		"model":       modelo,
		"messages":    mensajes,
		"temperature": 0.6,
		"max_tokens":  maxSalida,
		"stream":      false,
	})

	ctx, cancelar := context.WithTimeout(r.Context(), espera)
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

	s.cwCobrarTokens(p.ID, salida.Usage.Prompt, salida.Usage.Completion)
	texto := strings.TrimSpace(salida.Choices[0].Message.Content)
	slog.Info("claude-web", "alumno", p.ID, "grupo", grupo, "modelo", modelo, "modo", modo,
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

// cwCobrarPeticion cuenta la petición en el tope diario del alumno, el mismo del relé de IA (el personal no
// tiene tope). false = ya llegó al tope de hoy.
func (s *Server) cwCobrarPeticion(p *Principal, grupo string) bool {
	c := s.IA
	c.iniciar()
	u := c.uso
	u.mu.Lock()
	defer u.mu.Unlock()
	ahora := time.Now()
	u.alDia(ahora)
	k := u.contador(p.ID)
	k.Grupo = grupo
	if !p.Staff() && (k.Peticiones >= c.topePeticiones() || k.tokens() >= c.topeTokens()) {
		k.Rechazadas++
		return false
	}
	k.Peticiones++
	k.Ultima = ahora.UTC().Format(time.RFC3339)
	u.guardarSiToca(ahora, false)
	return true
}

// cwCobrarTokens suma los tokens que informó DeepSeek al contador del día del alumno.
func (s *Server) cwCobrarTokens(sub string, entrada, salida int) {
	u := s.IA.uso
	if u == nil {
		return
	}
	u.mu.Lock()
	defer u.mu.Unlock()
	ahora := time.Now()
	u.alDia(ahora)
	k := u.contador(sub)
	k.Entrada += int64(entrada)
	k.Salida += int64(salida)
	u.guardarSiToca(ahora, false)
}
