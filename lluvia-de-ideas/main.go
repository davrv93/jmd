// Lluvia de ideas: juego público de JMD Learning para el curso de Design Thinking. Chispa atrapa ideas con su frasco
// y esquiva las nubes de juicio. Cada jugador pone su nombre; la tabla pública guarda el mejor puntaje por jugador,
// «Hoy» (hora de Lima) y «Siempre».
// Antitrampa básica: el servidor entrega una partida firmada al empezar y, al terminar, exige que haya pasado el
// tiempo de la ronda (o el mínimo si se acabaron las vidas) y que el puntaje sea posible para ese tiempo.
// Datos en DATOS/marcas.json (bind-mount). Admin en /admin?k=<CLAVE_ADMIN>.
// Publicado en https://jmd-learn.online/lluvia-de-ideas/ (contenedor lluvia-de-ideas en 127.0.0.1:18738).
package main

import (
	"crypto/rand"
	"crypto/subtle"
	"embed"
	"encoding/hex"
	"encoding/json"
	"io/fs"
	"log"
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
	maxCuerpo     = 4 << 10
	maxJugadores  = 50000
	maxPartidas   = 5000 // partidas abiertas a la vez
	partidasIPh   = 240  // inicios por hora y por IP (un salón entero sale por la misma IP)
	finesIPh      = 240
	topN          = 20
	diasGuardados = 8
	vidaPartida   = 30 * time.Minute
	minVidas      = 4 * time.Second // lo mínimo para perder 3 vidas después de la cuenta 3-2-1
)

// Reglas del juego que el cliente también cumple (web/juego.js). El servidor solo acota por arriba.
const (
	ptsIdea      = 10
	ptsAudaz     = 50
	maxMult      = 5 // racha ×5 como máximo
	maxDoble     = 2 // «Sí, y además…» duplica
	ideasPorSeg  = 3 // el cliente nunca suelta más de ~2,6 ideas por segundo
	audazCadaSeg = 6 // a lo sumo una idea audaz cada 6 s
	maxPuntos    = 200000
)

var lima = time.FixedZone("Lima", -5*3600)

func diaLima(t time.Time) string { return t.In(lima).Format("2006-01-02") }

// ---------------------------------------------------------------- nombres

var reJugador = regexp.MustCompile(`^[a-f0-9]{32}$`)

var sinTildes = strings.NewReplacer("á", "a", "à", "a", "ä", "a", "â", "a", "é", "e", "è", "e", "ë", "e", "ê", "e",
	"í", "i", "ì", "i", "ï", "i", "î", "i", "ó", "o", "ò", "o", "ö", "o", "ô", "o", "ú", "u", "ù", "u", "ü", "u", "û", "u",
	"ñ", "n", "ç", "c", "0", "o", "1", "i", "3", "e", "4", "a", "5", "s", "7", "t", "@", "a", "$", "s")

// Groserías: las largas se buscan dentro del nombre; las cortas, solo como palabra suelta (así «Computación» pasa).
var groseriasDentro = []string{"mierd", "huevon", "cojud", "pendej", "maricon", "cabron", "conchatu", "conchasu",
	"chuchatu", "chuchasu", "verga", "imbecil", "estupid", "putit", "putama", "hijodeput", "malparid", "gilipoll",
	"carajo", "cagad", "webon", "huevadas", "cachud"}
var groseriasPalabra = map[string]bool{"puta": true, "puto": true, "putos": true, "putas": true, "ctm": true,
	"csm": true, "ptm": true, "conchesumare": true, "cdtm": true, "jodete": true, "culo": true, "chucha": true,
	"idiota": true, "tonto": true, "tonta": true, "caca": true, "pene": true, "teta": true, "tetas": true, "sexo": true,
	"pinga": true, "perra": true, "zorra": true, "marica": true, "mrd": true}

func grosero(nombre string) bool {
	t := sinTildes.Replace(strings.ToLower(nombre))
	var junto strings.Builder
	palabras := strings.FieldsFunc(t, func(c rune) bool { return !unicode.IsLetter(c) })
	for _, p := range palabras {
		if groseriasPalabra[p] {
			return true
		}
		junto.WriteString(p)
	}
	j := junto.String()
	for _, g := range groseriasDentro {
		if strings.Contains(j, g) {
			return true
		}
	}
	return false
}

