package tutor

import (
	"context"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"time"
)

// Servicio arma (perezosamente) un índice por familia de cursos y responde preguntas con citas.
// El índice se rehace solo cuando cambia el contenido (Huella) o las transcripciones.
type Servicio struct {
	CursosDir  string          // lms/content/courses
	TransDir   string          // <datos>/tutor/transcripciones (limpias, fuera de git); vacío = sin grabaciones
	ModeloRuta string          // <datos>/tutor/modelo.pjge; vacío o ausente = solo BM25
	Familias   map[string]bool // familias con tutor (piloto: programacion-agentica; «*» = todas)
	Huella     func() string   // huella del contenido; nil = no se rehace nunca
	VozRuta    string          // <datos>/tutor/voz.md; vacío o ausente = voz embebida (voz.md)

	mu      sync.Mutex
	indices map[string]*entrada
	modelo  *Modelo
	cargado bool
}

type entrada struct {
	ix     *Indice
	huella string
}

// Habilitado dice si el curso tiene tutor. La familia «*» enciende el tutor en todos los cursos.
func (s *Servicio) Habilitado(cursoID string) bool {
	return s != nil && (s.Familias["*"] || s.Familias[Familia(cursoID)])
}

// ConModelo dice si hay modelo vectorial cargado (o cargable).
func (s *Servicio) ConModelo() bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.cargarModelo()
	return s.modelo != nil
}

func (s *Servicio) cargarModelo() {
	if s.cargado {
		return
	}
	s.cargado = true
	if s.ModeloRuta == "" {
		return
	}
	if _, err := os.Stat(s.ModeloRuta); err != nil {
		return
	}
	m, err := CargarArchivo(s.ModeloRuta)
	if err != nil {
		slog.Warn("tutor: modelo vectorial no cargó; sigo solo con BM25", "err", err)
		return
	}
	s.modelo = m
}

func (s *Servicio) huellaTrans() string {
	if s.TransDir == "" {
		return ""
	}
	vtts, _ := filepath.Glob(filepath.Join(s.TransDir, "*.vtt"))
	var b strings.Builder
	for _, v := range vtts {
		if st, err := os.Stat(v); err == nil {
			fmt.Fprintf(&b, "%s:%d:%d;", filepath.Base(v), st.Size(), st.ModTime().Unix())
		}
	}
	return b.String()
}

// Indice devuelve el índice de la familia, construyéndolo si hace falta (~1 s el piloto).
func (s *Servicio) Indice(familia string) (*Indice, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.cargarModelo()
	h := s.huellaTrans()
	if s.Huella != nil {
		h += "|" + s.Huella()
	}
	if e := s.indices[familia]; e != nil && e.huella == h {
		return e.ix, nil
	}
	t0 := time.Now()
	c, err := Recolectar(s.CursosDir, familia, s.TransDir)
	if err != nil {
		return nil, err
	}
	ix := NuevoIndice(c, s.modelo, OpcionesPorDefecto())
	if s.indices == nil {
		s.indices = map[string]*entrada{}
	}
	s.indices[familia] = &entrada{ix: ix, huella: h}
	slog.Info("tutor: índice listo", "familia", familia, "fragmentos", len(c.Fragmentos),
		"vectores", s.modelo != nil, "ms", time.Since(t0).Milliseconds())
	return ix, nil
}

// Fuente es una cita de la respuesta.
type Fuente struct {
	N        int    `json:"n"`
	Cita     string `json:"cita"` // «g10-02 · 1. Apertura: qué es Edge AI», «g5-02 · grabación · minuto 12»
	Tipo     string `json:"tipo"`
	Titulo   string `json:"titulo"`
	Extracto string `json:"extracto"`
	URL      string `json:"url,omitempty"`
	Leccion  string `json:"leccion,omitempty"`
	Clase    int    `json:"clase,omitempty"`
	Minuto   *int   `json:"minuto,omitempty"`
}

// Respuesta del tutor.
type Respuesta struct {
	Responde  bool     `json:"responde"`
	Mensaje   string   `json:"mensaje,omitempty"`   // cuando no está en el curso
	Redaccion string   `json:"redaccion,omitempty"` // respuesta breve del modelo, ya validada por la guarda
	Guarda    string   `json:"guarda,omitempty"`    // por qué se descartó la redacción (si se pidió)
	Fuentes   []Fuente `json:"fuentes"`
	Video     *Fuente  `json:"video,omitempty"` // dónde lo explicó el instructor en una grabación
	Ms        int64    `json:"ms"`
}

// MensajeNoEsta es lo que dice el tutor cuando el material del curso no cubre la pregunta.
const MensajeNoEsta = "No encontré eso en el material de este curso (lecciones, escenas, ejemplos, tareas y grabaciones). " +
	"Prueba con otras palabras o pregúntalo en el foro de la sesión."

// Redactor escribe la respuesta breve a partir de los fragmentos (DeepSeek en el LMS). nil = solo extractiva.
type Redactor func(ctx context.Context, sistema, usuario string) (string, error)

