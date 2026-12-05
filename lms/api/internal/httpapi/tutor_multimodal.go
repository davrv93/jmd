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

	"github.com/davrv93/jmd/lms/api/internal/calificador"
	"github.com/davrv93/jmd/lms/api/internal/tutor"
)

// Mime multimodal: además de texto, el alumno puede mandarle una captura de pantalla o hablarle.
//
//	POST /api/v1/tutor/{curso}/captura  multipart: imagen (JPEG/PNG/WebP, ≤5 MB), pregunta?, redactar?
//	                                     → tutor.Respuesta + {leido}: lo que Mime leyó en la captura
//	POST /api/v1/tutor/{curso}/voz       audio crudo (webm/ogg/mp4/wav, ≤6 MB, se usan 30 s) → {texto, recortado}
//
// Todo en CPU y en el propio servidor: la captura pasa por tesseract (el mismo de los ejercicios) y la voz
// por el servicio stt (faster-whisper int8, perfil «stt» del compose). Ni la imagen ni el audio se guardan:
// viven en memoria mientras dura la petición. La bitácora no registra lo leído ni lo dicho.

const (
	tutorMaxVozBytes = 6 << 20
	tutorEsperaOCR   = 15 * time.Second
	tutorTiempoSTT   = 45 * time.Second
)

// Una lectura de captura del tutor a la vez: tesseract es CPU pura y los ejercicios ya usan su propio cupo.
var semOCRTutor = make(chan struct{}, 1)

// tutorOCR devuelve el lector de capturas (nil = el servidor no tiene tesseract).
func (s *Server) tutorOCR() calificador.OCR {
	if m := s.motorEjercicios(); m != nil && m.OCR != nil {
		return m.OCR
	}
	return nil
}

// authedAudio es authedForm() para audio crudo: con cookie, un audio/* solo se acepta si la petición sale
// de esta misma página (Origin propio o Sec-Fetch-Site same-origin), igual que un multipart. Con Bearer no
// hay CSRF.
func (s *Server) authedAudio(h handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		p, err := s.principal(r)
		if err != nil {
			internal(w, err)
			return
		}
		if p == nil {
			unauthorized(w)
			return
		}
		if p.viaCookie && !s.origenPropio(r) {
			writeErr(w, 403, "forbidden", "el audio debe enviarse desde esta misma página")
			return
		}
		h(w, r, p)
	})
}

func (s *Server) tutorTieneVoz() bool { return s.STTURL != "" }

