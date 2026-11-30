// Sorteo de la carta 10 de JMD Learning. Diez cartas boca abajo, numeradas del
// 1 al 10 y barajadas en el servidor. Cada persona elige una (una por número de
// WhatsApp). Mientras no se elijan todas, nadie ve ningún número: ni el público
// ni quien la eligió. Cuando se toma la última carta —o el administrador decide
// revelar antes— se voltean todas a la vez y gana quien tenga el 10.
//
// Para que se pueda confiar en el reparto, antes de revelar se publica la huella
// SHA-256 del mazo con una sal secreta; al revelar se publican mazo y sal, y
// cualquiera puede recalcular la huella y ver que el mazo no cambió.
package main

import (
	"bytes"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"embed"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"log"
	"math/big"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf8"
)

//go:embed web
var webFS embed.FS

//go:embed config.json
var configPorDefecto []byte

var lima = time.FixedZone("America/Lima", -5*3600)

type Config struct {
	Ayuda       string `json:"_ayuda"`
	Cartas      int    `json:"cartas"`
	Ganadora    int    `json:"ganadora"` // número de la carta que gana
	Premio      string `json:"premio"`
	WhatsApp    string `json:"whatsapp"`
	MaxPorIPDia int    `json:"max_por_ip_dia"`
}

var soloDigitos = regexp.MustCompile(`^[0-9]+$`)

func leerConfig(b []byte) (Config, error) {
	var c Config
	d := json.NewDecoder(bytes.NewReader(b))
	d.DisallowUnknownFields()
	if err := d.Decode(&c); err != nil {
		return c, fmt.Errorf("config: %w", err)
	}
	switch {
	case c.Cartas < 2 || c.Cartas > 30:
		return c, errors.New("config: cartas debe estar entre 2 y 30")
	case c.Ganadora < 1 || c.Ganadora > c.Cartas:
		return c, errors.New("config: ganadora debe ser uno de los números de las cartas")
	case strings.TrimSpace(c.Premio) == "":
		return c, errors.New("config: falta el premio")
	case !soloDigitos.MatchString(c.WhatsApp):
		return c, errors.New("config: whatsapp va solo con dígitos, con el 51 adelante")
	case c.MaxPorIPDia < 1:
		return c, errors.New("config: max_por_ip_dia debe ser 1 o más")
	}
	return c, nil
}

type Participante struct {
	Carta    int       `json:"carta"` // posición en la mesa, de 1 a Cartas
	Nombre   string    `json:"nombre"`
	WhatsApp string    `json:"whatsapp"`
	Creado   time.Time `json:"creado"`
	IP       string    `json:"ip"`
}

// estadoGuardado es lo que vive en disco.
type estadoGuardado struct {
	Mazo          []int           `json:"mazo"` // mazo[i] = número de la carta en la posición i+1
	Sal           string          `json:"sal"`
	Participantes []*Participante `json:"participantes"`
	Revelado      *time.Time      `json:"revelado,omitempty"`
	Ronda         int             `json:"ronda"`
}

var (
	errRevelado = errors.New("ya se revelaron las cartas")
	errTomada   = errors.New("carta tomada")
	errCarta    = errors.New("carta inexistente")
	errMuchas   = errors.New("demasiadas participaciones desde esta conexión")
	errGuardar  = errors.New("no se pudo guardar")
)

type Sorteo struct {
	mu      sync.Mutex
	cfg     Config
	archivo string
	clave   string
	e       estadoGuardado
	azar    func(n int) int
	ahora   func() time.Time
}

func azarSeguro(n int) int {
	v, err := rand.Int(rand.Reader, big.NewInt(int64(n)))
	if err != nil {
		panic(err)
	}
	return int(v.Int64())
}

func salNueva() string {
	b := make([]byte, 12)
	if _, err := rand.Read(b); err != nil {
		panic(err)
	}
	return hex.EncodeToString(b)
}

// barajar devuelve los números 1..n en orden aleatorio (Fisher-Yates).
func barajar(n int, azar func(int) int) []int {
	m := make([]int, n)
	for i := range m {
		m[i] = i + 1
	}
	for i := n - 1; i > 0; i-- {
		j := azar(i + 1)
		m[i], m[j] = m[j], m[i]
	}
	return m
}

// textoMazo es lo que se resume en la huella: «3,10,1,…|sal».
func textoMazo(mazo []int, sal string) string {
	p := make([]string, len(mazo))
	for i, v := range mazo {
		p[i] = strconv.Itoa(v)
	}
	return strings.Join(p, ",") + "|" + sal
}

func huella(mazo []int, sal string) string {
	h := sha256.Sum256([]byte(textoMazo(mazo, sal)))
	return hex.EncodeToString(h[:])
}

