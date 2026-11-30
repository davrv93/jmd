// Pizarra Dúo: dibujar entre dos personas en tiempo real (modo libre o «dibuja y adivina»).
// Salas en memoria con código de 4 letras; eventos por SSE y acciones por POST. Sin cuenta ni base de datos.
// Publicado en https://jmd-learn.online/pizarra-duo/ (contenedor pizarra-duo en 127.0.0.1:18725).
package main

import (
	"crypto/rand"
	"embed"
	"encoding/hex"
	"encoding/json"
	"io/fs"
	"log"
	"math/big"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"
	"unicode"
)

//go:embed web
var webFS embed.FS

const (
	maxSalas        = 500
	maxPuntosSala   = 150000
	maxPuntosEnvio  = 400
	segundosRonda   = 80
	segundosRevelar = 5
	rondasPartida   = 6
	inactividadSala = 3 * time.Hour
)

var palabras = []string{
	"pelota", "camiseta", "arco", "zapatilla", "bicicleta", "piscina", "medalla", "trofeo", "silbato", "raqueta",
	"llama", "cóndor", "pingüino", "jirafa", "elefante", "tortuga", "mariposa", "pulpo", "caracol", "ballena",
	"gato", "perro", "conejo", "dinosaurio", "tiburón", "araña", "abeja", "búho", "cangrejo", "camello",
	"ceviche", "choclo", "papa", "pizza", "helado", "torta", "plátano", "sandía", "huevo", "taza",
	"guitarra", "cajón", "tambor", "trompeta", "piano", "micrófono", "audífonos", "radio", "televisor", "cámara",
	"casa", "puente", "castillo", "faro", "iglesia", "montaña", "volcán", "isla", "playa", "desierto",
	"sol", "luna", "estrella", "nube", "arcoíris", "rayo", "lluvia", "nieve", "cohete", "planeta",
	"avión", "barco", "tren", "moto", "bus", "helicóptero", "submarino", "globo", "paracaídas", "semáforo",
	"reloj", "llave", "candado", "lámpara", "tijeras", "paraguas", "anteojos", "sombrero", "chullo", "mochila",
	"computadora", "celular", "robot", "teclado", "ratón", "foco", "batería", "imán", "brújula", "mapa",
	"árbol", "flor", "cactus", "hoja", "hongo", "palmera", "maíz", "fuego", "agua", "corazón",
	"doctor", "bombero", "pirata", "mago", "astronauta", "payaso", "rey", "sirena", "fantasma", "ninja",
}

type Trazo struct {
	ID     string       `json:"id"`
	Autor  int          `json:"autor"`
	Color  string       `json:"color"`
	Grosor float64      `json:"grosor"`
	Puntos [][2]float64 `json:"puntos"`
}

type Jugador struct {
	Token     string
	Nombre    string
	Puntos    int
	Conectado int
}

type Intento struct {
	Texto string `json:"texto"`
	Ok    bool   `json:"ok"`
}

type Partida struct {
	Ronda, Dibujante int
	Palabra          string
	Fase             string // dibujando | revelar | final
	Fin              time.Time
	Intentos         []Intento
	Usadas           map[string]bool
	Acierto          bool
}

type sub struct {
	ch    chan []byte
	jug   int
	fuera chan struct{} // se cierra si el cliente no da abasto: corta el stream y el cliente se resincroniza
	roto  bool
}

// meter entrega un mensaje sin bloquear. Si el búfer está lleno, el cliente ya perdió eventos:
// en vez de dejarlo con el dibujo incompleto, se le corta el stream y al reconectar recibe todo.
func (su *sub) meter(msg []byte) {
	select {
	case su.ch <- msg:
	default:
		if !su.roto {
			su.roto = true
			close(su.fuera)
		}
	}
}

type Sala struct {
	mu      sync.Mutex
	Codigo  string
	Jug     [2]*Jugador
	Modo    string // libre | adivina
	Trazos  []*Trazo
	porID   map[string]*Trazo
	puntos  int
	Partida *Partida
	seq     int // número de evento de dibujo: el cliente detecta huecos y se resincroniza
	subs    map[*sub]bool
	ultimo  time.Time
}

var (
	salasMu sync.Mutex
	salas   = map[string]*Sala{}
)

func azar(n int) int {
	v, _ := rand.Int(rand.Reader, big.NewInt(int64(n)))
	return int(v.Int64())
}