// limpiarNombre quita controles e invisibles, junta espacios y valida largo (2–24) y groserías.
func limpiarNombre(s string) (string, string) {
	s = strings.Map(func(c rune) rune {
		if unicode.IsControl(c) || unicode.In(c, unicode.Cf, unicode.Co, unicode.Cs) {
			return -1
		}
		if unicode.IsSpace(c) {
			return ' '
		}
		return c
	}, s)
	s = strings.Join(strings.Fields(s), " ")
	n := utf8.RuneCountInString(s)
	if n < 2 {
		return "", "Tu nombre necesita al menos 2 letras."
	}
	if n > 24 {
		return "", "Tu nombre puede tener hasta 24 caracteres."
	}
	letras := 0
	for _, c := range s {
		if unicode.IsLetter(c) || unicode.IsDigit(c) {
			letras++
		}
	}
	if letras < 2 {
		return "", "Tu nombre necesita al menos 2 letras."
	}
	if grosero(s) {
		return "", "Elige otro nombre, por favor."
	}
	return s, ""
}

// ---------------------------------------------------------------- tabla

type Marca struct {
	Jugador string `json:"jugador"`
	Nombre  string `json:"nombre"`
	Puntos  int    `json:"puntos"`
	Ideas   int    `json:"ideas"`
	Audaces int    `json:"audaces"`
	Combo   int    `json:"combo"`
	Cuando  int64  `json:"cuando"`
}

type datosTabla struct {
	Siempre map[string]*Marca            `json:"siempre"`
	Dias    map[string]map[string]*Marca `json:"dias"`
}

type Tabla struct {
	mu  sync.Mutex
	dir string
	d   datosTabla
}

func abrirTabla(dir string) (*Tabla, error) {
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return nil, err
	}
	t := &Tabla{dir: dir, d: datosTabla{Siempre: map[string]*Marca{}, Dias: map[string]map[string]*Marca{}}}
	b, err := os.ReadFile(filepath.Join(dir, "marcas.json"))
	if err == nil {
		if err := json.Unmarshal(b, &t.d); err != nil {
			return nil, err
		}
		if t.d.Siempre == nil {
			t.d.Siempre = map[string]*Marca{}
		}
		if t.d.Dias == nil {
			t.d.Dias = map[string]map[string]*Marca{}
		}
	} else if !os.IsNotExist(err) {
		return nil, err
	}
	return t, nil
}

// guardar escribe marcas.json de forma atómica. Se llama con t.mu tomado.
func (t *Tabla) guardar() error {
	b, err := json.Marshal(&t.d)
	if err != nil {
		return err
	}
	tmp, err := os.CreateTemp(t.dir, ".tmp-*")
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
	return os.Rename(tmp.Name(), filepath.Join(t.dir, "marcas.json"))
}

func mejor(a, b *Marca) bool { // ¿a va antes que b?
	if a.Puntos != b.Puntos {
		return a.Puntos > b.Puntos
	}
	return a.Cuando < b.Cuando // a igual puntaje, quien llegó primero
}

func ordenar(m map[string]*Marca) []*Marca {
	out := make([]*Marca, 0, len(m))
	for _, x := range m {
		out = append(out, x)
	}
	sort.Slice(out, func(i, j int) bool { return mejor(out[i], out[j]) })
	return out
}