func nuevoSorteo(cfg Config, archivo, clave string, azar func(int) int) (*Sorteo, error) {
	s := &Sorteo{cfg: cfg, archivo: archivo, clave: clave, azar: azar, ahora: time.Now}
	b, err := os.ReadFile(archivo)
	if errors.Is(err, fs.ErrNotExist) {
		s.e = estadoGuardado{Mazo: barajar(cfg.Cartas, azar), Sal: salNueva(), Participantes: []*Participante{}, Ronda: 1}
		return s, s.guardar()
	}
	if err != nil {
		return nil, err
	}
	if err := json.Unmarshal(b, &s.e); err != nil {
		return nil, fmt.Errorf("%s: %w", archivo, err)
	}
	if len(s.e.Mazo) != cfg.Cartas {
		return nil, fmt.Errorf("%s: el mazo guardado tiene %d cartas y config.json pide %d; reinicia desde el panel o borra el archivo si nadie ha jugado", archivo, len(s.e.Mazo), cfg.Cartas)
	}
	if s.e.Participantes == nil {
		s.e.Participantes = []*Participante{}
	}
	return s, nil
}

func (s *Sorteo) guardar() error {
	b, err := json.MarshalIndent(s.e, "", " ")
	if err != nil {
		return err
	}
	tmp := s.archivo + ".tmp"
	if err := os.WriteFile(tmp, b, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, s.archivo)
}

func (s *Sorteo) porCarta(c int) *Participante {
	for _, p := range s.e.Participantes {
		if p.Carta == c {
			return p
		}
	}
	return nil
}

func (s *Sorteo) porNumero(n string) *Participante {
	for _, p := range s.e.Participantes {
		if p.WhatsApp == n {
			return p
		}
	}
	return nil
}

// elegir le da a un número la carta que pidió. Si ese número ya tenía carta,
// devuelve la suya y repetido = true. Con la última carta se revela solo.
func (s *Sorteo) elegir(nombre, numero, ip string, carta int) (p *Participante, repetido bool, err error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if p := s.porNumero(numero); p != nil {
		return p, true, nil
	}
	if s.e.Revelado != nil {
		return nil, false, errRevelado
	}
	if carta < 1 || carta > len(s.e.Mazo) {
		return nil, false, errCarta
	}
	if s.porCarta(carta) != nil {
		return nil, false, errTomada
	}
	ahora := s.ahora()
	desdeIP := 0
	for _, x := range s.e.Participantes {
		if x.IP == ip && ahora.Sub(x.Creado) < 24*time.Hour {
			desdeIP++
		}
	}
	if desdeIP >= s.cfg.MaxPorIPDia {
		return nil, false, errMuchas
	}
	p = &Participante{Carta: carta, Nombre: nombre, WhatsApp: numero, Creado: ahora.UTC().Truncate(time.Second), IP: ip}
	antes := s.e.Revelado
	s.e.Participantes = append(s.e.Participantes, p)
	if len(s.e.Participantes) == len(s.e.Mazo) {
		t := ahora.UTC().Truncate(time.Second)
		s.e.Revelado = &t
	}
	if err := s.guardar(); err != nil {
		s.e.Participantes = s.e.Participantes[:len(s.e.Participantes)-1]
		s.e.Revelado = antes
		log.Printf("guardar: %v", err)
		return nil, false, errGuardar
	}
	return p, false, nil
}

func (s *Sorteo) revelar() error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.e.Revelado != nil {
		return nil
	}
	t := s.ahora().UTC().Truncate(time.Second)
	s.e.Revelado = &t
	if err := s.guardar(); err != nil {
		s.e.Revelado = nil
		return errGuardar
	}
	return nil
}

// reiniciar baraja un mazo nuevo y borra a los participantes (otra ronda).
func (s *Sorteo) reiniciar() error {
	s.mu.Lock()
	defer s.mu.Unlock()
	antes := s.e
	s.e = estadoGuardado{Mazo: barajar(s.cfg.Cartas, s.azar), Sal: salNueva(), Participantes: []*Participante{}, Ronda: antes.Ronda + 1}
	if err := s.guardar(); err != nil {
		s.e = antes
		return errGuardar
	}
	return nil
}

func primerNombre(n string) string {
	if f := strings.Fields(n); len(f) > 0 {
		return f[0]
	}
	return n
}

type cartaPublica struct {
	Carta  int    `json:"carta"`
	Nombre string `json:"nombre,omitempty"` // primer nombre de quien la eligió
	Numero int    `json:"numero,omitempty"` // solo después de revelar
}