// Preguntar responde para un curso concreto: las citas apuntan a SUS lecciones cuando existen.
func (s *Servicio) Preguntar(ctx context.Context, curso, pregunta string, red Redactor) (Respuesta, error) {
	t0 := time.Now()
	ix, err := s.Indice(Familia(curso))
	if err != nil {
		return Respuesta{}, err
	}
	r := ix.Responder(curso, pregunta)
	if r.Responde && red != nil && len(r.Fuentes) > 0 {
		todas := append([]Fuente(nil), r.Fuentes...)
		if r.Video != nil {
			todas = append(todas, *r.Video)
		}
		texto, motivo := redactarConGuarda(ctx, red, LeerVoz(s.VozRuta), pregunta, todas)
		if motivo == "" {
			r.Redaccion = texto
		} else {
			r.Guarda = motivo
		}
	}
	r.Ms = time.Since(t0).Milliseconds()
	return r, nil
}

// Responder es la respuesta extractiva (sin LLM): los mejores fragmentos con su extracto y su cita.
func (ix *Indice) Responder(curso, pregunta string) Respuesta {
	con := ix.Consultar(pregunta, 3)
	if !con.Responde {
		return Respuesta{Mensaje: MensajeNoEsta, Fuentes: []Fuente{}}
	}
	r := Respuesta{Responde: true, Fuentes: []Fuente{}}
	n := 0
	for _, res := range con.Principal() {
		// Del segundo en adelante, solo lo que de verdad cubre la pregunta.
		if n > 0 && res.Cobertura < ix.Opc.MinCoberturaDudosa {
			continue
		}
		fu := ix.Corpus.fuente(n+1, res.F, curso, pregunta)
		// Dos trozos del mismo documento van en una sola cita.
		if i := slices.IndexFunc(r.Fuentes, func(x Fuente) bool { return x.Cita == fu.Cita && x.Tipo != TipoVideo }); i >= 0 {
			r.Fuentes[i].Extracto += " … " + fu.Extracto
			continue
		}
		n++
		r.Fuentes = append(r.Fuentes, fu)
	}
	if len(con.Escritos) > 0 && len(con.Video) > 0 {
		v := ix.Corpus.fuente(n+1, con.Video[0].F, curso, pregunta)
		r.Video = &v
	}
	return r
}

// fuente arma la cita de un fragmento para un curso.
func (c *Corpus) fuente(n int, f *Fragmento, curso, pregunta string) Fuente {
	fu := Fuente{N: n, Tipo: f.Tipo, Titulo: sinFase(f.Titulo), Clase: f.Clase, Extracto: Extracto(pregunta, f.Texto, 360)}
	// Lección del alumno para esta sesión (para enlazar aunque la versión citada sea de otro grupo).
	propia := c.Leccion[curso][f.Clase]
	switch f.Tipo {
	case TipoVideo:
		m := f.SegundoDe(pregunta) / 60
		fu.Minuto = &m
		if f.Curso == curso {
			fu.Leccion = f.Leccion
			fu.Cita = fmt.Sprintf("%s · grabación · minuto %d", f.Leccion, m)
		} else {
			fu.Leccion = propia
			fu.Cita = fmt.Sprintf("Clase %d · grabación de %s · minuto %d", f.Clase, grupoLegible(f.Curso), m)
		}
		if fu.Leccion != "" {
			fu.URL = "/lessons/" + fu.Leccion + "/"
		}
		return fu
	case TipoEjemplo, TipoTarea:
		ruta := "/examples/"
		etiqueta := "Ejemplo"
		if f.Tipo == TipoTarea {
			ruta, etiqueta = "/assignments/", "Tarea"
		}
		if id, ok := f.Lecciones[curso]; ok {
			fu.URL = ruta + id + "/"
			fu.Cita = etiqueta + " · " + f.Titulo
			fu.Leccion = propia
			return fu
		}
		// El ejemplo no está publicado en el curso del alumno: se cita sin enlace a otro grupo.
		fu.Leccion = propia
		fu.Cita = etiqueta + " · " + f.Titulo
		if propia != "" {
			fu.URL = "/lessons/" + propia + "/"
		}
		return fu
	}
	lid := f.Lecciones[curso]
	if lid == "" {
		lid = propia
	}
	if lid == "" {
		for _, cu := range c.Cursos { // del grupo más reciente al más antiguo
			if l := f.Lecciones[cu]; l != "" {
				lid = l
				break
			}
		}
	}
	fu.Leccion = lid
	if lid != "" {
		fu.URL = "/lessons/" + lid + "/"
	}
	if f.Tipo == TipoEscena {
		fu.Cita = fmt.Sprintf("%s · escena «%s»", lid, fu.Titulo)
	} else {
		fu.Cita = fmt.Sprintf("%s · %s", lid, fu.Titulo)
	}
	return fu
}

// sinFase quita la fase del ciclo que llevan al final los títulos de sección («… · Conceptos»).
func sinFase(t string) string {
	if i := strings.LastIndex(t, " · "); i > 0 {
		switch Plegar(strings.TrimSpace(t[i+len(" · "):])) {
		case "experiencia", "reflexion", "conceptos", "conceptualizacion", "aplicacion", "experimentacion":
			return t[:i]
		}
	}
	return t
}

func grupoLegible(curso string) string {
	if m := reGrupo.FindStringSubmatch(curso); m != nil {
		return "Grupo " + m[1]
	}
	return "Grupo 1"
}
