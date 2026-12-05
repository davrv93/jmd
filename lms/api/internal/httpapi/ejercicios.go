package httpapi

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"mime"
	"mime/multipart"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"github.com/davrv93/jmd/lms/api/internal/calificador"
	"github.com/davrv93/jmd/lms/api/internal/content"
	"github.com/davrv93/jmd/lms/api/internal/store"
)

// Ejercicios autocalificados (quiz y prácticas con captura). Contrato: lms/PLAN_EJERCICIOS_AUTOCALIFICADOS.md;
// formato y API: lms/api/EJERCICIOS.md. La respuesta correcta, las respuestas modelo y las reglas viven en
// content.Exercise con json:"-" y aquí solo se arman vistas explícitas: nada de ellas sale hacia el alumno.

const (
	topeIntentosPorHora = 20
	maxRespuestasJSON   = 128 << 10
	maxCuerpoEjercicio  = maxFotoBytes + 512<<10
)

// ejercicioVisible devuelve el ejercicio si p puede verlo. Como en las tareas, todos (también el personal)
// necesitan ver el curso (canSeeCourse: un instructor de otra cohorte no entra; el admin ve todo); el
// personal además ve los borradores y las sesiones sin publicar.
func (s *Server) ejercicioVisible(p *Principal, id string) *content.Exercise {
	cat := s.Content.Get()
	e := cat.Exercise(id)
	if e == nil {
		return nil
	}
	c := cat.Course(e.CourseID)
	if c == nil || !s.canSeeCourse(p, c) {
		return nil
	}
	if p.Staff() {
		return e
	}
	if !e.Published {
		return nil
	}
	if l := cat.Lesson(e.LessonID); l != nil && !l.Published {
		return nil
	}
	return e
}

func ejercicioCerrado(e *content.Exercise) bool { return e.DueAt != nil && time.Now().After(*e.DueAt) }

func fecha(t *time.Time) any {
	if t == nil {
		return nil
	}
	return t.UTC().Format(time.RFC3339)
}

// intentosRestantes: nil = sin límite.
func intentosRestantes(e *content.Exercise, usados int, p *Principal) any {
	if e.Attempts == 0 || p.Staff() {
		return nil
	}
	if r := e.Attempts - usados; r > 0 {
		return r
	}
	return 0
}

// ejercicioResumen es el elemento de la lista del curso.
func ejercicioResumen(e *content.Exercise, mejor *store.MejorEjercicio, p *Principal) map[string]any {
	usados := 0
	var best any
	estado := "sin_empezar"
	var ultimo any
	if mejor != nil {
		usados, best, estado, ultimo = mejor.Intentos, mejor.Mejor, mejor.Status, fecha(&mejor.Cuando)
	}
	foto := content.FotoNinguna
	if e.Evidence != nil {
		foto = e.Evidence.Photo
	}
	out := map[string]any{
		"id": e.ID, "title": e.Title, "kind": e.Kind, "lesson_id": e.LessonID, "course_id": e.CourseID,
		"points": e.MaxPoints(), "attempts": e.Attempts, "due_at": fecha(e.DueAt), "closed": ejercicioCerrado(e),
		"simulator": e.Simulator, "photo": foto, "questions": len(e.Questions), "published": e.Published,
		"best_score": best, "status": estado, "attempts_used": usados, "attempts_left": intentosRestantes(e, usados, p),
		"last_attempt_at": ultimo,
	}
	return out
}

// courseExercises: GET /api/v1/courses/{slug}/exercises.
func (s *Server) courseExercises(w http.ResponseWriter, r *http.Request, p *Principal) {
	cat := s.Content.Get()
	c := cat.Course(r.PathValue("slug"))
	if c == nil || !s.canSeeCourse(p, c) {
		notFound(w, "el curso")
		return
	}
	mejores, err := s.DB.MejoresEjercicios(r.Context(), p.ID)
	if err != nil {
		internal(w, err)
		return
	}
	out := []map[string]any{}
	for _, e := range cat.Exercises(c.ID) {
		if s.ejercicioVisible(p, e.ID) == nil {
			continue
		}
		out = append(out, ejercicioResumen(e, mejores[e.ID], p))
	}
	writeJSON(w, 200, out)
}