// estadoPublico es lo único que ve el navegador. Antes de revelar no lleva ningún número.
func (s *Sorteo) estadoPublico() map[string]any {
	s.mu.Lock()
	defer s.mu.Unlock()
	cartas := make([]cartaPublica, len(s.e.Mazo))
	for i := range cartas {
		cartas[i].Carta = i + 1
		if p := s.porCarta(i + 1); p != nil {
			cartas[i].Nombre = primerNombre(p.Nombre)
		}
	}
	out := map[string]any{
		"cartas": cartas, "total": len(s.e.Mazo), "elegidas": len(s.e.Participantes), "ganadora": s.cfg.Ganadora,
		"premio": s.cfg.Premio, "whatsapp": s.cfg.WhatsApp, "huella": huella(s.e.Mazo, s.e.Sal), "ronda": s.e.Ronda, "revelado": s.e.Revelado != nil,
	}
	if s.e.Revelado != nil {
		for i := range cartas {
			cartas[i].Numero = s.e.Mazo[i]
		}
		out["sal"] = s.e.Sal
		out["texto_mazo"] = textoMazo(s.e.Mazo, s.e.Sal)
		for i, v := range s.e.Mazo {
			if v == s.cfg.Ganadora {
				g := map[string]any{"carta": i + 1}
				if p := s.porCarta(i + 1); p != nil {
					g["nombre"] = primerNombre(p.Nombre)
				}
				out["ganador"] = g
			}
		}
	}
	return out
}

var (
	espacios     = regexp.MustCompile(`\s+`)
	nombreValido = regexp.MustCompile(`^[\p{L}\p{M} .'\-]+$`)
	numeroLimpio = regexp.MustCompile(`^[0-9 +().\-]+$`)
	noDigito     = regexp.MustCompile(`[^0-9]`)
	celularPeru  = regexp.MustCompile(`^9[0-9]{8}$`)
)

func limpiarNombre(n string) string { return strings.TrimSpace(espacios.ReplaceAllString(n, " ")) }

func nombreBueno(n string) bool {
	k := utf8.RuneCountInString(n)
	return k >= 2 && k <= 40 && nombreValido.MatchString(n)
}

func limpiarNumero(n string) (string, bool) {
	if !numeroLimpio.MatchString(n) {
		return "", false
	}
	d := noDigito.ReplaceAllString(n, "")
	if len(d) == 11 && strings.HasPrefix(d, "51") {
		d = d[2:]
	}
	return d, celularPeru.MatchString(d)
}

func responder(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}

func fallo(w http.ResponseWriter, code int, motivo, msg string) {
	responder(w, code, map[string]string{"error": msg, "motivo": motivo})
}

func ipDe(r *http.Request) string {
	if ip := r.Header.Get("X-Real-IP"); ip != "" {
		return ip
	}
	if h, _, err := net.SplitHostPort(r.RemoteAddr); err == nil {
		return h
	}
	return r.RemoteAddr
}

func (s *Sorteo) esAdmin(r *http.Request) bool {
	return subtle.ConstantTimeCompare([]byte(r.Header.Get("X-Clave")), []byte(s.clave)) == 1
}

