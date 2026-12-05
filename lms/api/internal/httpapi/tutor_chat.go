package httpapi

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/davrv93/jmd/lms/api/internal/calificador"
	"github.com/davrv93/jmd/lms/api/internal/codigo"
	"github.com/davrv93/jmd/lms/api/internal/content"
	"github.com/davrv93/jmd/lms/api/internal/tutor"
)

// Mime conversacional (botón flotante del LMS).
//
//	GET    /api/v1/tutor-contexto?ruta=/lessons/x/  → de qué curso, lección o ejercicio habla la pantalla
//	GET    /api/v1/tutor/{curso}/chat               → la conversación (últimos turnos, 24 h)
//	POST   /api/v1/tutor/{curso}/chat               {mensaje, ejercicio?} → respuesta de Mime
//	DELETE /api/v1/tutor/{curso}/chat               → empezar de nuevo
//	POST   /api/v1/tutor/{curso}/opinion            {id, util, comentario?} → 👍/👎 (fase 5)
//	GET    /api/v1/tutor-opiniones                  → personal: las últimas opiniones
//
// Cada mensaje pasa por un enrutador de reglas (tutor.Clasificar):
//   - saludo: respuesta fija;
//   - guía: «qué hago ahora», sale del progreso real del alumno, sin LLM;
//   - curso: búsqueda con citas (y redacción comprobada si la IA está encendida); si no está en el curso
//     pero es una pregunta técnica, una respuesta general marcada como tal;
//   - código: el modelo lo escribe, el runner o esbuild lo comprueba, y si falla se corrige una vez;
//   - pista: en un ejercicio calificado, nunca la respuesta.

const (
	mimeMaxMensaje   = 4000 // caracteres (cabe un código pegado)
	mimeMaxBusqueda  = 400  // lo que se usa para buscar en el curso
	mimeCodigoPorDia = 40   // pedidos de código por alumno y día
	mimeTextoMemoria = 900  // lo que se recuerda de cada respuesta
)

var (
	mimeMemoria = &tutor.Memoria{}

	mimeUsoMu sync.Mutex
	mimeUso   = map[string]*cwContador{} // pedidos de código por alumno y día
)

type mimeAccion struct {
	Etiqueta string `json:"etiqueta"`
	URL      string `json:"url"`
}

type mimeBloque struct {
	Lenguaje     string              `json:"lenguaje"`
	Codigo       string              `json:"codigo"`
	Verificacion codigo.Verificacion `json:"verificacion"`
	Corregido    bool                `json:"corregido,omitempty"` // falló la primera vez y Mime lo corrigió
}

type mimeRespuesta struct {
	ID        string          `json:"id"`
	Intencion tutor.Intencion `json:"intencion"`
	Texto     string          `json:"texto"`
	General   bool            `json:"general,omitempty"` // no sale del curso: respuesta general marcada
	Fuentes   []tutor.Fuente  `json:"fuentes"`
	Video     *tutor.Fuente   `json:"video,omitempty"`
	Codigo    []mimeBloque    `json:"codigo,omitempty"`
	Acciones  []mimeAccion    `json:"acciones,omitempty"`
	Consulta  string          `json:"consulta,omitempty"` // con qué buscó, si reformuló el seguimiento
	Ms        int64           `json:"ms"`
}

func mimeClave(p *Principal, curso string) string { return p.ID + "|" + curso }

func nuevoIDTurno() string {
	var b [8]byte
	_, _ = rand.Read(b[:])
	return hex.EncodeToString(b[:])
}

func mimeCodigoPermitido(sub string) bool {
	mimeUsoMu.Lock()
	defer mimeUsoMu.Unlock()
	hoy := cwHoy()
	c := mimeUso[sub]
	if c == nil || c.dia != hoy {
		c = &cwContador{dia: hoy}
		mimeUso[sub] = c
	}
	if c.pet >= mimeCodigoPorDia {
		return false
	}
	c.pet++
	return true
}

// recortarConElipsis recorta a n runas y marca el corte.
func recortarConElipsis(s string, n int) string {
	if utf8.RuneCountInString(s) <= n {
		return s
	}
	return recortarRunas(s, n) + "…"
}

