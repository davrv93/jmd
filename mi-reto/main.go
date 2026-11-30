// Mi reto: página pública para que cada alumno de «Design Thinking con Claude» escriba su problema antes de la
// sesión 1. Pone su nombre, recibe una URL propia (jmd-learn.online/mi-reto/<slug>) que guarda y comparte, y con la
// clave que queda en su navegador (o en su enlace de edición) la puede corregir. Sin cuenta.
// Cada reto es un JSON en DATOS (bind-mount). El profe ve la lista en /todos con la clave CLAVE_PROFE.
// Publicado en https://jmd-learn.online/mi-reto/ (contenedor mi-reto en 127.0.0.1:18731).
package main

import (
	"bytes"
	"crypto/rand"
	"crypto/subtle"
	"embed"
	"encoding/hex"
	"encoding/json"
	"errors"
	"html/template"
	"io/fs"
	"log"
	"math/big"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode"
	"unicode/utf8"
)

//go:embed web
var webFS embed.FS

const (
	maxRetos     = 5000
	maxCuerpo    = 8 << 10
	creacionesIP = 20 // por hora y por IP
)

// Campos con su largo máximo (en caracteres). Los tres primeros son obligatorios.
var campos = []struct {
	nombre string
	max    int
	oblig  bool
}{
	{"nombre", 60, true},
	{"problema", 400, true},
	{"quien", 200, true},
	{"vi", 600, false},
	{"entrevistar", 160, false},
}

type Reto struct {
	Slug        string `json:"slug"`
	Clave       string `json:"clave,omitempty"`
	Nombre      string `json:"nombre"`
	Problema    string `json:"problema"`
	Quien       string `json:"quien"`
	Vi          string `json:"vi"`
	Entrevistar string `json:"entrevistar"`
	Creado      int64  `json:"creado"`
	Editado     int64  `json:"editado"`
}

func (r *Reto) publico() Reto { c := *r; c.Clave = ""; return c }

func (r *Reto) poner(c string, v string) {
	switch c {
	case "nombre":
		r.Nombre = v
	case "problema":
		r.Problema = v
	case "quien":
		r.Quien = v
	case "vi":
		r.Vi = v
	case "entrevistar":
		r.Entrevistar = v
	}
}

type Almacen struct {
	mu    sync.Mutex
	dir   string
	retos map[string]*Reto
}

var reSlug = regexp.MustCompile(`^[a-z]{1,20}-[a-z2-9]{4}$`)

func abrir(dir string) (*Almacen, error) {
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return nil, err
	}
	a := &Almacen{dir: dir, retos: map[string]*Reto{}}
	es, err := os.ReadDir(dir)
	if err != nil {
		return nil, err
	}
	for _, e := range es {
		n := e.Name()
		if !strings.HasSuffix(n, ".json") || !reSlug.MatchString(strings.TrimSuffix(n, ".json")) {
			continue
		}
		b, err := os.ReadFile(filepath.Join(dir, n))
		if err != nil {
			return nil, err
		}
		var r Reto
		if err := json.Unmarshal(b, &r); err != nil {
			log.Printf("ignoro %s: %v", n, err)
			continue
		}
		a.retos[r.Slug] = &r
	}
	return a, nil
}

// guardar escribe el reto de forma atómica (archivo temporal + rename). Se llama con a.mu tomado.
func (a *Almacen) guardar(r *Reto) error {
	b, err := json.MarshalIndent(r, "", " ")
	if err != nil {
		return err
	}
	tmp, err := os.CreateTemp(a.dir, ".tmp-*")
	if err != nil {
		return err
	}
	if _, err := tmp.Write(b); err != nil {
		tmp.Close()
		os.Remove(tmp.Name())
		return err
	}
	if err := tmp.Close(); err != nil {
		os.Remove(tmp.Name())
		return err
	}
	return os.Rename(tmp.Name(), filepath.Join(a.dir, r.Slug+".json"))
}

const letras = "abcdefghjkmnpqrstuvwxyz23456789"

func azar(n int) string {
	var sb strings.Builder
	for i := 0; i < n; i++ {
		k, _ := rand.Int(rand.Reader, big.NewInt(int64(len(letras))))
		sb.WriteByte(letras[k.Int64()])
	}
	return sb.String()
}

// base del slug: el primer nombre en minúsculas, sin tildes ni símbolos («José María» → «jose»).
var sinTildes = strings.NewReplacer("á", "a", "à", "a", "ä", "a", "â", "a", "é", "e", "è", "e", "ë", "e", "ê", "e",
	"í", "i", "ì", "i", "ï", "i", "î", "i", "ó", "o", "ò", "o", "ö", "o", "ô", "o", "ú", "u", "ù", "u", "ü", "u", "û", "u", "ñ", "n", "ç", "c")

func baseSlug(nombre string) string {
	t := sinTildes.Replace(strings.ToLower(nombre))
	var sb strings.Builder
	for _, c := range t {
		if c >= 'a' && c <= 'z' {
			sb.WriteRune(c)
		} else if sb.Len() > 0 {
			break
		}
		if sb.Len() >= 20 {
			break
		}
	}
	if sb.Len() == 0 {
		return "reto"
	}
	return sb.String()
}

