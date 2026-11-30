// Sorteo «Videos con IA para tu negocio» · Grupo 1 (JMD Learning): cada persona escribe su nombre y su WhatsApp
// y gira una sola vez. El premio lo decide el servidor con crypto/rand. Precio normal S/ 25 y nadie paga menos de
// S/ 18, salvo la única beca del 100 %: 1 beca (gratis), 3 cupones de S/ 18, 6 de S/ 20 y, para todos los demás,
// S/ 22. Promoción del 21-11-2026: desde las 2:00 p. m., los 2 primeros giros van gratis y los 2 siguientes pagan
// S/ 10 (por orden de llegada, fuera de la urna). Nadie se va sin premio. Los premios con stock se reparten como una urna sin reposición del tamaño de los
// participantes esperados y se descuentan bajo un mutex antes de guardar en /datos/estado.json.
package main

import (
	"crypto/rand"
	"crypto/subtle"
	"embed"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"log"
	"math/big"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode"
	"unicode/utf8"
)

//go:embed web
var web embed.FS

var lima = time.FixedZone("Lima", -5*3600)

type participacion struct {
	N      int       `json:"n"`
	Nombre string    `json:"nombre"`
	Llave  string    `json:"llave"`
	Tel    string    `json:"tel"`
	Disp   string    `json:"disp"`
	IP     string    `json:"ip"`
	Hora   time.Time `json:"hora"`
	Premio string    `json:"premio"`
	Codigo string    `json:"codigo"`
}

type estado struct {
	Inicial100 int             `json:"inicial100"`
	Inicial18  int             `json:"inicial18"`
	Inicial20  int             `json:"inicial20"`
	Stock100   int             `json:"stock100"`
	Stock18    int             `json:"stock18"`
	Stock20    int             `json:"stock20"`
	Esperados  int             `json:"esperados"`
	Cerrado    bool            `json:"cerrado"`
	Creado     time.Time       `json:"creado"`
	Parts      []participacion `json:"participaciones"`
}

var (
	mu     sync.Mutex
	est    estado
	ruta   string
	clave  = os.Getenv("SORTEO_CLAVE")
	cierre time.Time
	porIP  = 10

	// Promoción por orden de llegada (pedida el 21-11-2026): entre promoDesde y promoHasta, los primeros
	// promoGratis giros llevan el curso gratis y los promoDiez siguientes pagan S/ 10. Después, el sorteo de siempre.
	promoDesde, promoHasta time.Time
	promoGratis, promoDiez int
)

const cookieNombre = "sorteo_videos"

func entero(nombre string, def int) int {
	if v, err := strconv.Atoi(os.Getenv(nombre)); err == nil && v >= 0 {
		return v
	}
	return def
}

func azar(n int) int {
	v, err := rand.Int(rand.Reader, big.NewInt(int64(n)))
	if err != nil {
		panic(err)
	}
	return int(v.Int64())
}

func nuevo() estado {
	s100, s18, s20 := entero("SORTEO_STOCK100", 1), entero("SORTEO_STOCK18", 3), entero("SORTEO_STOCK20", 6)
	return estado{
		Inicial100: s100, Inicial18: s18, Inicial20: s20, Stock100: s100, Stock18: s18, Stock20: s20,
		Esperados: entero("SORTEO_ESPERADOS", 20), Creado: time.Now().UTC(), Parts: []participacion{},
	}
}

func guardar() error {
	b, err := json.Marshal(est)
	if err != nil {
		return err
	}
	tmp := ruta + ".tmp"
	if err := os.WriteFile(tmp, b, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, ruta)
}

func cerrado() bool { return est.Cerrado || !time.Now().Before(cierre) }

// elegir saca un premio de una urna de max(esperados − participantes, premios con stock) bolillas: las primeras
// Stock100 son la beca, las siguientes Stock18 son cupones de S/ 18, luego Stock20 de S/ 20, y el resto paga S/ 22.
// Si llegan más personas que las esperadas, los premios con stock que queden salen en los siguientes giros.
// Se llama con mu tomado; el stock se descuenta aquí, antes de guardar.
func elegir() string {
	limitados := est.Stock100 + est.Stock18 + est.Stock20
	if limitados == 0 {
		return premio22
	}
	urna := est.Esperados - len(est.Parts)
	if urna < limitados {
		urna = limitados
	}
	r := azar(urna)
	switch {
	case r < est.Stock100:
		est.Stock100--
		return premioGratis
	case r < est.Stock100+est.Stock18:
		est.Stock18--
		return premio18
	case r < limitados:
		est.Stock20--
		return premio20
	}
	return premio22
}

