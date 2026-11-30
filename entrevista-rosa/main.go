// Entrevista a Rosa: práctica pública de entrevista de empatía para el curso «Design Thinking con Claude».
// Rosa es un personaje FICTICIO. La conversación ocurre casi toda en el navegador: un clasificador fastText (web/
// modelo.bin + web/clasificador.js) etiqueta cada pregunta al instante y un banco de respuestas escritas a mano
// (web/rosa.js) elige qué dice Rosa y con qué gesto. Solo cuando el clasificador no está seguro, la página pide
// ayuda a este servidor (POST /api/rosa), que llama a DeepSeek con la historia de Rosa (escenario.json) y el estado
// de la entrevista. La llave vive en ~/entrevista/.env del servidor (DEEPSEEK_API_KEY). Sin llave, con el tope
// agotado o si DeepSeek falla, /api/rosa responde 200 con {"error": …, "respuesta": «No te entendí bien…»} (así el
// navegador no ensucia la consola) y la página pide reformular la pregunta.
// No guarda conversaciones: solo cuenta turnos (local / IA) en memoria para medir cuánto se usa el respaldo.
// Publicado en https://jmd-learn.online/entrevista/ (contenedor entrevista-rosa en 127.0.0.1:18742).
package main

import (
	"bytes"
	"compress/gzip"
	"context"
	"crypto/sha256"
	"embed"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"io/fs"
	"log"
	"mime"
	"net"
	"net/http"
	"os"
	"path"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
	"unicode"
	"unicode/utf8"
)

//go:embed web
var webFS embed.FS

//go:embed escenario.json
var escenarioJSON []byte

const (
	maxCuerpo     = 16 << 10
	maxPregunta   = 300
	maxHistorial  = 8
	iaPorIPHora   = 240  // un salón entero sale por la misma IP
	iaPorDia      = 6000 // tope global diario de llamadas a DeepSeek
	turnosPorIPh  = 3000
	tiempoDeep    = 9 * time.Second
	urlDeepSeek   = "https://api.deepseek.com/v1/chat/completions"
	modeloDeep    = "deepseek-chat"
	noTeEntendi   = "No te entendí bien, ¿me lo preguntas de otra forma?"
	respuestaMaxC = 420
)

var gestos = map[string]bool{"neutra": true, "tranquila": true, "pensativa": true, "dudosa": true, "sorprendida": true,
	"emocionada": true, "aliviada": true, "seria": true, "molesta": true, "nerviosa": true, "incomoda": true,
	"avergonzada": true, "triste": true}

// ---------------------------------------------------------------- límite por IP

type limite struct {
	mu  sync.Mutex
	max int
	ven time.Duration
	v   map[string][]time.Time
}

func nuevoLimite(max int, ventana time.Duration) *limite {
	return &limite{max: max, ven: ventana, v: map[string][]time.Time{}}
}

func (l *limite) permitir(ip string, ahora time.Time) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	ts := l.v[ip][:0]
	for _, t := range l.v[ip] {
		if ahora.Sub(t) < l.ven {
			ts = append(ts, t)
		}
	}
	if len(ts) >= l.max {
		l.v[ip] = ts
		return false
	}
	l.v[ip] = append(ts, ahora)
	if len(l.v) > 20000 {
		for k, xs := range l.v {
			if len(xs) == 0 || ahora.Sub(xs[len(xs)-1]) > l.ven {
				delete(l.v, k)
			}
		}
	}
	return true
}

func ipDe(r *http.Request) string {
	if x := r.Header.Get("X-Real-IP"); x != "" {
		return x
	}
	h, _, _ := net.SplitHostPort(r.RemoteAddr)
	return h
}

// ---------------------------------------------------------------- DeepSeek

type Turno struct {
	P string `json:"p"`
	R string `json:"r"`
}

type PedidoRosa struct {
	Pregunta     string  `json:"pregunta"`
	Historial    []Turno `json:"historial"`
	Repreguntas  int     `json:"repreguntas"`
	PuedeRevelar bool    `json:"puede_revelar"`
	Revelado     bool    `json:"revelado"`
	Pista        bool    `json:"pista"`
}