// ---------- contexto de la pantalla ----------

func (s *Server) tutorContexto(w http.ResponseWriter, r *http.Request, p *Principal) {
	out := map[string]any{"disponible": false}
	if s.Tutor == nil {
		writeJSON(w, 200, out)
		return
	}
	cat := s.Content.Get()
	partes := strings.Split(strings.Trim(r.URL.Query().Get("ruta"), "/"), "/")
	var c *content.Course
	leccion, ejercicio := "", ""
	if len(partes) >= 2 {
		switch partes[0] {
		case "courses":
			c = cat.Course(partes[1])
		case "lessons":
			if l := cat.Lesson(partes[1]); l != nil {
				c, leccion = cat.Course(l.CourseID), l.ID
			}
		case "exercises":
			if e := s.ejercicioVisible(p, partes[1]); e != nil {
				c, ejercicio = cat.Course(e.CourseID), e.ID
			}
		}
	}
	puede := func(c *content.Course) bool {
		return c != nil && s.Tutor.Habilitado(c.ID) && (p.Staff() || (len(c.Cohorts) > 0 && s.canSeeCourse(p, c)))
	}
	var cursos []map[string]string
	for _, x := range cat.Courses() {
		if len(x.Cohorts) > 0 && s.Tutor.Habilitado(x.ID) && s.canSeeCourse(p, x) && !p.Staff() {
			cursos = append(cursos, map[string]string{"id": x.ID, "titulo": x.Title})
		}
	}
	if !puede(c) {
		c, leccion, ejercicio = nil, "", ""
		// Fuera de un curso: el último curso del alumno con tutor (el más reciente va al final del catálogo).
		if n := len(cursos); n > 0 {
			c = cat.Course(cursos[n-1]["id"])
		}
	}
	if c == nil {
		writeJSON(w, 200, out)
		return
	}
	llm := s.tutorPuedeRedactar(p)
	writeJSON(w, 200, map[string]any{
		"disponible": true, "curso": c.ID, "curso_titulo": c.Title, "leccion": leccion, "ejercicio": ejercicio,
		"cursos": cursos, "redaccion": llm, "codigo": llm, "captura": s.tutorOCR() != nil, "voz": s.tutorTieneVoz(),
	})
}

// ---------- conversación ----------

func (s *Server) tutorHistorial(w http.ResponseWriter, r *http.Request, p *Principal) {
	curso, ok := s.tutorCurso(w, r, p)
	if !ok {
		return
	}
	ts := mimeMemoria.Turnos(mimeClave(p, curso))
	if ts == nil {
		ts = []tutor.Turno{}
	}
	writeJSON(w, 200, map[string]any{"turnos": ts})
}

func (s *Server) tutorOlvidar(w http.ResponseWriter, r *http.Request, p *Principal) {
	curso, ok := s.tutorCurso(w, r, p)
	if !ok {
		return
	}
	mimeMemoria.Borrar(mimeClave(p, curso))
	writeJSON(w, 200, map[string]any{"ok": true})
}

