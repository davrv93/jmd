// Sala de Orquesta: juego de la clase «DeepSeek, el orquestador» (https://jmd-learn.online/sala-orquesta/).
//
// Todos los alumnos entran a UNA sala compartida por WebSocket. Cada uno es un orquestador:
// toma encargos, levanta agentes, reparte partes entre subagentes con rol y lanza procesos en
// primer o segundo plano. El servidor manda: el cliente solo informa su posición y pide acciones.
//
// Lo que el juego enseña con sus reglas:
//   - Un orquestador no hace el trabajo: levanta un agente.
//   - Un encargo grande va más rápido con subagentes en paralelo, cada uno con el rol correcto.
//   - Un proceso en primer plano te deja parado; con run_in_background recibes un job_id y sigues.
//   - Un job no está terminado hasta que lo consultas: entregar sin comprobar se rechaza.
package main

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"embed"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"io/fs"
	"log"
	"math"
	mrand "math/rand/v2"
	"net/http"
	"os"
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
	ancho, alto   = 1600.0, 900.0
	mesaX, mesaY  = 230.0, 450.0  // mesa de encargos
	escX, escY    = 1370.0, 450.0 // escenario de entregas
	radioZona     = 150.0
	holgura       = 60.0 // la posición llega con hasta 100 ms de retraso
	maxConectados = 120
	maxEncargos   = 3
	multa         = 50
	radioNota     = 55.0
)

// Roles de los subagentes. El índice viaja al cliente.
var roles = []string{"Investigador", "Programador", "Revisor"}

var partesPorRol = [][]string{
	{"Leer la documentación de la API", "Buscar cómo lo resuelve el proyecto", "Comparar dos librerías"},
	{"Escribir el endpoint", "Programar el formulario", "Corregir la función"},
	{"Revisar el diff", "Buscar casos sin probar", "Comprobar contra el pedido"},
}

var titulos = map[string][]string{
	"simple":   {"Corregir un texto del README", "Renombrar una variable", "Agregar un mensaje de error"},
	"grande":   {"Módulo de inscripciones", "Reporte de ventas", "Buscador de cursos"},
	"pruebas":  {"Arreglo con pruebas", "Migración de datos", "Parche de seguridad"},
	"completo": {"Lanzamiento completo", "Versión nueva de la API", "Portal de pagos"},
}

type Parte struct {
	Nombre string `json:"n"`
	Est    string `json:"e"` // pend | trab | listo | fallo
	Puesto int    `json:"r"` // rol asignado; -1 si ninguno
	Pct    int    `json:"p"`
	rol    int
	ini    time.Time
	fin    time.Time
}

type Job struct {
	ID      string `json:"id"`
	Visto   string `json:"v"` // "" (sin consultar) | running | completed | failed
	Pct     int    `json:"p"`
	Quieto  bool   `json:"q"` // sin avance entre dos consultas: está colgado
	ini     time.Time
	fin     time.Time // cuándo se resuelve (completed o failed)
	dur     time.Duration
	destino string // completed | failed | colgado
}

type Paso struct {
	K         string   `json:"k"` // agente | equipo | proceso
	Titulo    string   `json:"t"`
	Dur       float64  `json:"d"` // segundos
	Est       string   `json:"e"` // pend | trab | listo
	Modo      string   `json:"m"` // solo | sub | fg | bg
	Pct       int      `json:"p"`
	Partes    []*Parte `json:"partes,omitempty"`
	Job       *Job     `json:"job,omitempty"`
	ini       time.Time
	fin       time.Time
	relanzado bool
}

type Encargo struct {
	ID     int     `json:"id"`
	Tipo   string  `json:"tipo"`
	Titulo string  `json:"titulo"`
	Puntos int     `json:"pts"`
	Pasos  []*Paso `json:"pasos"`
}

type Jugador struct {
	id        int
	clave     string
	nombre    string
	staff     bool
	x, y      float64
	puntos    int
	entregas  int
	tomados   int // cuántos encargos tomó: los tres primeros enseñan una idea cada uno
	jobs      int
	doble     bool // nota dorada: la próxima entrega vale doble
	bloqueado time.Time
	esperando string // comando en primer plano
	encargos  []*Encargo
	salida    chan []byte
	cerrar    context.CancelFunc
	visto     time.Time
	sucio     bool
}

