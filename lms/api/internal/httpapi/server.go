// Package httpapi expone el API REST del LMS (/api/v1, contrato v1), el login y el front.
package httpapi

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io/fs"
	"log/slog"
	"net"
	"net/http"
	"path"
	"strings"
	"sync"
	"time"

	"github.com/davrv93/jmd/lms/api/internal/auth"
	"github.com/davrv93/jmd/lms/api/internal/calificador"
	"github.com/davrv93/jmd/lms/api/internal/content"
	"github.com/davrv93/jmd/lms/api/internal/runner"
	"github.com/davrv93/jmd/lms/api/internal/store"
	"github.com/davrv93/jmd/lms/api/internal/tutor"
	"github.com/davrv93/jmd/lms/api/internal/webdist"
)

// Server junta el contenido, la base de datos, la autenticación y el front.
type Server struct {
	Content       *content.Store
	DB            *store.DB
	OIDC          *auth.OIDC // nil si no hay Keycloak configurado
	InviteCode    string     // vacío = sin registro propio
	DefaultCohort string
	// Ventana de cohorte: hasta CohortUntil, quien se registra o entra por primera vez recibe CohortWindow
	// en vez de DefaultCohort (p. ej. «los que ingresen hasta las 5 pm van al Grupo 3»).
	CohortWindow string
	CohortUntil  time.Time // cohorte de quien se registra con el código
	// Inscripcion son los grupos con inscripción abierta por enlace (/inscripcion/<grupo>): la URL es
	// la invitación, sin código. Vacío = ninguno.
	Inscripcion []string
	// CuposGratis: vacantes gratuitas por grupo (LMS_INSCRIPCION_CUPOS=grupo-8:7). Agotadas, quien se inscribe
	// queda en «<grupo>-pago» (sin acceso al curso) y se le pide coordinar el pago por WhatsApp (WhatsAppPago).
	CuposGratis  map[string]int
	WhatsAppPago string
	// InternoClave autoriza POST /api/v1/interno/inscripcion (servicio inscripcion-web). Vacía = la ruta no existe.
	InternoClave string
	PublicURL    string // https://lms.<dominio> (para las URLs de las preguntas)
	SessionTTL   time.Duration
	Web          fs.FS          // build del front; nil = solo API
	Runner       *runner.Runner // ejecuta código de los alumnos; nil/deshabilitado = sin /run
	TermImage    string         // imagen de la shell interactiva del estudio (vacío = por defecto)
	LLM          LLMConfig      // valores iniciales (entorno) del gateway de IA; manda lo guardado en la base
	DataDir      string         // carpeta de datos (clave de firma de insignias badge-key.json); vacío = clave efímera
	JmrvURL      string         // base del Image Studio (http://jmrv:8790); vacío = sin JMRV (503)
	// IA: relé de la «clave de la clase» para DeepSeek Harness (ver ia_rele.go); nil = sin clave de la clase.
	IA *IAConfig
	// Calificador de los ejercicios (embeddings y OCR). nil = el de producción: Workers AI y tesseract.
	Calificador *calificador.Motor
	// Tutor IA por curso (ver tutor.go); nil = sin tutor. TutorRedactar permite la redacción con DeepSeek.
	Tutor         *tutor.Servicio
	TutorRedactar bool
	// Voz del tutor: servicio stt (faster-whisper, perfil «stt» del compose). STTURL vacío = Mime no escucha.
	STTURL   string
	STTToken string

	login         *limiter
	llm           *llmCache
	cert          *certCache
	badge         *badgeKeyCache
	runLimit      *limiter
	dshLimite     *limiter // POST /api/v1/dsh/abrir por alumno
	golLimite     *limiter // POST /api/v1/sorteo-gol/girar por IP
	opinionLimite *limiter // PUT /api/v1/lessons/{id}/opinion por alumno
	likeLimite    *limiter // «me gusta» del muro del LIVE y de las opiniones, por persona
	tutorLimite   *limiter // preguntas al tutor IA, por persona
	golMu         sync.Mutex
	ejMu          sync.Mutex // cierra el tope de intentos de un ejercicio entre dos envíos a la vez
	ejInit        sync.Once
	termSlots     *slots
	Aula          AulaMotor // nil = sin aula configurada (503)
	repaso        *repasoArena
	live          *liveHub
	presencia     *presencia
	presMu        sync.Mutex
	parejas       map[string][][]alumnoLive // lección → grupos del último emparejado (en memoria)
	presStop      map[string]func()         // lección → detener la difusión de presencia
}

// LLMConfig apunta a un endpoint OpenAI-compatible (el gateway de la clase) para generar landings.
// Son los valores de arranque (LMS_LLM_*); lo que el instructor guarda desde el panel los sustituye.
type LLMConfig struct {
	URL   string // endpoint COMPLETO de chat, p. ej. https://gateway/v1/chat/completions
	Key   string
	Model string // p. ej. auto
}

// Principal es quien hace la petición, venga por cookie, token local o JWT del realm.
type Principal struct {
	ID        string   `json:"id"`
	Email     string   `json:"email"`
	Name      string   `json:"name"`
	Roles     []string `json:"roles"`
	Cohorts   []string `json:"cohorts"`
	Provider  string   `json:"provider"`
	tokenHash string
	viaCookie bool
}

// Is dice si tiene el rol.
func (p *Principal) Is(role string) bool {
	for _, r := range p.Roles {
		if r == role {
			return true
		}
	}
	return false
}

// Staff es instructor o admin.
func (p *Principal) Staff() bool { return p.Is("instructor") || p.Is("admin") }

const cookieName = "lms_session"