// registrar guarda la marca si mejora la del jugador (en «hoy» y en «siempre») y actualiza su nombre en ambas.
// Devuelve el puesto de hoy, cuántos jugaron hoy y si fue su mejor marca de siempre.
func (t *Tabla) registrar(m Marca, ahora time.Time) (puesto, total int, record bool, err error) {
	t.mu.Lock()
	defer t.mu.Unlock()
	if _, existe := t.d.Siempre[m.Jugador]; !existe && len(t.d.Siempre) >= maxJugadores {
		return 0, 0, false, errLleno
	}
	dia := diaLima(ahora)
	hoy := t.d.Dias[dia]
	if hoy == nil {
		hoy = map[string]*Marca{}
		t.d.Dias[dia] = hoy
		// solo se guardan los últimos días
		if len(t.d.Dias) > diasGuardados {
			dias := make([]string, 0, len(t.d.Dias))
			for k := range t.d.Dias {
				dias = append(dias, k)
			}
			sort.Strings(dias)
			for _, k := range dias[:len(dias)-diasGuardados] {
				delete(t.d.Dias, k)
			}
		}
	}
	nueva := m
	if x := hoy[m.Jugador]; x == nil || nueva.Puntos > x.Puntos {
		c := nueva
		hoy[m.Jugador] = &c
	} else {
		x.Nombre = m.Nombre
	}
	if x := t.d.Siempre[m.Jugador]; x == nil || nueva.Puntos > x.Puntos {
		c := nueva
		t.d.Siempre[m.Jugador] = &c
		record = true
	} else {
		x.Nombre = m.Nombre
	}
	for _, d := range t.d.Dias {
		if x := d[m.Jugador]; x != nil {
			x.Nombre = m.Nombre
		}
	}
	lista := ordenar(hoy)
	for i, x := range lista {
		if x.Jugador == m.Jugador {
			puesto = i + 1
			break
		}
	}
	return puesto, len(lista), record, t.guardar()
}

type Fila struct {
	Puesto int    `json:"puesto"`
	Nombre string `json:"nombre"`
	Puntos int    `json:"puntos"`
	Ideas  int    `json:"ideas"`
	Combo  int    `json:"combo"`
	Yo     bool   `json:"yo,omitempty"`
}

func (t *Tabla) top(periodo, yo string, ahora time.Time) ([]Fila, int) {
	t.mu.Lock()
	defer t.mu.Unlock()
	m := t.d.Siempre
	if periodo == "hoy" {
		m = t.d.Dias[diaLima(ahora)]
	}
	lista := ordenar(m)
	out := []Fila{}
	for i, x := range lista {
		if i >= topN && x.Jugador != yo {
			continue
		}
		out = append(out, Fila{Puesto: i + 1, Nombre: x.Nombre, Puntos: x.Puntos, Ideas: x.Ideas, Combo: x.Combo, Yo: yo != "" && x.Jugador == yo})
	}
	return out, len(lista)
}

// ---------------------------------------------------------------- partidas y antitrampa

type Partida struct {
	Secreto string
	Jugador string
	Inicio  time.Time
}

type errTexto string

func (e errTexto) Error() string { return string(e) }

const errLleno = errTexto("la tabla está llena")

// plausible revisa que el resultado sea posible: tiempo mínimo y techo de puntos para el tiempo jugado.
func plausible(motivo string, transcurrido, ronda time.Duration, puntos, ideas, audaces, combo int) string {
	switch motivo {
	case "tiempo":
		if transcurrido < ronda {
			return "la ronda terminó antes de tiempo"
		}
	case "vidas":
		if transcurrido < minVidas {
			return "demasiado rápido"
		}
	default:
		return "motivo desconocido"
	}
	if puntos < 0 || ideas < 0 || audaces < 0 || combo < 0 || puntos > maxPuntos {
		return "números fuera de rango"
	}
	jugado := transcurrido
	if jugado > ronda {
		jugado = ronda
	}
	seg := jugado.Seconds()
	if float64(ideas) > seg*ideasPorSeg+5 {
		return "demasiadas ideas para el tiempo jugado"
	}
	if float64(audaces) > seg/audazCadaSeg+2 {
		return "demasiadas ideas audaces"
	}
	if combo > ideas+audaces {
		return "racha imposible"
	}
	tope := (ideas*ptsIdea + audaces*ptsAudaz) * maxMult * maxDoble
	piso := ideas*ptsIdea + audaces*ptsAudaz
	if puntos > tope || puntos < piso {
		return "puntaje imposible"
	}
	return ""
}

// ---------------------------------------------------------------- límite por IP

type limite struct {
	mu  sync.Mutex
	max int
	v   map[string][]time.Time
}

