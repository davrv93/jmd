// Sorteo IA para Todos (charla «IA Generativa para Todos», 28-11-2026).
// Cada asistente se inscribe con su nombre (y, si quiere, su WhatsApp). El anfitrión, con la clave,
// gira y saca un ganador por premio, en orden: 1 H3 Ultra, 2 Canva Free, 3 MicroImage Studio.
// El azar es del servidor (crypto/rand) y queda guardado: recargar la página no cambia nada.
// Un ganador no vuelve a entrar. Los demás reciben 40 % de descuento en uno de los tres cursos.
package main

import (
	"crypto/rand"
	"crypto/subtle"
	"embed"
	"encoding/csv"
	"encoding/hex"
	"encoding/json"
	"log"
	"math/big"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode"
	"unicode/utf8"
)

//go:embed web
var web embed.FS

var premios = []string{"H3 Ultra", "Canva Free", "MicroImage Studio"}

type persona struct {
	ID     int       `json:"id"`
	Nombre string    `json:"nombre"`
	Llave  string    `json:"llave"`
	Wa     string    `json:"wa,omitempty"`
	Disp   string    `json:"disp"`
	Hora   time.Time `json:"hora"`
}

type ganador struct {
	Premio int       `json:"premio"` // 0, 1 o 2
	ID     int       `json:"id"`
	Nombre string    `json:"nombre"`
	Hora   time.Time `json:"hora"`
}

type estado struct {
	Personas  []persona `json:"personas"`
	Ganadores []ganador `json:"ganadores"`
	Cerrado   bool      `json:"cerrado"`
}

var (
	mu    sync.Mutex
	est   estado
	ruta  string
	clave = os.Getenv("SORTEO_CLAVE")
	// límite de inscripciones por IP: muchas personas pueden compartir IP (CGNAT del celular), así que es holgado.
	porIP = map[string][]time.Time{}
)

const (
	maxNombre  = 40
	maxPorIP   = 12
	ventanaIP  = 10 * time.Minute
	maxPersona = 500
)

func azar(n int) int {
	v, err := rand.Int(rand.Reader, big.NewInt(int64(n)))
	if err != nil {
		panic(err)
	}
	return int(v.Int64())
}

func nuevo() estado { return estado{Personas: []persona{}, Ganadores: []ganador{}} }

func guardar() {
	b, _ := json.Marshal(est)
	tmp := ruta + ".tmp"
	if os.WriteFile(tmp, b, 0o600) == nil {
		os.Rename(tmp, ruta)
	}
}

// limpiar: quita caracteres de control y de marcado, junta espacios y recorta.
func limpiar(s string) string {
	var b strings.Builder
	for _, r := range s {
		switch {
		case r == '<' || r == '>' || r == '&' || r == '"' || r == '`' || r == '{' || r == '}' || r == '\\':
			continue
		case unicode.IsControl(r), unicode.Is(unicode.Cf, r):
			b.WriteRune(' ')
		default:
			b.WriteRune(r)
		}
	}
	return strings.Join(strings.Fields(b.String()), " ")
}

// llave: el nombre sin tildes y en minúsculas, para que «José Pérez» y «jose perez» sean el mismo.
func llave(s string) string {
	var b strings.Builder
	for _, r := range strings.ToLower(s) {
		switch r {
		case 'á', 'à', 'ä', 'â':
			r = 'a'
		case 'é', 'è', 'ë', 'ê':
			r = 'e'
		case 'í', 'ì', 'ï', 'î':
			r = 'i'
		case 'ó', 'ò', 'ö', 'ô':
			r = 'o'
		case 'ú', 'ù', 'ü', 'û':
			r = 'u'
		}
		if unicode.IsLetter(r) || unicode.IsDigit(r) || r == ' ' {
			b.WriteRune(r)
		}
	}
	return strings.Join(strings.Fields(b.String()), " ")
}