func (s *Sorteo) rutas() http.Handler {
	mux := http.NewServeMux()
	web, _ := fs.Sub(webFS, "web")
	archivos := http.FileServerFS(web)
	mux.HandleFunc("GET /", func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/fonts/") {
			w.Header().Set("Cache-Control", "public, max-age=86400")
		} else {
			w.Header().Set("Cache-Control", "no-cache")
		}
		archivos.ServeHTTP(w, r)
	})
	mux.HandleFunc("GET /admin", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Robots-Tag", "noindex")
		http.ServeFileFS(w, r, web, "admin.html")
	})
	mux.HandleFunc("GET /api/estado", func(w http.ResponseWriter, r *http.Request) {
		responder(w, 200, s.estadoPublico())
	})
	mux.HandleFunc("POST /api/elegir", func(w http.ResponseWriter, r *http.Request) {
		var p struct {
			Nombre   string `json:"nombre"`
			WhatsApp string `json:"whatsapp"`
			Carta    int    `json:"carta"`
		}
		r.Body = http.MaxBytesReader(w, r.Body, 1<<10)
		if json.NewDecoder(r.Body).Decode(&p) != nil {
			fallo(w, 400, "formulario", "No pudimos leer tus datos. Vuelve a intentarlo.")
			return
		}
		nombre := limpiarNombre(p.Nombre)
		if !nombreBueno(nombre) {
			fallo(w, 400, "nombre", "Escribe tu nombre, solo con letras (de 2 a 40).")
			return
		}
		numero, ok := limpiarNumero(p.WhatsApp)
		if !ok {
			fallo(w, 400, "whatsapp", "Escribe tu WhatsApp: 9 dígitos y empieza con 9.")
			return
		}
		x, repetido, err := s.elegir(nombre, numero, ipDe(r), p.Carta)
		switch {
		case errors.Is(err, errRevelado):
			fallo(w, 409, "revelado", "Las cartas ya se voltearon: este sorteo terminó.")
			return
		case errors.Is(err, errTomada):
			fallo(w, 409, "tomada", "Alguien eligió esa carta justo antes que tú. Elige otra.")
			return
		case errors.Is(err, errCarta):
			fallo(w, 400, "carta", "Elige una carta.")
			return
		case errors.Is(err, errMuchas):
			fallo(w, 429, "conexion", "Desde esta conexión ya se eligieron muchas cartas hoy. Prueba con tus datos móviles.")
			return
		case err != nil:
			fallo(w, 500, "servidor", "No pudimos guardar tu carta. Vuelve a intentarlo en un momento.")
			return
		}
		responder(w, 200, map[string]any{"carta": x.Carta, "repetido": repetido, "nombre": primerNombre(x.Nombre)})
	})
	admin := func(h http.HandlerFunc) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			if !s.esAdmin(r) {
				fallo(w, 401, "clave", "Clave incorrecta.")
				return
			}
			h(w, r)
		}
	}
	mux.HandleFunc("GET /api/admin/participantes", admin(func(w http.ResponseWriter, r *http.Request) {
		s.mu.Lock()
		defer s.mu.Unlock()
		type fila struct {
			*Participante
			Numero int `json:"numero,omitempty"`
		}
		filas := []fila{}
		for _, p := range s.e.Participantes {
			f := fila{Participante: p}
			if s.e.Revelado != nil {
				f.Numero = s.e.Mazo[p.Carta-1]
			}
			filas = append(filas, f)
		}
		responder(w, 200, map[string]any{"participantes": filas, "revelado": s.e.Revelado != nil, "total": len(s.e.Mazo), "ronda": s.e.Ronda, "ganadora": s.cfg.Ganadora})
	}))
	mux.HandleFunc("POST /api/admin/revelar", admin(func(w http.ResponseWriter, r *http.Request) {
		if err := s.revelar(); err != nil {
			fallo(w, 500, "servidor", "No se pudo guardar.")
			return
		}
		responder(w, 200, map[string]bool{"ok": true})
	}))
	mux.HandleFunc("POST /api/admin/reiniciar", admin(func(w http.ResponseWriter, r *http.Request) {
		var p struct {
			Confirmar string `json:"confirmar"`
		}
		r.Body = http.MaxBytesReader(w, r.Body, 1<<10)
		if json.NewDecoder(r.Body).Decode(&p) != nil || p.Confirmar != "REINICIAR" {
			fallo(w, 400, "confirmar", "Escribe REINICIAR para confirmar.")
			return
		}
		if err := s.reiniciar(); err != nil {
			fallo(w, 500, "servidor", "No se pudo guardar.")
			return
		}
		responder(w, 200, map[string]bool{"ok": true})
	}))
	return cabeceras(mux)
}

func cabeceras(h http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "same-origin")
		w.Header().Set("X-Frame-Options", "DENY")
		w.Header().Set("Content-Security-Policy", "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
		h.ServeHTTP(w, r)
	})
}

func main() {
	clave := os.Getenv("CARTAS_CLAVE")
	if len(clave) < 12 {
		log.Fatal("CARTAS_CLAVE debe tener al menos 12 caracteres")
	}
	cfgBytes := configPorDefecto
	if ruta := os.Getenv("CARTAS_CONFIG"); ruta != "" {
		b, err := os.ReadFile(ruta)
		if err != nil {
			log.Fatal(err)
		}
		cfgBytes = b
	}
	cfg, err := leerConfig(cfgBytes)
	if err != nil {
		log.Fatal(err)
	}
	dir := os.Getenv("CARTAS_DATOS")
	if dir == "" {
		dir = "datos"
	}
	if err := os.MkdirAll(dir, 0o700); err != nil {
		log.Fatal(err)
	}
	s, err := nuevoSorteo(cfg, filepath.Join(dir, "cartas.json"), clave, azarSeguro)
	if err != nil {
		log.Fatal(err)
	}
	puerto := os.Getenv("PORT")
	if puerto == "" {
		puerto = "18780"
	}
	if _, err := strconv.Atoi(puerto); err != nil {
		log.Fatal("PORT no válido")
	}
	srv := &http.Server{Addr: ":" + puerto, Handler: s.rutas(), ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 10 * time.Second, WriteTimeout: 30 * time.Second}
	log.Printf("sorteo-cartas en :%s (ronda %d, %d de %d cartas elegidas, revelado: %v)", puerto, s.e.Ronda, len(s.e.Participantes), len(s.e.Mazo), s.e.Revelado != nil)
	log.Fatal(srv.ListenAndServe())
}
