// Concierto de Agentes: juego de ritmo de la clase «DeepSeek, el orquestador»
// (https://jmd-learn.online/concierto-agentes/).
//
// El alumno arma su orquesta en una interfaz con aspecto de harness (agente, subagente, proceso en
// segundo plano e IA externa) y después toca una canción propia de 44 segundos: cada color es una
// de esas piezas y hay que pulsar su tecla justo cuando la nota cruza la línea.
//
// La música y la partitura viven en el cliente (WebAudio). El servidor solo lleva la tabla
// compartida por WebSocket: quién está tocando, su puntaje en vivo y la mejor marca de cada uno.
package main

import (
	"context"
	"crypto/sha256"
	"embed"
	"encoding/hex"
	"encoding/json"
	"io"
	"io/fs"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/coder/websocket"
)

//go:embed web
var webFS embed.FS

const (
	maxConectados = 150
	topePuntos    = 60000 // 106 notas perfectas con el combo al máximo no llegan a 37 000
)

type Jugador struct {
	id      int
	nombre  string
	staff   bool
	mejor   int
	acierto int // % de la mejor marca
	vivo    int
	combo   int
	tocando bool
	veces   int
	salida  chan []byte
	cerrar  context.CancelFunc
	visto   time.Time
}

type Sala struct {
	mu      sync.Mutex
	jug     map[string]*Jugador
	sigID   int
	sucio   bool
	lms     string
	local   bool
	medios  string // carpeta con cancion.mp3 y cancion.json (fuera de la imagen)
	cacheMu sync.Mutex
	cache   map[string]entradaCache
}

type mensaje struct {
	T     string `json:"t"`
	A     string `json:"a"`
	Pts   int    `json:"pts"`
	Combo int    `json:"combo"`
	Pct   int    `json:"pct"`
}

func acotar(v, a, b int) int { return max(a, min(b, v)) }

func (s *Sala) recibir(j *Jugador, m mensaje) {
	s.sucio = true
	switch m.T {
	case "p": // latido mientras toca
		j.tocando, j.vivo, j.combo = true, acotar(m.Pts, 0, topePuntos), acotar(m.Combo, 0, 200)
	case "fin":
		pts := acotar(m.Pts, 0, topePuntos)
		j.tocando, j.vivo, j.combo = false, 0, 0
		j.veces++
		if pts > j.mejor {
			j.mejor, j.acierto = pts, acotar(m.Pct, 0, 100)
		}
	case "deja":
		j.tocando, j.vivo, j.combo = false, 0, 0
	case "admin":
		if j.staff && m.A == "reiniciar" {
			for _, o := range s.jug {
				o.mejor, o.acierto, o.veces = 0, 0, 0
			}
		}
	}
}

// tabla: [id, nombre, mejor, acierto, vivo, combo, banderas] con 1 = tocando, 2 = conectado, 4 = instructor.
func (s *Sala) tabla() []byte {
	lista := make([]*Jugador, 0, len(s.jug))
	for _, j := range s.jug {
		if j.salida != nil || j.mejor > 0 {
			lista = append(lista, j)
		}
	}
	sort.Slice(lista, func(a, b int) bool {
		if lista[a].mejor != lista[b].mejor {
			return lista[a].mejor > lista[b].mejor
		}
		return lista[a].id < lista[b].id
	})
	filas := make([]any, 0, len(lista))
	for _, j := range lista {
		b := 0
		if j.tocando {
			b |= 1
		}
		if j.salida != nil {
			b |= 2
		}
		if j.staff {
			b |= 4
		}
		filas = append(filas, []any{j.id, j.nombre, j.mejor, j.acierto, j.vivo, j.combo, b})
	}
	b, _ := json.Marshal(map[string]any{"t": "t", "j": filas})
	return b
}

func (s *Sala) correr(ctx context.Context) {
	tic := time.NewTicker(500 * time.Millisecond)
	defer tic.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-tic.C:
		}
		s.mu.Lock()
		ahora := time.Now()
		for clave, j := range s.jug {
			if j.salida == nil && ahora.Sub(j.visto) > 6*time.Hour {
				delete(s.jug, clave)
			}
		}
		if s.sucio {
			s.sucio = false
			b := s.tabla()
			for _, j := range s.jug {
				if j.salida != nil {
					select {
					case j.salida <- b:
					default:
					}
				}
			}
		}
		s.mu.Unlock()
	}
}

// ---- Identidad (igual que en sala-orquesta) ---------------------------------

const cookieLMS = "lms_session"