type Sala struct {
	mu        sync.Mutex
	ahora     func() time.Time
	jug       map[string]*Jugador
	sigID     int
	sigEnc    int
	fase      string // libre | ronda | podio
	finFase   time.Time
	nota      *[2]float64
	proxNota  time.Time
	entregas  int
	lms       string
	local     bool
	cacheMu   sync.Mutex
	cache     map[string]entradaCache
	ultimoMio time.Time
}

func nuevaSala(lms string, local bool) *Sala {
	return &Sala{ahora: time.Now, jug: map[string]*Jugador{}, fase: "libre", lms: lms, local: local, cache: map[string]entradaCache{}}
}

func pct(ini, fin, ahora time.Time) int {
	t := fin.Sub(ini)
	if t <= 0 {
		return 100
	}
	p := int(100 * float64(ahora.Sub(ini)) / float64(t))
	return max(0, min(100, p))
}

func seg(s float64) time.Duration { return time.Duration(s * float64(time.Second)) }

func elegir(l []string) string { return l[mrand.IntN(len(l))] }

func (s *Sala) nuevoEncargo(j *Jugador) *Encargo {
	tipo := ""
	switch j.tomados {
	case 0:
		tipo = "simple"
	case 1:
		tipo = "grande"
	case 2:
		tipo = "pruebas"
	default:
		tipo = []string{"grande", "pruebas", "pruebas", "completo", "completo"}[mrand.IntN(5)]
	}
	s.sigEnc++
	e := &Encargo{ID: s.sigEnc, Tipo: tipo, Titulo: elegir(titulos[tipo])}
	equipo := func() *Paso {
		p := &Paso{K: "equipo", Titulo: "Construir las tres partes", Dur: 15, Est: "pend"}
		for _, r := range mrand.Perm(3) {
			p.Partes = append(p.Partes, &Parte{Nombre: elegir(partesPorRol[r]), Est: "pend", Puesto: -1, rol: r})
		}
		return p
	}
	switch tipo {
	case "simple":
		e.Puntos = 100
		e.Pasos = []*Paso{{K: "agente", Titulo: "Hacer el cambio", Dur: 5, Est: "pend"}}
	case "grande":
		e.Puntos = 250
		e.Pasos = []*Paso{equipo()}
	case "pruebas":
		e.Puntos = 300
		e.Pasos = []*Paso{{K: "agente", Titulo: "Escribir el arreglo", Dur: 4, Est: "pend"}, {K: "proceso", Titulo: "npm test", Dur: 12, Est: "pend"}}
	case "completo":
		e.Puntos = 450
		e.Pasos = []*Paso{equipo(), {K: "proceso", Titulo: "npm run build && npm test", Dur: 14, Est: "pend"}}
	}
	return e
}

func (s *Sala) avisar(j *Jugador, clase, texto string) {
	b, _ := json.Marshal(map[string]string{"t": "a", "k": clase, "x": texto})
	s.enviar(j, b, true)
}

// enviar no bloquea nunca. Si el mensaje importa y la cola está llena, corta la conexión:
// el cliente vuelve a entrar y recibe su estado completo.
func (s *Sala) enviar(j *Jugador, b []byte, importa bool) {
	if j.salida == nil {
		return
	}
	select {
	case j.salida <- b:
	default:
		if importa && j.cerrar != nil {
			j.cerrar()
		}
	}
}

func cerca(j *Jugador, x, y float64) bool {
	return math.Hypot(j.x-x, j.y-y) <= radioZona+holgura
}

type mensaje struct {
	T   string  `json:"t"`
	X   float64 `json:"x"`
	Y   float64 `json:"y"`
	A   string  `json:"a"`
	E   int     `json:"e"`
	I   int     `json:"i"`
	P   int     `json:"p"`
	R   int     `json:"r"`
	Min int     `json:"min"`
}