// preguntaVista es una pregunta tal como la ve el alumno: sin answer, grading ni explain. De una abierta
// solo se muestran las secciones de la plantilla (el alumno tiene que saber qué estructura se le pide).
func preguntaVista(q *content.Question, factor float64) map[string]any {
	v := map[string]any{"id": q.ID, "type": q.Type, "prompt": q.Prompt, "points": redondear2(q.Points * factor)}
	if len(q.Options) > 0 {
		v["options"] = q.Options
	}
	if q.Grading != nil && len(q.Grading.Template) > 0 {
		v["template"] = q.Grading.Template
	}
	return v
}

func redondear2(v float64) float64 { return float64(int64(v*100+0.5)) / 100 }

// Niveles de corrección que ve el alumno. La retroalimentación del intento 1 sirve para los intentos 2 y 3
// (cuenta el mejor), así que mientras le queden intentos solo ve su total: ni qué preguntas acertó, ni la
// explicación (que repite la respuesta), ni los mensajes de las reglas (traen literales de la respuesta
// modelo). Sin tope de intentos, ve el desglose pero sin los motores de similitud, con los que se podría
// escalar contra la respuesta modelo.
type nivelCorreccion int

const (
	correccionOculta nivelCorreccion = iota
	correccionSinMotores
	correccionCompleta
)

func nivelDe(e *content.Exercise, p *Principal, usados int) nivelCorreccion {
	switch {
	case p.Staff() || ejercicioCerrado(e) || (e.Attempts > 0 && usados >= e.Attempts):
		return correccionCompleta
	case e.Attempts == 0:
		return correccionSinMotores
	}
	return correccionOculta
}

// detalleParaAlumno aplica el nivel al JSON del desglose. La captura se muestra siempre: lo que se le pide
// que se lea en ella ya está en el enunciado.
func detalleParaAlumno(detalleJSON string, n nivelCorreccion) any {
	if n == correccionCompleta || detalleJSON == "" {
		return nil
	}
	var crit []calificador.Criterio
	if json.Unmarshal([]byte(detalleJSON), &crit) != nil {
		return []any{}
	}
	out := make([]map[string]any, 0, len(crit))
	for _, c := range crit {
		switch {
		case c.ID == "photo":
			out = append(out, map[string]any{"id": c.ID, "points": c.Points, "max": c.Max, "ok": c.OK, "pendiente": c.Pendiente, "feedback": c.Feedback, "faltan": c.Faltan})
		case n == correccionSinMotores:
			out = append(out, map[string]any{"id": c.ID, "points": c.Points, "max": c.Max, "ok": c.OK, "pendiente": c.Pendiente, "feedback": c.Feedback, "faltan": c.Faltan})
		default:
			out = append(out, map[string]any{"id": c.ID, "max": c.Max, "points": 0, "ok": false, "pendiente": c.Pendiente, "feedback": []string{}, "faltan": []string{}, "oculto": true})
		}
	}
	return out
}

// intentoVistaAlumno es intentoVista para quien lo hizo, con el desglose al nivel que le toca.
func intentoVistaAlumno(a *store.IntentoEjercicio, n nivelCorreccion) map[string]any {
	v := intentoVista(a, false)
	if d := detalleParaAlumno(a.DetailJSON, n); d != nil {
		v["detail"] = d
	}
	v["correccion"] = [...]string{"oculta", "sin_motores", "completa"}[n]
	return v
}