func nuevoLimite(max int) *limite { return &limite{max: max, v: map[string][]time.Time{}} }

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
	if len(ts) >= l.max {
		l.v[ip] = ts
		return false
	}
	l.v[ip] = append(ts, ahora)
	if len(l.v) > 20000 { // poda de IPs viejas
		for k, xs := range l.v {
			if len(xs) == 0 || ahora.Sub(xs[len(xs)-1]) > time.Hour {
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

// ---------------------------------------------------------------- HTTP

type Server struct {
	t         *Tabla
	clave     string
	ronda     time.Duration
	ahora     func() time.Time
	limIni    *limite
	limFin    *limite
	limNom    *limite
	muP       sync.Mutex
	partidas  map[string]*Partida
	estaticos fs.FS
	index     []byte
	admin     []byte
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

func leerJSON(w http.ResponseWriter, r *http.Request, v any) bool {
	r.Body = http.MaxBytesReader(w, r.Body, maxCuerpo)
	if err := json.NewDecoder(r.Body).Decode(v); err != nil {
		errorJSON(w, http.StatusBadRequest, "cuerpo inválido")
		return false
	}
	return true
}

func azarHex(n int) string {
	b := make([]byte, n)
	rand.Read(b)
	return hex.EncodeToString(b)
}

func iguales(a, b string) bool {
	return len(a) > 0 && len(b) > 0 && subtle.ConstantTimeCompare([]byte(a), []byte(b)) == 1
}

func (s *Server) empezar(w http.ResponseWriter, r *http.Request) {
	if !s.limIni.permitir(ipDe(r)) {
		errorJSON(w, http.StatusTooManyRequests, "Demasiadas partidas desde esta conexión. Prueba en un rato.")
		return
	}
	var in struct {
		Jugador string `json:"jugador"`
	}
	if !leerJSON(w, r, &in) {
		return
	}
	if !reJugador.MatchString(in.Jugador) {
		errorJSON(w, http.StatusBadRequest, "jugador inválido")
		return
	}
	ahora := s.ahora()
	s.muP.Lock()
	defer s.muP.Unlock()
	for k, p := range s.partidas {
		if ahora.Sub(p.Inicio) > vidaPartida {
			delete(s.partidas, k)
		}
	}
	if len(s.partidas) >= maxPartidas {
		errorJSON(w, http.StatusServiceUnavailable, "Hay demasiadas partidas abiertas. Prueba en un minuto.")
		return
	}
	id := azarHex(12)
	p := &Partida{Secreto: azarHex(16), Jugador: in.Jugador, Inicio: ahora}
	s.partidas[id] = p
	responder(w, http.StatusCreated, map[string]any{"id": id, "secreto": p.Secreto, "ronda": int(s.ronda / time.Second)})
}

func (s *Server) terminar(w http.ResponseWriter, r *http.Request) {
	if !s.limFin.permitir(ipDe(r)) {
		errorJSON(w, http.StatusTooManyRequests, "Demasiados envíos desde esta conexión. Prueba en un rato.")
		return
	}
	var in struct {
		ID      string `json:"id"`
		Secreto string `json:"secreto"`
		Jugador string `json:"jugador"`
		Nombre  string `json:"nombre"`
		Motivo  string `json:"motivo"`
		Puntos  int    `json:"puntos"`
		Ideas   int    `json:"ideas"`
		Audaces int    `json:"audaces"`
		Combo   int    `json:"combo"`
	}
	if !leerJSON(w, r, &in) {
		return
	}
	nombre, msg := limpiarNombre(in.Nombre)
	if msg != "" {
		errorJSON(w, http.StatusBadRequest, msg)
		return
	}
	ahora := s.ahora()
	s.muP.Lock()
	p := s.partidas[in.ID]
	if p == nil || !iguales(in.Secreto, p.Secreto) || p.Jugador != in.Jugador {
		s.muP.Unlock()
		errorJSON(w, http.StatusForbidden, "Esta partida no es válida o ya se guardó.")
		return
	}
	delete(s.partidas, in.ID) // una sola vez
	s.muP.Unlock()
	transcurrido := ahora.Sub(p.Inicio)
	if transcurrido > vidaPartida {
		errorJSON(w, http.StatusForbidden, "La partida venció.")
		return
	}
	if motivo := plausible(in.Motivo, transcurrido, s.ronda, in.Puntos, in.Ideas, in.Audaces, in.Combo); motivo != "" {
		log.Printf("rechazo %s: %s (%v, %d pts, %d ideas)", ipDe(r), motivo, transcurrido.Round(time.Millisecond), in.Puntos, in.Ideas)
		errorJSON(w, http.StatusUnprocessableEntity, "No pudimos validar este puntaje.")
		return
	}
	m := Marca{Jugador: in.Jugador, Nombre: nombre, Puntos: in.Puntos, Ideas: in.Ideas, Audaces: in.Audaces, Combo: in.Combo, Cuando: ahora.Unix()}
	puesto, total, record, err := s.t.registrar(m, ahora)
	if err != nil {
		log.Printf("registrar: %v", err)
		errorJSON(w, http.StatusInternalServerError, "No pude guardar tu puntaje.")
		return
	}
	responder(w, http.StatusOK, map[string]any{"puesto": puesto, "total": total, "record": record, "nombre": nombre})
}

// nombre valida el nombre antes de jugar (así nadie juega una ronda entera para que le rechacen el nombre).
func (s *Server) nombre(w http.ResponseWriter, r *http.Request) {
	if !s.limNom.permitir(ipDe(r)) {
		errorJSON(w, http.StatusTooManyRequests, "Demasiados intentos. Prueba en un rato.")
		return
	}
	var in struct {
		Nombre string `json:"nombre"`
	}
	if !leerJSON(w, r, &in) {
		return
	}
	n, msg := limpiarNombre(in.Nombre)
	if msg != "" {
		errorJSON(w, http.StatusBadRequest, msg)
		return
	}
	responder(w, http.StatusOK, map[string]string{"nombre": n})
}

func (s *Server) tabla(w http.ResponseWriter, r *http.Request) {
	periodo := r.URL.Query().Get("periodo")
	if periodo != "hoy" {
		periodo = "siempre"
	}
	yo := r.URL.Query().Get("j")
	if !reJugador.MatchString(yo) {
		yo = ""
	}
	filas, total := s.t.top(periodo, yo, s.ahora())
	responder(w, http.StatusOK, map[string]any{"periodo": periodo, "filas": filas, "total": total})
}

// ---------------------------------------------------------------- admin

func (s *Server) esAdmin(r *http.Request) bool {
	return iguales(r.Header.Get("X-Clave"), s.clave)
}

func (s *Server) adminLista(w http.ResponseWriter, r *http.Request) {
	if !s.esAdmin(r) {
		errorJSON(w, http.StatusForbidden, "clave incorrecta")
		return
	}
	s.t.mu.Lock()
	hoy := ordenar(s.t.d.Dias[diaLima(s.ahora())])
	siempre := ordenar(s.t.d.Siempre)
	copiar := func(xs []*Marca) []Marca {
		out := make([]Marca, len(xs))
		for i, x := range xs {
			out[i] = *x
		}
		return out
	}
	res := map[string]any{"hoy": copiar(hoy), "siempre": copiar(siempre)}
	s.t.mu.Unlock()
	responder(w, http.StatusOK, res)
}

func (s *Server) adminBorrar(w http.ResponseWriter, r *http.Request) {
	if !s.esAdmin(r) {
		errorJSON(w, http.StatusForbidden, "clave incorrecta")
		return
	}
	var in struct {
		Jugador string `json:"jugador"`
		Nombre  string `json:"nombre"`
	}
	if !leerJSON(w, r, &in) {
		return
	}
	nombre := strings.ToLower(strings.TrimSpace(in.Nombre))
	if in.Jugador == "" && nombre == "" {
		errorJSON(w, http.StatusBadRequest, "falta jugador o nombre")
		return
	}
	coincide := func(m *Marca) bool {
		return (in.Jugador != "" && m.Jugador == in.Jugador) || (nombre != "" && strings.ToLower(m.Nombre) == nombre)
	}
	s.t.mu.Lock()
	defer s.t.mu.Unlock()
	borradas := 0
	for k, m := range s.t.d.Siempre {
		if coincide(m) {
			delete(s.t.d.Siempre, k)
			borradas++
		}
	}
	for _, d := range s.t.d.Dias {
		for k, m := range d {
			if coincide(m) {
				delete(d, k)
				borradas++
			}
		}
	}
	if err := s.t.guardar(); err != nil {
		errorJSON(w, http.StatusInternalServerError, "no pude guardar")
		return
	}
	responder(w, http.StatusOK, map[string]int{"borradas": borradas})
}

func (s *Server) adminReiniciarHoy(w http.ResponseWriter, r *http.Request) {
	if !s.esAdmin(r) {
		errorJSON(w, http.StatusForbidden, "clave incorrecta")
		return
	}
	s.t.mu.Lock()
	defer s.t.mu.Unlock()
	dia := diaLima(s.ahora())
	n := len(s.t.d.Dias[dia])
	delete(s.t.d.Dias, dia)
	if err := s.t.guardar(); err != nil {
		errorJSON(w, http.StatusInternalServerError, "no pude guardar")
		return
	}
	responder(w, http.StatusOK, map[string]int{"borradas": n})
}

// ---------------------------------------------------------------- rutas

var estaticos = []string{"estilo.css", "juego.js", "dibujo.js", "admin.js", "og.png", "jmd-logo.svg", "jmd-logo-blanco.svg", "icono.svg"}

func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/salud", func(w http.ResponseWriter, r *http.Request) { responder(w, 200, map[string]bool{"ok": true}) })
	mux.HandleFunc("POST /api/partidas", s.empezar)
	mux.HandleFunc("POST /api/partidas/fin", s.terminar)
	mux.HandleFunc("GET /api/tabla", s.tabla)
	mux.HandleFunc("POST /api/nombre", s.nombre)
	mux.HandleFunc("GET /api/admin/marcas", s.adminLista)
	mux.HandleFunc("POST /api/admin/borrar", s.adminBorrar)
	mux.HandleFunc("POST /api/admin/reiniciar-hoy", s.adminReiniciarHoy)
	est := http.FileServer(http.FS(s.estaticos))
	for _, f := range estaticos {
		mux.Handle("GET /"+f, cache(est))
	}
	pagina := func(b []byte) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			w.Header().Set("Cache-Control", "no-cache")
			w.Write(b)
		}
	}
	mux.HandleFunc("GET /{$}", pagina(s.index))
	mux.HandleFunc("GET /admin", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Robots-Tag", "noindex")
		if !iguales(r.URL.Query().Get("k"), s.clave) {
			w.Header().Set("Content-Type", "text/plain; charset=utf-8")
			w.WriteHeader(http.StatusForbidden)
			w.Write([]byte("Clave incorrecta.\n"))
			return
		}
		pagina(s.admin)(w, r)
	})
	return seguridad(mux)
}