type Identidad struct {
	Email string   `json:"email"`
	Name  string   `json:"name"`
	Roles []string `json:"roles"`
}

func (i *Identidad) Staff() bool {
	for _, r := range i.Roles {
		if r == "instructor" || r == "admin" {
			return true
		}
	}
	return false
}

type entradaCache struct {
	id    *Identidad
	hasta time.Time
}

var clienteLMS = &http.Client{Timeout: 3 * time.Second}

func (s *Sala) quienEs(r *http.Request) *Identidad {
	c, err := r.Cookie(cookieLMS)
	if s.lms == "" || err != nil || c.Value == "" {
		return nil
	}
	h := sha256.Sum256([]byte(c.Value))
	k := hex.EncodeToString(h[:8])
	s.cacheMu.Lock()
	if e, ok := s.cache[k]; ok && time.Now().Before(e.hasta) {
		s.cacheMu.Unlock()
		return e.id
	}
	s.cacheMu.Unlock()
	var id *Identidad
	req, err := http.NewRequestWithContext(r.Context(), "GET", strings.TrimRight(s.lms, "/")+"/api/v1/me", nil)
	if err == nil {
		req.AddCookie(&http.Cookie{Name: cookieLMS, Value: c.Value})
		req.Header.Set("Accept", "application/json")
		if resp, err := clienteLMS.Do(req); err == nil {
			b, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
			resp.Body.Close()
			var x Identidad
			if resp.StatusCode == 200 && json.Unmarshal(b, &x) == nil && x.Email != "" {
				id = &x
			}
		}
	}
	s.cacheMu.Lock()
	if len(s.cache) > 500 {
		clear(s.cache)
	}
	s.cache[k] = entradaCache{id: id, hasta: time.Now().Add(60 * time.Second)}
	s.cacheMu.Unlock()
	return id
}

var (
	espacios     = regexp.MustCompile(`\s+`)
	nombreValido = regexp.MustCompile(`^[\p{L}\p{M}0-9 .'\-]+$`)
)

func limpiarNombre(n string) string { return strings.TrimSpace(espacios.ReplaceAllString(n, " ")) }

func nombreBueno(n string) bool {
	k := utf8.RuneCountInString(n)
	return k >= 2 && k <= 24 && nombreValido.MatchString(n) && !esOfensivo(n)
}

func nombreCorto(n string) string {
	p := strings.Fields(limpiarNombre(n))
	if len(p) > 2 {
		p = p[:2]
	}
	for i, w := range p {
		r := []rune(strings.ToLower(w))
		if len(r) > 0 {
			p[i] = strings.ToUpper(string(r[:1])) + string(r[1:])
		}
	}
	out := []rune(strings.Join(p, " "))
	if len(out) > 22 {
		out = out[:22]
	}
	if len(out) < 2 {
		return "Alumno"
	}
	return string(out)
}

func responder(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}

func (s *Sala) conectar(w http.ResponseWriter, r *http.Request) {
	token := r.URL.Query().Get("t")
	nombre := limpiarNombre(r.URL.Query().Get("n"))
	clave, staff := "", s.local
	if id := s.quienEs(r); id != nil {
		clave, nombre, staff = "lms:"+strings.ToLower(id.Email), nombreCorto(id.Name), id.Staff()
	} else {
		if len(token) < 16 || len(token) > 64 || !nombreBueno(nombre) {
			http.Error(w, "entra con tu nombre", http.StatusUnauthorized)
			return
		}
		clave = "inv:" + token
	}
	s.mu.Lock()
	conectados := 0
	for _, j := range s.jug {
		if j.salida != nil {
			conectados++
		}
	}
	s.mu.Unlock()
	if conectados >= maxConectados {
		http.Error(w, "sala llena", http.StatusServiceUnavailable)
		return
	}
	conn, err := websocket.Accept(w, r, &websocket.AcceptOptions{OriginPatterns: []string{"jmd-learn.online", "localhost:*", "127.0.0.1:*"}})
	if err != nil {
		return
	}
	defer conn.CloseNow()
	conn.SetReadLimit(256)
	ctx, cancelar := context.WithCancel(r.Context())
	defer cancelar()
	salida := make(chan []byte, 8)

	s.mu.Lock()
	j := s.jug[clave]
	if j == nil {
		s.sigID++
		j = &Jugador{id: s.sigID}
		s.jug[clave] = j
	} else if j.cerrar != nil {
		j.cerrar()
	}
	j.nombre, j.staff, j.salida, j.cerrar, j.visto, j.tocando = nombre, staff, salida, cancelar, time.Now(), false
	yo, _ := json.Marshal(map[string]any{"t": "y", "id": j.id, "nombre": j.nombre, "staff": j.staff, "mejor": j.mejor})
	salida <- yo
	salida <- s.tabla()
	s.sucio = true
	s.mu.Unlock()
	defer func() {
		s.mu.Lock()
		if j.salida == salida {
			j.salida, j.cerrar, j.visto, j.tocando, s.sucio = nil, nil, time.Now(), false, true
		}
		s.mu.Unlock()
	}()

	go func() {
		defer cancelar()
		for {
			_, b, err := conn.Read(ctx)
			if err != nil {
				return
			}
			var m mensaje
			if json.Unmarshal(b, &m) != nil {
				continue
			}
			s.mu.Lock()
			if j.salida == salida {
				s.recibir(j, m)
			}
			s.mu.Unlock()
		}
	}()
	for {
		select {
		case <-ctx.Done():
			return
		case b := <-salida:
			wctx, listo := context.WithTimeout(ctx, 4*time.Second)
			err := conn.Write(wctx, websocket.MessageText, b)
			listo()
			if err != nil {
				return
			}
		}
	}
}