// exercise: GET /api/v1/exercises/{id}.
func (s *Server) exercise(w http.ResponseWriter, r *http.Request, p *Principal) {
	e := s.ejercicioVisible(p, r.PathValue("id"))
	if e == nil {
		notFound(w, "el ejercicio")
		return
	}
	cat := s.Content.Get()
	mejores, err := s.DB.MejoresEjercicios(r.Context(), p.ID)
	if err != nil {
		internal(w, err)
		return
	}
	propios, err := s.DB.IntentosEjercicio(r.Context(), e.ID, p.ID)
	if err != nil {
		internal(w, err)
		return
	}
	mis := make([]map[string]any, 0, len(propios))
	nivel := nivelDe(e, p, len(propios))
	for _, a := range propios {
		mis = append(mis, intentoVistaAlumno(a, nivel))
	}
	factor := calificador.FactorEscala(e)
	qs := make([]map[string]any, 0, len(e.Questions))
	for i := range e.Questions {
		qs = append(qs, preguntaVista(&e.Questions[i], factor))
	}
	out := ejercicioResumen(e, mejores[e.ID], p)
	out["description_html"] = e.BodyHTML
	out["questions"] = qs
	out["evidence"] = nil
	if e.PideFoto() {
		out["evidence"] = map[string]any{"photo": e.Evidence.Photo, "prompt": e.Evidence.Prompt, "points": redondear2(e.Evidence.Points * factor)}
	}
	out["my_attempts"] = mis
	if c := cat.Course(e.CourseID); c != nil {
		out["course_slug"], out["course_title"] = c.Slug, c.Title
	}
	if l := cat.Lesson(e.LessonID); l != nil {
		out["lesson_title"] = l.Title
	}
	writeJSON(w, 200, out)
}

// intentoVista es un intento calificado. El personal ve además de quién es, el texto del OCR y las respuestas.
func intentoVista(a *store.IntentoEjercicio, personal bool) map[string]any {
	var detalle any = []any{}
	if a.DetailJSON != "" {
		detalle = json.RawMessage(a.DetailJSON)
	}
	var respuestas any = map[string]any{}
	if a.AnswersJSON != "" {
		respuestas = json.RawMessage(a.AnswersJSON)
	}
	v := map[string]any{
		"id": a.ID, "exercise_id": a.ExerciseID, "course_id": a.CourseID, "score": a.Score, "max_score": a.MaxScore,
		"status": a.Status, "detail": detalle, "feedback_md": a.FeedbackMD, "answers": respuestas,
		"has_photo": a.PhotoPath != "", "created_at": a.CreatedAt.UTC().Format(time.RFC3339), "reviewed_at": fecha(a.ReviewedAt),
	}
	if personal {
		v["user"] = map[string]any{"id": a.UserID, "name": a.UserName, "email": a.UserEmail}
		v["ocr_text"] = a.OCRText
		v["reviewed_by"] = a.ReviewedBy
	}
	return v
}

// exerciseAttempts: GET /api/v1/exercises/{id}/attempts. El alumno ve los suyos; el personal, los de todos o,
// con ?user=<id>, los de un alumno.
func (s *Server) exerciseAttempts(w http.ResponseWriter, r *http.Request, p *Principal) {
	e := s.ejercicioVisible(p, r.PathValue("id"))
	if e == nil {
		notFound(w, "el ejercicio")
		return
	}
	user := p.ID
	if p.Staff() {
		user = r.URL.Query().Get("user")
	}
	lista, err := s.DB.IntentosEjercicio(r.Context(), e.ID, user)
	if err != nil {
		internal(w, err)
		return
	}
	out := make([]map[string]any, 0, len(lista))
	nivel := nivelDe(e, p, len(lista))
	for _, a := range lista {
		if p.Staff() && user != p.ID {
			out = append(out, intentoVista(a, true))
		} else {
			out = append(out, intentoVistaAlumno(a, nivel))
		}
	}
	writeJSON(w, 200, out)
}

