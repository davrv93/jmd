// lms: backend del LMS de programación agéntica. API REST (contrato v1), login y front.
//
// Configuración por variables de entorno (ver lms/.env.example):
//
//	LMS_ADDR            :8080
//	LMS_DATA_DIR        ./data            (lms.db y badge-key.json, clave Ed25519 de las insignias)
//	LMS_CONTENT_DIR     ../content        cursos, sesiones y tareas (YAML + Markdown)
//	LMS_PUBLIC_URL      http://localhost:8080
//	                    Si está definida de forma explícita, cada aula recibe AULA_SUB, AULA_DSH_URL (<url>/dsh/<sub>/) y
//	                    AULA_DSH_HOST (host[:puerto]) para «aula dsh web»; el LMS publica ese dsh en /dsh/<sub>/ (puerto 3080
//	                    del aula; ver internal/httpapi/dsh.go). Definirla o cambiarla RECREA las aulas la próxima vez que se abran.
//	LMS_ADMIN_EMAIL / LMS_ADMIN_PASSWORD / LMS_ADMIN_NAME   cuenta del instructor (se crea si no existe)
//	LMS_INVITE_CODE     código para que los alumnos se registren (vacío = sin registro)
//	LMS_COHORT          cohorte de quien se registra (p. ej. cohorte-2026-2)
//	LMS_INSCRIPCION     grupos con inscripción abierta por enlace /inscripcion/<grupo> (p. ej. grupo-4; varios con comas)
//	LMS_RUNNER          docker | podman para ejecutar código; vacío = deshabilitado
//	LMS_RUNNER_TIMEOUT  tope por ejecución (p. ej. 15s, 1m); por defecto 15s
//	LMS_TERM_IMAGE      imagen de la shell interactiva del estudio (por defecto python:3.12-alpine)
//	LMS_LLM_URL         endpoint OpenAI-compatible (chat/completions) para generar landings; vacío = deshabilitado
//	LMS_LLM_KEY / LMS_LLM_MODEL   clave y modelo del gateway (modelo por defecto «auto»)
//	                    Las tres son solo el valor inicial: lo que el instructor guarda en el panel
//	                    (Instructor > Inteligencia artificial) queda en la base y manda sobre ellas.
//	OIDC_ISSUER / OIDC_CLIENT_ID / OIDC_CLIENT_SECRET / OIDC_AUDIENCE   Keycloak (opcional)
//	LMS_TUTOR           familias de cursos con tutor IA (p. ej. programacion-agentica; varias con comas; «*» = todas; vacío = sin tutor).
//	                    Lee <LMS_DATA_DIR>/tutor/transcripciones/*.vtt (limpias, ver lms/scripts/tutor_transcripciones.py)
//	                    y, si existe, el modelo vectorial <LMS_DATA_DIR>/tutor/modelo.pjge (ver lms/scripts/tutor_modelo.sh).
//	LMS_STT_URL         base del servicio stt (http://stt:8000) para que Mime entienda preguntas habladas; vacío = sin voz.
//	                    Las capturas de pantalla usan el tesseract de la imagen (el de los ejercicios).
//	LMS_TUTOR_REDACTAR  1 = el alumno puede pedir una redacción breve con DeepSeek (clave de la clase), con guarda de fidelidad
//	                    El tono (la «voz» de la mascota) sale de <LMS_DATA_DIR>/tutor/voz.md o, si no existe, de internal/tutor/voz.md.
package main

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/davrv93/jmd/lms/api/internal/aula"
	"github.com/davrv93/jmd/lms/api/internal/auth"
	"github.com/davrv93/jmd/lms/api/internal/content"
	"github.com/davrv93/jmd/lms/api/internal/httpapi"
	"github.com/davrv93/jmd/lms/api/internal/runner"
	"github.com/davrv93/jmd/lms/api/internal/store"
	"github.com/davrv93/jmd/lms/api/internal/tutor"
	"github.com/davrv93/jmd/lms/api/internal/webdist"
)

func env(key, def string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return def
}

func main() {
	slog.SetDefault(slog.New(slog.NewTextHandler(os.Stderr, nil)))
	if err := run(); err != nil {
		slog.Error("lms", "err", err)
		os.Exit(1)
	}
}