func (s *Server) tutorCaptura(w http.ResponseWriter, r *http.Request, p *Principal) {
	curso, ok := s.tutorCurso(w, r, p)
	if !ok {
		return
	}
	ocr := s.tutorOCR()
	if ocr == nil {
		writeErr(w, 503, "sin_ocr", "Este servidor todavía no lee capturas. Escribe tu pregunta.")
		return
	}
	if !s.tutorLimite.allow(p.ID) {
		writeErr(w, 429, "rate_limited", "Muchas preguntas seguidas. Espera un minuto.")
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxFotoBytes+64<<10)
	if err := r.ParseMultipartForm(maxFotoBytes + 64<<10); err != nil {
		var mbe *http.MaxBytesError
		if errors.As(err, &mbe) {
			writeErr(w, 413, "too_large", "La captura pesa más de 5 MB.")
			return
		}
		writeErr(w, 400, "multipart", "No pude leer la captura.")
		return
	}
	defer r.MultipartForm.RemoveAll()
	pregunta := strings.TrimSpace(r.FormValue("pregunta"))
	if utf8.RuneCountInString(pregunta) > tutorMaxPregunta {
		writeErr(w, 400, "pregunta", "Escribe una pregunta de hasta 400 caracteres.")
		return
	}
	f, _, err := r.FormFile("imagen")
	if err != nil {
		writeErr(w, 400, "sin_imagen", "Adjunta una captura de pantalla.")
		return
	}
	datos, err := io.ReadAll(io.LimitReader(f, maxFotoBytes+1))
	f.Close()
	if err != nil {
		writeErr(w, 400, "imagen", "No pude leer la captura.")
		return
	}
	jpg, fe := procesarFoto(datos) // valida tipo y tamaño, quita EXIF (ubicación), aplana y reduce
	if fe != nil {
		writeErr(w, fe.status, fe.code, strings.ToUpper(fe.msg[:1])+fe.msg[1:]+".")
		return
	}

	// El cupo del OCR se suelta apenas termina de leer: la visión, si hace falta, tiene el suyo.
	select {
	case semOCRTutor <- struct{}{}:
	case <-time.After(tutorEsperaOCR):
		writeErr(w, 503, "ocupado", "Estoy leyendo otra captura. Vuelve a intentarlo en unos segundos.")
		return
	case <-r.Context().Done():
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), calificador.TiempoOCR+2*time.Second)
	leido, err := ocr.Leer(ctx, jpg)
	cancel()
	<-semOCRTutor
	if err != nil {
		slog.Warn("tutor: OCR de captura falló", "curso", curso, "err", err)
		writeErr(w, 422, "ocr", "No pude leer el texto de la captura. Prueba con una más nítida o escribe la pregunta.")
		return
	}
	visible := tutor.LeidoVisible(leido)
	ix, err := s.Tutor.Indice(tutor.Familia(curso))
	if err != nil {
		slog.Error("tutor", "curso", curso, "err", err)
		writeErr(w, 500, "tutor", "El tutor no pudo buscar ahora. Prueba en un momento.")
		return
	}
	// De lo leído solo cuenta lo que existe en el curso y lo respalda el material escrito; si no alcanza,
	// queda la pregunta escrita sola. Sin nada que buscar no se llama al modelo.
	q := ix.MejorConsultaCaptura(pregunta, leido)
	// Si el OCR no dejó nada que buscar —casi nada legible, o basura de una foto de la pantalla
	// («stro regis Pare ae…» pasa cualquier umbral de largo)—, la mira el modelo de visión.
	// En el curso solo se busca con el texto que el modelo lee, nunca con su descripción.
	var vio *Vision
	if s.VisionURL != "" && (utf8.RuneCountInString(visible) < visionMinOCR || ix.MejorConsultaCaptura("", leido) == "") {
		if vio = s.tutorMirar(r.Context(), p, jpg); vio != nil {
			leido, visible = strings.Join(vio.Texto, "\n"), vio.Mostrar()
			if q = ix.MejorConsultaCaptura(pregunta, leido); q == "" {
				q = pregunta
			}
		}
	}
	vista := vio != nil
	if q == "" {
		q = pregunta
	}
	res := tutor.Respuesta{Mensaje: tutor.MensajeNoEsta, Fuentes: []tutor.Fuente{}}
	if visible == "" && pregunta == "" {
		res.Mensaje = "No encontré texto legible en la captura. Recorta la parte del error o escribe la pregunta."
	}
	if vista && len(vio.Texto) == 0 && pregunta == "" && vio.QueEs != "" {
		res.Mensaje = "Veo esto: " + vio.QueEs + ". No tiene texto que pueda buscar en tu curso: cuéntame qué necesitas y te ayudo."
	}
	if q != "" {
		var red tutor.Redactor
		if r.FormValue("redactar") == "1" && s.tutorPuedeRedactar(p) {
			red = s.tutorRedactor(p)
		}
		if res, err = s.Tutor.Preguntar(r.Context(), curso, q, red); err != nil {
			slog.Error("tutor", "curso", curso, "err", err)
			writeErr(w, 500, "tutor", "El tutor no pudo buscar ahora. Prueba en un momento.")
			return
		}
	}
	// La captura entra en la conversación: «¿y cómo lo arreglo?» sigue el hilo del error leído.
	id := nuevoIDTurno()
	resumen := "Esto encontré en el material del curso."
	if !res.Responde {
		resumen = res.Mensaje
	}
	mimeMemoria.Agregar(mimeClave(p, curso),
		tutor.Turno{ID: id, Rol: "alumno", Texto: recortarRunas(strings.TrimSpace("[captura] "+pregunta+"\n"+visible), mimeTextoMemoria), Intencion: tutor.IntCurso, Consulta: q},
		tutor.Turno{ID: id, Rol: "mime", Texto: resumen, Intencion: tutor.IntCurso})
	slog.Info("tutor: captura", "curso", curso, "responde", res.Responde, "fuentes", len(res.Fuentes),
		"con_pregunta", pregunta != "", "caracteres_leidos", utf8.RuneCountInString(visible), "vision", vista, "ms", res.Ms)
	writeJSON(w, 200, struct {
		tutor.Respuesta
		Leido string `json:"leido"`
		Vista bool   `json:"vista"` // lo leído viene del modelo de visión, no del OCR
		ID    string `json:"id"`
	}{res, visible, vista, id})
}