func soloDigitos(s string) string {
	var b strings.Builder
	for _, r := range s {
		if r >= '0' && r <= '9' {
			b.WriteRune(r)
		}
	}
	return b.String()
}

func escribir(w http.ResponseWriter, cod int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(cod)
	json.NewEncoder(w).Encode(v)
}

func esAdmin(r *http.Request) bool {
	k := r.URL.Query().Get("k")
	return clave != "" && subtle.ConstantTimeCompare([]byte(k), []byte(clave)) == 1
}

func ipDe(r *http.Request) string {
	if ip := strings.TrimSpace(r.Header.Get("X-Real-IP")); ip != "" {
		return ip
	}
	h, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return h
}

func ganoID(id int) int {
	for _, g := range est.Ganadores {
		if g.ID == id {
			return g.Premio
		}
	}
	return -1
}

func premioSorteado(p int) bool {
	for _, g := range est.Ganadores {
		if g.Premio == p {
			return true
		}
	}
	return false
}

func siguiente() int {
	for p := range premios {
		if !premioSorteado(p) {
			return p
		}
	}
	return -1
}

type pubGanador struct {
	Premio int    `json:"premio"`
	Nombre string `json:"nombre"`
}

func publico(disp string) map[string]any {
	g := []pubGanador{}
	for _, x := range est.Ganadores {
		g = append(g, pubGanador{x.Premio, x.Nombre})
	}
	out := map[string]any{"total": len(est.Personas), "cerrado": est.Cerrado, "ganadores": g, "premios": premios}
	if disp != "" {
		for _, p := range est.Personas {
			if p.Disp == disp {
				out["yo"] = map[string]any{"nombre": p.Nombre, "premio": ganoID(p.ID)}
			}
		}
	}
	return out
}

func adminVista() map[string]any {
	type fila struct {
		ID     int    `json:"id"`
		Nombre string `json:"nombre"`
		Premio int    `json:"premio"`
		Wa     bool   `json:"wa"`
	}
	f := []fila{}
	for _, p := range est.Personas {
		f = append(f, fila{p.ID, p.Nombre, ganoID(p.ID), p.Wa != ""})
	}
	g := []pubGanador{}
	for _, x := range est.Ganadores {
		g = append(g, pubGanador{x.Premio, x.Nombre})
	}
	return map[string]any{"personas": f, "ganadores": g, "cerrado": est.Cerrado, "premios": premios, "siguiente": siguiente()}
}