type RespuestaRosa struct {
	Respuesta string `json:"respuesta"`
	Gesto     string `json:"gesto"`
	Revelo    string `json:"revelo"`
}

// IA es lo que el servidor necesita de un modelo: recibe el sistema y el usuario, devuelve el texto (JSON).
type IA func(ctx context.Context, sistema, usuario string) (string, error)

func deepSeek(clave string, cli *http.Client) IA {
	return func(ctx context.Context, sistema, usuario string) (string, error) {
		cuerpo, _ := json.Marshal(map[string]any{
			"model": modeloDeep,
			"messages": []map[string]string{
				{"role": "system", "content": sistema},
				{"role": "user", "content": usuario},
			},
			"response_format": map[string]string{"type": "json_object"},
			"temperature":     0.6,
			"max_tokens":      260,
		})
		req, err := http.NewRequestWithContext(ctx, http.MethodPost, urlDeepSeek, bytes.NewReader(cuerpo))
		if err != nil {
			return "", err
		}
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Authorization", "Bearer "+clave)
		res, err := cli.Do(req)
		if err != nil {
			return "", err
		}
		defer res.Body.Close()
		b, _ := io.ReadAll(io.LimitReader(res.Body, 64<<10))
		if res.StatusCode != http.StatusOK {
			return "", errors.New("deepseek: HTTP " + strconv.Itoa(res.StatusCode))
		}
		var x struct {
			Choices []struct {
				Message struct {
					Content string `json:"content"`
				} `json:"message"`
			} `json:"choices"`
		}
		if err := json.Unmarshal(b, &x); err != nil || len(x.Choices) == 0 {
			return "", errors.New("deepseek: respuesta ilegible")
		}
		return x.Choices[0].Message.Content, nil
	}
}

// reglasRosa toma las reglas del escenario del LMS y deja fuera la primera (formato de tabla del LMS) y la última
// (título y notas): aquí la salida es un JSON simple.
func reglasRosa(escenario []byte) (string, error) {
	var e struct {
		Reglas []string `json:"reglas"`
	}
	if err := json.Unmarshal(escenario, &e); err != nil {
		return "", err
	}
	var sb strings.Builder
	sb.WriteString("Eres ROSA, un personaje FICTICIO de práctica para una entrevista de empatía en un curso de Design Thinking. ")
	sb.WriteString("El usuario es un alumno que te entrevista. Mantente coherente con lo que ya dijiste en la conversación.\n\n")
	for _, r := range e.Reglas {
		if strings.HasPrefix(r, "IMPORTANTE:") || strings.HasPrefix(r, "En titulo") {
			continue
		}
		sb.WriteString("- ")
		sb.WriteString(r)
		sb.WriteString("\n")
	}
	sb.WriteString("\nResponde SOLO con un objeto JSON, sin texto alrededor: ")
	sb.WriteString(`{"respuesta": "lo que Rosa dice, 1 a 3 oraciones, máximo 60 palabras", "gesto": "una de: neutra, tranquila, pensativa, dudosa, sorprendida, emocionada, aliviada, seria, molesta, nerviosa, incomoda, avergonzada, triste", "revelo": "no | pista | si"}`)
	sb.WriteString("\nNunca escribas «ya pe». No uses listas. No des consejos ni soluciones.")
	return sb.String(), nil
}

func limpiarTexto(s string, max int) string {
	s = strings.Map(func(c rune) rune {
		if unicode.IsControl(c) || unicode.In(c, unicode.Cf, unicode.Co, unicode.Cs) {
			return ' '
		}
		return c
	}, s)
	s = strings.Join(strings.Fields(s), " ")
	if utf8.RuneCountInString(s) > max {
		r := []rune(s)
		s = string(r[:max])
	}
	return s
}