func limpiar(s string, max int) (string, error) {
	s = strings.ReplaceAll(s, "\r\n", "\n")
	s = strings.Map(func(c rune) rune {
		if c == '\n' || c == '\t' {
			return c
		}
		if unicode.IsControl(c) {
			return -1
		}
		return c
	}, s)
	s = strings.TrimSpace(s)
	if utf8.RuneCountInString(s) > max {
		return "", errors.New("largo")
	}
	return s, nil
}

// leerReto valida el cuerpo; parcial = true permite campos ausentes (edición).
func leerReto(m map[string]string, r *Reto, parcial bool) (string, bool) {
	for _, c := range campos {
		v, ok := m[c.nombre]
		if !ok && parcial {
			continue
		}
		v, err := limpiar(v, c.max)
		if err != nil {
			return c.nombre + ": máximo " + strconv.Itoa(c.max) + " caracteres", false
		}
		if c.oblig && v == "" {
			return "falta «" + c.nombre + "»", false
		}
		r.poner(c.nombre, v)
	}
	return "", true
}

// ---------------------------------------------------------------- límite de creaciones por IP

type limite struct {
	mu sync.Mutex
	v  map[string][]time.Time
}

func (l *limite) permitir(ip string) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	ahora := time.Now()
	ts := l.v[ip][:0]
	for _, t := range l.v[ip] {
		if ahora.Sub(t) < time.Hour {
			ts = append(ts, t)
		}
	}
	if len(ts) >= creacionesIP {
		l.v[ip] = ts
		return false
	}
	l.v[ip] = append(ts, ahora)
	return true
}

func ipDe(r *http.Request) string {
	if x := r.Header.Get("X-Real-IP"); x != "" {
		return x
	}
	h, _, _ := net.SplitHostPort(r.RemoteAddr)
	return h
}

// ---------------------------------------------------------------- HTTP

