package httpapi

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/davrv93/jmd/lms/api/internal/store"
)

// «Trabajos de la clase» del Claude Web: el alumno guarda el prototipo HTML que le pidió a Claude y puede
// compartirlo con su clase. El autor sale SIEMPRE de la sesión (el cuerpo no acepta campos de autor) y las
// cohortes se copian de las suyas. El HTML vuelve dentro de un JSON, nunca como página del LMS: el front lo
// pinta en un iframe con sandbox="allow-scripts" (sin allow-same-origin), así no ve la sesión del alumno.
//
//	POST   /api/v1/claude-web/trabajos        {titulo, fase, prompt, html, modelo, compartido?} → 201
//	GET    /api/v1/claude-web/trabajos        los míos y los compartidos con mi clase (personal: todos; ?cohorte=)
//	GET    /api/v1/claude-web/trabajos/{id}   uno con su HTML (misma regla de visibilidad)
//	PATCH  /api/v1/claude-web/trabajos/{id}   {compartido: bool} (autor o personal)
//	DELETE /api/v1/claude-web/trabajos/{id}   (autor o personal)
//
// Visible = es mío, o soy del personal, o está compartido y comparto cohorte con él. Lo que no veo es 404 (no
// confirma que exista); lo que veo pero no es mío, al tocarlo, es 403.

const (
	cwtMaxHTML     = 200 << 10 // bytes del HTML de un trabajo
	cwtMaxCuerpo   = 2*cwtMaxHTML + 32<<10
	cwtMaxPrompt   = 4000 // caracteres
	cwtMaxTitulo   = 120
	cwtMaxModelo   = 60
	cwtMaxPorAutor = 50
)

var cwtFases = map[string]bool{"reto": true, "idear": true, "elegir": true, "prototipo": true, "probar": true, "libre": true}

type cwtEntrada struct {
	Titulo     string `json:"titulo"`
	Fase       string `json:"fase"`
	Prompt     string `json:"prompt"`
	HTML       string `json:"html"`
	Modelo     string `json:"modelo"`
	Compartido bool   `json:"compartido"`
}

func cwtVisible(p *Principal, t *store.TrabajoClaude) bool {
	if t.UserID == p.ID || p.Staff() {
		return true
	}
	if !t.Compartido {
		return false
	}
	for _, a := range t.Cohortes {
		for _, b := range p.Cohorts {
			if a != "" && a == b {
				return true
			}
		}
	}
	return false
}

// cwtVista: lo que ve quien pregunta. El alumno ve solo el primer nombre del autor; el personal, el nombre y
// las cohortes. Nunca el id ni el correo del autor.
func cwtVista(p *Principal, t *store.TrabajoClaude, conHTML bool) map[string]any {
	v := map[string]any{
		"id": t.ID, "titulo": t.Titulo, "fase": t.Fase, "modelo": t.Modelo, "bytes": t.Bytes,
		"compartido": t.Compartido, "mio": t.UserID == p.ID, "puede_editar": t.UserID == p.ID || p.Staff(),
		"creado_en": t.CreadoEn.Format(time.RFC3339), "autor": primerNombre(t.Nombre),
	}
	if p.Staff() {
		v["autor"] = strings.TrimSpace(t.Nombre)
		v["cohortes"] = t.Cohortes
	}
	if conHTML {
		v["html"] = t.HTML
		v["prompt"] = t.Prompt
	}
	return v
}

// cwtLinea: texto de una línea, sin caracteres de control y con los espacios juntados.
func cwtLinea(s string) string {
	s = strings.Map(func(r rune) rune {
		if unicode.IsControl(r) {
			return ' '
		}
		return r
	}, s)
	return strings.Join(strings.Fields(s), " ")
}