func (s *Sala) hayCancion() bool {
	if s.medios == "" {
		return false
	}
	for _, n := range []string{"cancion.json", "cancion.mp3"} {
		if _, err := os.Stat(filepath.Join(s.medios, n)); err != nil {
			return false
		}
	}
	return true
}

func (s *Sala) rutas() http.Handler {
	mux := http.NewServeMux()
	web, _ := fs.Sub(webFS, "web")
	archivos := http.FileServerFS(web)
	mux.HandleFunc("GET /", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-cache")
		archivos.ServeHTTP(w, r)
	})
	mux.HandleFunc("GET /api/ws", s.conectar)
	mux.HandleFunc("GET /api/yo", func(w http.ResponseWriter, r *http.Request) {
		if id := s.quienEs(r); id != nil {
			responder(w, 200, map[string]any{"lms": true, "nombre": nombreCorto(id.Name), "staff": id.Staff(), "cancion": s.hayCancion()})
			return
		}
		responder(w, 200, map[string]any{"lms": false, "staff": s.local, "cancion": s.local && s.hayCancion()})
	})
	// La canción y su letra son un fragmento de una grabación comercial, usado con fines educativos:
	// solo se entregan a quien tiene sesión en el LMS (alumnos e instructor), nunca a invitados.
	for _, nombre := range []string{"cancion.json", "cancion.mp3"} {
		mux.HandleFunc("GET /api/"+nombre, func(w http.ResponseWriter, r *http.Request) {
			if !s.local && s.quienEs(r) == nil {
				http.Error(w, "solo para alumnos con sesión", http.StatusForbidden)
				return
			}
			f, err := os.Open(filepath.Join(s.medios, nombre))
			if s.medios == "" || err != nil {
				http.NotFound(w, r)
				return
			}
			defer f.Close()
			st, _ := f.Stat()
			w.Header().Set("Cache-Control", "private, max-age=3600")
			w.Header().Set("X-Robots-Tag", "noindex")
			http.ServeContent(w, r, nombre, st.ModTime(), f)
		})
	}
	mux.HandleFunc("GET /api/nombre", func(w http.ResponseWriter, r *http.Request) {
		responder(w, 200, map[string]bool{"ok": nombreBueno(limpiarNombre(r.URL.Query().Get("n")))})
	})
	mux.HandleFunc("GET /api/salud", func(w http.ResponseWriter, r *http.Request) {
		s.mu.Lock()
		n := 0
		for _, j := range s.jug {
			if j.salida != nil {
				n++
			}
		}
		s.mu.Unlock()
		responder(w, 200, map[string]any{"ok": true, "conectados": n})
	})
	return mux
}

func main() {
	puerto := os.Getenv("PORT")
	if puerto == "" {
		puerto = "18798"
	}
	if _, err := strconv.Atoi(puerto); err != nil {
		log.Fatal("PORT no válido")
	}
	s := &Sala{jug: map[string]*Jugador{}, lms: os.Getenv("SALA_LMS"), local: os.Getenv("SALA_LOCAL") == "1", medios: os.Getenv("SALA_MEDIOS"), cache: map[string]entradaCache{}}
	go s.correr(context.Background())
	srv := &http.Server{Addr: ":" + puerto, Handler: s.rutas(), ReadHeaderTimeout: 5 * time.Second}
	log.Printf("concierto de agentes en :%s (lms=%q local=%v)", puerto, s.lms, s.local)
	log.Fatal(srv.ListenAndServe())
}