func run() error {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	dataDir := env("LMS_DATA_DIR", "./data")
	if err := os.MkdirAll(dataDir, 0o700); err != nil {
		return err
	}
	db, err := store.Open(filepath.Join(dataDir, "lms.db"))
	if err != nil {
		return err
	}
	defer db.Close()

	contentDir := env("LMS_CONTENT_DIR", "../content")
	cs, err := content.NewStore(contentDir)
	if err != nil {
		return err
	}
	go cs.Watch(ctx, 5*time.Second)
	for _, c := range cs.Get().Courses() {
		n := 0
		for _, m := range c.Modules {
			n += len(m.Lessons)
		}
		slog.Info("curso cargado", "id", c.ID, "lessons", n, "assignments", len(cs.Get().Assignments(c.ID)))
	}

	if err := bootstrapAdmin(ctx, db); err != nil {
		return err
	}

	srv := &httpapi.Server{
		Content:       cs,
		DB:            db,
		InviteCode:    os.Getenv("LMS_INVITE_CODE"),
		DefaultCohort: os.Getenv("LMS_COHORT"),
		CohortWindow:  os.Getenv("LMS_COHORT_VENTANA"),
		Inscripcion:   listaEntorno("LMS_INSCRIPCION"),
		CuposGratis:   cuposEntorno("LMS_INSCRIPCION_CUPOS"),
		WhatsAppPago:  strings.TrimSpace(os.Getenv("LMS_INSCRIPCION_WHATSAPP")),
		InternoClave:  strings.TrimSpace(os.Getenv("LMS_INTERNO_CLAVE")),
		PublicURL:     strings.TrimRight(env("LMS_PUBLIC_URL", "http://localhost:8080"), "/"),
		Web:           webdist.Dinamico(strings.TrimSpace(os.Getenv("LMS_WEB_DIR")), webdist.FS()),
		DataDir:       dataDir,
		Runner: &runner.Runner{
			Runtime: os.Getenv("LMS_RUNNER"), // "docker" o "podman"; vacío = deshabilitado
			Timeout: runner.ParseTimeout(os.Getenv("LMS_RUNNER_TIMEOUT")),
		},
		TermImage: os.Getenv("LMS_TERM_IMAGE"),
		JmrvURL:   strings.TrimRight(os.Getenv("LMS_JMRV_URL"), "/"),
		LLM: httpapi.LLMConfig{
			URL:   os.Getenv("LMS_LLM_URL"),
			Key:   os.Getenv("LMS_LLM_KEY"),
			Model: env("LMS_LLM_MODEL", "auto"),
		},
	}
	if h := os.Getenv("LMS_COHORT_HASTA"); h != "" {
		t, err := time.Parse(time.RFC3339, h)
		if err != nil {
			return fmt.Errorf("LMS_COHORT_HASTA no es una fecha RFC 3339: %w", err)
		}
		srv.CohortUntil = t
		slog.Info("ventana de cohorte", "cohorte", srv.CohortWindow, "hasta", t.Format(time.RFC3339))
	}
	if srv.Runner.Available() && os.Getenv("LMS_AULA_IMAGE") != "" {
		a := &aula.Aula{Runtime: srv.Runner.Runtime, Imagen: os.Getenv("LMS_AULA_IMAGE"), Red: os.Getenv("LMS_AULA_RED"), Token: os.Getenv("LMS_AULA_TOKEN"), Memoria: os.Getenv("LMS_AULA_MEMORIA"), PublicURL: os.Getenv("LMS_PUBLIC_URL")}
		a.Clase = claseDesdeEntorno(dataDir)
		if err := a.AsegurarRed(ctx, os.Getenv("LMS_AULA_GATEWAY")); err != nil {
			slog.Warn("el aula no pudo preparar su red", "err", err)
		}
		srv.Aula = a
		srv.CargarAulasVivas(ctx, os.Getenv("LMS_AULAS_VIVAS"))
		srv.VigilarAulas(ctx)
		slog.Info("aula por alumno activa", "imagen", a.Imagen)
	}
	srv.IA = iaDesdeEntorno(dataDir, srv.PublicURL)
	srv.CargarClaveSistema(ctx)
	if fams := strings.TrimSpace(os.Getenv("LMS_TUTOR")); fams != "" {
		t := &tutor.Servicio{
			CursosDir:  filepath.Join(contentDir, "courses"),
			TransDir:   filepath.Join(dataDir, "tutor", "transcripciones"),
			ModeloRuta: filepath.Join(dataDir, "tutor", "modelo.pjge"),
			VozRuta:    filepath.Join(dataDir, "tutor", "voz.md"),
			Familias:   map[string]bool{},
			Huella:     func() string { return cs.Get().Fingerprint() },
		}
		for _, f := range strings.Split(fams, ",") {
			if f = strings.TrimSpace(f); f != "" {
				t.Familias[f] = true
			}
		}
		srv.Tutor = t
		srv.TutorRedactar = os.Getenv("LMS_TUTOR_REDACTAR") == "1"
		srv.STTURL = strings.TrimSpace(os.Getenv("LMS_STT_URL"))
		srv.STTToken = os.Getenv("LMS_AULA_TOKEN")
		slog.Info("tutor IA activo", "familias", fams, "vectores", t.ConModelo(), "redaccion", srv.TutorRedactar)
		// El índice se arma en segundo plano (~1 s por familia) para que la primera pregunta no espere.
		go func() {
			for f := range t.Familias {
				if f == "*" { // todas: cada índice se arma la primera vez que alguien pregunta en ese curso
					continue
				}
				if _, err := t.Indice(f); err != nil {
					slog.Warn("tutor: no pude armar el índice", "familia", f, "err", err)
				}
			}
		}()
	}
	if srv.Runner.Available() {
		slog.Info("runner de código activo", "runtime", srv.Runner.Runtime, "timeout", srv.Runner.Timeout)
	} else {
		slog.Info("runner de código desactivado (define LMS_RUNNER=docker para activarlo)")
	}
	if srv.LLM.URL != "" {
		slog.Info("generación por IA activa", "url", srv.LLM.URL, "model", srv.LLM.Model)
	} else {
		slog.Info("generación por IA sin valor inicial (configúrala desde el panel del instructor o con LMS_LLM_URL)")
	}
	if iss := os.Getenv("OIDC_ISSUER"); iss != "" {
		o, err := auth.NewOIDC(ctx, auth.OIDCConfig{
			Issuer: iss, ClientID: env("OIDC_CLIENT_ID", "lms-web"), ClientSecret: os.Getenv("OIDC_CLIENT_SECRET"),
			RedirectURL: srv.PublicURL + "/auth/oidc/callback", Audience: env("OIDC_AUDIENCE", "lms-api"),
		})
		if err != nil {
			return err
		}
		srv.OIDC = o
		slog.Info("SSO activo", "issuer", iss)
	} else {
		slog.Info("SSO no configurado: cuentas locales (LMS_ADMIN_* y LMS_INVITE_CODE)")
	}

	addr := env("LMS_ADDR", ":8080")
	hs := &http.Server{Addr: addr, Handler: srv.Handler(), ReadHeaderTimeout: 10 * time.Second}
	go func() {
		<-ctx.Done()
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_ = hs.Shutdown(shutdownCtx)
	}()
	slog.Info("LMS escuchando", "addr", addr, "content", contentDir, "public_url", srv.PublicURL)
	if err := hs.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	return nil
}