func mensajeUsuario(p PedidoRosa) string {
	var sb strings.Builder
	if len(p.Historial) > 0 {
		sb.WriteString("Conversación hasta ahora:\n")
		for _, t := range p.Historial {
			sb.WriteString("Entrevistador: «" + t.P + "»\nRosa: «" + t.R + "»\n")
		}
		sb.WriteString("\n")
	}
	si := func(b bool) string {
		if b {
			return "sí"
		}
		return "no"
	}
	sb.WriteString("Estado: repreguntas = " + strconv.Itoa(p.Repreguntas))
	sb.WriteString("; ya contaste el secreto = " + si(p.Revelado))
	sb.WriteString("; ya diste una pista = " + si(p.Pista) + ".\n")
	if p.Revelado {
		sb.WriteString("Ya contaste el secreto: puedes profundizar en él.\n")
	} else if p.PuedeRevelar {
		sb.WriteString("Si esta pregunta es abierta o pregunta por qué, por sentimientos o por lo que hiciste después, ahora SÍ puedes contar el secreto con emoción (revelo = si).\n")
	} else {
		sb.WriteString("En esta respuesta NO cuentes el secreto: a lo más una pista vaga (revelo = no o pista).\n")
	}
	sb.WriteString("\nÚltima pregunta del entrevistador: «" + p.Pregunta + "»")
	return sb.String()
}

func sinTildes(s string) string {
	r := strings.NewReplacer("á", "a", "é", "e", "í", "i", "ó", "o", "ú", "u", "Á", "a", "É", "e", "Í", "i", "Ó", "o", "Ú", "u")
	return strings.ToLower(strings.TrimSpace(r.Replace(s)))
}

// validar deja la respuesta del modelo dentro de las reglas: texto limpio y corto, gesto conocido, revelo coherente.
func validar(crudo string, p PedidoRosa) (RespuestaRosa, error) {
	crudo = strings.TrimSpace(crudo)
	if i := strings.Index(crudo, "{"); i > 0 {
		crudo = crudo[i:]
	}
	if j := strings.LastIndex(crudo, "}"); j >= 0 && j < len(crudo)-1 {
		crudo = crudo[:j+1]
	}
	var r RespuestaRosa
	if err := json.Unmarshal([]byte(crudo), &r); err != nil {
		return r, errors.New("json inválido")
	}
	r.Respuesta = limpiarTexto(r.Respuesta, respuestaMaxC)
	r.Respuesta = strings.ReplaceAll(r.Respuesta, "ya pe", "ya")
	if utf8.RuneCountInString(r.Respuesta) < 2 {
		return r, errors.New("respuesta vacía")
	}
	r.Gesto = sinTildes(r.Gesto)
	if !gestos[r.Gesto] {
		r.Gesto = "pensativa"
	}
	r.Revelo = sinTildes(r.Revelo)
	if r.Revelo != "si" && r.Revelo != "pista" {
		r.Revelo = "no"
	}
	if r.Revelo == "si" && !p.PuedeRevelar && !p.Revelado {
		r.Revelo = "pista"
	}
	return r, nil
}

// ---------------------------------------------------------------- servidor

type Server struct {
	ia        IA
	sistema   string
	ahora     func() time.Time
	limIA     *limite
	limTurno  *limite
	muDia     sync.Mutex
	dia       string
	usoDia    int
	turnosLoc atomic.Int64
	turnosIA  atomic.Int64
	fallosIA  atomic.Int64
	desde     time.Time
	archivos  map[string]*archivo
}

type archivo struct {
	tipo   string
	datos  []byte
	gz     []byte
	etag   string
	maxAge int
}

func responder(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(code)
	json.NewEncoder(w).Encode(v)
}

func errorJSON(w http.ResponseWriter, code int, msg string) {
	responder(w, code, map[string]string{"error": msg})
}

func (s *Server) cupoDiario() bool {
	s.muDia.Lock()
	defer s.muDia.Unlock()
	d := s.ahora().UTC().Format("2006-01-02")
	if d != s.dia {
		s.dia, s.usoDia = d, 0
	}
	if s.usoDia >= iaPorDia {
		return false
	}
	s.usoDia++
	return true
}