func (s *Sala) mover(j *Jugador, x, y float64) {
	ahora := s.ahora()
	if math.IsNaN(x) || math.IsNaN(y) || ahora.Before(j.bloqueado) {
		return
	}
	j.x, j.y = math.Max(30, math.Min(ancho-30, x)), math.Max(30, math.Min(alto-30, y))
	if s.nota != nil && s.fase != "podio" && !j.doble && math.Hypot(j.x-s.nota[0], j.y-s.nota[1]) <= radioNota {
		s.nota, s.proxNota = nil, ahora.Add(18*time.Second)
		j.doble, j.sucio = true, true
		s.avisar(j, "ok", "Atrapaste la nota dorada: tu próxima entrega vale doble.")
		b, _ := json.Marshal(map[string]string{"t": "a", "k": "sala", "x": j.nombre + " atrapó la nota dorada."})
		for _, o := range s.jug {
			if o != j {
				s.enviar(o, b, false)
			}
		}
	}
}

func (j *Jugador) encargo(id int) *Encargo {
	for _, e := range j.encargos {
		if e.ID == id {
			return e
		}
	}
	return nil
}

// pasoLibre devuelve el paso i si existe y los anteriores ya están listos.
func pasoLibre(e *Encargo, i int) *Paso {
	if e == nil || i < 0 || i >= len(e.Pasos) {
		return nil
	}
	for _, p := range e.Pasos[:i] {
		if p.Est != "listo" {
			return nil
		}
	}
	return e.Pasos[i]
}

func nuevoJobID() string {
	b := make([]byte, 2)
	_, _ = rand.Read(b)
	return "job_" + hex.EncodeToString(b)
}