// bootstrapAdmin crea la cuenta del instructor (admin + instructor) si LMS_ADMIN_EMAIL está definida.
// claseDesdeEntorno arma los servicios de la clase 3 (base y WhatsApp por alumno). Sin LMS_AULA_PG ni
// LMS_EVO_URL devuelve nil y el aula se crea como siempre. La GLOBAL_API_KEY (LMS_EVO_KEY) se queda aquí.
func claseDesdeEntorno(dataDir string) *aula.Clase {
	c := &aula.Clase{
		PG: os.Getenv("LMS_AULA_PG"), EvoURL: os.Getenv("LMS_EVO_URL"), EvoKey: os.Getenv("LMS_EVO_KEY"),
		EvoURLAula: os.Getenv("LMS_AULA_EVO_URL"), Proxy: os.Getenv("LMS_AULA_PROXY"),
		LMSURL: os.Getenv("LMS_AULA_LMS_URL"),
	}
	if c.PG == "" && c.EvoURL == "" && c.Proxy == "" {
		slog.Info("clase 3 sin configurar (LMS_AULA_PG, LMS_EVO_URL, LMS_EVO_KEY): las aulas no llevan base ni WhatsApp")
		return nil
	}
	if c.EvoURL != "" && c.EvoKey == "" {
		slog.Warn("LMS_EVO_URL sin LMS_EVO_KEY: las aulas no tendrán WhatsApp")
	}
	secreto, err := secretoClase(dataDir)
	if err != nil {
		slog.Warn("clase 3: sin semilla de credenciales; las aulas no llevan base ni WhatsApp", "err", err)
		return &aula.Clase{Proxy: c.Proxy}
	}
	c.Secreto = secreto
	slog.Info("clase 3 activa", "base_por_alumno", c.PGActivo(), "whatsapp_por_alumno", c.EvoActivo(), "proxy_npm", c.Proxy != "")
	return c
}