func (s *Server) tutorChat(w http.ResponseWriter, r *http.Request, p *Principal) {
	curso, ok := s.tutorCurso(w, r, p)
	if !ok {
		return
	}
	if !s.tutorLimite.allow(p.ID) {
		writeErr(w, 429, "rate_limited", "Muchas preguntas seguidas. Espera un minuto.")
		return
	}
	var req struct {
		Mensaje   string `json:"mensaje"`
		Ejercicio string `json:"ejercicio"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 32<<10)).Decode(&req); err != nil {
		writeErr(w, 400, "json", "No pude leer el mensaje.")
		return
	}
	msg := strings.TrimSpace(req.Mensaje)
	if msg == "" || utf8.RuneCountInString(msg) > mimeMaxMensaje {
		writeErr(w, 400, "mensaje", "Escribe un mensaje de hasta 4000 caracteres.")
		return
	}
	t0 := time.Now()
	clave := mimeClave(p, curso)
	previos := mimeMemoria.Turnos(clave)
	var ej *content.Exercise
	if req.Ejercicio != "" {
		if e := s.ejercicioVisible(p, req.Ejercicio); e != nil && e.CourseID == curso {
			ej = e
		}
	}
	res := mimeRespuesta{ID: nuevoIDTurno(), Intencion: tutor.ClasificarCon(msg, ej != nil, previos), Fuentes: []tutor.Fuente{}}
	turno := tutor.Turno{Rol: "alumno", Texto: recortarConElipsis(msg, mimeTextoMemoria)}
	switch res.Intencion {
	case tutor.IntSaludo:
		res.Texto = mimeSaludo(msg, s.tutorPuedeRedactar(p))
	case tutor.IntGuia:
		res.Texto, res.Acciones = s.mimeGuia(r, p, curso)
	case tutor.IntPista:
		s.mimePista(r.Context(), p, curso, ej, msg, &res)
	case tutor.IntCodigo:
		turno.Lenguaje = s.mimeCodigo(r.Context(), p, curso, msg, previos, &res)
	default:
		turno.Consulta = s.mimeCurso(r.Context(), p, curso, msg, previos, &res)
	}
	turno.Intencion = res.Intencion
	turno.ID = res.ID
	texto := res.Texto
	for _, b := range res.Codigo {
		texto += "\n```" + b.Lenguaje + "\n" + b.Codigo + "\n```"
	}
	mimeMemoria.Agregar(clave, turno, tutor.Turno{ID: res.ID, Rol: "mime", Texto: recortarConElipsis(texto, mimeTextoMemoria), Intencion: res.Intencion})
	res.Ms = time.Since(t0).Milliseconds()
	verif := ""
	for _, b := range res.Codigo {
		verif += b.Lenguaje + ":" + b.Verificacion.Estado + " "
	}
	slog.Info("tutor: chat", "curso", curso, "intencion", res.Intencion, "fuentes", len(res.Fuentes), "general", res.General,
		"codigo", strings.TrimSpace(verif), "reformulo", res.Consulta != "", "ms", res.Ms)
	writeJSON(w, 200, res)
}

func mimeSaludo(msg string, conIA bool) string {
	t := strings.ToLower(msg)
	if strings.Contains(t, "gracias") {
		return "¡Con gusto! Aquí sigo si te trabas en algo."
	}
	if strings.Contains(t, "chau") || strings.Contains(t, "adios") || strings.Contains(t, "adiós") || strings.Contains(t, "hasta luego") {
		return "¡Hasta pronto! Sigue así."
	}
	base := "¡Hola! Soy Mime. Puedo decirte qué te toca ahora en el curso, buscar cualquier tema en las lecciones y grabaciones, y leer una captura de tu error."
	if conIA {
		base += " También escribo código en PHP, JavaScript, React, Vue, Node, C, Go, Python y más, y lo pruebo antes de dártelo."
	}
	return base + " ¿En qué te ayudo?"
}

// ---------- guía: progreso real, sin LLM ----------

func (s *Server) mimeGuia(r *http.Request, p *Principal, curso string) (string, []mimeAccion) {
	cat := s.Content.Get()
	c := cat.Course(curso)
	if c == nil {
		return "No encontré este curso.", nil
	}
	ctx := r.Context()
	ahora := time.Now()
	done, err := s.DB.ProgressCount(ctx, p.ID)
	if err != nil {
		done = map[string]int{}
	}
	var lineas []string
	var acciones []mimeAccion
	var siguiente, proxima *content.Lesson
	for _, m := range c.Modules {
		for _, l := range m.Lessons {
			if !l.Published && !p.Staff() {
				continue
			}
			yaPaso := l.StartsAt == nil || !l.StartsAt.After(ahora)
			if siguiente == nil && yaPaso && len(l.Cycle) > 0 && done[l.ID] < len(l.Cycle) {
				siguiente = l
			}
			if l.StartsAt != nil && l.StartsAt.After(ahora) && (proxima == nil || l.StartsAt.Before(*proxima.StartsAt)) {
				proxima = l
			}
		}
	}
	if siguiente != nil {
		n := done[siguiente.ID]
		paso := ""
		if n < len(siguiente.Cycle) {
			paso = fmt.Sprintf(" Sigue con «%s».", siguiente.Cycle[n].Title)
		}
		lineas = append(lineas, fmt.Sprintf("Te toca «%s»: vas en el paso %d de %d.%s", siguiente.Title, n+1, len(siguiente.Cycle), paso))
		acciones = append(acciones, mimeAccion{"Continuar la clase", "/lessons/" + siguiente.ID + "/"})
	}
	// Ejercicios sin intento y tareas sin entregar.
	mejores, _ := s.DB.MejoresEjercicios(ctx, p.ID)
	var ejPend []*content.Exercise
	for _, e := range cat.Exercises(c.ID) {
		if s.ejercicioVisible(p, e.ID) == nil {
			continue
		}
		if e.DueAt != nil && e.DueAt.Before(ahora) { // vencido: ya no se puede hacer
			continue
		}
		if mejores == nil || mejores[e.ID] == nil {
			ejPend = append(ejPend, e)
		}
	}
	sort.SliceStable(ejPend, func(i, j int) bool {
		a, b := ejPend[i].DueAt, ejPend[j].DueAt
		return a != nil && (b == nil || a.Before(*b))
	})
	if len(ejPend) > 0 {
		nombres := []string{}
		for i, e := range ejPend {
			if i == 3 {
				nombres = append(nombres, fmt.Sprintf("y %d más", len(ejPend)-3))
				break
			}
			n := "«" + e.Title + "»"
			if e.DueAt != nil {
				n += " (vence el " + fechaCorta(*e.DueAt) + ")"
			}
			nombres = append(nombres, n)
			acciones = append(acciones, mimeAccion{"Hacer: " + e.Title, "/exercises/" + e.ID + "/"})
		}
		lineas = append(lineas, fmt.Sprintf("Tienes %d %s por hacer: %s.", len(ejPend), plural(len(ejPend), "ejercicio", "ejercicios"), strings.Join(nombres, ", ")))
	}
	if tareas, err := s.assignmentList(r, p, c.ID); err == nil {
		var pend []string
		for _, a := range tareas {
			if st, _ := a["status"].(string); st == "pending" || st == "overdue" {
				t, _ := a["title"].(string)
				if st == "overdue" {
					t += " (vencida)"
				}
				pend = append(pend, "«"+t+"»")
				if id, _ := a["id"].(string); id != "" && len(acciones) < 6 {
					acciones = append(acciones, mimeAccion{"Tarea: " + strings.Trim(strings.Split(t, " (")[0], "«»"), "/assignments/" + id + "/"})
				}
			}
		}
		if len(pend) > 0 {
			lineas = append(lineas, fmt.Sprintf("Tareas sin entregar: %s.", strings.Join(pend, ", ")))
		}
	}
	if proxima != nil {
		lineas = append(lineas, fmt.Sprintf("Tu próxima clase en vivo es «%s», el %s (hora de Lima).", proxima.Title, fechaHoraLima(*proxima.StartsAt)))
	}
	if len(lineas) == 0 {
		return "¡Vas al día! No tienes pasos, ejercicios ni tareas pendientes en este curso. Si quieres repasar algo, pregúntame por el tema.", nil
	}
	return strings.Join(lineas, "\n"), acciones
}

func plural(n int, uno, varios string) string {
	if n == 1 {
		return uno
	}
	return varios
}

var diasSemana = []string{"domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"}

func enLima(t time.Time) time.Time {
	if cwLima != nil {
		return t.In(cwLima)
	}
	return t.UTC().Add(-5 * time.Hour)
}

func fechaCorta(t time.Time) string {
	t = enLima(t)
	return fmt.Sprintf("%d de %s", t.Day(), mesesLargo[t.Month()-1])
}

// fechaHoraLima: «sábado 12 de diciembre a las 7:00 p. m.».
func fechaHoraLima(t time.Time) string {
	t = enLima(t)
	h, ampm := t.Hour(), "a. m."
	switch {
	case h == 0:
		h = 12
	case h == 12:
		ampm = "p. m."
	case h > 12:
		h, ampm = h-12, "p. m."
	}
	return fmt.Sprintf("%s %d de %s a las %d:%02d %s", diasSemana[t.Weekday()], t.Day(), mesesLargo[t.Month()-1], h, t.Minute(), ampm)
}

// ---------- pregunta del curso ----------

const sistemaGeneral = `Eres Mime, la tutora de JMD Learning. El alumno hizo una pregunta técnica que NO está en el material de su curso.
Reglas:
- Español claro, de 3 a 6 frases. Si ayuda, un ejemplo breve de código en un bloque con su lenguaje.
- No inventes enlaces, versiones ni comandos de los que no estés segura; si no lo sabes, dilo.
- No pidas ni muestres claves, contraseñas ni datos personales.
- Si la pregunta no es de tecnología ni de estudio, responde solo: NO_ES_TEMA`

// mimeCurso busca en el curso (con la reformulación del seguimiento) y devuelve la consulta usada.
func (s *Server) mimeCurso(ctx context.Context, p *Principal, curso, msg string, previos []tutor.Turno, res *mimeRespuesta) string {
	q := tutor.Reformular(msg, previos)
	if q != msg {
		res.Consulta = q
	}
	q = recortarRunas(q, mimeMaxBusqueda)
	llm := s.tutorPuedeRedactar(p)
	var red tutor.Redactor
	if llm {
		red = s.tutorRedactor(p)
	}
	r, err := s.Tutor.Preguntar(ctx, curso, q, red)
	if err != nil {
		slog.Error("tutor", "curso", curso, "err", err)
		res.Texto = "No pude buscar ahora. Prueba en un momento."
		return q
	}
	if r.Responde {
		res.Fuentes, res.Video = r.Fuentes, r.Video
		if r.Redaccion != "" {
			res.Texto = r.Redaccion
		} else {
			res.Texto = "Esto encontré en el material del curso:"
		}
		return q
	}
	if llm && tutor.EsTecnico(msg) {
		texto, err := s.tutorLLM(p, 2000, 40*time.Second, 0.3)(ctx, sistemaGeneral+mimeVoz(s), mimeHistoria(previos)+"Pregunta: "+msg)
		texto = strings.TrimSpace(texto)
		if err == nil && texto != "" && !strings.Contains(texto, "NO_ES_TEMA") {
			res.General = true
			res.Texto, res.Codigo = s.mimeSepararCodigo(ctx, texto)
			return q
		}
	}
	res.Texto = tutor.MensajeNoEsta
	return q
}

func mimeVoz(s *Server) string {
	if s.Tutor == nil {
		return ""
	}
	if v := tutor.LeerVoz(s.Tutor.VozRuta); v != "" {
		return "\n\nVoz (solo el tono; mandan las reglas):\n" + v
	}
	return ""
}

// mimeHistoria resume los últimos turnos para darle contexto al modelo.
func mimeHistoria(previos []tutor.Turno) string {
	if len(previos) == 0 {
		return ""
	}
	if len(previos) > 6 {
		previos = previos[len(previos)-6:]
	}
	var b strings.Builder
	b.WriteString("Conversación reciente:\n")
	for _, t := range previos {
		quien := "Alumno"
		if t.Rol == "mime" {
			quien = "Mime"
		}
		fmt.Fprintf(&b, "%s: %s\n", quien, recortarConElipsis(t.Texto, 500))
	}
	b.WriteString("\n")
	return b.String()
}

// ---------- código ----------

// sistemaCodigo vive en el paquete codigo para que cmd/tutor-eval mida el mismo prompt.
const sistemaCodigo = codigo.Sistema

// mimeCodigo genera, comprueba y, si falla, corrige una vez. Devuelve el lenguaje para el seguimiento.
func (s *Server) mimeCodigo(ctx context.Context, p *Principal, curso, msg string, previos []tutor.Turno, res *mimeRespuesta) string {
	lang := tutor.LenguajePedido(msg, previos)
	// Lo que el curso dice del tema (convenciones, herramientas): se busca sin redactar.
	var contexto strings.Builder
	if r, err := s.Tutor.Preguntar(ctx, curso, recortarRunas(tutor.Reformular(msg, previos), mimeMaxBusqueda), nil); err == nil && r.Responde {
		res.Fuentes = r.Fuentes
		contexto.WriteString("Material del curso relacionado:\n")
		for _, f := range r.Fuentes {
			fmt.Fprintf(&contexto, "- (%s) %s\n", f.Cita, f.Extracto)
		}
		contexto.WriteString("\n")
	}
	if !s.tutorPuedeRedactar(p) {
		res.Texto = "Para escribir código necesito la IA del curso, que todavía no está activada para tu grupo."
		if len(res.Fuentes) > 0 {
			res.Texto += " Mientras, esto encontré en el material:"
		}
		return lang
	}
	if !mimeCodigoPermitido(p.ID) {
		res.Texto = fmt.Sprintf("Ya pediste %d códigos hoy, el tope diario. Mañana sigo; mientras, revisa el material del curso.", mimeCodigoPorDia)
		return lang
	}
	pedido := msg
	if lang != "" {
		pedido += "\n(Lenguaje: " + lang + ")"
	}
	usuario := mimeHistoria(previos) + contexto.String() + "Pedido del alumno:\n" + pedido
	// Topes holgados: deepseek-flash gasta ~1.000 tokens razonando antes de escribir.
	gen := s.tutorLLM(p, 4000, 75*time.Second, 0.2)
	texto, err := gen(ctx, sistemaCodigo+mimeVoz(s), usuario)
	if err != nil {
		if err == errTutorTope {
			res.Texto = "Llegaste al tope diario de IA. Mañana sigo."
		} else {
			res.Texto = "No pude escribir el código ahora. Prueba en un momento."
		}
		return lang
	}
	res.Texto, res.Codigo = s.mimeSepararCodigo(ctx, texto)
	// Si el primer bloque falló, una sola corrección con el error real.
	if len(res.Codigo) > 0 && res.Codigo[0].Verificacion.Estado == codigo.EstadoFallo {
		b := res.Codigo[0]
		arreglo := fmt.Sprintf("%sEste %s falló al probarlo:\n%s\n\nCódigo:\n```%s\n%s\n```\n\nDevuelve SOLO el archivo corregido completo en un bloque.",
			usuario+"\n\n", b.Lenguaje, b.Verificacion.Detalle, b.Lenguaje, b.Codigo)
		if t2, err := gen(ctx, sistemaCodigo, arreglo); err == nil {
			if bs := codigo.ExtraerBloques(t2); len(bs) > 0 {
				lg := codigo.Normalizar(bs[0].Lenguaje)
				if lg == "" {
					lg = b.Lenguaje
				}
				v := codigo.Verificar(ctx, s.Runner, lg, bs[0].Codigo)
				if v.Estado != codigo.EstadoFallo {
					res.Codigo[0] = mimeBloque{Lenguaje: lg, Codigo: bs[0].Codigo, Verificacion: v, Corregido: true}
				}
			}
		}
	}
	if lang == "" && len(res.Codigo) > 0 {
		lang = res.Codigo[0].Lenguaje
	}
	return lang
}

var reCerca = regexp.MustCompile("(?s)(```|~~~)[^\n]*\n.*?(```|~~~|$)")

// mimeSepararCodigo saca los bloques de código del texto y comprueba los dos primeros.
func (s *Server) mimeSepararCodigo(ctx context.Context, texto string) (string, []mimeBloque) {
	bs := codigo.ExtraerBloques(texto)
	explicacion := strings.TrimSpace(reCerca.ReplaceAllString(texto, "\n"))
	explicacion = regexp.MustCompile(`\n{3,}`).ReplaceAllString(explicacion, "\n\n")
	var out []mimeBloque
	for i, b := range bs {
		lg := codigo.Normalizar(b.Lenguaje)
		mb := mimeBloque{Lenguaje: lg, Codigo: b.Codigo}
		if i < 2 {
			mb.Verificacion = codigo.Verificar(ctx, s.Runner, lg, b.Codigo)
		} else {
			mb.Verificacion = codigo.Verificacion{Estado: codigo.EstadoSinVerificar, Detalle: "Solo se comprueban los dos primeros archivos."}
		}
		out = append(out, mb)
	}
	return explicacion, out
}

// ---------- pistas en ejercicios calificados ----------

const sistemaPista = `Eres Mime, la tutora de JMD Learning. El alumno está resolviendo un ejercicio CALIFICADO y te pide ayuda.
Reglas estrictas:
- Da UNA pista que le haga pensar. Nunca la respuesta, nunca la opción correcta, nunca el código o el texto que se califica.
- Como mucho 3 frases. Termina con una pregunta que lo guíe.
- Si el material del curso trae el tema, dile qué parte repasar.`

func (s *Server) mimePista(ctx context.Context, p *Principal, curso string, e *content.Exercise, msg string, res *mimeRespuesta) {
	res.Acciones = []mimeAccion{}
	if e != nil && e.LessonID != "" {
		res.Acciones = append(res.Acciones, mimeAccion{"Repasar la clase", "/lessons/" + e.LessonID + "/"})
	}
	// El tema del ejercicio en el curso (sin respuestas: los ejercicios no se indexan).
	if r, err := s.Tutor.Preguntar(ctx, curso, recortarRunas(msg+" "+e.Title, mimeMaxBusqueda), nil); err == nil && r.Responde {
		res.Fuentes = r.Fuentes
	}
	fijo := "Esa parte la resuelves tú: es lo que se califica. Te ayudo a pensarla: vuelve a leer el enunciado y repasa el material que te dejo abajo. ¿Qué parte es la que no te queda clara?"
	if !s.tutorPuedeRedactar(p) {
		res.Texto = fijo
		return
	}
	var enunciado strings.Builder
	fmt.Fprintf(&enunciado, "Ejercicio: %s\n%s\n", e.Title, recortarConElipsis(e.BodyMD, 1500))
	for i, q := range e.Questions {
		fmt.Fprintf(&enunciado, "Pregunta %d: %s\n", i+1, q.Prompt)
		for j, o := range q.Options {
			fmt.Fprintf(&enunciado, "  %c) %s\n", 'a'+j, o)
		}
	}
	var mat strings.Builder
	for _, f := range res.Fuentes {
		fmt.Fprintf(&mat, "- (%s) %s\n", f.Cita, f.Extracto)
	}
	texto, err := s.tutorLLM(p, 1200, 25*time.Second, 0.3)(ctx, sistemaPista, enunciado.String()+"\nMaterial:\n"+mat.String()+"\nEl alumno dice: "+msg)
	texto = strings.TrimSpace(texto)
	if err != nil || texto == "" || pistaRevelaRespuesta(e, texto) {
		res.Texto = fijo
		return
	}
	res.Texto = texto
}

// pistaRevelaRespuesta: la pista trae código, nombra una respuesta corta aceptada o la opción correcta, o
// se parece demasiado a una respuesta modelo. Ante la duda, se descarta.
func pistaRevelaRespuesta(e *content.Exercise, pista string) bool {
	if strings.Contains(pista, "```") {
		return true
	}
	pl := tutor.Plegar(pista)
	var refs []string
	for _, q := range e.Questions {
		for _, a := range q.AnswerText {
			if a = tutor.Plegar(strings.TrimSpace(a)); utf8.RuneCountInString(a) >= 3 && strings.Contains(pl, a) {
				return true
			}
		}
		for _, i := range q.AnswerIdx {
			if i >= 0 && i < len(q.Options) {
				o := tutor.Plegar(strings.TrimSpace(q.Options[i]))
				if utf8.RuneCountInString(o) >= 4 && strings.Contains(pl, o) {
					return true
				}
				if regexp.MustCompile(`\b(opcion|alternativa|respuesta)\s+` + string(rune('a'+i)) + `\b`).MatchString(pl) {
					return true
				}
			}
		}
		if q.Grading != nil {
			refs = append(refs, q.Grading.Reference...)
		}
	}
	return len(refs) > 0 && calificador.SimilitudLexica(refs, pista) >= 0.55
}