func cache(h http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "public, max-age=300")
		h.ServeHTTP(w, r)
	})
}

func seguridad(h http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Security-Policy", "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "no-referrer")
		w.Header().Set("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
		h.ServeHTTP(w, r)
	})
}

func nuevoServer(dir, clave string, ronda time.Duration) (*Server, error) {
	t, err := abrirTabla(dir)
	if err != nil {
		return nil, err
	}
	sub, _ := fs.Sub(webFS, "web")
	idx, err := fs.ReadFile(sub, "index.html")
	if err != nil {
		return nil, err
	}
	adm, err := fs.ReadFile(sub, "admin.html")
	if err != nil {
		return nil, err
	}
	return &Server{t: t, clave: clave, ronda: ronda, ahora: time.Now, limIni: nuevoLimite(partidasIPh), limFin: nuevoLimite(finesIPh), limNom: nuevoLimite(finesIPh),
		partidas: map[string]*Partida{}, estaticos: sub, index: idx, admin: adm}, nil
}

func main() {
	dir := os.Getenv("DATOS")
	if dir == "" {
		dir = "./datos"
	}
	clave := os.Getenv("CLAVE_ADMIN")
	if len(clave) < 16 {
		log.Fatal("CLAVE_ADMIN debe tener al menos 16 caracteres")
	}
	ronda := 60 * time.Second
	if v, err := strconv.Atoi(os.Getenv("RONDA_SEG")); err == nil && v >= 5 && v <= 300 {
		ronda = time.Duration(v) * time.Second // solo para pruebas locales; en producción no se define
	}
	s, err := nuevoServer(dir, clave, ronda)
	if err != nil {
		log.Fatal(err)
	}
	port := os.Getenv("PORT")
	if port == "" {
		port = "18738"
	}
	log.Printf("lluvia-de-ideas en :%s · ronda %v · %d jugadores", port, ronda, len(s.t.d.Siempre))
	srv := &http.Server{Addr: ":" + port, Handler: s.Handler(), ReadHeaderTimeout: 10 * time.Second, ReadTimeout: 20 * time.Second, WriteTimeout: 20 * time.Second}
	log.Fatal(srv.ListenAndServe())
}