// promo devuelve el premio de la promoción por orden de llegada para un giro hecho a la hora h, o "" si no toca.
// Lo ya entregado se cuenta en las participaciones guardadas, así que sobrevive a un reinicio del contenedor.
// Se llama con mu tomado.
func promo(h time.Time) string {
	if h.Before(promoDesde) || !h.Before(promoHasta) {
		return ""
	}
	g, d := promoEntregados()
	switch {
	case g < promoGratis:
		return premioPromo0
	case d < promoDiez:
		return premio10
	}
	return ""
}

func promoEntregados() (gratis, diez int) {
	for _, p := range est.Parts {
		switch p.Premio {
		case premioPromo0:
			gratis++
		case premio10:
			diez++
		}
	}
	return
}

func codigo() string {
	const abc = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
	for {
		b := make([]byte, 4)
		for i := range b {
			b[i] = abc[azar(len(abc))]
		}
		c := "VIDEO-" + string(b)
		libre := true
		for _, p := range est.Parts {
			if p.Codigo == c {
				libre = false
				break
			}
		}
		if libre {
			return c
		}
	}
}

// llave: el nombre sin tildes, en minúsculas y sin espacios de más, para que «José  Pérez» y «jose perez» sean uno.
func llave(s string) string {
	var b strings.Builder
	for _, r := range strings.ToLower(strings.Join(strings.Fields(s), " ")) {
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
		if unicode.IsLetter(r) || r == ' ' {
			b.WriteRune(r)
		}
	}
	return strings.Join(strings.Fields(b.String()), " ")
}

// telefono deja solo los dígitos, quita el 51 del país y exige un celular peruano de 9 dígitos que empiece en 9.
func telefono(s string) (string, bool) {
	var d strings.Builder
	for _, r := range s {
		if r >= '0' && r <= '9' {
			d.WriteRune(r)
		}
	}
	t := d.String()
	if len(t) == 11 && strings.HasPrefix(t, "51") {
		t = t[2:]
	}
	return t, len(t) == 9 && t[0] == '9'
}

func capital(w string) string {
	r, n := utf8.DecodeRuneInString(w)
	return string(unicode.ToUpper(r)) + strings.ToLower(w[n:])
}

// corto: nombre de pila + inicial del apellido («Ana R.»), lo único que se publica.
func corto(nombre string) string {
	f := strings.Fields(nombre)
	if len(f) == 0 {
		return ""
	}
	s := capital(f[0])
	if len(f) > 1 {
		r, _ := utf8.DecodeRuneInString(f[1])
		s += " " + string(unicode.ToUpper(r)) + "."
	}
	return s
}

// Premios (precio normal S/ 25). Se guarda el identificador; lo que se paga sale de la tabla, nunca de una
// cuenta con porcentajes, para que nadie pague menos de S/ 18 por redondeo (salvo la beca).
const (
	precioBase   = 25
	premioGratis = "gratis" // 1 beca del 100 %: paga S/ 0
	premio18     = "s18"    // cupón: paga S/ 18
	premio20     = "s20"    // cupón: paga S/ 20
	premio22     = "s22"    // todos los demás, sin límite: paga S/ 22
	premioPromo0 = "promo0" // promoción: de los primeros en girar desde promoDesde, paga S/ 0
	premio10     = "s10"    // promoción: los siguientes, paga S/ 10
)

var tablaPaga = map[string]int{premioGratis: 0, premio18: 18, premio20: 20, premio22: 22, premioPromo0: 0, premio10: 10}

// paga: lo que paga quien sacó ese premio. Un identificador desconocido paga el precio normal, nunca cero.
func paga(premio string) int {
	if v, ok := tablaPaga[premio]; ok {
		return v
	}
	return precioBase
}

// limitado: la beca o un cupón de S/ 18 o S/ 20 (los de stock limitado).
func limitado(premio string) bool {
	return premio == premioGratis || premio == premio18 || premio == premio20 || premio == premioPromo0 || premio == premio10
}

func resultado(p participacion) map[string]any {
	return map[string]any{"n": p.N, "nombre": p.Nombre, "corto": corto(p.Nombre), "premio": p.Premio,
		"paga": paga(p.Premio), "base": precioBase, "codigo": p.Codigo, "tel": "*** *** " + p.Tel[6:]}
}

func escribir(w http.ResponseWriter, cod int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(cod)
	json.NewEncoder(w).Encode(v)
}

func fallo(w http.ResponseWriter, cod int, msg string) {
	escribir(w, cod, map[string]string{"error": msg})
}