// Handler monta todas las rutas.
func (s *Server) Handler() http.Handler {
	if s.SessionTTL == 0 {
		s.SessionTTL = 30 * 24 * time.Hour
	}
	if s.login == nil {
		s.login = newLimiter(10, time.Minute)
	}
	if s.runLimit == nil {
		s.runLimit = newLimiter(20, time.Minute)
	}
	if s.golLimite == nil {
		s.golLimite = newLimiter(20, time.Minute)
	}
	if s.dshLimite == nil {
		s.dshLimite = newLimiter(10, time.Minute)
	}
	if s.opinionLimite == nil {
		s.opinionLimite = newLimiter(10, time.Minute)
	}
	if s.likeLimite == nil {
		s.likeLimite = newLimiter(60, time.Minute)
	}
	if s.tutorLimite == nil {
		s.tutorLimite = newLimiter(12, time.Minute)
	}
	if s.termSlots == nil {
		s.termSlots = newSlots()
	}
	if s.live == nil {
		s.live = newLiveHub()
	}
	if s.presencia == nil {
		s.presencia = newPresencia()
	}
	if s.llm == nil {
		s.llm = &llmCache{}
	}
	if s.repaso == nil {
		s.repaso = nuevoRepaso()
	}
	mux := http.NewServeMux()
	s.cosmosRoutes(mux)

	mux.HandleFunc("GET /api/v1/health", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, 200, map[string]any{"ok": true, "content": s.Content.Get().Fingerprint()[:12], "web": webdist.Origen(s.Web)})
	})
	mux.HandleFunc("GET /api/v1/auth/config", s.authConfig)
	mux.HandleFunc("POST /api/v1/auth/login", s.loginLocal)
	mux.HandleFunc("POST /api/v1/auth/register", s.register)
	mux.HandleFunc("GET /api/v1/inscripcion/{grupo}", s.inscripcionInfo)
	mux.HandleFunc("POST /api/v1/inscripcion/{grupo}", s.inscribirse)
	mux.HandleFunc("POST /api/v1/interno/inscripcion", s.internoInscripcion)
	mux.Handle("POST /api/v1/inscripcion/{grupo}/unirme", s.authed(s.unirseAGrupo))
	mux.HandleFunc("POST /api/v1/inscripcion/{grupo}/pago", s.inscribirsePagando)
	mux.Handle("POST /api/v1/inscripcion/{grupo}/pago/unirme", s.authed(s.unirsePagando))
	// Patrocinadores: eligen hasta 5 cursos y crean su cuenta sin pago (ver patrocinio.go).
	mux.HandleFunc("GET /api/v1/patrocinio/{codigo}", s.patrocinioInfo)
	mux.HandleFunc("POST /api/v1/patrocinio/{codigo}", s.patrocinioInscribir)
	mux.Handle("POST /api/v1/patrocinio/{codigo}/unirme", s.authed(s.patrocinioUnirme))
	// Sorteo de cupos (ver sorteo.go): página pública + sorteo del staff.
	// Pase libre: catálogo completo y grupos gratis para quien tiene la cohorte «pase-libre».
	mux.Handle("GET /api/v1/pase", s.authed(s.paseCatalogo))
	mux.Handle("POST /api/v1/pase/unirme", s.authed(s.paseUnirme))
	mux.HandleFunc("GET /api/v1/sorteo/{id}", s.sorteoInfo)
	mux.HandleFunc("POST /api/v1/sorteo/{id}/participar", s.sorteoParticipar)
	mux.HandleFunc("GET /api/v1/sorteo/{id}/ticket/{valor}", s.sorteoTicket)
	mux.Handle("POST /api/v1/sorteo/{id}/sortear", s.authed(s.staff(s.sorteoSortear)))
	mux.Handle("POST /api/v1/auth/logout", s.authed(s.logout))
	mux.HandleFunc("GET /auth/oidc/start", s.oidcStart)
	mux.HandleFunc("GET /auth/oidc/callback", s.oidcCallback)

	// Contrato 2.2
	mux.Handle("GET /api/v1/me", s.authed(s.me))
	mux.Handle("GET /api/v1/courses", s.authed(s.courses))
	mux.Handle("GET /api/v1/courses/{id}", s.authed(s.course))
	mux.Handle("GET /api/v1/lessons/{id}", s.authed(s.lesson))
	mux.Handle("GET /api/v1/materials/{id}/download", s.authed(s.materialDownload))
	mux.Handle("GET /api/v1/assignments", s.authed(s.assignments))
	mux.Handle("GET /api/v1/assignments/{id}", s.authed(s.assignment))
	mux.Handle("POST /api/v1/assignments/{id}/submissions", s.authed(s.createSubmission))
	mux.Handle("GET /api/v1/submissions/{id}", s.authed(s.submission))
	mux.Handle("GET /api/v1/grades", s.authed(s.grades))
	mux.Handle("POST /api/v1/lessons/{id}/questions", s.authed(s.createQuestion))
	mux.Handle("GET /api/v1/tutor/{curso}", s.authed(s.tutorInfo))
	mux.Handle("POST /api/v1/tutor/{curso}/preguntar", s.authed(s.tutorPreguntar))
	mux.Handle("POST /api/v1/tutor/{curso}/captura", s.authedForm(s.tutorCaptura))
	mux.Handle("POST /api/v1/tutor/{curso}/voz", s.authedAudio(s.tutorVoz))
	mux.Handle("GET /api/v1/tutor/{curso}/chat", s.authed(s.tutorHistorial))
	mux.Handle("POST /api/v1/tutor/{curso}/chat", s.authed(s.tutorChat))
	mux.Handle("DELETE /api/v1/tutor/{curso}/chat", s.authed(s.tutorOlvidar))
	mux.Handle("POST /api/v1/tutor/{curso}/opinion", s.authed(s.tutorOpinion))
	mux.Handle("GET /api/v1/tutor-contexto", s.authed(s.tutorContexto))
	mux.Handle("GET /api/v1/tutor-opiniones", s.authed(s.tutorOpiniones))

	// Añadidos (ver docs/CONTRATO_CAMBIOS.md): progreso del ciclo, hilos, enlaces, calificación, ejemplos.
	mux.Handle("GET /api/v1/lessons/{id}/progress", s.authed(s.progress))
	mux.Handle("PUT /api/v1/lessons/{id}/progress/{step}", s.authed(s.setProgress))
	mux.Handle("GET /api/v1/lessons/{id}/questions", s.authed(s.questions))
	mux.Handle("POST /api/v1/questions/{id}/answers", s.authed(s.createAnswer))
	mux.Handle("POST /api/v1/questions/{id}/resolve", s.authed(s.resolveQuestion))
	mux.Handle("GET /api/v1/links", s.authed(s.links))
	mux.Handle("GET /files/{course}/{path...}", s.authed(s.courseFile))
	mux.Handle("GET /api/v1/assignments/{id}/submissions", s.authed(s.listSubmissions))
	mux.Handle("POST /api/v1/submissions/{id}/grade", s.authed(s.staff(s.gradeSubmission)))
	mux.Handle("GET /api/v1/courses/{id}/progress", s.authed(s.staff(s.courseProgress)))
	mux.Handle("GET /api/v1/instructor/agenda", s.authed(s.staff(s.instructorAgenda)))
	mux.Handle("GET /api/v1/instructor/simulador", s.authed(s.staff(s.simulador)))
	mux.Handle("GET /api/v1/instructor/simulador/horario", s.authed(s.staff(s.simuladorHorario)))
	mux.Handle("GET /api/v1/horario", s.authed(s.miHorario))
	mux.Handle("GET /api/v1/courses/{id}/examples", s.authed(s.courseExamples))
	mux.Handle("GET /api/v1/courses/{id}/portada", s.authed(s.coursePortada))
	mux.Handle("GET /api/v1/courses/{id}/cover", s.authed(s.courseCover))
	mux.Handle("GET /api/v1/lessons/{id}/miniatura", s.authed(s.lessonMiniatura))
	mux.Handle("GET /api/v1/catalogo", s.authed(s.catalogo))
	// Opiniones de las clases (ver opiniones.go).
	mux.Handle("GET /api/v1/courses/{id}/opiniones", s.authed(s.opinionesCurso))
	mux.Handle("GET /api/v1/lessons/{id}/opinion", s.authed(s.miOpinion))
	mux.Handle("PUT /api/v1/lessons/{id}/opinion", s.authed(s.guardarOpinion))
	mux.Handle("POST /api/v1/opiniones/{id}/like", s.authed(s.opinionLike))
	mux.Handle("PUT /api/v1/opiniones/{id}/oculta", s.authed(s.staff(s.opinionOcultar)))
	// Laboratorio de ideas: la idea de cada alumno por curso, en la base (ver laboratorio.go).
	mux.Handle("GET /api/v1/laboratorio/{curso}", s.authed(s.laboratorioGet))
	mux.Handle("PUT /api/v1/laboratorio/{curso}", s.authed(s.laboratorioPut))
	mux.Handle("GET /api/v1/laboratorio/{curso}/grupo", s.authed(s.staff(s.laboratorioGrupo)))
	mux.Handle("GET /api/v1/examples/{id}", s.authed(s.example))
	// Ejercicios autocalificados (ver ejercicios.go y lms/api/EJERCICIOS.md).
	mux.Handle("GET /api/v1/courses/{slug}/exercises", s.authed(s.courseExercises))
	mux.Handle("GET /api/v1/exercises/{id}", s.authed(s.exercise))
	mux.Handle("POST /api/v1/exercises/{id}/attempts", s.authedForm(s.createAttempt))
	mux.Handle("GET /api/v1/exercises/{id}/attempts", s.authed(s.exerciseAttempts))
	mux.Handle("GET /api/v1/attempts/{id}/photo", s.authed(s.attemptPhoto))
	mux.Handle("POST /api/v1/attempts/{id}/review", s.authed(s.staff(s.reviewAttempt)))
	mux.Handle("POST /api/v1/run", s.authed(s.run))
	mux.Handle("GET /api/v1/term", s.authed(s.term))
	// JMRV embebido: el Image Studio detrás de la sesión del LMS (ver jmrv.go).
	mux.Handle("/jmrv/", s.authed(s.jmrvProxy))
	// DeepSeek Harness del aula (puerto 3080): todos los métodos y WebSocket; autentica dentro (ver dsh.go).
	mux.HandleFunc("/dsh/{sub}/{ruta...}", s.dshProxy)
	// Botón «Abrir DeepSeek Harness» del LIVE (dsh_boton.go) y relé de la clave de la clase (ia_rele.go).
	mux.Handle("GET /api/v1/dsh", s.authed(s.dshEstado))
	mux.Handle("POST /api/v1/dsh/clave", s.authed(s.dshGuardarClave))
	mux.Handle("POST /api/v1/dsh/olvidar", s.authed(s.dshOlvidarClave))
	mux.Handle("POST /api/v1/dsh/abrir", s.authed(s.dshAbrir))
	mux.Handle("POST /api/v1/dsh/ver/{sub}", s.authed(s.staff(s.dshVer)))
	mux.Handle("GET /api/v1/claves", s.authed(s.clavesListar))
	mux.Handle("PUT /api/v1/claves", s.authed(s.clavesGuardar))
	mux.Handle("DELETE /api/v1/claves/{nombre}", s.authed(s.clavesQuitar))
	mux.Handle("GET /api/v1/live/{lesson}/accesos", s.authed(s.staff(s.liveAccesos)))
	mux.HandleFunc("GET /api/v1/sorteo-gol/estado", s.golEstado) // sin sesión: el sorteo se juega con nombre y correo
	mux.HandleFunc("POST /api/v1/sorteo-gol/girar", s.golGirar)
	mux.Handle("GET /api/v1/admin/sorteo-gol", s.authed(s.admin(s.golGiros)))
	mux.Handle("GET /api/v1/admin/visitas", s.authed(s.admin(s.adminVisitas)))
	mux.HandleFunc("GET /sorteo-goldenquerys", s.escenaPublica) // sin sesión: solo esta escena (ver escenasPublicas)
	mux.HandleFunc("GET /sorteo-goldenquerys/", s.escenaPublica)
	mux.HandleFunc("GET /api/v1/fuga/pistas", s.fugaPistas) // sin sesión: solo las pistas que ya llegaron a su hora
	mux.HandleFunc("GET /fuga-goldenquerys", s.escenaPublica)
	mux.HandleFunc("GET /fuga-goldenquerys/", s.escenaPublica)
	mux.HandleFunc("GET /fuga-goldenquerys/video.mp4", s.fugaVideo)
	mux.HandleFunc("GET /fuga-yape", s.escenaPublica)
	mux.HandleFunc("GET /fuga-yape/", s.escenaPublica)
	mux.HandleFunc("GET /fuga-yape/video.mp4", s.fugaVideo)
	mux.HandleFunc("GET /api/v1/auth/enlace", s.authEnlace)     // sin sesión: el enlace firmado es la credencial
	mux.HandleFunc("/api/v1/ia/anthropic/{resto...}", s.iaRele) // sin sesión: token del aula (x-api-key)
	mux.Handle("GET /api/v1/ia/uso", s.authed(s.staff(s.iaUsoHoy)))
	mux.Handle("POST /api/v1/aula/iniciar", s.authed(s.aulaIniciar))
	mux.Handle("GET /api/v1/aula", s.authed(s.aulaEstado))
	mux.Handle("POST /api/v1/aula/asistente", s.authed(s.aulaAsistente))
	mux.Handle("POST /api/v1/claude-web/chat", s.authed(s.claudeWebChat))
	mux.Handle("POST /api/v1/claude-web/trabajos", s.authed(s.claudeWebTrabajoCrear))
	mux.Handle("GET /api/v1/claude-web/trabajos", s.authed(s.claudeWebTrabajos))
	mux.Handle("GET /api/v1/claude-web/trabajos/{id}", s.authed(s.claudeWebTrabajo))
	mux.Handle("PATCH /api/v1/claude-web/trabajos/{id}", s.authed(s.claudeWebTrabajoCompartir))
	mux.Handle("DELETE /api/v1/claude-web/trabajos/{id}", s.authed(s.claudeWebTrabajoBorrar))
	mux.Handle("POST /api/v1/aula/apagar", s.authed(s.aulaApagar))
	mux.Handle("POST /api/v1/aula/proyecto", s.authed(s.aulaProyecto)) // Forja guarda el juego del alumno en /trabajo (lo abre el Visor)
	mux.Handle("GET /vista/{sub}/{ruta...}", s.authed(s.vistaServir))
	mux.Handle("GET /api/v1/vista/version", s.authed(s.vistaVersion))
	mux.Handle("GET /api/v1/vista/proyectos", s.authed(s.vistaProyectos))
	mux.Handle("GET /api/v1/vista/{sub}/proyectos", s.authed(s.vistaProyectos))
	mux.Handle("GET /api/v1/vista/{sub}/version", s.authed(s.vistaVersion))
	for _, m := range metodosVista {
		mux.Handle(m+" /vista/{sub}/api/{resto...}", s.authed(s.vistaAPI))
		if m != http.MethodGet { // GET ya lo atiende vistaServir, que también reenvía «…/api/…»
			mux.Handle(m+" /vista/{sub}/{ruta...}", s.authed(s.vistaAnidada))
		}
	}
	// Modo LIVE (ver live_handlers.go y docs/PLAN_MODO_LIVE_SESION2.md).
	mux.Handle("GET /api/v1/live", s.authed(s.liveActivas))
	mux.Handle("GET /api/v1/live/{lesson}", s.authed(s.liveGet))
	mux.Handle("GET /api/v1/live/{lesson}/stream", s.authed(s.liveStream))
	mux.Handle("GET /api/v1/live/{lesson}/escenas", s.authed(s.liveEscenasLista))
	mux.Handle("GET /api/v1/live/{lesson}/escenas/{id}/html", s.authed(s.liveEscenaHTML))
	mux.Handle("GET /api/v1/live/{lesson}/escenas/{id}/{archivo}", s.authed(s.liveEscenaArchivo))
	mux.Handle("GET /api/v1/live/{lesson}/comun/{archivo}", s.authed(s.liveComunArchivo))
	mux.Handle("POST /api/v1/live/{lesson}/iniciar", s.authed(s.staff(s.liveIniciar)))
	mux.Handle("POST /api/v1/live/{lesson}/cerrar", s.authed(s.staff(s.liveCerrar)))
	mux.Handle("POST /api/v1/live/{lesson}/latido", s.authed(s.liveLatido))
	mux.Handle("POST /api/v1/live/{lesson}/evento", s.authed(s.liveEvento))
	mux.Handle("POST /api/v1/live/{lesson}/imagen", s.authed(s.liveImagen))
	mux.Handle("POST /api/v1/live/{lesson}/sprite", s.authed(s.liveSprite))
	mux.Handle("GET /api/v1/live/{lesson}/carrera", s.authed(s.liveCarreraEstado))
	mux.Handle("POST /api/v1/live/{lesson}/carrera/unir", s.authed(s.liveCarreraUnir))
	mux.Handle("POST /api/v1/live/{lesson}/carrera/paso", s.authed(s.liveCarreraPaso))
	mux.Handle("POST /api/v1/live/{lesson}/carrera/fin", s.authed(s.liveCarreraFin))
	mux.Handle("POST /api/v1/live/{lesson}/carrera/iniciar", s.authed(s.staff(s.liveCarreraIniciar)))
	mux.Handle("POST /api/v1/live/{lesson}/carrera/reiniciar", s.authed(s.staff(s.liveCarreraReiniciar)))
	// Karts del arpa (live_karts.go): hasta 20 pilotos, un POST por tick con el estado propio.
	mux.Handle("GET /api/v1/live/{lesson}/karts", s.authed(s.liveKartsEstado))
	mux.Handle("POST /api/v1/live/{lesson}/karts/unir", s.authed(s.liveKartsUnir))
	mux.Handle("POST /api/v1/live/{lesson}/karts/salir", s.authed(s.liveKartsSalir))
	mux.Handle("POST /api/v1/live/{lesson}/karts/tick", s.authed(s.liveKartsTick))
	mux.Handle("POST /api/v1/live/{lesson}/karts/iniciar", s.authed(s.staff(s.liveKartsIniciar)))
	mux.Handle("POST /api/v1/live/{lesson}/karts/reiniciar", s.authed(s.staff(s.liveKartsReiniciar)))
	// Arena del monito (Laboratorio de caos): equipos Tumba Server y Server, por turnos (ver live_arena.go).
	mux.Handle("GET /api/v1/live/{lesson}/arena", s.authed(s.liveArenaEstado))
	mux.Handle("POST /api/v1/live/{lesson}/arena", s.authed(s.liveArenaPost))
	mux.Handle("POST /api/v1/live/{lesson}/video", s.authed(s.liveVideoCrear))
	mux.Handle("POST /api/v1/live/{lesson}/video/ideas", s.authed(s.liveVideoIdeas))
	mux.Handle("GET /api/v1/live/{lesson}/video/{id}", s.authed(s.liveVideoEstado))
	mux.Handle("GET /api/v1/live/{lesson}/video/{id}/mp4", s.authed(s.liveVideoMP4))
	mux.Handle("POST /api/v1/live/{lesson}/analizar", s.authed(s.liveAnalizar))
	mux.Handle("POST /api/v1/live/{lesson}/entender", s.authed(s.liveEntender))   // GoldenQuerys: reglas primero, después IA con topes (ver live_entender.go)
	mux.Handle("POST /api/v1/live/{lesson}/escenario", s.authed(s.liveEscenario)) // Hoja JMD: escenario nuevo con la clave de la clase
	mux.Handle("POST /api/v1/live/{lesson}/musica", s.authed(s.liveMusicaCrear))
	mux.Handle("GET /api/v1/live/{lesson}/musica/{id}", s.authed(s.liveMusicaEstado))
	mux.Handle("GET /api/v1/live/{lesson}/musica/{id}/mp3", s.authed(s.liveMusicaMP3))
	// Veo con presupuesto: tope por alumno, ampliación a pedido y tope de clase (ver live_veo.go).
	mux.Handle("GET /api/v1/live/{lesson}/veo", s.authed(s.liveVeoCuenta))
	mux.Handle("POST /api/v1/live/{lesson}/veo", s.authed(s.liveVeoCrear))
	mux.Handle("POST /api/v1/live/{lesson}/veo/ampliar", s.authed(s.liveVeoSolicitar))
	mux.Handle("GET /api/v1/live/{lesson}/veo/solicitudes", s.authed(s.staff(s.liveVeoSolicitudes)))
	mux.Handle("POST /api/v1/live/{lesson}/veo/ampliar/{alumno}", s.authed(s.staff(s.liveVeoAmpliar)))
	mux.Handle("GET /api/v1/live/{lesson}/veo/{id}", s.authed(s.liveVeoEstado))
	mux.Handle("GET /api/v1/live/{lesson}/veo/{id}/mp4", s.authed(s.liveVeoMP4))
	// Sesión 3 del G5: prompt del alumno → reglas + Gemini → su agente en el aula (ver live_prompt.go y live_agente.go).
	mux.Handle("GET /api/v1/live/{lesson}/mi-robo", s.authed(s.liveMiRobo))
	mux.Handle("POST /api/v1/live/{lesson}/mi-robo", s.authed(s.liveMiRoboSubir))
	mux.Handle("POST /api/v1/live/{lesson}/prompt", s.authed(s.livePrompt))
	mux.Handle("POST /api/v1/live/{lesson}/agente", s.authed(s.liveAgentePost))
	mux.Handle("GET /api/v1/live/{lesson}/agente", s.authed(s.liveAgenteGet))
	mux.Handle("POST /api/v1/live/{lesson}/voz", s.authed(s.liveVoz))
	mux.Handle("POST /api/v1/live/{lesson}/transcribir", s.authed(s.liveTranscribir))
	mux.Handle("POST /api/v1/live/{lesson}/whatsapp", s.authed(s.liveWhatsApp))
	mux.Handle("PUT /api/v1/live/{lesson}/whatsapp/permitidos", s.authed(s.livePermitidosPut))
	mux.Handle("POST /api/v1/live/{lesson}/embeddings", s.authed(s.liveEmbeddings))
	mux.Handle("POST /api/v1/live/{lesson}/responder", s.authed(s.liveResponder))
	mux.HandleFunc("POST /api/v1/aula/wa/{nombre}/{firma}", s.waRele) // sin sesión: lo llama Evolution Go, la firma autentica
	mux.Handle("POST /api/v1/live/{lesson}/voto", s.authed(s.liveVoto))
	mux.Handle("GET /api/v1/live/{lesson}/votos", s.authed(s.liveVotos))
	mux.Handle("DELETE /api/v1/live/{lesson}/votos", s.authed(s.staff(s.liveVotosReiniciar)))
	mux.Handle("POST /api/v1/live/{lesson}/muro", s.authed(s.liveMuroPost))
	mux.Handle("GET /api/v1/live/{lesson}/muro", s.authed(s.liveMuroGet))
	mux.Handle("DELETE /api/v1/live/{lesson}/muro", s.authed(s.staff(s.liveMuroBorrar)))
	mux.Handle("POST /api/v1/live/{lesson}/muro/like", s.authed(s.liveMuroLike))
	mux.Handle("GET /api/v1/live/{lesson}/repaso", s.authed(s.liveRepasoGet))
	mux.Handle("POST /api/v1/live/{lesson}/repaso", s.authed(s.liveRepasoPost))
	mux.Handle("GET /api/v1/live/{lesson}/juego", s.authed(s.liveJuegoGet))
	mux.Handle("POST /api/v1/live/{lesson}/juego", s.authed(s.liveJuegoPost)) // reiniciar/terminar: solo staff (ver live_juego.go)
	// Arena JMD: sala genérica de tiempo real y el motor del cliente (ver live_patio.go y docs/ARENA_JMD.md).
	mux.Handle("GET /api/v1/live/{lesson}/patio", s.authed(s.livePatioGet))
	mux.Handle("GET /api/v1/live/{lesson}/patio/stream", s.authed(s.livePatioStream))
	mux.Handle("POST /api/v1/live/{lesson}/patio", s.authed(s.livePatioPost)) // iniciar/terminar/reiniciar: solo staff
	mux.Handle("GET /api/v1/live/{lesson}/arena/{archivo}", s.authed(s.liveArenaArchivo))
	mux.Handle("POST /api/v1/live/{lesson}/evidencia", s.authed(s.liveEvidencia))
	mux.Handle("POST /api/v1/live/{lesson}/logre", s.authed(s.liveLogre))
	mux.Handle("GET /api/v1/live/{lesson}/logre", s.authed(s.liveLogres))
	mux.Handle("POST /api/v1/live/{lesson}/mensaje", s.authed(s.staff(s.liveMensaje)))
	mux.Handle("POST /api/v1/live/{lesson}/emparejar", s.authed(s.staff(s.liveEmparejar)))
	mux.Handle("GET /api/v1/live/{lesson}/pareja", s.authed(s.liveParejaGet))
	mux.Handle("PUT /api/v1/live/{lesson}/escena", s.authed(s.staff(s.liveEscenaPut)))
	mux.Handle("PUT /api/v1/live/{lesson}/modo", s.authed(s.staff(s.liveModoPut)))
	mux.Handle("GET /api/v1/live/{lesson}/compuerta", s.authed(s.staff(s.liveCompuerta)))
	mux.Handle("POST /api/v1/live/{lesson}/pasar-igual", s.authed(s.staff(s.livePasarIgual)))
	// Skills por alumno (ver skills_handlers.go y skills_montaje.go).
	mux.Handle("GET /api/v1/mis-skills", s.authed(s.misSkills))
	mux.Handle("POST /api/v1/mis-skills", s.authed(s.crearSkill))
	mux.Handle("GET /api/v1/mis-skills/detectadas", s.authed(s.misSkillsDetectadas))
	mux.Handle("POST /api/v1/mis-skills/importar", s.authed(s.importarSkill))
	mux.Handle("GET /api/v1/mis-skills/{nombre}", s.authed(s.miSkill))
	mux.Handle("PUT /api/v1/mis-skills/{nombre}", s.authed(s.guardarSkill))
	mux.Handle("DELETE /api/v1/mis-skills/{nombre}", s.authed(s.borrarSkill))
	mux.Handle("POST /api/v1/mis-skills/{nombre}/copiar", s.authed(s.copiarSkill))
	mux.Handle("GET /api/v1/skills-curso", s.authed(s.skillsCurso))
	mux.Handle("POST /api/v1/generate", s.authed(s.generate))
	mux.Handle("GET /api/v1/llm/status", s.authed(s.llmStatus))
	mux.Handle("GET /api/v1/admin/llm", s.authed(s.admin(s.adminLLMGet)))
	mux.Handle("PUT /api/v1/admin/llm", s.authed(s.admin(s.adminLLMPut)))
	mux.Handle("POST /api/v1/admin/llm/test", s.authed(s.admin(s.adminLLMTest)))
	mux.Handle("GET /api/v1/admin/ia/deepseek", s.authed(s.admin(s.adminIADeepSeekGet)))
	mux.Handle("PUT /api/v1/admin/ia/deepseek", s.authed(s.admin(s.adminIADeepSeekPut)))
	mux.Handle("POST /api/v1/admin/ia/deepseek/probar", s.authed(s.admin(s.adminIADeepSeekProbar)))
	mux.Handle("DELETE /api/v1/admin/ia/deepseek", s.authed(s.admin(s.adminIADeepSeekBorrar)))
	mux.Handle("PUT /api/v1/admin/ia/proveedor", s.authed(s.admin(s.adminIAProveedorPut)))
	// Certificados verificables e insignias Open Badges 3.0 (ver certificados.go y badges.go).
	mux.Handle("GET /api/v1/admin/certificados/config", s.authed(s.admin(s.adminCertConfigGet)))
	mux.Handle("PUT /api/v1/admin/certificados/config", s.authed(s.admin(s.adminCertConfigPut)))
	mux.Handle("GET /api/v1/admin/certificados/muestra.pdf", s.authed(s.admin(s.muestraPDF)))
	mux.Handle("POST /api/v1/admin/certificados", s.authed(s.staff(s.emitirCertificado)))
	mux.Handle("POST /api/v1/admin/certificados/lote", s.authed(s.staff(s.emitirLote)))
	mux.Handle("GET /api/v1/admin/certificados", s.authed(s.staff(s.listarCertificados)))
	mux.Handle("GET /api/v1/admin/certificados/export.csv", s.authed(s.staff(s.exportCSV)))
	mux.Handle("GET /api/v1/admin/certificados/export-badgr.csv", s.authed(s.staff(s.exportBadgrCSV)))
	mux.Handle("GET /api/v1/admin/certificados/export-accredible.csv", s.authed(s.staff(s.exportAccredibleCSV)))
	mux.Handle("GET /api/v1/admin/pagos", s.authed(s.admin(s.adminPagosGet)))
	mux.Handle("PUT /api/v1/admin/pagos", s.authed(s.admin(s.adminPagosPut)))
	mux.Handle("DELETE /api/v1/admin/pagos/culqi", s.authed(s.admin(s.adminPagosBorrarLlaves)))
	mux.Handle("POST /api/v1/admin/certificados/{codigo}/anular", s.authed(s.admin(s.anularCertificado)))
	mux.Handle("GET /api/v1/certificados", s.authed(s.misCertificados))
	mux.Handle("GET /api/v1/mis-datos-certificado", s.authed(s.misDatosCertificado))
	mux.Handle("PUT /api/v1/mis-datos-certificado", s.authed(s.guardarDatosCertificado))
	mux.Handle("GET /api/v1/admin/certificados/datos.csv", s.authed(s.staff(s.exportDatosCertificado)))
	// Públicos: quien tiene el código puede verificar y descargar; nunca llevan datos privados.
	mux.HandleFunc("GET /api/v1/verificar/{codigo}", s.verificar)
	mux.HandleFunc("GET /api/v1/certificados/{codigo}/pdf", s.certificadoPDF)
	mux.HandleFunc("GET /api/v1/certificados/{codigo}/badge.json", s.badgeJSON)
	mux.HandleFunc("GET /api/v1/certificados/{codigo}/badge.jwt", s.badgeJWT)
	mux.HandleFunc("GET /api/v1/emisor.json", s.emisorJSON)
	mux.HandleFunc("GET /api/v1/insignias/{archivo}", s.insignia)
	mux.HandleFunc("GET /api/v1/insignias/{course}/{archivo}", s.insigniaClase)
	mux.HandleFunc("GET /.well-known/jwks.json", s.jwks)
	mux.Handle("GET /api/v1/admin/users", s.authed(s.admin(s.users)))
	mux.Handle("PUT /api/v1/admin/users/{id}", s.authed(s.admin(s.updateUser)))
	mux.Handle("POST /api/v1/admin/reload", s.authed(s.admin(s.reload)))

	mux.HandleFunc("/api/", func(w http.ResponseWriter, r *http.Request) {
		writeErr(w, 404, "not_found", "ruta no encontrada: "+r.Method+" "+r.URL.Path)
	})
	if s.Web != nil {
		mux.Handle("/", s.static())
	}
	return secureHeaders(mux)
}

func secureHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("X-Frame-Options", "DENY")
		h.Set("Referrer-Policy", "strict-origin-when-cross-origin")
		next.ServeHTTP(w, r)
	})
}

// --- autenticación -------------------------------------------------------------------------

type handler func(w http.ResponseWriter, r *http.Request, p *Principal)

// authed resuelve el principal o responde 401. Con cookie, las escrituras exigen JSON (CSRF).
func (s *Server) authed(h handler) http.Handler {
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
			if ct := r.Header.Get("Content-Type"); !strings.HasPrefix(ct, "application/json") {
				writeErr(w, 403, "forbidden", "las escrituras con cookie deben enviar Content-Type: application/json")
				return
			}
		}
		h(w, r, p)
	})
}

func (s *Server) staff(h handler) handler {
	return func(w http.ResponseWriter, r *http.Request, p *Principal) {
		if !p.Staff() {
			forbidden(w)
			return
		}
		h(w, r, p)
	}
}

func (s *Server) admin(h handler) handler {
	return func(w http.ResponseWriter, r *http.Request, p *Principal) {
		if !p.Is("admin") {
			forbidden(w)
			return
		}
		h(w, r, p)
	}
}

// principal busca el token en Authorization: Bearer y, si no, en la cookie.
func (s *Server) principal(r *http.Request) (*Principal, error) {
	ctx := r.Context()
	if h := r.Header.Get("Authorization"); strings.HasPrefix(h, "Bearer ") {
		tok := strings.TrimSpace(strings.TrimPrefix(h, "Bearer "))
		if strings.HasPrefix(tok, auth.TokenPrefix) {
			return s.fromSession(ctx, tok, false)
		}
		if s.OIDC != nil {
			claims, err := s.OIDC.VerifyAccessToken(ctx, tok)
			if err != nil {
				slog.Debug("jwt rechazado", "err", err)
				return nil, nil
			}
			u, err := s.upsertOIDC(ctx, claims)
			if err != nil {
				return nil, err
			}
			return fromUser(u, "", false), nil
		}
		return nil, nil
	}
	if c, err := r.Cookie(cookieName); err == nil && c.Value != "" {
		return s.fromSession(ctx, c.Value, true)
	}
	return nil, nil
}