func (s *Server) rosa(w http.ResponseWriter, r *http.Request) {
	if s.ia == nil {
		s.fallosIA.Add(1)
		responder(w, http.StatusOK, map[string]string{"error": "sin_ia", "respuesta": noTeEntendi, "gesto": "dudosa", "revelo": "no"})
		return
	}
	if !s.limIA.permitir(ipDe(r), s.ahora()) || !s.cupoDiario() {
		s.fallosIA.Add(1)
		responder(w, http.StatusOK, map[string]string{"error": "tope", "respuesta": noTeEntendi, "gesto": "dudosa", "revelo": "no"})
		return
	}
	var p PedidoRosa
	r.Body = http.MaxBytesReader(w, r.Body, maxCuerpo)
	if err := json.NewDecoder(r.Body).Decode(&p); err != nil {
		errorJSON(w, http.StatusBadRequest, "cuerpo inválido")
		return
	}
	p.Pregunta = limpiarTexto(p.Pregunta, maxPregunta)
	if utf8.RuneCountInString(p.Pregunta) < 2 {
		errorJSON(w, http.StatusBadRequest, "falta la pregunta")
		return
	}
	if len(p.Historial) > maxHistorial {
		p.Historial = p.Historial[len(p.Historial)-maxHistorial:]
	}
	for i := range p.Historial {
		p.Historial[i].P = limpiarTexto(p.Historial[i].P, maxPregunta)
		p.Historial[i].R = limpiarTexto(p.Historial[i].R, respuestaMaxC)
	}
	if p.Repreguntas < 0 || p.Repreguntas > 99 {
		p.Repreguntas = 0
	}
	ctx, cancel := context.WithTimeout(r.Context(), tiempoDeep)
	defer cancel()
	t0 := time.Now()
	crudo, err := s.ia(ctx, s.sistema, mensajeUsuario(p))
	var res RespuestaRosa
	if err == nil {
		res, err = validar(crudo, p)
	}
	if err != nil {
		s.fallosIA.Add(1)
		log.Printf("ia: %v (%v)", err, time.Since(t0).Round(time.Millisecond))
		responder(w, http.StatusOK, map[string]string{"error": "ia", "respuesta": noTeEntendi, "gesto": "dudosa", "revelo": "no"})
		return
	}
	responder(w, http.StatusOK, map[string]any{"respuesta": res.Respuesta, "gesto": res.Gesto, "revelo": res.Revelo, "ms": time.Since(t0).Milliseconds()})
}

// turno: la página avisa (sendBeacon) si resolvió el turno al instante o con la IA. Solo se cuentan.
func (s *Server) turno(w http.ResponseWriter, r *http.Request) {
	if !s.limTurno.permitir(ipDe(r), s.ahora()) {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	var in struct {
		Via string `json:"via"`
	}
	r.Body = http.MaxBytesReader(w, r.Body, 1<<10)
	if json.NewDecoder(r.Body).Decode(&in) == nil {
		switch in.Via {
		case "local":
			s.turnosLoc.Add(1)
		case "ia":
			s.turnosIA.Add(1)
		}
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) estadisticas(w http.ResponseWriter, r *http.Request) {
	loc, ia := s.turnosLoc.Load(), s.turnosIA.Load()
	parte := 0.0
	if loc+ia > 0 {
		parte = float64(ia) / float64(loc+ia)
	}
	responder(w, http.StatusOK, map[string]any{"turnos_local": loc, "turnos_ia": ia, "parte_ia": parte,
		"fallos_ia": s.fallosIA.Load(), "ia_activa": s.ia != nil, "desde": s.desde.UTC().Format(time.RFC3339)})
}

// ---------------------------------------------------------------- archivos estáticos (en memoria, con gzip y ETag)

func cargarArchivos(raiz fs.FS) (map[string]*archivo, error) {
	out := map[string]*archivo{}
	err := fs.WalkDir(raiz, ".", func(p string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}
		b, err := fs.ReadFile(raiz, p)
		if err != nil {
			return err
		}
		ext := path.Ext(p)
		tipo := mime.TypeByExtension(ext)
		switch ext {
		case ".glb":
			tipo = "model/gltf-binary"
		case ".bin":
			tipo = "application/octet-stream"
		case ".js":
			tipo = "text/javascript; charset=utf-8"
		case ".txt":
			tipo = "text/plain; charset=utf-8"
		}
		if tipo == "" {
			tipo = "application/octet-stream"
		}
		suma := sha256.Sum256(b)
		a := &archivo{tipo: tipo, datos: b, etag: `"` + hex.EncodeToString(suma[:8]) + `"`, maxAge: 300}
		if ext == ".glb" || p == "rosa3d-motor.js" {
			a.maxAge = 7 * 86400
		}
		if ext == ".html" {
			a.maxAge = 0
		}
		if ext == ".js" || ext == ".css" || ext == ".html" || ext == ".svg" || ext == ".bin" || ext == ".json" || ext == ".txt" {
			var z bytes.Buffer
			zw, _ := gzip.NewWriterLevel(&z, gzip.BestCompression)
			zw.Write(b)
			zw.Close()
			if z.Len() < len(b)*9/10 {
				a.gz = z.Bytes()
			}
		}
		out[p] = a
		return nil
	})
	return out, err
}

func (s *Server) estatico(nombre string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		a := s.archivos[nombre]
		if a == nil {
			http.NotFound(w, r)
			return
		}
		h := w.Header()
		h.Set("Content-Type", a.tipo)
		h.Set("ETag", a.etag)
		if a.maxAge > 0 {
			h.Set("Cache-Control", "public, max-age="+strconv.Itoa(a.maxAge))
		} else {
			h.Set("Cache-Control", "no-cache")
		}
		if a.gz != nil {
			h.Set("Vary", "Accept-Encoding")
		}
		if m := r.Header.Get("If-None-Match"); m != "" && m == a.etag {
			w.WriteHeader(http.StatusNotModified)
			return
		}
		cuerpo := a.datos
		if a.gz != nil && strings.Contains(r.Header.Get("Accept-Encoding"), "gzip") {
			h.Set("Content-Encoding", "gzip")
			cuerpo = a.gz
		}
		h.Set("Content-Length", strconv.Itoa(len(cuerpo)))
		w.WriteHeader(http.StatusOK)
		if r.Method != http.MethodHead {
			w.Write(cuerpo)
		}
	}
}