// iaDesdeEntorno arma el relé de la «clave de la clase» de DeepSeek Harness (ver internal/httpapi/ia_rele.go):
//
//	LMS_IA_GLOBAL_COHORTES=atelecom-1,grupo-9:LMS_DEEPSEEK_API_KEY_G9   grupos con clave de la clase; sin «:VAR» usan
//	LMS_DEEPSEEK_API_KEY                                                 la clave por defecto
//	LMS_IA_TOPE_PETICIONES (600/día), LMS_IA_TOPE_TOKENS (4000000/día), LMS_IA_SIMULTANEAS (4) por alumno
//	LMS_IA_URL_AULA (raíz del LMS vista desde el aula; por defecto LMS_PUBLIC_URL), LMS_IA_UPSTREAM
//
// Las claves se leen y se borran del entorno del proceso: no las heredan los «docker» que lanza el LMS. Sin claves en
// el entorno el relé existe igual (apagado) para que la clave del sistema del panel del instructor lo encienda.
func iaDesdeEntorno(dataDir, publicURL string) *httpapi.IAConfig {
	grupos := listaEntorno("LMS_IA_GLOBAL_COHORTES")
	defecto := strings.TrimSpace(os.Getenv("LMS_DEEPSEEK_API_KEY"))
	claves := map[string]string{}
	vars := []string{"LMS_DEEPSEEK_API_KEY"}
	for _, g := range grupos {
		nombre, variable, conVar := strings.Cut(g, ":")
		nombre = strings.TrimSpace(nombre)
		clave := defecto
		if conVar {
			variable = strings.TrimSpace(variable)
			clave = strings.TrimSpace(os.Getenv(variable))
			vars = append(vars, variable)
		}
		if nombre == "" || clave == "" {
			slog.Warn("relé de IA: grupo sin clave; se ignora", "grupo", nombre)
			continue
		}
		claves[nombre] = clave
	}
	for _, v := range vars {
		_ = os.Unsetenv(v)
	}
	if len(claves) == 0 && defecto != "" {
		slog.Warn("LMS_DEEPSEEK_API_KEY sin LMS_IA_GLOBAL_COHORTES: ningún grupo usa la clave de la clase")
	}
	secreto, err := secretoClase(dataDir)
	if err != nil {
		slog.Warn("relé de IA: sin semilla para los tokens del aula; queda apagado", "err", err)
		return nil
	}
	c := &httpapi.IAConfig{
		Claves: claves, Secreto: secreto, Archivo: httpapi.ArchivoUso(dataDir),
		Upstream: strings.TrimSpace(os.Getenv("LMS_IA_UPSTREAM")), URLAula: strings.TrimSpace(os.Getenv("LMS_IA_URL_AULA")),
		TopePeticiones: enteroEntorno("LMS_IA_TOPE_PETICIONES"), TopeTokens: int64(enteroEntorno("LMS_IA_TOPE_TOKENS")),
		Simultaneas: enteroEntorno("LMS_IA_SIMULTANEAS"),
		Cola:        colaURL(publicURL), ColaClave: colaClave(dataDir),
	}
	gs := make([]string, 0, len(claves))
	for g := range claves {
		gs = append(gs, g)
	}
	sort.Strings(gs)
	slog.Info("relé de IA listo (la clave del sistema se pone desde el panel del instructor)", "grupos_entorno", strings.Join(gs, ","), "base_aula", c.BaseAula(publicURL))
	return c
}