func (s *Sala) accion(j *Jugador, m mensaje) {
	ahora := s.ahora()
	j.sucio = true
	if s.fase == "podio" {
		s.avisar(j, "idea", "La ronda terminó. Espera la siguiente.")
		return
	}
	if ahora.Before(j.bloqueado) {
		s.avisar(j, "mal", "Estás esperando «"+j.esperando+"» en primer plano: no puedes hacer nada hasta que termine.")
		return
	}
	e := j.encargo(m.E)
	switch m.A {
	case "tomar":
		if !cerca(j, mesaX, mesaY) {
			s.avisar(j, "idea", "Acércate a la mesa de encargos (a la izquierda) para tomar uno.")
			return
		}
		if len(j.encargos) >= maxEncargos {
			s.avisar(j, "idea", "Ya llevas tres encargos. Entrega alguno en el escenario.")
			return
		}
		n := s.nuevoEncargo(j)
		j.tomados++
		j.encargos = append(j.encargos, n)
		switch n.Tipo {
		case "simple":
			s.avisar(j, "idea", "Un orquestador no programa: levanta un agente y deja que él haga el trabajo.")
		case "grande":
			s.avisar(j, "idea", "Encargo grande. Un solo agente tarda 15 s con todo en su contexto. Tres subagentes en paralelo tardan 5 s: cada uno con su rol y su contexto limpio.")
		case "pruebas":
			s.avisar(j, "idea", "Este encargo corre un proceso largo. En primer plano te quedas parado; con run_in_background: true recibes un job_id y sigues trabajando.")
		default:
			s.avisar(j, "idea", "Encargo completo: reparte las partes entre subagentes y deja las pruebas corriendo en segundo plano mientras tomas otro encargo.")
		}
	case "agente":
		p := pasoLibre(e, m.I)
		if p == nil || p.K != "agente" || p.Est != "pend" {
			return
		}
		p.Est, p.ini, p.fin = "trab", ahora, ahora.Add(seg(p.Dur))
	case "solo":
		p := pasoLibre(e, m.I)
		if p == nil || p.K != "equipo" || p.Est != "pend" {
			return
		}
		p.Est, p.Modo, p.ini, p.fin = "trab", "solo", ahora, ahora.Add(seg(p.Dur))
	case "sub":
		p := pasoLibre(e, m.I)
		if p == nil || p.K != "equipo" || p.Modo == "solo" || p.Est == "listo" || m.P < 0 || m.P >= len(p.Partes) || m.R < 0 || m.R >= len(roles) {
			return
		}
		pa := p.Partes[m.P]
		if pa.Est != "pend" && pa.Est != "fallo" {
			return
		}
		p.Est, p.Modo = "trab", "sub"
		pa.Est, pa.Puesto, pa.Pct, pa.ini = "trab", m.R, 0, ahora
		if m.R == pa.rol {
			pa.fin = ahora.Add(seg(p.Dur / 3))
		} else {
			pa.fin = ahora.Add(2500 * time.Millisecond) // devuelve algo inútil y rápido
		}
	case "fg", "bg":
		p := pasoLibre(e, m.I)
		if p == nil || p.K != "proceso" || p.Est == "listo" {
			return
		}
		relanza := p.Job != nil && p.Job.Visto == "failed"
		if p.Est != "pend" && !relanza {
			return
		}
		if relanza {
			p.relanzado = true
		}
		p.Est, p.Modo, p.Pct, p.Job, p.ini = "trab", m.A, 0, nil, ahora
		if m.A == "fg" {
			p.fin = ahora.Add(seg(p.Dur))
			j.bloqueado, j.esperando = p.fin, p.Titulo
			s.avisar(j, "mal", fmt.Sprintf("Primer plano: te quedas parado %d s hasta que «%s» termine. Mira cómo los demás siguen moviéndose.", int(p.Dur), p.Titulo))
			return
		}
		job := &Job{ID: nuevoJobID(), ini: ahora, dur: seg(p.Dur), destino: "completed"}
		if !p.relanzado { // un job relanzado siempre termina bien y no cuenta en la serie
			j.jobs++
			switch {
			case j.jobs == 2:
				job.destino = "failed"
			case j.jobs == 3:
				job.destino = "colgado"
			case j.jobs > 3:
				if r := mrand.Float64(); r > 0.88 {
					job.destino = "colgado"
				} else if r > 0.6 {
					job.destino = "failed"
				}
			}
		}
		job.fin = ahora.Add(job.dur)
		if job.destino == "failed" {
			job.fin = ahora.Add(job.dur * 6 / 10)
		}
		p.Job = job
		s.avisar(j, "ok", job.ID+" quedó corriendo en segundo plano. Guarda ese job_id, sigue con otro encargo y consulta con job_output antes de entregar.")
	case "consultar":
		p := pasoLibre(e, m.I)
		if p == nil || p.Job == nil || p.Est == "listo" {
			return
		}
		job := p.Job
		avance := min(99, int(100*float64(ahora.Sub(job.ini))/float64(job.dur)))
		switch {
		case job.destino == "colgado":
			avance = min(83, avance)
			job.Quieto = (job.Visto == "running" && job.Pct == 83 && avance == 83) || ahora.Sub(job.ini) > job.dur*3/2
			job.Visto, job.Pct = "running", avance
			if job.Quieto {
				s.avisar(j, "mal", fmt.Sprintf("%s: running · 83 %%, sin avance. Está colgado: deténlo con job_kill y vuelve a lanzarlo.", job.ID))
			} else {
				s.avisar(j, "idea", fmt.Sprintf("%s: running · %d %%. Todavía no terminó.", job.ID, avance))
			}
		case ahora.Before(job.fin):
			job.Visto, job.Pct = "running", avance
			s.avisar(j, "idea", fmt.Sprintf("%s: running · %d %%. Todavía no terminó.", job.ID, avance))
		case job.destino == "failed":
			job.Visto, job.Pct = "failed", 60
			s.avisar(j, "mal", job.ID+": failed. Si hubieras entregado sin consultar, te lo rechazaban. Vuelve a lanzarlo.")
		default:
			job.Visto, job.Pct = "completed", 100
			p.Est, p.Pct = "listo", 100
			s.avisar(j, "ok", job.ID+": completed. Lo comprobaste: ahora sí puedes entregar.")
		}
	case "matar":
		p := pasoLibre(e, m.I)
		if p == nil || p.Job == nil || p.Est == "listo" {
			return
		}
		id := p.Job.ID
		p.Est, p.Modo, p.Job, p.Pct, p.relanzado = "pend", "", nil, 0, true
		s.avisar(j, "idea", id+": killed. Lánzalo otra vez.")
	case "entregar":
		if e == nil {
			return
		}
		if !cerca(j, escX, escY) {
			s.avisar(j, "idea", "Las entregas se hacen en el escenario (a la derecha).")
			return
		}
		for _, p := range e.Pasos {
			if p.Est == "listo" {
				continue
			}
			if p.K != "proceso" || p.Job == nil {
				s.avisar(j, "idea", "Ese encargo todavía tiene trabajo sin terminar.")
				return
			}
			job := p.Job
			switch {
			case job.destino == "completed" && !ahora.Before(job.fin):
				s.avisar(j, "idea", job.ID+" sí había terminado, pero tú no lo sabías. Consulta con job_output antes de entregar.")
			case job.destino == "failed" && !ahora.Before(job.fin):
				j.puntos -= multa
				s.avisar(j, "mal", fmt.Sprintf("Entrega rechazada (−%d): declaraste terminado %s sin comprobarlo, y había fallado.", multa, job.ID))
			default:
				j.puntos -= multa
				s.avisar(j, "mal", fmt.Sprintf("Entrega rechazada (−%d): %s seguía corriendo. Terminar tu turno no significa que el job terminó.", multa, job.ID))
			}
			return
		}
		gana := e.Puntos
		if j.doble {
			gana, j.doble = gana*2, false
		}
		j.puntos += gana
		j.entregas++
		s.entregas++
		for i, o := range j.encargos {
			if o == e {
				j.encargos = append(j.encargos[:i], j.encargos[i+1:]...)
				break
			}
		}
		s.avisar(j, "ok", fmt.Sprintf("Entregado «%s»: +%d puntos.", e.Titulo, gana))
	}
}