type Server struct {
	a          *Almacen
	claveProfe string
	lim        *limite
	pagina     *template.Template
	todos      []byte
	estaticos  fs.FS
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

func leerCuerpo(w http.ResponseWriter, r *http.Request) (map[string]string, bool) {
	r.Body = http.MaxBytesReader(w, r.Body, maxCuerpo)
	var m map[string]string
	if err := json.NewDecoder(r.Body).Decode(&m); err != nil {
		errorJSON(w, http.StatusBadRequest, "cuerpo inválido")
		return nil, false
	}
	return m, true
}

func (s *Server) crear(w http.ResponseWriter, r *http.Request) {
	if !s.lim.permitir(ipDe(r)) {
		errorJSON(w, http.StatusTooManyRequests, "demasiados retos desde esta conexión; prueba en una hora")
		return
	}
	m, ok := leerCuerpo(w, r)
	if !ok {
		return
	}
	nuevo := &Reto{}
	if msg, ok := leerReto(m, nuevo, false); !ok {
		errorJSON(w, http.StatusBadRequest, msg)
		return
	}
	s.a.mu.Lock()
	defer s.a.mu.Unlock()
	if len(s.a.retos) >= maxRetos {
		errorJSON(w, http.StatusServiceUnavailable, "lleno")
		return
	}
	base := baseSlug(nuevo.Nombre)
	for i := 0; ; i++ {
		nuevo.Slug = base + "-" + azar(4)
		if _, existe := s.a.retos[nuevo.Slug]; !existe {
			break
		}
		if i > 20 {
			errorJSON(w, http.StatusInternalServerError, "no pude crear el enlace")
			return
		}
	}
	k := make([]byte, 16)
	rand.Read(k)
	nuevo.Clave = hex.EncodeToString(k)
	nuevo.Creado = time.Now().Unix()
	nuevo.Editado = nuevo.Creado
	if err := s.a.guardar(nuevo); err != nil {
		log.Printf("guardar: %v", err)
		errorJSON(w, http.StatusInternalServerError, "no pude guardar")
		return
	}
	s.a.retos[nuevo.Slug] = nuevo
	responder(w, http.StatusCreated, map[string]any{"slug": nuevo.Slug, "clave": nuevo.Clave, "reto": nuevo.publico()})
}

func (s *Server) ver(w http.ResponseWriter, r *http.Request) {
	s.a.mu.Lock()
	ret, ok := s.a.retos[r.PathValue("slug")]
	var c Reto
	if ok {
		c = ret.publico()
	}
	s.a.mu.Unlock()
	if !ok {
		errorJSON(w, http.StatusNotFound, "no existe")
		return
	}
	responder(w, http.StatusOK, c)
}

func iguales(a, b string) bool {
	return len(a) > 0 && subtle.ConstantTimeCompare([]byte(a), []byte(b)) == 1
}

func (s *Server) editar(w http.ResponseWriter, r *http.Request) {
	m, ok := leerCuerpo(w, r)
	if !ok {
		return
	}
	s.a.mu.Lock()
	defer s.a.mu.Unlock()
	ret, existe := s.a.retos[r.PathValue("slug")]
	if !existe {
		errorJSON(w, http.StatusNotFound, "no existe")
		return
	}
	if !iguales(r.Header.Get("X-Clave"), ret.Clave) {
		errorJSON(w, http.StatusForbidden, "esta página solo la edita quien la creó")
		return
	}
	c := *ret
	if msg, ok := leerReto(m, &c, true); !ok {
		errorJSON(w, http.StatusBadRequest, msg)
		return
	}
	c.Editado = time.Now().Unix()
	if err := s.a.guardar(&c); err != nil {
		log.Printf("guardar: %v", err)
		errorJSON(w, http.StatusInternalServerError, "no pude guardar")
		return
	}
	*ret = c
	responder(w, http.StatusOK, ret.publico())
}

func (s *Server) lista(w http.ResponseWriter, r *http.Request) {
	if !iguales(r.URL.Query().Get("k"), s.claveProfe) {
		errorJSON(w, http.StatusForbidden, "clave del profe incorrecta")
		return
	}
	s.a.mu.Lock()
	out := make([]Reto, 0, len(s.a.retos))
	for _, x := range s.a.retos {
		out = append(out, x.publico())
	}
	s.a.mu.Unlock()
	sort.Slice(out, func(i, j int) bool { return out[i].Creado < out[j].Creado })
	responder(w, http.StatusOK, out)
}

// pagina sirve index.html con el título y la descripción del reto (vista previa al compartir por WhatsApp).
func (s *Server) paginaReto(w http.ResponseWriter, r *http.Request) {
	slug := r.PathValue("slug")
	datos := struct{ Titulo, Desc string }{"Mi reto · Design Thinking con Claude", "Escribe el problema que quieres resolver antes de la sesión 1. Recibes un enlace propio para guardar y compartir."}
	code := http.StatusOK
	if slug != "" {
		s.a.mu.Lock()
		ret, ok := s.a.retos[slug]
		if ok {
			datos.Titulo = "El reto de " + ret.Nombre + " · Design Thinking con Claude"
			datos.Desc = ret.Problema
		}
		s.a.mu.Unlock()
		if !ok {
			code = http.StatusNotFound
			datos.Titulo = "Este reto no existe · Design Thinking con Claude"
		}
	}
	var b bytes.Buffer
	if err := s.pagina.Execute(&b, datos); err != nil {
		http.Error(w, "error", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-cache")
	w.WriteHeader(code)
	w.Write(b.Bytes())
}

func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/salud", func(w http.ResponseWriter, r *http.Request) { responder(w, 200, map[string]bool{"ok": true}) })
	mux.HandleFunc("POST /api/retos", s.crear)
	mux.HandleFunc("GET /api/retos/{slug}", s.ver)
	mux.HandleFunc("PUT /api/retos/{slug}", s.editar)
	mux.HandleFunc("GET /api/todos", s.lista)
	est := http.FileServer(http.FS(s.estaticos))
	for _, f := range []string{"app.js", "estilo.css", "todos.js", "gsap.min.js"} {
		mux.Handle("GET /"+f, est)
	}
	mux.HandleFunc("GET /todos", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		w.Write(s.todos)
	})
	mux.HandleFunc("GET /{$}", s.paginaReto)
	mux.HandleFunc("GET /{slug}", func(w http.ResponseWriter, r *http.Request) {
		if !reSlug.MatchString(r.PathValue("slug")) {
			http.NotFound(w, r)
			return
		}
		s.paginaReto(w, r)
	})
	return seguridad(mux)
}

func seguridad(h http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Security-Policy", "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "no-referrer")
		h.ServeHTTP(w, r)
	})
}

func nuevoServer(dir, clave string) (*Server, error) {
	a, err := abrir(dir)
	if err != nil {
		return nil, err
	}
	sub, _ := fs.Sub(webFS, "web")
	idx, err := fs.ReadFile(sub, "index.html")
	if err != nil {
		return nil, err
	}
	tpl, err := template.New("p").Parse(string(idx))
	if err != nil {
		return nil, err
	}
	todos, err := fs.ReadFile(sub, "todos.html")
	if err != nil {
		return nil, err
	}
	return &Server{a: a, claveProfe: clave, lim: &limite{v: map[string][]time.Time{}}, pagina: tpl, todos: todos, estaticos: sub}, nil
}

func main() {
	dir := os.Getenv("DATOS")
	if dir == "" {
		dir = "./datos"
	}
	clave := os.Getenv("CLAVE_PROFE")
	if len(clave) < 16 {
		log.Fatal("CLAVE_PROFE debe tener al menos 16 caracteres")
	}
	s, err := nuevoServer(dir, clave)
	if err != nil {
		log.Fatal(err)
	}
	port := os.Getenv("PORT")
	if port == "" {
		port = "18731"
	}
	log.Printf("mi-reto en :%s · %d retos", port, len(s.a.retos))
	srv := &http.Server{Addr: ":" + port, Handler: s.Handler(), ReadHeaderTimeout: 10 * time.Second, ReadTimeout: 20 * time.Second, WriteTimeout: 20 * time.Second}
	log.Fatal(srv.ListenAndServe())
}