func (s *Server) tutorVoz(w http.ResponseWriter, r *http.Request, p *Principal) {
	curso, ok := s.tutorCurso(w, r, p)
	if !ok {
		return
	}
	if !s.tutorTieneVoz() {
		writeErr(w, 503, "sin_voz", "Este servidor todavía no entiende audio. Escribe tu pregunta.")
		return
	}
	if !s.tutorLimite.allow(p.ID) {
		writeErr(w, 429, "rate_limited", "Muchas preguntas seguidas. Espera un minuto.")
		return
	}
	tipo := r.Header.Get("Content-Type")
	if i := strings.IndexByte(tipo, ';'); i >= 0 {
		tipo = tipo[:i]
	}
	switch strings.TrimSpace(strings.ToLower(tipo)) {
	case "audio/webm", "audio/ogg", "audio/mp4", "audio/mpeg", "audio/wav", "audio/x-wav", "audio/aac", "video/webm", "video/mp4":
	default:
		writeErr(w, 415, "audio", "Manda el audio como webm, ogg, mp4 o wav.")
		return
	}
	datos, err := io.ReadAll(http.MaxBytesReader(w, r.Body, tutorMaxVozBytes))
	if err != nil {
		writeErr(w, 413, "too_large", "El audio es muy largo: graba hasta 30 segundos.")
		return
	}
	if len(datos) < 64 {
		writeErr(w, 400, "audio_vacio", "El audio llegó vacío.")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), tutorTiempoSTT)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, strings.TrimRight(s.STTURL, "/")+"/stt", bytes.NewReader(datos))
	if err != nil {
		writeErr(w, 500, "voz", "No pude preparar el audio.")
		return
	}
	req.Header.Set("Content-Type", tipo)
	if s.STTToken != "" {
		req.Header.Set("Authorization", "Bearer "+s.STTToken)
	}
	t0 := time.Now()
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		slog.Warn("tutor: stt no respondió", "err", err)
		writeErr(w, 503, "voz", "No pude escucharte ahora. Escribe tu pregunta o prueba en un momento.")
		return
	}
	defer resp.Body.Close()
	cuerpo, _ := io.ReadAll(io.LimitReader(resp.Body, 64<<10))
	switch {
	case resp.StatusCode == 429:
		writeErr(w, 429, "rate_limited", "Hay muchos audios en cola. Prueba en unos segundos.")
		return
	case resp.StatusCode == 400 || resp.StatusCode == 413:
		writeErr(w, 400, "audio", "No pude entender ese audio. Graba de nuevo, cerca del micrófono.")
		return
	case resp.StatusCode != 200:
		slog.Warn("tutor: stt rechazó el audio", "estado", resp.StatusCode)
		writeErr(w, 503, "voz", "No pude escucharte ahora. Escribe tu pregunta o prueba en un momento.")
		return
	}
	var out struct {
		Texto     string `json:"texto"`
		Recortado bool   `json:"recortado"`
	}
	if err := json.Unmarshal(cuerpo, &out); err != nil {
		writeErr(w, 503, "voz", "No pude escucharte ahora. Escribe tu pregunta.")
		return
	}
	texto := strings.TrimSpace(out.Texto)
	if rs := []rune(texto); len(rs) > tutorMaxPregunta {
		texto = string(rs[:tutorMaxPregunta])
	}
	slog.Info("tutor: voz", "curso", curso, "caracteres", utf8.RuneCountInString(texto), "recortado", out.Recortado,
		"ms", time.Since(t0).Milliseconds())
	writeJSON(w, 200, map[string]any{"texto": texto, "recortado": out.Recortado})
}