// authedForm es authed() para las rutas que reciben multipart/form-data. Con cookie, un formulario entre
// sitios podría escribir sin que el navegador lo impida (no hay preflight), así que además de JSON se
// acepta multipart solo si el Origin es el propio (o, sin Origin, si Sec-Fetch-Site dice que es del mismo
// sitio). Con Bearer no aplica: no hay CSRF sin cookie.
func (s *Server) authedForm(h handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		p, err := s.principal(r)
		if err != nil {
			internal(w, err)
			return
		}
		if p == nil {
			unauthorized(w)
			return
		}
		if p.viaCookie && r.Method != http.MethodGet && r.Method != http.MethodHead {
			ct, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type"))
			switch {
			case ct == "application/json":
			case ct == "multipart/form-data" && s.origenPropio(r):
			default:
				writeErr(w, 403, "forbidden", "las escrituras con cookie deben ser JSON o un formulario enviado desde esta misma página")
				return
			}
		}
		h(w, r, p)
	})
}

// origenPropio: el Origin coincide con el Host (o la URL pública); sin Origin, solo si el navegador marca
// la petición como del mismo origen. Es más estricto que dshOrigenValido, que tolera la falta de ambos.
func (s *Server) origenPropio(r *http.Request) bool {
	if o := r.Header.Get("Origin"); o != "" {
		u, err := url.Parse(o)
		if err != nil || u.Host == "" {
			return false
		}
		if strings.EqualFold(u.Host, r.Host) || strings.EqualFold(u.Host, r.Header.Get("X-Forwarded-Host")) {
			return true
		}
		pu, err := url.Parse(s.PublicURL)
		return err == nil && pu.Host != "" && strings.EqualFold(u.Host, pu.Host)
	}
	f := r.Header.Get("Sec-Fetch-Site")
	return f == "same-origin" || f == "none"
}

// intentoEntrada es lo que llegó en la petición: las respuestas y, si vino, la captura.
type intentoEntrada struct {
	Respuestas map[string]json.RawMessage
	Foto       []byte
}

func errTamano(err error) bool {
	var mb *http.MaxBytesError
	return errors.As(err, &mb)
}

// leerEntrada lee multipart (answers + photo) o JSON ({"answers": {...}}). Ya respondió si devuelve false.
func leerEntrada(w http.ResponseWriter, r *http.Request) (*intentoEntrada, bool) {
	r.Body = http.MaxBytesReader(w, r.Body, maxCuerpoEjercicio)
	ct, params, _ := mime.ParseMediaType(r.Header.Get("Content-Type"))
	in := &intentoEntrada{}
	var crudas []byte
	switch ct {
	case "multipart/form-data":
		mr := multipart.NewReader(r.Body, params["boundary"])
		vistas := map[string]bool{}
		for {
			part, err := mr.NextPart()
			if err == io.EOF {
				break
			}
			if err != nil {
				if errTamano(err) {
					writeErr(w, 413, "too_large", "la petición supera el límite (la foto pesa como máximo 5 MB)")
				} else {
					badRequest(w, "formulario multipart inválido")
				}
				return nil, false
			}
			nombre := part.FormName()
			if nombre != "answers" && nombre != "photo" {
				_, _ = io.Copy(io.Discard, io.LimitReader(part, 1<<20))
				continue
			}
			if vistas[nombre] {
				badRequest(w, "el campo «"+nombre+"» viene repetido")
				return nil, false
			}
			vistas[nombre] = true
			limite := int64(maxRespuestasJSON)
			if nombre == "photo" {
				limite = maxFotoBytes
			}
			datos, err := io.ReadAll(io.LimitReader(part, limite+1))
			if err != nil {
				if errTamano(err) {
					writeErr(w, 413, "too_large", "la petición supera el límite (la foto pesa como máximo 5 MB)")
				} else {
					badRequest(w, "no se pudo leer el formulario")
				}
				return nil, false
			}
			if int64(len(datos)) > limite {
				if nombre == "photo" {
					writeErr(w, 413, "too_large", "la foto pesa más de 5 MB")
				} else {
					writeErr(w, 413, "too_large", "las respuestas superan el límite")
				}
				return nil, false
			}
			if nombre == "photo" {
				in.Foto = datos
			} else {
				crudas = datos
			}
		}
	case "application/json":
		var body struct {
			Answers map[string]json.RawMessage `json:"answers"`
		}
		if !readJSON(w, r, &body) {
			return nil, false
		}
		in.Respuestas = body.Answers
	default:
		writeErr(w, 415, "bad_request", "envía multipart/form-data (answers y photo) o JSON {\"answers\": {...}}")
		return nil, false
	}
	if crudas != nil {
		if err := json.Unmarshal(crudas, &in.Respuestas); err != nil {
			badRequest(w, "answers debe ser un objeto JSON {pregunta: respuesta}")
			return nil, false
		}
	}
	if in.Respuestas == nil {
		in.Respuestas = map[string]json.RawMessage{}
	}
	return in, true
}