func (s *Sala) admin(j *Jugador, m mensaje) {
	if !j.staff {
		return
	}
	ahora := s.ahora()
	limpiar := func() {
		s.entregas, s.nota, s.proxNota = 0, nil, ahora.Add(8*time.Second)
		for _, o := range s.jug {
			o.puntos, o.entregas, o.encargos, o.doble, o.bloqueado, o.sucio = 0, 0, nil, false, time.Time{}, true
		}
	}
	switch m.A {
	case "ronda":
		limpiar()
		s.fase, s.finFase = "ronda", ahora.Add(time.Duration(max(1, min(15, m.Min)))*time.Minute)
		s.atodos("sala", "Empezó la ronda. Todos parten de cero.")
	case "terminar":
		if s.fase == "ronda" {
			s.finFase = ahora
		}
	case "reiniciar":
		limpiar()
		s.fase = "libre"
		s.atodos("sala", "Sala reiniciada: práctica libre.")
	}
}

func (s *Sala) atodos(clase, texto string) {
	b, _ := json.Marshal(map[string]string{"t": "a", "k": clase, "x": texto})
	for _, o := range s.jug {
		s.enviar(o, b, false)
	}
}

// avanzar mueve el reloj de la sala: termina trabajos, cambia de fase y suelta la nota dorada.
func (s *Sala) avanzar() {
	ahora := s.ahora()
	switch {
	case s.fase == "ronda" && !ahora.Before(s.finFase):
		s.fase, s.finFase, s.nota = "podio", ahora.Add(45*time.Second), nil
		for _, j := range s.jug {
			j.encargos, j.bloqueado, j.doble, j.sucio = nil, time.Time{}, false, true
		}
	case s.fase == "podio" && !ahora.Before(s.finFase):
		s.fase = "libre"
		for _, j := range s.jug {
			j.sucio = true
		}
	}
	conectados := 0
	for clave, j := range s.jug {
		if j.salida != nil {
			conectados++
		} else if ahora.Sub(j.visto) > 30*time.Minute {
			delete(s.jug, clave)
			continue
		}
		for _, e := range j.encargos {
			for _, p := range e.Pasos {
				if p.Est != "trab" {
					continue
				}
				j.sucio = true
				switch {
				case p.Modo == "sub":
					listas := 0
					for _, pa := range p.Partes {
						if pa.Est == "trab" {
							pa.Pct = pct(pa.ini, pa.fin, ahora)
							if !ahora.Before(pa.fin) {
								if pa.Puesto == pa.rol {
									pa.Est, pa.Pct = "listo", 100
								} else {
									pa.Est, pa.Pct = "fallo", 0
									s.avisar(j, "mal", fmt.Sprintf("Un %s no sirve para «%s»: devolvió algo inútil. Dale esa parte al rol correcto.", strings.ToLower(roles[pa.Puesto]), pa.Nombre))
								}
							}
						}
						if pa.Est == "listo" {
							listas++
						}
					}
					p.Pct = 100 * listas / len(p.Partes)
					if listas == len(p.Partes) {
						p.Est = "listo"
						s.avisar(j, "ok", "Tres subagentes en paralelo: 5 s en vez de 15. Cada uno devolvió solo su resumen.")
					}
				case p.K == "proceso" && p.Modo == "bg":
					// El job avanza solo; el orquestador no sabe nada hasta que consulta.
				default:
					p.Pct = pct(p.ini, p.fin, ahora)
					if ahora.Before(p.fin) {
						continue
					}
					p.Est, p.Pct = "listo", 100
					switch {
					case p.Modo == "fg":
						s.avisar(j, "idea", fmt.Sprintf("Esperaste %d s sin hacer nada. En segundo plano habrías tomado otro encargo mientras tanto.", int(p.Dur)))
					case p.Modo == "solo":
						s.avisar(j, "idea", "Lo hizo un solo agente en 15 s. Con tres subagentes en paralelo habrían sido 5 s.")
					default:
						s.avisar(j, "ok", "El agente terminó y te devolvió el resultado.")
					}
				}
			}
		}
	}
	if s.nota == nil && conectados > 0 && s.fase != "podio" && ahora.After(s.proxNota) {
		s.nota = &[2]float64{420 + mrand.Float64()*760, 140 + mrand.Float64()*620}
	}
}