func (s *Server) fromSession(ctx context.Context, tok string, cookie bool) (*Principal, error) {
	hash := auth.HashToken(tok)
	u, err := s.DB.UserBySession(ctx, hash)
	if errors.Is(err, store.ErrNotFound) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return fromUser(u, hash, cookie), nil
}

func fromUser(u *store.User, hash string, cookie bool) *Principal {
	return &Principal{ID: u.ID, Email: u.Email, Name: u.Name, Roles: u.Roles, Cohorts: u.Cohorts,
		Provider: u.Provider, tokenHash: hash, viaCookie: cookie}
}

// cohorteNueva es la cohorte que recibe una cuenta nueva ahora mismo.
func (s *Server) cohorteNueva(now time.Time) string {
	if s.CohortWindow != "" && !s.CohortUntil.IsZero() && now.Before(s.CohortUntil) {
		return s.CohortWindow
	}
	return s.DefaultCohort
}

func (s *Server) upsertOIDC(ctx context.Context, c *auth.Claims) (*store.User, error) {
	roles := auth.NormalizeRoles(c.RealmAccess.Roles)
	if len(roles) == 0 {
		roles = []string{"student"}
	}
	name := c.Name
	if name == "" {
		name = c.Email
	}
	cohorts := auth.NormalizeCohorts(c.Groups)
	// Cuenta local creada antes del SSO con el mismo correo: se reutiliza (mismo id) para no
	// perder progreso, preguntas ni entregas, y toma los roles y cohortes del realm. Es seguro
	// porque en el realm no hay registro propio y los correos los da de alta el instructor.
	if prev, err := s.DB.UserByEmail(ctx, strings.ToLower(strings.TrimSpace(c.Email))); err == nil && prev.ID != c.Sub {
		if err := s.DB.UpdateUserRoles(ctx, prev.ID, roles, cohorts); err != nil {
			return nil, err
		}
		prev.Roles, prev.Cohorts = roles, cohorts
		return prev, nil
	}
	if len(cohorts) == 0 {
		// Cuenta nueva sin grupos en el realm: entra a la cohorte que toque ahora.
		if c0 := s.cohorteNueva(time.Now()); c0 != "" {
			cohorts = []string{c0}
		}
	}
	u := &store.User{ID: c.Sub, Email: c.Email, Name: name, Roles: roles, Cohorts: cohorts}
	if err := s.DB.UpsertOIDCUser(ctx, u); err != nil {
		return nil, err
	}
	return u, nil
}