var reSeguro = regexp.MustCompile(`^[A-Za-z0-9_-]{1,64}$`)

// carpetaFotos es la carpeta de las capturas de un alumno, relativa a DataDir.
func carpetaFotos(userID string) string {
	if !reSeguro.MatchString(userID) {
		h := sha256.Sum256([]byte(userID))
		userID = hex.EncodeToString(h[:16])
	}
	return filepath.Join("exercises", userID)
}

// createAttempt: POST /api/v1/exercises/{id}/attempts → 201 con el intento calificado.
func (s *Server) createAttempt(w http.ResponseWriter, r *http.Request, p *Principal) {
	e := s.ejercicioVisible(p, r.PathValue("id"))
	if e == nil {
		notFound(w, "el ejercicio")
		return
	}
	ctx := r.Context()
	if !p.Staff() && ejercicioCerrado(e) {
		writeErr(w, 403, "vencido", "el plazo de este ejercicio terminó")
		return
	}
	usados, err := s.DB.ContarIntentosEjercicio(ctx, e.ID, p.ID)
	if err != nil {
		internal(w, err)
		return
	}
	if !p.Staff() && e.Attempts > 0 && usados >= e.Attempts {
		writeErr(w, 403, "sin_intentos", fmt.Sprintf("ya usaste los %d intentos de este ejercicio", e.Attempts))
		return
	}

	// Se rechaza antes de leer el cuerpo: un envío enorme no debe costar memoria ni gastar el tope de la hora.
	if r.ContentLength > maxCuerpoEjercicio {
		writeErr(w, 413, "too_large", "la petición supera el límite (la foto pesa como máximo 5 MB)")
		return
	}
	in, ok := leerEntrada(w, r)
	if !ok {
		return
	}
	for id, raw := range in.Respuestas {
		q := e.Question(id)
		if q == nil {
			badRequest(w, "la pregunta «"+id+"» no existe en este ejercicio")
			return
		}
		if err := calificador.ValidarRespuesta(q, raw); err != nil {
			badRequest(w, err.Error())
			return
		}
	}
	switch {
	case in.Foto != nil && !e.PideFoto():
		badRequest(w, "este ejercicio no pide captura")
		return
	case in.Foto == nil && e.PideFoto() && e.Evidence.Photo == content.FotoRequerida:
		writeErr(w, 400, "foto_requerida", "adjunta la captura del sistema: este ejercicio la pide")
		return
	}
	if !dentroDelTope("ej:"+p.ID, topeIntentosPorHora) {
		writeErr(w, 429, "tope", "Llegaste al tope de intentos de esta hora (20). Espera unos minutos.")
		return
	}

	var jpg []byte
	if in.Foto != nil {
		var fe *fotoError
		if jpg, fe = procesarFoto(in.Foto); fe != nil {
			writeErr(w, fe.status, fe.code, fe.msg)
			return
		}
	}

	gctx, cancel := context.WithTimeout(ctx, 45*time.Second)
	defer cancel()
	res := s.motorEjercicios().Calificar(gctx, e, in.Respuestas, jpg)
	var sha string
	if jpg != nil {
		h := sha256.Sum256(jpg)
		sha = hex.EncodeToString(h[:])
		// La misma captura que ya mandó otro alumno no se acepta a ciegas: el OCR solo comprueba textos
		// genéricos, así que queda para que el instructor la mire.
		if otro, err := s.DB.FotoDeOtroAlumno(ctx, e.ID, sha, p.ID); err == nil && otro {
			marcarFotoRepetida(res)
		}
	}
	if res.Status == calificador.EstadoPendiente && jpg != nil {
		slog.Warn("intento de ejercicio queda pendiente de revisión", "exercise", e.ID, "user", p.ID)
	}

	intento := &store.IntentoEjercicio{ID: store.NewID(), ExerciseID: e.ID, CourseID: e.CourseID, UserID: p.ID,
		PhotoSHA: sha, OCRText: res.OCRText, Score: res.Score, MaxScore: res.Max, Status: res.Status, FeedbackMD: res.Feedback}
	if b, err := json.Marshal(res.Detail); err == nil {
		intento.DetailJSON = string(b)
	}
	if b, err := json.Marshal(in.Respuestas); err == nil {
		intento.AnswersJSON = string(b)
	}
	var rutaAbs string
	if jpg != nil {
		if s.DataDir == "" {
			writeErr(w, 503, "sin_almacen", "el servidor no tiene carpeta de datos para guardar la captura")
			return
		}
		rel := filepath.Join(carpetaFotos(p.ID), intento.ID+".jpg")
		rutaAbs = filepath.Join(s.DataDir, rel)
		if err := os.MkdirAll(filepath.Dir(rutaAbs), 0o700); err != nil {
			internal(w, err)
			return
		}
		if err := os.WriteFile(rutaAbs, jpg, 0o600); err != nil {
			internal(w, err)
			return
		}
		intento.PhotoPath = rel
	}

	// El tope de intentos se vuelve a comprobar junto al INSERT: dos envíos a la vez no pueden pasarse.
	s.ejMu.Lock()
	usados, err = s.DB.ContarIntentosEjercicio(ctx, e.ID, p.ID)
	if err == nil && !p.Staff() && e.Attempts > 0 && usados >= e.Attempts {
		err = errSinIntentos
	}
	if err == nil {
		err = s.DB.CrearIntentoEjercicio(ctx, intento)
	}
	s.ejMu.Unlock()
	if err != nil {
		if rutaAbs != "" {
			_ = os.Remove(rutaAbs)
		}
		if errors.Is(err, errSinIntentos) {
			writeErr(w, 403, "sin_intentos", fmt.Sprintf("ya usaste los %d intentos de este ejercicio", e.Attempts))
			return
		}
		internal(w, err)
		return
	}
	slog.Info("intento de ejercicio", "exercise", e.ID, "user", p.ID, "score", res.Score, "max", res.Max, "status", res.Status, "foto", jpg != nil)
	v := intentoVistaAlumno(intento, nivelDe(e, p, usados+1))
	v["attempts_left"] = intentosRestantes(e, usados+1, p)
	writeJSON(w, 201, v)
}