// ---------- opiniones (👍/👎) ----------

var (
	reEmail    = regexp.MustCompile(`[\w.+-]+@[\w-]+\.[\w.-]+`)
	reTelefono = regexp.MustCompile(`\+?\d[\d\s-]{7,}\d`)
	reClaveAPI = regexp.MustCompile(`\b(sk|pk|ghp|gho|xox[bp]|AKIA)[-_A-Za-z0-9]{8,}\b`)
	mimeOpMu   sync.Mutex
)

// anonimizar quita correos, teléfonos, DNI y claves antes de guardar un texto para revisión.
func anonimizar(s string) string {
	s = reEmail.ReplaceAllString(s, "[correo]")
	s = reClaveAPI.ReplaceAllString(s, "[clave]")
	return reTelefono.ReplaceAllString(s, "[número]")
}

func (s *Server) tutorOpinion(w http.ResponseWriter, r *http.Request, p *Principal) {
	curso, ok := s.tutorCurso(w, r, p)
	if !ok {
		return
	}
	var req struct {
		ID         string `json:"id"`
		Util       bool   `json:"util"`
		Comentario string `json:"comentario"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 8<<10)).Decode(&req); err != nil || req.ID == "" {
		writeErr(w, 400, "json", "No pude leer la opinión.")
		return
	}
	ts := mimeMemoria.Turnos(mimeClave(p, curso))
	var pregunta, respuesta tutor.Turno
	for i, t := range ts {
		if t.ID == req.ID && t.Rol == "mime" {
			respuesta = t
			if i > 0 {
				pregunta = ts[i-1]
			}
		}
	}
	if respuesta.ID == "" {
		writeErr(w, 404, "not_found", "Esa respuesta ya no está en la conversación.")
		return
	}
	if s.DataDir == "" {
		writeJSON(w, 200, map[string]any{"ok": true})
		return
	}
	linea, _ := json.Marshal(map[string]any{
		"en": time.Now().UTC().Format(time.RFC3339), "curso": curso, "intencion": respuesta.Intencion, "util": req.Util,
		"pregunta":   anonimizar(pregunta.Texto),
		"respuesta":  anonimizar(respuesta.Texto),
		"comentario": anonimizar(recortarRunas(strings.TrimSpace(req.Comentario), 500)),
	})
	if err := s.agregarOpinion(linea); err != nil {
		internal(w, err)
		return
	}
	writeJSON(w, 200, map[string]any{"ok": true})
}

func (s *Server) tutorOpiniones(w http.ResponseWriter, r *http.Request, p *Principal) {
	if !p.Staff() {
		writeErr(w, 403, "forbidden", "Solo el personal ve las opiniones.")
		return
	}
	lineas, err := s.leerOpiniones(200)
	if err != nil {
		internal(w, err)
		return
	}
	out := []json.RawMessage{}
	for i := len(lineas) - 1; i >= 0; i-- { // la más reciente primero
		out = append(out, json.RawMessage(lineas[i]))
	}
	writeJSON(w, 200, out)
}

// Las opiniones se guardan en <datos>/tutor/opiniones.jsonl, ya anonimizadas, para revisarlas y armar el
// conjunto de entrenamiento del enrutador (fase 5).
func (s *Server) rutaOpiniones() string { return filepath.Join(s.DataDir, "tutor", "opiniones.jsonl") }

func (s *Server) agregarOpinion(linea []byte) error {
	mimeOpMu.Lock()
	defer mimeOpMu.Unlock()
	if err := os.MkdirAll(filepath.Dir(s.rutaOpiniones()), 0o700); err != nil {
		return err
	}
	f, err := os.OpenFile(s.rutaOpiniones(), os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o600)
	if err != nil {
		return err
	}
	defer f.Close()
	_, err = f.Write(append(linea, '\n'))
	return err
}

func (s *Server) leerOpiniones(n int) ([]string, error) {
	mimeOpMu.Lock()
	defer mimeOpMu.Unlock()
	datos, err := os.ReadFile(s.rutaOpiniones())
	if os.IsNotExist(err) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	lineas := strings.Split(strings.TrimSpace(string(datos)), "\n")
	if len(lineas) == 1 && lineas[0] == "" {
		return nil, nil
	}
	if len(lineas) > n {
		lineas = lineas[len(lineas)-n:]
	}
	return lineas, nil
}