// foto es lo que ve toda la sala. Cada jugador: [id, nombre, x, y, puntos, entregas, banderas, trabajadores, jobs].
// Banderas: 1 parado en primer plano, 2 nota dorada, 4 conectado, 8 instructor.
// Trabajadores: [tipo, avance] con tipo 0 = agente y 1..3 = subagente del rol tipo-1.
func (s *Sala) foto() []byte {
	ahora := s.ahora()
	lista := make([]*Jugador, 0, len(s.jug))
	for _, j := range s.jug {
		if j.salida != nil || j.puntos != 0 {
			lista = append(lista, j)
		}
	}
	sort.Slice(lista, func(a, b int) bool { return lista[a].id < lista[b].id })
	js := make([]any, 0, len(lista))
	for _, j := range lista {
		b := 0
		if ahora.Before(j.bloqueado) {
			b |= 1
		}
		if j.doble {
			b |= 2
		}
		if j.salida != nil {
			b |= 4
		}
		if j.staff {
			b |= 8
		}
		tr := [][2]int{}
		jobs := 0
		for _, e := range j.encargos {
			for _, p := range e.Pasos {
				if p.Est != "trab" {
					continue
				}
				switch {
				case p.Modo == "sub":
					tr = append(tr, [2]int{0, -1})
					for _, pa := range p.Partes {
						if pa.Est == "trab" {
							tr = append(tr, [2]int{pa.Puesto + 1, pa.Pct})
						}
					}
				case p.Modo == "bg":
					jobs++
				case p.Modo != "fg":
					tr = append(tr, [2]int{0, p.Pct})
				}
			}
		}
		js = append(js, []any{j.id, j.nombre, int(j.x), int(j.y), j.puntos, j.entregas, b, tr, jobs})
	}
	resta := 0
	if s.fase != "libre" {
		resta = max(0, int(math.Ceil(s.finFase.Sub(ahora).Seconds())))
	}
	b, _ := json.Marshal(map[string]any{"t": "s", "f": s.fase, "r": resta, "n": s.nota, "total": s.entregas, "j": js})
	return b
}