// claudeWebTrabajoCrear: POST /api/v1/claude-web/trabajos.
func (s *Server) claudeWebTrabajoCrear(w http.ResponseWriter, r *http.Request, p *Principal) {
	r.Body = http.MaxBytesReader(w, r.Body, cwtMaxCuerpo)
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	var in cwtEntrada
	if err := dec.Decode(&in); err != nil {
		var mb *http.MaxBytesError
		switch {
		case errors.As(err, &mb):
			writeErr(w, 413, "muy_grande", "El trabajo supera 200 KB.")
		case errors.Is(err, io.EOF):
			badRequest(w, "falta el cuerpo JSON")
		default:
			badRequest(w, "JSON inválido: "+err.Error())
		}
		return
	}
	titulo := cwtLinea(in.Titulo)
	if titulo == "" || utf8.RuneCountInString(titulo) > cwtMaxTitulo {
		writeErr(w, 422, "titulo", "Ponle un título de hasta 120 caracteres.")
		return
	}
	fase := strings.TrimSpace(in.Fase)
	if fase == "" {
		fase = "libre"
	}
	if !cwtFases[fase] {
		writeErr(w, 422, "fase", "La fase debe ser reto, idear, elegir, prototipo, probar o libre.")
		return
	}
	prompt := strings.TrimSpace(in.Prompt)
	if utf8.RuneCountInString(prompt) > cwtMaxPrompt {
		writeErr(w, 422, "prompt", "El prompt pasa de 4000 caracteres.")
		return
	}
	modelo := cwtLinea(in.Modelo)
	if utf8.RuneCountInString(modelo) > cwtMaxModelo {
		writeErr(w, 422, "modelo", "El nombre del modelo es demasiado largo.")
		return
	}
	if strings.TrimSpace(in.HTML) == "" {
		writeErr(w, 422, "html", "El trabajo no trae HTML.")
		return
	}
	if len(in.HTML) > cwtMaxHTML {
		writeErr(w, 413, "muy_grande", "El trabajo supera 200 KB.")
		return
	}
	if !utf8.ValidString(in.HTML) || !utf8.ValidString(prompt) {
		writeErr(w, 422, "utf8", "El texto no es UTF-8 válido.")
		return
	}
	n, err := s.DB.ContarTrabajosClaude(r.Context(), p.ID)
	if err != nil {
		internal(w, err)
		return
	}
	if n >= cwtMaxPorAutor {
		writeErr(w, 409, "tope_trabajos", "Ya tienes 50 trabajos guardados. Elimina alguno para guardar otro.")
		return
	}
	t := &store.TrabajoClaude{UserID: p.ID, Nombre: p.Name, Titulo: titulo, Fase: fase, Prompt: prompt, HTML: in.HTML,
		Modelo: modelo, Compartido: in.Compartido, Cohortes: p.Cohorts}
	if err := s.DB.CrearTrabajoClaude(r.Context(), t); err != nil {
		internal(w, err)
		return
	}
	writeJSON(w, 201, cwtVista(p, t, false))
}

// claudeWebTrabajos: GET /api/v1/claude-web/trabajos[?cohorte=].
func (s *Server) claudeWebTrabajos(w http.ResponseWriter, r *http.Request, p *Principal) {
	f := store.FiltroTrabajosClaude{ViewerID: p.ID, Cohortes: p.Cohorts}
	if p.Staff() {
		f.Todos = true
		f.Cohorte = strings.TrimSpace(r.URL.Query().Get("cohorte"))
	}
	ls, err := s.DB.TrabajosClaude(r.Context(), f)
	if err != nil {
		internal(w, err)
		return
	}
	out := make([]map[string]any, 0, len(ls))
	for _, t := range ls {
		out = append(out, cwtVista(p, t, false))
	}
	writeJSON(w, 200, map[string]any{"trabajos": out, "personal": p.Staff(), "tope": cwtMaxPorAutor, "max_bytes": cwtMaxHTML})
}

// cwtCargar: el trabajo de la ruta si quien pregunta lo ve; si no, ya respondió 404.
func (s *Server) cwtCargar(w http.ResponseWriter, r *http.Request, p *Principal) *store.TrabajoClaude {
	id := r.PathValue("id")
	if id == "" || len(id) > 64 {
		notFound(w, "el trabajo")
		return nil
	}
	t, err := s.DB.TrabajoClaude(r.Context(), id)
	if errors.Is(err, store.ErrNotFound) || (err == nil && !cwtVisible(p, t)) {
		notFound(w, "el trabajo")
		return nil
	}
	if err != nil {
		internal(w, err)
		return nil
	}
	return t
}

// claudeWebTrabajo: GET /api/v1/claude-web/trabajos/{id}.
func (s *Server) claudeWebTrabajo(w http.ResponseWriter, r *http.Request, p *Principal) {
	if t := s.cwtCargar(w, r, p); t != nil {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		writeJSON(w, 200, cwtVista(p, t, true))
	}
}

// claudeWebTrabajoCompartir: PATCH /api/v1/claude-web/trabajos/{id} {"compartido": bool}.
func (s *Server) claudeWebTrabajoCompartir(w http.ResponseWriter, r *http.Request, p *Principal) {
	t := s.cwtCargar(w, r, p)
	if t == nil {
		return
	}
	if t.UserID != p.ID && !p.Staff() {
		writeErr(w, 403, "forbidden", "Solo quien lo hizo puede cambiar si se comparte.")
		return
	}
	var in struct {
		Compartido *bool `json:"compartido"`
	}
	if !readJSON(w, r, &in) {
		return
	}
	if in.Compartido == nil {
		writeErr(w, 422, "compartido", "Falta «compartido» (true o false).")
		return
	}
	if err := s.DB.CompartirTrabajoClaude(r.Context(), t.ID, *in.Compartido); err != nil {
		internal(w, err)
		return
	}
	t.Compartido = *in.Compartido
	writeJSON(w, 200, cwtVista(p, t, false))
}

// claudeWebTrabajoBorrar: DELETE /api/v1/claude-web/trabajos/{id}.
func (s *Server) claudeWebTrabajoBorrar(w http.ResponseWriter, r *http.Request, p *Principal) {
	t := s.cwtCargar(w, r, p)
	if t == nil {
		return
	}
	if t.UserID != p.ID && !p.Staff() {
		writeErr(w, 403, "forbidden", "Solo quien lo hizo puede eliminarlo.")
		return
	}
	if err := s.DB.BorrarTrabajoClaude(r.Context(), t.ID); err != nil && !errors.Is(err, store.ErrNotFound) {
		internal(w, err)
		return
	}
	writeJSON(w, 200, map[string]any{"ok": true})
}