// startSession crea el token, lo guarda y lo pone en la cookie.
func (s *Server) startSession(w http.ResponseWriter, r *http.Request, u *store.User, label string) (string, error) {
	tok := auth.NewToken()
	if err := s.DB.CreateSession(r.Context(), auth.HashToken(tok), u.ID, label, s.SessionTTL); err != nil {
		return "", err
	}
	http.SetCookie(w, &http.Cookie{
		Name: cookieName, Value: tok, Path: "/", HttpOnly: true, SameSite: http.SameSiteLaxMode,
		Secure: isHTTPS(r), MaxAge: int(s.SessionTTL.Seconds()),
	})
	return tok, nil
}

func isHTTPS(r *http.Request) bool {
	return r.TLS != nil || strings.EqualFold(r.Header.Get("X-Forwarded-Proto"), "https")
}

func clientIP(r *http.Request) string {
	if xf := r.Header.Get("X-Forwarded-For"); xf != "" {
		return strings.TrimSpace(strings.Split(xf, ",")[0])
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}

// --- front estático ------------------------------------------------------------------------

// jsonString codifica s como cadena JSON (con comillas), apta también dentro de <script>.
func jsonString(s string) []byte {
	b, _ := json.Marshal(s)
	return b
}

// shellSections son las rutas con parámetro: el front solo prerenderiza /<sección>/_/.
var shellSections = map[string]bool{"lessons": true, "assignments": true, "courses": true, "instructor": true, "examples": true, "verificar": true, "live": true, "links": true, "projects": true, "inscripcion": true, "sorteo": true, "patrocinio": true, "exercises": true}

// shellFor da el archivo genérico (<sección>/_/index.html o q-data.json) para /<sección>/<x>/ y
// /<sección>/<x>/q-data.json; "" si la ruta no es de ese tipo. p viene limpia (path.Clean).
func shellFor(p string, slash bool) string {
	seg := strings.Split(strings.TrimPrefix(p, "/"), "/")
	if len(seg) < 2 || !shellSections[seg[0]] || seg[1] == "" || seg[1] == "_" {
		return ""
	}
	switch {
	case len(seg) == 2 && slash:
		return seg[0] + "/_/index.html"
	case len(seg) == 3 && seg[2] == "q-data.json":
		return seg[0] + "/_/q-data.json"
	}
	return ""
}

// static sirve el build de Qwik: /ruta/ → /ruta/index.html; /build/* con caché larga.
// Las páginas con parámetro que no se prerenderizaron caen en /<sección>/_/ (F5 y contenido nuevo).
func (s *Server) static() http.Handler {
	files := http.FS(s.Web)
	fileServer := http.FileServer(files)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		p := path.Clean("/" + r.URL.Path)
		if strings.HasPrefix(p, "/build/") || strings.HasPrefix(p, "/assets/") {
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
			if servirComprimido(w, r, s.Web, p) {
				return
			}
		} else {
			w.Header().Set("Cache-Control", "no-cache")
		}
		if !strings.HasSuffix(r.URL.Path, "/") && path.Ext(p) == "" {
			// Qwik genera /ruta/index.html; con la barra final no hace falta redirección.
			if _, err := fs.Stat(s.Web, strings.TrimPrefix(p, "/")+"/index.html"); err == nil {
				http.Redirect(w, r, p+"/", http.StatusMovedPermanently)
				return
			}
			if shell := shellFor(p, true); shell != "" {
				if _, err := fs.Stat(s.Web, shell); err == nil {
					http.Redirect(w, r, p+"/", http.StatusMovedPermanently)
					return
				}
			}
		}
		if _, err := fs.Stat(s.Web, strings.TrimPrefix(strings.TrimSuffix(p, "/")+"/index.html", "/")); err != nil {
			if _, err := fs.Stat(s.Web, strings.TrimPrefix(p, "/")); err != nil {
				if shell := shellFor(p, strings.HasSuffix(r.URL.Path, "/")); shell != "" {
					if f, err := fs.ReadFile(s.Web, shell); err == nil {
						// La página genérica lleva serializada su ruta ("/lessons/_/"); Qwik la usa como
						// URL de la página y, en la navegación sin recarga, la escribiría en la barra.
						// Se cambia por la ruta pedida, escapada como cadena JSON.
						f = bytes.ReplaceAll(f, []byte(`"/`+path.Dir(shell)+`/"`), jsonString(path.Dir(strings.TrimSuffix(p, "/q-data.json")+"/x")+"/"))
						// ServeContent toma el tipo del nombre (text/html o application/json).
						http.ServeContent(w, r, path.Base(shell), time.Time{}, bytes.NewReader(f))
						return
					}
				}
				if f, err := fs.ReadFile(s.Web, "404.html"); err == nil {
					w.Header().Set("Content-Type", "text/html; charset=utf-8")
					w.WriteHeader(404)
					_, _ = w.Write(f)
					return
				}
				http.NotFound(w, r)
				return
			}
		}
		fileServer.ServeHTTP(w, r)
	})
}