func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/salud", func(w http.ResponseWriter, r *http.Request) {
		responder(w, 200, map[string]bool{"ok": true, "ia": s.ia != nil})
	})
	mux.HandleFunc("POST /api/rosa", s.rosa)
	mux.HandleFunc("POST /api/turno", s.turno)
	mux.HandleFunc("GET /api/estadisticas", s.estadisticas)
	for n := range s.archivos {
		if n == "index.html" {
			continue
		}
		mux.HandleFunc("GET /"+n, s.estatico(n))
	}
	mux.HandleFunc("GET /{$}", s.estatico("index.html"))
	return seguridad(mux)
}

func seguridad(h http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Security-Policy", "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self' blob: data:; media-src 'self' blob:; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "no-referrer")
		w.Header().Set("Permissions-Policy", "microphone=(self), camera=(), geolocation=()")
		h.ServeHTTP(w, r)
	})
}

func nuevoServidor(ia IA) (*Server, error) {
	sub, err := fs.Sub(webFS, "web")
	if err != nil {
		return nil, err
	}
	arch, err := cargarArchivos(sub)
	if err != nil {
		return nil, err
	}
	sis, err := reglasRosa(escenarioJSON)
	if err != nil {
		return nil, err
	}
	return &Server{ia: ia, sistema: sis, ahora: time.Now, limIA: nuevoLimite(iaPorIPHora, time.Hour),
		limTurno: nuevoLimite(turnosPorIPh, time.Hour), desde: time.Now(), archivos: arch}, nil
}

func main() {
	puerto := os.Getenv("PORT")
	if puerto == "" {
		puerto = "18742"
	}
	var ia IA
	if k := strings.TrimSpace(os.Getenv("DEEPSEEK_API_KEY")); k != "" {
		ia = deepSeek(k, &http.Client{Timeout: tiempoDeep + time.Second})
	}
	s, err := nuevoServidor(ia)
	if err != nil {
		log.Fatal(err)
	}
	log.Printf("Entrevista a Rosa en :%s (respaldo DeepSeek: %v, %d archivos)", puerto, ia != nil, len(s.archivos))
	srv := &http.Server{Addr: ":" + puerto, Handler: s.Handler(), ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout: 20 * time.Second, WriteTimeout: 60 * time.Second, IdleTimeout: 120 * time.Second}
	log.Fatal(srv.ListenAndServe())
}