func enteroEntorno(k string) int {
	v, err := strconv.Atoi(strings.TrimSpace(os.Getenv(k)))
	if err != nil || v < 0 {
		return 0
	}
	return v
}

// secretoClase devuelve la semilla de las credenciales por alumno: LMS_AULA_SECRETO o, si falta, una
// aleatoria guardada en <datos>/aula-secreto (0600) la primera vez. Si se pierde, las claves cambian: el
// LMS las reescribe en aula-pg al recrear cada aula, pero las instancias de WhatsApp quedarían con el token
// viejo (habría que borrarlas en evogo-clase). Respáldala con lms.db.
func secretoClase(dataDir string) ([]byte, error) {
	if s := os.Getenv("LMS_AULA_SECRETO"); s != "" {
		return []byte(s), nil
	}
	ruta := filepath.Join(dataDir, "aula-secreto")
	if b, err := os.ReadFile(ruta); err == nil && len(strings.TrimSpace(string(b))) >= 32 {
		return []byte(strings.TrimSpace(string(b))), nil
	}
	buf := make([]byte, 32)
	if _, err := rand.Read(buf); err != nil {
		return nil, err
	}
	s := hex.EncodeToString(buf)
	if err := os.WriteFile(ruta, []byte(s+"\n"), 0o600); err != nil {
		return nil, err
	}
	return []byte(s), nil
}

func bootstrapAdmin(ctx context.Context, db *store.DB) error {
	email, pw := os.Getenv("LMS_ADMIN_EMAIL"), os.Getenv("LMS_ADMIN_PASSWORD")
	if email == "" {
		return nil
	}
	if len(pw) < 8 {
		return errors.New("LMS_ADMIN_PASSWORD debe tener al menos 8 caracteres")
	}
	if _, err := db.UserByEmail(ctx, email); err == nil {
		return nil
	} else if !errors.Is(err, store.ErrNotFound) {
		return err
	}
	hash, err := auth.HashPassword(pw)
	if err != nil {
		return err
	}
	u := &store.User{Email: email, Name: env("LMS_ADMIN_NAME", "Instructor"), PasswordHash: hash,
		Roles: []string{"admin", "instructor"}, Cohorts: []string{}}
	if err := db.CreateUser(ctx, u); err != nil {
		return err
	}
	slog.Info("cuenta del instructor creada", "email", u.Email)
	return nil
}

// listaEntorno lee una lista separada por comas («grupo-4, grupo-6»), sin vacíos.
// cuposEntorno: «grupo-8:7,grupo-9:10» → {grupo-8: 7, grupo-9: 10}.
func cuposEntorno(k string) map[string]int {
	out := map[string]int{}
	for _, x := range listaEntorno(k) {
		g, n, ok := strings.Cut(x, ":")
		if v, err := strconv.Atoi(strings.TrimSpace(n)); ok && err == nil && v >= 0 {
			out[strings.TrimSpace(g)] = v
		}
	}
	return out
}

func listaEntorno(k string) []string {
	var out []string
	for _, x := range strings.Split(os.Getenv(k), ",") {
		if x = strings.TrimSpace(x); x != "" {
			out = append(out, x)
		}
	}
	return out
}

// colaURL: la Messages API de la cola de Claude (LMS_IA_COLA; por defecto <LMS_PUBLIC_URL>/cola-claude/anthropic).
func colaURL(publicURL string) string {
	if v := strings.TrimSpace(os.Getenv("LMS_IA_COLA")); v != "" {
		return v
	}
	if publicURL == "" {
		return ""
	}
	return strings.TrimRight(publicURL, "/") + "/cola-claude/anthropic"
}

// colaClave: la clave compartida con la cola de Claude (LMS_IA_COLA_CLAVE o el archivo <datos>/cola-clave). Vacía =
// la opción «cola» del panel queda deshabilitada.
func colaClave(dataDir string) string {
	if v := strings.TrimSpace(os.Getenv("LMS_IA_COLA_CLAVE")); v != "" {
		_ = os.Unsetenv("LMS_IA_COLA_CLAVE")
		return v
	}
	b, err := os.ReadFile(filepath.Join(dataDir, "cola-clave"))
	if err != nil {
		return ""
	}
	return strings.TrimSpace(string(b))
}