func (s *Sala) mio(j *Jugador) []byte {
	resta := 0
	if d := j.bloqueado.Sub(s.ahora()); d > 0 {
		resta = int(d / time.Millisecond)
	}
	enc := j.encargos
	if enc == nil {
		enc = []*Encargo{}
	}
	b, _ := json.Marshal(map[string]any{"t": "m", "enc": enc, "doble": j.doble, "blk": resta, "cmd": j.esperando, "pts": j.puntos, "ent": j.entregas, "tomados": j.tomados})
	return b
}

func (s *Sala) correr(ctx context.Context) {
	tic := time.NewTicker(100 * time.Millisecond)
	defer tic.Stop()
	n := 0
	for {
		select {
		case <-ctx.Done():
			return
		case <-tic.C:
		}
		n++
		s.mu.Lock()
		s.avanzar()
		var foto []byte
		if n%2 == 0 { // 5 fotos por segundo
			foto = s.foto()
		}
		for _, j := range s.jug {
			if j.salida == nil {
				continue
			}
			if foto != nil {
				s.enviar(j, foto, false)
			}
			if j.sucio && n%3 == 0 {
				j.sucio = false
				s.enviar(j, s.mio(j), false)
			}
		}
		s.mu.Unlock()
	}
}

// ---- Identidad -------------------------------------------------------------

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

// quienEs pregunta al LMS por la cookie de sesión (mismo origen). nil = invitado.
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

// nombreCorto deja dos palabras del nombre del LMS, con mayúscula inicial.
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

// ---- Conexión --------------------------------------------------------------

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
	conn.SetReadLimit(512)
	ctx, cancelar := context.WithCancel(r.Context())
	defer cancelar()
	salida := make(chan []byte, 32)

	s.mu.Lock()
	j := s.jug[clave]
	if j == nil {
		s.sigID++
		j = &Jugador{id: s.sigID, clave: clave, x: 520 + float64(s.sigID*137%560), y: 250 + float64(s.sigID*89%400)}
		s.jug[clave] = j
	} else if j.cerrar != nil { // la misma persona en otra pestaña: gana la nueva
		j.cerrar()
	}
	j.nombre, j.staff, j.salida, j.cerrar, j.visto, j.sucio = nombre, staff, salida, cancelar, s.ahora(), true
	yo, _ := json.Marshal(map[string]any{"t": "y", "id": j.id, "nombre": j.nombre, "staff": j.staff, "x": j.x, "y": j.y})
	salida <- yo
	salida <- s.foto()
	s.mu.Unlock()
	defer func() {
		s.mu.Lock()
		if j.salida == salida {
			j.salida, j.cerrar, j.visto = nil, nil, s.ahora()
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
				switch m.T {
				case "p":
					s.mover(j, m.X, m.Y)
				case "x":
					s.accion(j, m)
				case "admin":
					s.admin(j, m)
				}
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
			responder(w, 200, map[string]any{"lms": true, "nombre": nombreCorto(id.Name), "staff": id.Staff()})
			return
		}
		responder(w, 200, map[string]any{"lms": false, "staff": s.local})
	})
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
		fase := s.fase
		s.mu.Unlock()
		responder(w, 200, map[string]any{"ok": true, "conectados": n, "fase": fase})
	})
	return mux
}

func main() {
	puerto := os.Getenv("PORT")
	if puerto == "" {
		puerto = "18797"
	}
	if _, err := strconv.Atoi(puerto); err != nil {
		log.Fatal("PORT no válido")
	}
	s := nuevaSala(os.Getenv("SALA_LMS"), os.Getenv("SALA_LOCAL") == "1")
	go s.correr(context.Background())
	srv := &http.Server{Addr: ":" + puerto, Handler: s.rutas(), ReadHeaderTimeout: 5 * time.Second}
	log.Printf("sala de orquesta en :%s (lms=%q local=%v)", puerto, s.lms, s.local)
	log.Fatal(srv.ListenAndServe())
}