var errSinIntentos = errors.New("sin intentos")

// marcarFotoRepetida deja el intento pendiente de revisión y avisa en el criterio de la captura.
func marcarFotoRepetida(res *calificador.Resultado) {
	for i := range res.Detail {
		if res.Detail[i].ID == "photo" {
			res.Detail[i].Pendiente = true
			res.Detail[i].Feedback = append(res.Detail[i].Feedback, "Esta captura es idéntica a la de otro intento: el instructor la revisará.")
		}
	}
	res.Status = calificador.EstadoPendiente
}

// intentoAlcance dice si p puede ver el intento a: su autor sí (aunque el ejercicio ya no exista); el personal,
// solo el de un ejercicio que ve (canSeeCourse). Si el ejercicio salió del contenido, solo el admin.
func (s *Server) intentoAlcance(p *Principal, a *store.IntentoEjercicio) bool {
	if a.UserID == p.ID {
		return true
	}
	if !p.Staff() {
		return false
	}
	if s.Content.Get().Exercise(a.ExerciseID) == nil {
		return p.Is("admin")
	}
	return s.ejercicioVisible(p, a.ExerciseID) != nil
}

// attemptPhoto: GET /api/v1/attempts/{id}/photo. Solo su autor y el personal; a cualquier otro, 404.
func (s *Server) attemptPhoto(w http.ResponseWriter, r *http.Request, p *Principal) {
	a, err := s.DB.IntentoEjercicio(r.Context(), r.PathValue("id"))
	if errors.Is(err, store.ErrNotFound) || (err == nil && (a.PhotoPath == "" || !s.intentoAlcance(p, a))) {
		notFound(w, "la captura")
		return
	}
	if err != nil {
		internal(w, err)
		return
	}
	if s.DataDir == "" {
		notFound(w, "la captura")
		return
	}
	raiz, err := filepath.Abs(s.DataDir)
	if err != nil {
		internal(w, err)
		return
	}
	ruta := filepath.Join(raiz, filepath.Clean(a.PhotoPath))
	if rel, err := filepath.Rel(filepath.Join(raiz, "exercises"), ruta); err != nil || strings.HasPrefix(rel, "..") {
		notFound(w, "la captura")
		return
	}
	f, err := os.Open(ruta)
	if err != nil {
		notFound(w, "la captura")
		return
	}
	defer f.Close()
	w.Header().Set("Content-Type", "image/jpeg")
	w.Header().Set("Cache-Control", "private, no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Content-Disposition", "inline; filename=\"captura.jpg\"")
	http.ServeContent(w, r, "captura.jpg", a.CreatedAt, f)
}