// servirComprimido entrega la copia .br o .gz que el build deja junto a cada .js y .css, si el
// navegador la acepta. nginx solo comprime text/html, así que sin esto el CSS viajaba crudo.
func servirComprimido(w http.ResponseWriter, r *http.Request, web fs.FS, p string) bool {
	var tipo string
	switch path.Ext(p) {
	case ".js", ".mjs":
		tipo = "text/javascript; charset=utf-8"
	case ".css":
		tipo = "text/css; charset=utf-8"
	case ".json":
		tipo = "application/json"
	case ".svg":
		tipo = "image/svg+xml"
	default:
		return false
	}
	acepta := r.Header.Get("Accept-Encoding")
	for _, c := range []struct{ ext, enc string }{{".br", "br"}, {".gz", "gzip"}} {
		if !strings.Contains(acepta, c.enc) {
			continue
		}
		f, err := fs.ReadFile(web, strings.TrimPrefix(p, "/")+c.ext)
		if err != nil {
			continue
		}
		h := w.Header()
		h.Set("Content-Type", tipo)
		h.Set("Content-Encoding", c.enc)
		h.Add("Vary", "Accept-Encoding")
		http.ServeContent(w, r, "", time.Time{}, bytes.NewReader(f))
		return true
	}
	w.Header().Add("Vary", "Accept-Encoding")
	return false
}