func esAdmin(r *http.Request) bool {
	k := r.Header.Get("X-Clave")
	if k == "" {
		k = r.URL.Query().Get("k")
	}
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

func publico(disp string) map[string]any {
	type fila struct {
		Nombre string `json:"nombre"`
		Premio string `json:"premio"`
		Paga   int    `json:"paga"`
	}
	grandes, todos := []fila{}, []fila{}
	for _, p := range est.Parts {
		f := fila{corto(p.Nombre), p.Premio, paga(p.Premio)}
		todos = append(todos, f)
		if limitado(p.Premio) {
			grandes = append(grandes, f)
		}
	}
	out := map[string]any{
		"cerrado": cerrado(), "cierre": cierre.Format(time.RFC3339), "ahora": time.Now().UTC().Format(time.RFC3339Nano),
		"participantes": len(est.Parts), "quedan100": est.Stock100, "quedan18": est.Stock18, "quedan20": est.Stock20,
		"inicial100": est.Inicial100, "inicial18": est.Inicial18, "inicial20": est.Inicial20, "grandes": grandes,
		"precioBase": precioBase,
	}
	if promoGratis+promoDiez > 0 {
		g, d := promoEntregados()
		ahora := time.Now()
		out["promo"] = map[string]any{"desde": promoDesde.Format(time.RFC3339), "hasta": promoHasta.Format(time.RFC3339),
			"activa": !ahora.Before(promoDesde) && ahora.Before(promoHasta), "gratis": promoGratis, "diez": promoDiez,
			"quedanGratis": max(promoGratis-g, 0), "quedanDiez": max(promoDiez-d, 0)}
	}
	if cerrado() {
		sort.SliceStable(todos, func(i, j int) bool { return todos[i].Paga < todos[j].Paga })
		out["entregados"] = todos
	}
	if disp != "" {
		for _, p := range est.Parts {
			if p.Disp == disp {
				out["yo"] = resultado(p)
			}
		}
	}
	return out
}

func main() {
	dir := os.Getenv("SORTEO_DATOS")
	if dir == "" {
		dir = "."
	}
	ruta = filepath.Join(dir, "estado.json")
	porIP = entero("SORTEO_POR_IP", 10)
	c := os.Getenv("SORTEO_CIERRE")
	if c == "" {
		c = "2026-11-23T12:00:00-05:00" // lunes 23 de noviembre, 12:00 del mediodía (Lima), antes de la primera clase
	}
	var err error
	if cierre, err = time.Parse(time.RFC3339, c); err != nil {
		log.Fatalf("SORTEO_CIERRE inválido: %v", err)
	}
	fecha := func(nombre, def string) time.Time {
		v := os.Getenv(nombre)
		if v == "" {
			v = def
		}
		t, err := time.Parse(time.RFC3339, v)
		if err != nil {
			log.Fatalf("%s inválido: %v", nombre, err)
		}
		return t
	}
	promoDesde = fecha("SORTEO_PROMO_DESDE", "2026-11-21T14:00:00-05:00") // sábado 21 de noviembre, 2:00 p. m. (Lima)
	promoHasta = fecha("SORTEO_PROMO_HASTA", "2026-11-22T00:00:00-05:00") // solo ese día
	promoGratis, promoDiez = entero("SORTEO_PROMO_GRATIS", 2), entero("SORTEO_PROMO_DIEZ", 2)
	if b, err := os.ReadFile(ruta); err == nil {
		if err := json.Unmarshal(b, &est); err != nil {
			log.Fatalf("estado.json ilegible, no lo piso: %v", err)
		}
	} else {
		est = nuevo()
		if err := guardar(); err != nil {
			log.Fatalf("no puedo escribir %s: %v", ruta, err)
		}
	}
	if est.Parts == nil {
		est.Parts = []participacion{}
	}

	mux := http.NewServeMux()
	pagina := func(nombre string) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			b, _ := web.ReadFile("web/" + nombre)
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			w.Header().Set("Cache-Control", "no-store")
			w.Header().Set("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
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
	mux.HandleFunc("GET /api/salud", func(w http.ResponseWriter, r *http.Request) { escribir(w, 200, map[string]bool{"ok": true}) })
	mux.HandleFunc("GET /api/estado", func(w http.ResponseWriter, r *http.Request) {
		disp := ""
		if c, err := r.Cookie(cookieNombre); err == nil {
			disp = c.Value
		}
		mu.Lock()
		defer mu.Unlock()
		escribir(w, 200, publico(disp))
	})
	mux.HandleFunc("POST /api/girar", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Nombre   string `json:"nombre"`
			WhatsApp string `json:"whatsapp"`
		}
		if json.NewDecoder(http.MaxBytesReader(w, r.Body, 2048)).Decode(&in) != nil {
			fallo(w, 400, "No entendí el pedido.")
			return
		}
		nombre := strings.Join(strings.Fields(in.Nombre), " ")
		ll := llave(nombre)
		if strings.ContainsAny(nombre, "0123456789<>") || len(strings.Fields(ll)) < 2 || utf8.RuneCountInString(ll) < 5 || utf8.RuneCountInString(nombre) > 40 {
			fallo(w, 400, "Escribe tu nombre y tu apellido (solo letras, hasta 40).")
			return
		}
		tel, ok := telefono(in.WhatsApp)
		if !ok {
			fallo(w, 400, "Escribe tu WhatsApp de 9 dígitos, empezando por 9 (por ejemplo 987 654 321).")
			return
		}
		disp := ""
		if c, err := r.Cookie(cookieNombre); err == nil && len(c.Value) == 32 {
			disp = c.Value
		} else {
			b := make([]byte, 16)
			rand.Read(b)
			disp = hex.EncodeToString(b)
			http.SetCookie(w, &http.Cookie{Name: cookieNombre, Value: disp, Path: "/", MaxAge: 60 * 86400, HttpOnly: true, Secure: true, SameSite: http.SameSiteLaxMode})
		}
		ip := ipDe(r)
		mu.Lock()
		defer mu.Unlock()
		deIP := 0
		for _, p := range est.Parts {
			if p.Disp == disp {
				out := resultado(p)
				out["repetido"] = true
				escribir(w, 200, out)
				return
			}
			if p.Tel == tel {
				fallo(w, 409, "Ese número de WhatsApp ya participó. Cada número gira una sola vez.")
				return
			}
			if p.Llave == ll {
				fallo(w, 409, "Ese nombre ya participó. Cada persona gira una sola vez.")
				return
			}
			if p.IP == ip {
				deIP++
			}
		}
		if cerrado() {
			fallo(w, 409, "El sorteo ya cerró.")
			return
		}
		if porIP > 0 && deIP >= porIP {
			fallo(w, 429, "Desde esta conexión ya giraron muchas personas. Prueba desde tus datos móviles.")
			return
		}
		if len(est.Parts) >= 5000 {
			fallo(w, 409, "El sorteo está lleno.")
			return
		}
		antes100, antes18, antes20 := est.Stock100, est.Stock18, est.Stock20
		p := participacion{N: len(est.Parts) + 1, Nombre: nombre, Llave: ll, Tel: tel, Disp: disp, IP: ip, Hora: time.Now().UTC()}
		if p.Premio = promo(p.Hora); p.Premio == "" {
			p.Premio = elegir()
		}
		p.Codigo = codigo()
		est.Parts = append(est.Parts, p)
		if err := guardar(); err != nil {
			est.Parts = est.Parts[:len(est.Parts)-1]
			est.Stock100, est.Stock18, est.Stock20 = antes100, antes18, antes20
			log.Printf("guardar: %v", err)
			fallo(w, 503, "No pudimos guardar tu giro. Intenta otra vez en un momento.")
			return
		}
		escribir(w, 200, resultado(p))
	})

	admin := func(f func(w http.ResponseWriter, r *http.Request)) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			if !esAdmin(r) {
				http.NotFound(w, r)
				return
			}
			mu.Lock()
			defer mu.Unlock()
			f(w, r)
		}
	}
	vistaAdmin := func(w http.ResponseWriter) {
		escribir(w, 200, map[string]any{"estado": est, "cerrado": cerrado(), "cierre": cierre.In(lima).Format("02/01/2006 15:04")})
	}
	mux.HandleFunc("GET /api/admin/estado", admin(func(w http.ResponseWriter, r *http.Request) { vistaAdmin(w) }))
	mux.HandleFunc("POST /api/admin/cerrar", admin(func(w http.ResponseWriter, r *http.Request) {
		est.Cerrado = true
		guardar()
		vistaAdmin(w)
	}))
	mux.HandleFunc("POST /api/admin/reabrir", admin(func(w http.ResponseWriter, r *http.Request) {
		est.Cerrado = false
		guardar()
		vistaAdmin(w)
	}))
	mux.HandleFunc("POST /api/admin/reiniciar", admin(func(w http.ResponseWriter, r *http.Request) {
		if b, err := json.Marshal(est); err == nil {
			os.WriteFile(filepath.Join(filepath.Dir(ruta), fmt.Sprintf("estado-%s.json", time.Now().In(lima).Format("20060102-150405"))), b, 0o600)
		}
		est = nuevo()
		guardar()
		vistaAdmin(w)
	}))

	puerto := os.Getenv("PORT")
	if puerto == "" {
		puerto = "18735"
	}
	log.Printf("sorteo-videos en :%s (participantes %d, quedan gratis: %d, S/ 18: %d, S/ 20: %d, esperados %d, cierre %s; promo %d gratis + %d de S/ 10 desde %s hasta %s)",
		puerto, len(est.Parts), est.Stock100, est.Stock18, est.Stock20, est.Esperados, cierre.In(lima).Format(time.RFC3339),
		promoGratis, promoDiez, promoDesde.In(lima).Format(time.RFC3339), promoHasta.In(lima).Format(time.RFC3339))
	log.Fatal((&http.Server{Addr: ":" + puerto, Handler: mux, ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 10 * time.Second, WriteTimeout: 10 * time.Second}).ListenAndServe())
}