// reviewAttempt: POST /api/v1/attempts/{id}/review {score, feedback_md} (personal). Ajusta el puntaje o
// califica una captura pendiente; el intento queda «calificado».
func (s *Server) reviewAttempt(w http.ResponseWriter, r *http.Request, p *Principal) {
	var in struct {
		Score      *float64 `json:"score"`
		FeedbackMD string   `json:"feedback_md"`
	}
	if !readJSON(w, r, &in) {
		return
	}
	a, err := s.DB.IntentoEjercicio(r.Context(), r.PathValue("id"))
	if errors.Is(err, store.ErrNotFound) {
		notFound(w, "el intento")
		return
	}
	if err != nil {
		internal(w, err)
		return
	}
	if !s.intentoAlcance(p, a) {
		notFound(w, "el intento")
		return
	}
	if in.Score == nil || *in.Score < 0 || *in.Score > a.MaxScore {
		badRequest(w, fmt.Sprintf("score debe estar entre 0 y %v", a.MaxScore))
		return
	}
	if len([]rune(in.FeedbackMD)) > 4000 {
		badRequest(w, "el comentario es demasiado largo (máximo 4000 caracteres)")
		return
	}
	if err := s.DB.RevisarIntentoEjercicio(r.Context(), a.ID, redondear2(*in.Score), strings.TrimSpace(in.FeedbackMD), p.ID); err != nil {
		internal(w, err)
		return
	}
	a, err = s.DB.IntentoEjercicio(r.Context(), a.ID)
	if err != nil {
		internal(w, err)
		return
	}
	writeJSON(w, 200, intentoVista(a, true))
}