func main() {
	dir := os.Getenv("SORTEO_DATOS")
	if dir == "" {
		dir = "."
	}
	ruta = filepath.Join(dir, "estado.json")
	if b, err := os.ReadFile(ruta); err != nil || json.Unmarshal(b, &est) != nil || est.Personas == nil {
		est = nuevo()
		guardar()
	}
	if est.Ganadores == nil {
		est.Ganadores = []ganador{}
	}
	mux := http.NewServeMux()
	pagina := func(nombre string) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			b, _ := web.ReadFile("web/" + nombre)
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			w.Header().Set("Cache-Control", "no-store")
			w.Header().Set("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'self'")
			w.Header().Set("X-Content-Type-Options", "nosniff")
			w.Header().Set("Referrer-Policy", "no-referrer")
			w.Write(b)
		}
	}
	mux.HandleFunc("GET /{$}", pagina("index.html"))
	mux.HandleFunc("GET /admin", func(w http.ResponseWriter, r *http.Request) {
		if !esAdmin(r) {
			http.NotFound(w, r)
			return
		}
		pagina("admin.html")(w, r)
	})
	mux.HandleFunc("GET /api/estado", func(w http.ResponseWriter, r *http.Request) {
		disp := ""
		if c, err := r.Cookie("sorteoia"); err == nil {
			disp = c.Value
		}
		mu.Lock()
		defer mu.Unlock()
		escribir(w, 200, publico(disp))
	})
	mux.HandleFunc("POST /api/participar", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Nombre string `json:"nombre"`
			Wa     string `json:"wa"`
		}
		if json.NewDecoder(http.MaxBytesReader(w, r.Body, 2048)).Decode(&in) != nil {
			escribir(w, 400, map[string]string{"error": "No entendí el pedido. Intenta otra vez."})
			return
		}
		nombre := limpiar(in.Nombre)
		ll := llave(nombre)
		letras := 0
		for _, c := range ll {
			if unicode.IsLetter(c) {
				letras++
			}
		}
		if letras < 2 {
			escribir(w, 400, map[string]string{"error": "Escribe tu nombre para participar."})
			return
		}
		if utf8.RuneCountInString(nombre) > maxNombre {
			escribir(w, 400, map[string]string{"error": "Tu nombre es muy largo: usa hasta 40 letras."})
			return
		}
		wa := soloDigitos(in.Wa)
		if strings.TrimSpace(in.Wa) != "" && (len(wa) < 6 || len(wa) > 15) {
			escribir(w, 400, map[string]string{"error": "Revisa tu WhatsApp (solo números) o déjalo vacío."})
			return
		}
		disp := ""
		if c, err := r.Cookie("sorteoia"); err == nil && len(c.Value) == 32 {
			disp = c.Value
		}
		mu.Lock()
		defer mu.Unlock()
		if disp != "" {
			for _, p := range est.Personas {
				if p.Disp == disp {
					out := publico(disp)
					out["repetido"] = true
					escribir(w, 200, out)
					return
				}
			}
		}
		for _, p := range est.Personas {
			if p.Llave == ll {
				escribir(w, 409, map[string]string{"error": "Ya hay alguien inscrito como «" + p.Nombre + "». Si no eres tú, agrega tu apellido o una inicial."})
				return
			}
		}
		if est.Cerrado {
			escribir(w, 409, map[string]string{"error": "Las inscripciones ya cerraron. ¡Gracias por estar en la charla!"})
			return
		}
		if len(est.Personas) >= maxPersona {
			escribir(w, 409, map[string]string{"error": "El sorteo ya está lleno."})
			return
		}
		ip, ahora := ipDe(r), time.Now()
		recientes := porIP[ip][:0]
		for _, t := range porIP[ip] {
			if ahora.Sub(t) < ventanaIP {
				recientes = append(recientes, t)
			}
		}
		if len(recientes) >= maxPorIP {
			porIP[ip] = recientes
			escribir(w, 429, map[string]string{"error": "Hay demasiadas inscripciones desde tu conexión. Espera unos minutos e intenta otra vez."})
			return
		}
		porIP[ip] = append(recientes, ahora)
		if disp == "" {
			b := make([]byte, 16)
			rand.Read(b)
			disp = hex.EncodeToString(b)
			http.SetCookie(w, &http.Cookie{Name: "sorteoia", Value: disp, Path: "/", MaxAge: 7 * 86400, HttpOnly: true, Secure: r.Header.Get("X-Forwarded-Proto") == "https", SameSite: http.SameSiteLaxMode})
		}
		id := 1
		if n := len(est.Personas); n > 0 {
			id = est.Personas[n-1].ID + 1
		}
		est.Personas = append(est.Personas, persona{ID: id, Nombre: nombre, Llave: ll, Wa: wa, Disp: disp, Hora: ahora.UTC()})
		guardar()
		escribir(w, 200, publico(disp))
	})

	admin := func(h func(w http.ResponseWriter, r *http.Request)) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			if !esAdmin(r) {
				http.NotFound(w, r)
				return
			}
			mu.Lock()
			defer mu.Unlock()
			h(w, r)
		}
	}
	mux.HandleFunc("GET /api/admin/estado", admin(func(w http.ResponseWriter, r *http.Request) {
		escribir(w, 200, adminVista())
	}))
	// girar: elige al azar (crypto) un ganador para el premio pedido o el siguiente en orden.
	mux.HandleFunc("POST /api/admin/girar", admin(func(w http.ResponseWriter, r *http.Request) {
		p := siguiente()
		if q := r.URL.Query().Get("premio"); q != "" {
			n, err := strconv.Atoi(q)
			if err != nil || n < 0 || n >= len(premios) {
				escribir(w, 400, map[string]string{"error": "Ese premio no existe."})
				return
			}
			p = n
		}
		if p < 0 {
			escribir(w, 409, map[string]string{"error": "Ya se sortearon los tres premios."})
			return
		}
		if premioSorteado(p) {
			escribir(w, 409, map[string]string{"error": "El premio «" + premios[p] + "» ya tiene ganador."})
			return
		}
		cand := []persona{}
		for _, x := range est.Personas {
			if ganoID(x.ID) < 0 {
				cand = append(cand, x)
			}
		}
		if len(cand) == 0 {
			escribir(w, 409, map[string]string{"error": "No queda nadie por sortear."})
			return
		}
		x := cand[azar(len(cand))]
		est.Ganadores = append(est.Ganadores, ganador{Premio: p, ID: x.ID, Nombre: x.Nombre, Hora: time.Now().UTC()})
		guardar()
		out := adminVista()
		out["ganador"] = map[string]any{"premio": p, "id": x.ID, "nombre": x.Nombre}
		escribir(w, 200, out)
	}))
	mux.HandleFunc("POST /api/admin/cerrar", admin(func(w http.ResponseWriter, r *http.Request) {
		est.Cerrado = r.URL.Query().Get("abrir") != "1"
		guardar()
		escribir(w, 200, adminVista())
	}))
	mux.HandleFunc("POST /api/admin/quitar", admin(func(w http.ResponseWriter, r *http.Request) {
		id, _ := strconv.Atoi(r.URL.Query().Get("id"))
		if ganoID(id) >= 0 {
			escribir(w, 409, map[string]string{"error": "No se puede quitar a quien ya ganó."})
			return
		}
		quedan := est.Personas[:0]
		for _, x := range est.Personas {
			if x.ID != id {
				quedan = append(quedan, x)
			}
		}
		est.Personas = quedan
		guardar()
		escribir(w, 200, adminVista())
	}))
	mux.HandleFunc("POST /api/admin/reiniciar", admin(func(w http.ResponseWriter, r *http.Request) {
		est = nuevo()
		porIP = map[string][]time.Time{}
		guardar()
		escribir(w, 200, adminVista())
	}))
	// lista para enviar descuentos (con WhatsApp). No se muestra en la pantalla compartida.
	mux.HandleFunc("GET /api/admin/lista.csv", admin(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/csv; charset=utf-8")
		w.Header().Set("Content-Disposition", `attachment; filename="sorteo-ia-para-todos.csv"`)
		w.Header().Set("Cache-Control", "no-store")
		w.Write([]byte("\xef\xbb\xbf"))
		c := csv.NewWriter(w)
		c.Write([]string{"n", "nombre", "whatsapp", "resultado", "hora_lima"})
		lima := time.FixedZone("Lima", -5*3600)
		seguro := func(s string) string {
			if s != "" && strings.ContainsRune("=+-@\t\r", rune(s[0])) {
				return "'" + s
			}
			return s
		}
		for _, x := range est.Personas {
			res := "40 % de descuento en uno de los tres cursos"
			if p := ganoID(x.ID); p >= 0 {
				res = "Ganó inscripción a " + premios[p]
			}
			c.Write([]string{strconv.Itoa(x.ID), seguro(x.Nombre), x.Wa, res, x.Hora.In(lima).Format("2006-01-02 15:04")})
		}
		c.Flush()
	}))
	puerto := os.Getenv("PORT")
	if puerto == "" {
		puerto = "18746"
	}
	log.Printf("sorteo-ia en :%s (personas %d, ganadores %d)", puerto, len(est.Personas), len(est.Ganadores))
	log.Fatal((&http.Server{Addr: ":" + puerto, Handler: mux, ReadHeaderTimeout: 5 * time.Second}).ListenAndServe())
}