func token() string {
	b := make([]byte, 16)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

func nuevoCodigo() string {
	const letras = "ABCDEFGHJKLMNPQRSTUVWXYZ"
	for {
		c := make([]byte, 4)
		for i := range c {
			c[i] = letras[azar(len(letras))]
		}
		if _, ok := salas[string(c)]; !ok {
			return string(c)
		}
	}
}

// normalizar: minúsculas, sin tildes ni signos, espacios simples. «Pingüino» y «pinguino» valen igual.
func normalizar(s string) string {
	repl := strings.NewReplacer("á", "a", "é", "e", "í", "i", "ó", "o", "ú", "u", "ü", "u", "ñ", "n")
	s = repl.Replace(strings.ToLower(strings.TrimSpace(s)))
	var b strings.Builder
	for _, r := range s {
		if unicode.IsLetter(r) || unicode.IsDigit(r) {
			b.WriteRune(r)
		} else if r == ' ' {
			b.WriteRune(' ')
		}
	}
	return strings.Join(strings.Fields(b.String()), " ")
}

func limpiarNombre(s string) string {
	s = strings.Join(strings.Fields(s), " ")
	r := []rune(s)
	if len(r) > 20 {
		r = r[:20]
	}
	if len(r) == 0 {
		return "Anónimo"
	}
	return string(r)
}

// ── Difusión ──

func (s *Sala) enviar(j int, v any) { // j = -1: todos
	b, _ := json.Marshal(v)
	msg := append(append([]byte("data: "), b...), '\n', '\n')
	for su := range s.subs {
		if j >= 0 && su.jug != j {
			continue
		}
		su.meter(msg)
	}
}

// dibujo difunde a TODOS un evento de la pizarra numerado (trazo, quitar, borrar).
func (s *Sala) dibujo(v map[string]any) {
	s.seq++
	v["n"] = s.seq
	s.enviar(-1, v)
}

func (s *Sala) vista(j int) map[string]any {
	jugs := []map[string]any{}
	for _, p := range s.Jug {
		if p == nil {
			jugs = append(jugs, nil)
			continue
		}
		jugs = append(jugs, map[string]any{"nombre": p.Nombre, "puntos": p.Puntos, "conectado": p.Conectado > 0})
	}
	v := map[string]any{"t": "estado", "sala": s.Codigo, "modo": s.Modo, "yo": j, "jugadores": jugs}
	if p := s.Partida; p != nil {
		pv := map[string]any{"ronda": p.Ronda, "total": rondasPartida, "dibujante": p.Dibujante, "fase": p.Fase,
			"intentos": p.Intentos, "acierto": p.Acierto, "ms": max(0, time.Until(p.Fin).Milliseconds())}
		if j == p.Dibujante || p.Fase != "dibujando" {
			pv["palabra"] = p.Palabra
		}
		pista := []rune{}
		for _, r := range p.Palabra {
			if r == ' ' {
				pista = append(pista, ' ')
			} else {
				pista = append(pista, '_')
			}
		}
		pv["pista"] = string(pista)
		v["partida"] = pv
	}
	return v
}

func (s *Sala) difundirEstado() {
	for j := -1; j < 2; j++ {
		v := s.vista(j)
		for su := range s.subs {
			if su.jug == j {
				b, _ := json.Marshal(v)
				su.meter(append(append([]byte("data: "), b...), '\n', '\n'))
			}
		}
	}
}

func (s *Sala) borrarPizarra() {
	s.Trazos, s.porID, s.puntos = nil, map[string]*Trazo{}, 0
	s.dibujo(map[string]any{"t": "borrar"})
}

// ── Partida «dibuja y adivina» ──

func (s *Sala) nuevaRonda() {
	p := s.Partida
	p.Ronda++
	if p.Ronda > rondasPartida {
		p.Fase, p.Palabra, p.Intentos = "final", "", nil
		s.difundirEstado()
		return
	}
	p.Dibujante = (p.Ronda + 1) % 2 // ronda 1: jugador 0
	for {
		w := palabras[azar(len(palabras))]
		if !p.Usadas[w] || len(p.Usadas) >= len(palabras) {
			p.Palabra, p.Usadas[w] = w, true
			break
		}
	}
	p.Fase, p.Fin, p.Intentos, p.Acierto = "dibujando", time.Now().Add(segundosRonda*time.Second), nil, false
	s.borrarPizarra()
	s.difundirEstado()
}

func (s *Sala) revelar(acierto bool) {
	p := s.Partida
	p.Fase, p.Acierto, p.Fin = "revelar", acierto, time.Now().Add(segundosRevelar*time.Second)
	s.difundirEstado()
}

func reloj() {
	for range time.Tick(500 * time.Millisecond) {
		salasMu.Lock()
		lista := make([]*Sala, 0, len(salas))
		for k, s := range salas {
			s.mu.Lock()
			if len(s.subs) == 0 && time.Since(s.ultimo) > inactividadSala {
				delete(salas, k)
			} else {
				lista = append(lista, s)
			}
			s.mu.Unlock()
		}
		salasMu.Unlock()
		for _, s := range lista {
			s.mu.Lock()
			if p := s.Partida; p != nil && time.Now().After(p.Fin) {
				switch p.Fase {
				case "dibujando":
					s.revelar(false)
				case "revelar":
					s.nuevaRonda()
				}
			}
			s.mu.Unlock()
		}
	}
}

// ── HTTP ──

func responder(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}

func errorJSON(w http.ResponseWriter, code int, msg string) {
	responder(w, code, map[string]string{"error": msg})
}

type peticion struct {
	Sala   string       `json:"sala"`
	T      string       `json:"t"`
	Nombre string       `json:"nombre"`
	Modo   string       `json:"modo"`
	Texto  string       `json:"texto"`
	ID     string       `json:"id"`
	Color  string       `json:"color"`
	Grosor float64      `json:"grosor"`
	Puntos [][2]float64 `json:"puntos"`
}

func leer(w http.ResponseWriter, r *http.Request) (*peticion, bool) {
	var p peticion
	r.Body = http.MaxBytesReader(w, r.Body, 32<<10)
	if err := json.NewDecoder(r.Body).Decode(&p); err != nil {
		errorJSON(w, 400, "Petición inválida")
		return nil, false
	}
	p.Sala = strings.ToUpper(strings.TrimSpace(p.Sala))
	return &p, true
}

// conSala bloquea la sala y resuelve al jugador por su token.
func conSala(w http.ResponseWriter, p *peticion, f func(s *Sala, j int)) {
	salasMu.Lock()
	s := salas[p.Sala]
	salasMu.Unlock()
	if s == nil {
		errorJSON(w, 404, "Esa sala no existe o ya cerró")
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	j := -1
	for i, jug := range s.Jug {
		if jug != nil && p.T != "" && jug.Token == p.T {
			j = i
		}
	}
	if j < 0 {
		errorJSON(w, 403, "No eres parte de esta sala")
		return
	}
	s.ultimo = time.Now()
	f(s, j)
}

func puedeDibujar(s *Sala, j int) bool {
	p := s.Partida
	return s.Modo == "libre" || p == nil || p.Fase == "final" || p.Dibujante == j
}

var colorValido = func(c string) bool {
	if len(c) != 7 || c[0] != '#' {
		return false
	}
	_, err := hex.DecodeString(c[1:])
	return err == nil
}

func main() {
	puerto := os.Getenv("PORT")
	if puerto == "" {
		puerto = "18725"
	}
	web, _ := fs.Sub(webFS, "web")
	mux := http.NewServeMux()

	mux.HandleFunc("GET /", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/" {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Cache-Control", "no-cache")
		http.ServeFileFS(w, r, web, "index.html")
	})

	mux.HandleFunc("GET /api/salud", func(w http.ResponseWriter, r *http.Request) {
		salasMu.Lock()
		n := len(salas)
		salasMu.Unlock()
		responder(w, 200, map[string]any{"ok": true, "salas": n})
	})

	mux.HandleFunc("POST /api/crear", func(w http.ResponseWriter, r *http.Request) {
		p, ok := leer(w, r)
		if !ok {
			return
		}
		salasMu.Lock()
		defer salasMu.Unlock()
		if len(salas) >= maxSalas {
			errorJSON(w, 503, "Hay demasiadas salas abiertas. Prueba en unos minutos.")
			return
		}
		s := &Sala{Codigo: nuevoCodigo(), Modo: "libre", porID: map[string]*Trazo{}, subs: map[*sub]bool{}, ultimo: time.Now()}
		s.Jug[0] = &Jugador{Token: token(), Nombre: limpiarNombre(p.Nombre)}
		salas[s.Codigo] = s
		responder(w, 200, map[string]any{"sala": s.Codigo, "t": s.Jug[0].Token})
	})

	mux.HandleFunc("POST /api/unir", func(w http.ResponseWriter, r *http.Request) {
		p, ok := leer(w, r)
		if !ok {
			return
		}
		salasMu.Lock()
		s := salas[p.Sala]
		salasMu.Unlock()
		if s == nil {
			errorJSON(w, 404, "Esa sala no existe o ya cerró")
			return
		}
		s.mu.Lock()
		defer s.mu.Unlock()
		for _, jug := range s.Jug { // reingreso con el mismo token
			if jug != nil && p.T != "" && jug.Token == p.T {
				responder(w, 200, map[string]any{"sala": s.Codigo, "t": jug.Token})
				return
			}
		}
		if s.Jug[1] != nil {
			errorJSON(w, 409, "La sala ya tiene dos personas")
			return
		}
		s.Jug[1] = &Jugador{Token: token(), Nombre: limpiarNombre(p.Nombre)}
		s.ultimo = time.Now()
		s.difundirEstado()
		responder(w, 200, map[string]any{"sala": s.Codigo, "t": s.Jug[1].Token})
	})

	mux.HandleFunc("GET /api/eventos", func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()
		pet := &peticion{Sala: strings.ToUpper(q.Get("sala")), T: q.Get("t")}
		fl, ok := w.(http.Flusher)
		if !ok {
			errorJSON(w, 500, "Sin streaming")
			return
		}
		var s *Sala
		var su *sub
		var inicio []byte
		conSala(w, pet, func(sala *Sala, j int) {
			s, su = sala, &sub{ch: make(chan []byte, 2048), jug: j, fuera: make(chan struct{})}
			s.subs[su] = true
			s.Jug[j].Conectado++
			v := s.vista(j)
			v["t"], v["trazos"], v["n"] = "inicio", s.Trazos, s.seq
			inicio, _ = json.Marshal(v)
			s.difundirEstado()
		})
		if su == nil {
			return
		}
		defer func() {
			s.mu.Lock()
			delete(s.subs, su)
			s.Jug[su.jug].Conectado--
			s.ultimo = time.Now()
			s.difundirEstado()
			s.mu.Unlock()
		}()
		h := w.Header()
		h.Set("Content-Type", "text/event-stream")
		h.Set("Cache-Control", "no-store")
		h.Set("X-Accel-Buffering", "no")
		_, _ = w.Write(append(append([]byte("data: "), inicio...), '\n', '\n'))
		fl.Flush()
		latido := time.NewTicker(20 * time.Second)
		defer latido.Stop()
		for {
			select {
			case <-r.Context().Done():
				return
			case <-su.fuera:
				return
			case m := <-su.ch:
				if _, err := w.Write(m); err != nil {
					return
				}
				fl.Flush()
			case <-latido.C:
				if _, err := w.Write([]byte(": latido\n\n")); err != nil {
					return
				}
				fl.Flush()
			}
		}
	})

	mux.HandleFunc("POST /api/trazo", func(w http.ResponseWriter, r *http.Request) {
		p, ok := leer(w, r)
		if !ok {
			return
		}
		conSala(w, p, func(s *Sala, j int) {
			if !puedeDibujar(s, j) {
				errorJSON(w, 403, "Ahora dibuja la otra persona")
				return
			}
			if len(p.ID) == 0 || len(p.ID) > 40 || len(p.Puntos) == 0 || len(p.Puntos) > maxPuntosEnvio || !colorValido(p.Color) {
				errorJSON(w, 400, "Trazo inválido")
				return
			}
			if s.puntos+len(p.Puntos) > maxPuntosSala {
				errorJSON(w, 413, "La pizarra está llena: bórrala para seguir")
				return
			}
			for i := range p.Puntos {
				for k := 0; k < 2; k++ {
					p.Puntos[i][k] = min(1, max(0, p.Puntos[i][k]))
				}
			}
			t := s.porID[p.ID]
			if t == nil {
				t = &Trazo{ID: p.ID, Autor: j, Color: p.Color, Grosor: min(0.08, max(0.002, p.Grosor))}
				s.porID[p.ID] = t
				s.Trazos = append(s.Trazos, t)
			} else if t.Autor != j {
				errorJSON(w, 403, "Trazo ajeno")
				return
			}
			t.Puntos = append(t.Puntos, p.Puntos...)
			s.puntos += len(p.Puntos)
			s.dibujo(map[string]any{"t": "trazo", "id": t.ID, "autor": j, "color": t.Color, "grosor": t.Grosor, "puntos": p.Puntos})
			responder(w, 200, map[string]bool{"ok": true})
		})
	})

	mux.HandleFunc("POST /api/deshacer", func(w http.ResponseWriter, r *http.Request) {
		p, ok := leer(w, r)
		if !ok {
			return
		}
		conSala(w, p, func(s *Sala, j int) {
			for i := len(s.Trazos) - 1; i >= 0; i-- {
				if s.Trazos[i].Autor == j {
					t := s.Trazos[i]
					s.Trazos = append(s.Trazos[:i], s.Trazos[i+1:]...)
					delete(s.porID, t.ID)
					s.puntos -= len(t.Puntos)
					s.dibujo(map[string]any{"t": "quitar", "id": t.ID})
					break
				}
			}
			responder(w, 200, map[string]bool{"ok": true})
		})
	})

	mux.HandleFunc("POST /api/borrar", func(w http.ResponseWriter, r *http.Request) {
		p, ok := leer(w, r)
		if !ok {
			return
		}
		conSala(w, p, func(s *Sala, j int) {
			if !puedeDibujar(s, j) {
				errorJSON(w, 403, "Ahora dibuja la otra persona")
				return
			}
			s.borrarPizarra()
			responder(w, 200, map[string]bool{"ok": true})
		})
	})

	mux.HandleFunc("POST /api/modo", func(w http.ResponseWriter, r *http.Request) {
		p, ok := leer(w, r)
		if !ok {
			return
		}
		conSala(w, p, func(s *Sala, j int) {
			switch p.Modo {
			case "libre":
				s.Modo, s.Partida = "libre", nil
			case "adivina":
				if s.Jug[1] == nil {
					errorJSON(w, 409, "Espera a que entre la otra persona")
					return
				}
				for _, jug := range s.Jug {
					jug.Puntos = 0
				}
				s.Modo = "adivina"
				s.Partida = &Partida{Usadas: map[string]bool{}}
				s.nuevaRonda()
			default:
				errorJSON(w, 400, "Modo inválido")
				return
			}
			s.difundirEstado()
			responder(w, 200, map[string]bool{"ok": true})
		})
	})

	mux.HandleFunc("POST /api/adivinar", func(w http.ResponseWriter, r *http.Request) {
		p, ok := leer(w, r)
		if !ok {
			return
		}
		conSala(w, p, func(s *Sala, j int) {
			pa := s.Partida
			if pa == nil || pa.Fase != "dibujando" || pa.Dibujante == j {
				errorJSON(w, 409, "Ahora no te toca adivinar")
				return
			}
			texto := []rune(strings.TrimSpace(p.Texto))
			if len(texto) == 0 || len(pa.Intentos) >= 40 {
				responder(w, 200, map[string]bool{"ok": false})
				return
			}
			if len(texto) > 30 {
				texto = texto[:30]
			}
			acierto := normalizar(string(texto)) == normalizar(pa.Palabra)
			pa.Intentos = append(pa.Intentos, Intento{Texto: string(texto), Ok: acierto})
			if acierto {
				seg := int(time.Until(pa.Fin).Seconds())
				s.Jug[j].Puntos += 10 + seg/8
				s.Jug[pa.Dibujante].Puntos += 5 + seg/16
				s.revelar(true)
			} else {
				s.difundirEstado()
			}
			responder(w, 200, map[string]bool{"ok": acierto})
		})
	})

	mux.HandleFunc("POST /api/pasar", func(w http.ResponseWriter, r *http.Request) {
		p, ok := leer(w, r)
		if !ok {
			return
		}
		conSala(w, p, func(s *Sala, j int) {
			if pa := s.Partida; pa != nil && pa.Fase == "dibujando" && pa.Dibujante == j {
				s.revelar(false)
			}
			responder(w, 200, map[string]bool{"ok": true})
		})
	})

	go reloj()
	srv := &http.Server{Addr: ":" + puerto, Handler: mux, ReadHeaderTimeout: 10 * time.Second}
	log.Printf("Pizarra Dúo en :%s", puerto)
	log.Fatal(srv.ListenAndServe())
}