// notasEjercicios son los ejercicios de un curso con intentos del alumno, en el formato de /api/v1/grades
// (con kind:"ejercicio"). El estado es «graded» o «pendiente_revision».
func (s *Server) notasEjercicios(p *Principal, c *content.Course, mejores map[string]*store.MejorEjercicio) []map[string]any {
	cat := s.Content.Get()
	var out []map[string]any
	for _, e := range cat.Exercises(c.ID) {
		m := mejores[e.ID]
		if m == nil || s.ejercicioVisible(p, e.ID) == nil {
			continue
		}
		estado := "graded"
		if m.Status == calificador.EstadoPendiente {
			estado = "pendiente_revision"
		}
		out = append(out, map[string]any{
			"assignment_id": e.ID, "exercise_id": e.ID, "kind": "ejercicio", "title": e.Title, "course_id": c.ID,
			"status": estado, "score": m.Mejor, "max_score": m.MaxScore, "graded_at": fecha(m.Calificado),
			"feedback_md": m.Feedback, "submission_id": m.AttemptID, "rubrica": []criterioCalificado{},
		})
	}
	return out
}

// motorEjercicios devuelve el calificador del servidor (se crea con Workers AI y tesseract la primera vez).
func (s *Server) motorEjercicios() *calificador.Motor {
	s.ejInit.Do(func() {
		if s.Calificador != nil {
			return
		}
		m := &calificador.Motor{Embedder: &calificador.ConCache{E: embeddingsWorkers{}}}
		tmp := filepath.Join(os.TempDir(), "lms-ocr")
		if s.DataDir != "" {
			tmp = filepath.Join(s.DataDir, "exercises", ".ocr") // el contenedor corre sin root y /tmp puede no ser escribible
		}
		barrerTemporalesOCR(tmp)
		if t := calificador.NuevoTesseract(tmp); t != nil {
			m.OCR = t
		} else {
			slog.Warn("tesseract no está instalado: las capturas de los ejercicios quedarán pendientes de revisión")
		}
		s.Calificador = m
	})
	return s.Calificador
}

// embeddingsWorkers es el Embedder de producción: bge-m3 en Workers AI. Sin credenciales o si falla,
// devuelve error y el calificador usa su respaldo léxico en CPU.
type embeddingsWorkers struct{}

func (embeddingsWorkers) Modelo() string { return modeloEmbeddings }

func (embeddingsWorkers) Embed(ctx context.Context, textos []string) ([][]float64, error) {
	var out [][]float64
	for ini := 0; ini < len(textos); ini += maxTextosLote {
		fin := min(ini+maxTextosLote, len(textos))
		lote := make([]string, 0, fin-ini)
		for _, t := range textos[ini:fin] {
			t = strings.TrimSpace(t)
			if r := []rune(t); len(r) > maxLargoTexto {
				t = string(r[:maxLargoTexto])
			}
			if t == "" {
				t = "(vacío)"
			}
			lote = append(lote, t)
		}
		res, err := cfJSON(ctx, modeloEmbeddings, map[string]any{"text": lote})
		if err != nil {
			return nil, err
		}
		var parte struct {
			Data [][]float64 `json:"data"`
		}
		if json.Unmarshal(res, &parte) != nil || len(parte.Data) != len(lote) {
			return nil, errors.New("respuesta inesperada de Workers AI")
		}
		out = append(out, parte.Data...)
	}
	return out, nil
}

// barrerTemporalesOCR borra los PNG que el OCR dejó en su carpeta si el proceso murió a media lectura (son
// capturas de alumnos): al arrancar se quita todo lo de más de 5 minutos.
func barrerTemporalesOCR(dir string) {
	ents, err := os.ReadDir(dir)
	if err != nil {
		return
	}
	for _, e := range ents {
		if e.IsDir() || !strings.HasPrefix(e.Name(), "ocr-") {
			continue
		}
		if info, err := e.Info(); err == nil && time.Since(info.ModTime()) > 5*time.Minute {
			_ = os.Remove(filepath.Join(dir, e.Name()))
		}
	}
}
