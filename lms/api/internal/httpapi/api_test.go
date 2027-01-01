package httpapi

import (
	"bytes"
	"crypto/ed25519"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"github.com/davrv93/jmd/lms/api/internal/auth"
	"github.com/davrv93/jmd/lms/api/internal/content"
	"github.com/davrv93/jmd/lms/api/internal/store"
)

// fixture: un curso con una sesión publicada, una en borrador, una tarea y dos ejemplos.
func writeFixture(t *testing.T) string {
	t.Helper()
	dir := t.TempDir()
	course := filepath.Join(dir, "courses", "curso")
	for _, d := range []string{"lessons", "assignments", "materials", "examples"} {
		if err := os.MkdirAll(filepath.Join(course, d), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	files := map[string]string{
		"course.yaml": `id: curso
title: Curso de prueba
cohorts: [c1]
proyecto_final: Un chatbot que responde por WhatsApp
requisitos: [Una laptop, Una cuenta de GitHub]
modules:
  - id: m1
    title: Módulo 1
    lessons: [l1, l2]
`,
		"lessons/l1.md": `---
id: l1
title: Sesión publicada
starts_at: 2026-10-08T19:00:00-05:00
published: true
objectives:
  - {id: o1, title: Objetivo 1}
recording: {url: https://zoom.example/rec, passcode: "1234"}
repo: {url: https://github.com/x/y, ref: main}
materials:
  - {id: mat1, title: Enlace, kind: link, url: https://example.com, objective_ids: [o1]}
  - {id: mat2, title: PDF, kind: pdf, file: materials/clase.pdf, objective_ids: [o1]}
cycle:
  - {id: ver, title: Ver, tool: zoom, description: Mira, check: visto}
  - {id: hacer, title: Hacer, tool: terminal, description: Haz, check: "jmd status"}
---
## Hola

Contenido **Markdown** con tabla:

| a | b |
|---|---|
| 1 | 2 |
`,
		"lessons/l2.md": `---
id: l2
title: Borrador
published: false
---
secreto
`,
		"materials/clase.pdf": "%PDF-1.4 falso",
		"assignments/t1.md": `---
id: t1
title: Tarea 1
lesson: l1
due_at: 2030-01-01T00:00:00Z
rubric:
  - criterion: C1
    levels: [{title: no, points: 0}, {title: sí, points: 10}]
---
Enunciado.
`,
		// sin «published»: queda publicado
		"examples/e1.md": `---
id: e1
title: Ejemplo publicado
summary: Una línea
tags: [skills, git]
level: intermedio
lesson: l1
repo: {url: https://github.com/x/ej, ref: v1}
order: 1
---
Corre ` + "`jmd status`" + `.
`,
		"examples/e2.md": `---
id: e2
title: Ejemplo en borrador
published: false
order: 2
---
secreto
`,
	}
	for name, body := range files {
		if err := os.WriteFile(filepath.Join(course, name), []byte(body), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	return dir
}

type env struct {
	t   *testing.T
	srv *httptest.Server
	db  *store.DB
	s   *Server
}

// setAula inyecta un motor de aula falso (el Handler ya comparte el puntero del Server).
func (e *env) setAula(m AulaMotor) { e.s.Aula = m }

func newEnv(t *testing.T) *env {
	t.Helper()
	cs, err := content.NewStore(writeFixture(t))
	if err != nil {
		t.Fatal(err)
	}
	db, err := store.Open(filepath.Join(t.TempDir(), "t.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })
	s := &Server{Content: cs, DB: db, InviteCode: "abc", DefaultCohort: "c1", PublicURL: "http://lms.test"}
	srv := httptest.NewServer(s.Handler())
	t.Cleanup(srv.Close)
	// instructor
	hash, _ := auth.HashPassword("profe1234")
	if err := db.CreateUser(t.Context(), &store.User{Email: "profe@x.test", Name: "Profe", PasswordHash: hash, Roles: []string{"admin", "instructor"}}); err != nil {
		t.Fatal(err)
	}
	return &env{t: t, srv: srv, db: db, s: s}
}

type resp struct {
	code int
	body map[string]any
	list []map[string]any
	raw  []byte
	hdr  http.Header
}

// call hace una petición; token va como Bearer (como jmd) o como cookie si cookie=true.
func (e *env) call(method, path, token string, cookie bool, body any, contentType string) resp {
	e.t.Helper()
	var rb *bytes.Reader
	if body != nil {
		b, _ := json.Marshal(body)
		rb = bytes.NewReader(b)
	} else {
		rb = bytes.NewReader(nil)
	}
	req, _ := http.NewRequest(method, e.srv.URL+path, rb)
	if body != nil {
		if contentType == "" {
			contentType = "application/json"
		}
		req.Header.Set("Content-Type", contentType)
	}
	if token != "" {
		if cookie {
			req.AddCookie(&http.Cookie{Name: cookieName, Value: token})
		} else {
			req.Header.Set("Authorization", "Bearer "+token)
		}
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		e.t.Fatal(err)
	}
	defer res.Body.Close()
	var buf bytes.Buffer
	_, _ = buf.ReadFrom(res.Body)
	r := resp{code: res.StatusCode, raw: buf.Bytes(), hdr: res.Header}
	if bytes.HasPrefix(bytes.TrimSpace(r.raw), []byte("[")) {
		_ = json.Unmarshal(r.raw, &r.list)
	} else {
		_ = json.Unmarshal(r.raw, &r.body)
	}
	return r
}

func (e *env) login(email, pw string) string {
	e.t.Helper()
	r := e.call("POST", "/api/v1/auth/login", "", false, map[string]string{"email": email, "password": pw}, "")
	if r.code != 200 {
		e.t.Fatalf("login %s: %d %s", email, r.code, r.raw)
	}
	return r.body["token"].(string)
}

func (e *env) register(email string) string {
	e.t.Helper()
	r := e.call("POST", "/api/v1/auth/register", "", false, map[string]string{"email": email, "name": "Alumno", "password": "alumno1234", "invite_code": "abc"}, "")
	if r.code != 201 {
		e.t.Fatalf("register: %d %s", r.code, r.raw)
	}
	return r.body["token"].(string)
}

func errCode(r resp) string {
	if e, ok := r.body["error"].(map[string]any); ok {
		return e["code"].(string)
	}
	return ""
}

func TestErrorFormatAndAuth(t *testing.T) {
	e := newEnv(t)
	r := e.call("GET", "/api/v1/me", "", false, nil, "")
	if r.code != 401 || errCode(r) != "unauthorized" {
		t.Fatalf("sin token: %d %s", r.code, r.raw)
	}
	r = e.call("GET", "/api/v1/nada", "", false, nil, "")
	if r.code != 404 || errCode(r) != "not_found" {
		t.Fatalf("ruta inexistente: %d %s", r.code, r.raw)
	}
	r = e.call("POST", "/api/v1/auth/login", "", false, map[string]string{"email": "profe@x.test", "password": "mal"}, "")
	if r.code != 401 || errCode(r) != "invalid_credentials" {
		t.Fatalf("login mal: %d %s", r.code, r.raw)
	}
	r = e.call("POST", "/api/v1/auth/register", "", false, map[string]string{"email": "a@x.test", "name": "A", "password": "alumno1234", "invite_code": "otro"}, "")
	if r.code != 403 || errCode(r) != "invalid_invite" {
		t.Fatalf("registro con código malo: %d %s", r.code, r.raw)
	}
}

func TestMeAndCourses(t *testing.T) {
	e := newEnv(t)
	tok := e.register("ana@x.test")
	r := e.call("GET", "/api/v1/me", tok, false, nil, "")
	if r.code != 200 || r.body["email"] != "ana@x.test" {
		t.Fatalf("me: %d %s", r.code, r.raw)
	}
	roles, _ := r.body["roles"].([]any)
	cohorts, _ := r.body["cohorts"].([]any)
	if len(roles) != 1 || roles[0] != "student" || len(cohorts) != 1 || cohorts[0] != "c1" {
		t.Fatalf("roles/cohortes: %s", r.raw)
	}
	// la cookie también vale
	r = e.call("GET", "/api/v1/me", tok, true, nil, "")
	if r.code != 200 {
		t.Fatalf("me con cookie: %d", r.code)
	}
	r = e.call("GET", "/api/v1/courses", tok, false, nil, "")
	if r.code != 200 || len(r.list) != 1 || r.list[0]["id"] != "curso" || r.list[0]["role"] != "student" {
		t.Fatalf("courses: %d %s", r.code, r.raw)
	}
	r = e.call("GET", "/api/v1/courses/curso", tok, false, nil, "")
	if r.code != 200 {
		t.Fatalf("course: %d %s", r.code, r.raw)
	}
	mods := r.body["modules"].([]any)
	lessons := mods[0].(map[string]any)["lessons"].([]any)
	if len(lessons) != 1 || lessons[0].(map[string]any)["id"] != "l1" {
		t.Fatalf("el alumno no debe ver el borrador: %s", r.raw)
	}
	// el instructor sí lo ve
	ptok := e.login("profe@x.test", "profe1234")
	r = e.call("GET", "/api/v1/courses/curso", ptok, false, nil, "")
	lessons = r.body["modules"].([]any)[0].(map[string]any)["lessons"].([]any)
	if len(lessons) != 2 {
		t.Fatalf("el instructor debe ver el borrador: %s", r.raw)
	}
	if r = e.call("GET", "/api/v1/lessons/l2", tok, false, nil, ""); r.code != 404 {
		t.Fatalf("borrador para alumno: %d", r.code)
	}
	if r = e.call("GET", "/api/v1/lessons/l2", ptok, false, nil, ""); r.code != 200 {
		t.Fatalf("borrador para instructor: %d", r.code)
	}
}

func TestCohortGate(t *testing.T) {
	e := newEnv(t)
	tok := e.register("otro@x.test")
	// lo sacamos de la cohorte
	u, _ := e.db.UserByEmail(t.Context(), "otro@x.test")
	_ = e.db.UpdateUserRoles(t.Context(), u.ID, []string{"student"}, []string{"c9"})
	r := e.call("GET", "/api/v1/courses", tok, false, nil, "")
	if r.code != 200 || len(r.list) != 0 {
		t.Fatalf("fuera de la cohorte debe ver 0 cursos: %s", r.raw)
	}
	if r = e.call("GET", "/api/v1/lessons/l1", tok, false, nil, ""); r.code != 404 {
		t.Fatalf("sesión de otro curso: %d", r.code)
	}
}

func TestLessonProgressAndLinks(t *testing.T) {
	e := newEnv(t)
	tok := e.register("ana@x.test")
	r := e.call("GET", "/api/v1/lessons/l1", tok, false, nil, "")
	if r.code != 200 {
		t.Fatalf("lesson: %d %s", r.code, r.raw)
	}
	if !strings.Contains(r.body["content_html"].(string), "<table>") || !strings.Contains(r.body["content_html"].(string), "<strong>Markdown</strong>") {
		t.Fatalf("markdown sin convertir: %s", r.body["content_html"])
	}
	if r.body["open_command"] != "jmd lesson open l1" || r.body["recording"].(map[string]any)["passcode"] != "1234" {
		t.Fatalf("campos: %s", r.raw)
	}
	prog := r.body["progress"].(map[string]any)
	if prog["total"].(float64) != 2 || prog["done"].(float64) != 0 {
		t.Fatalf("progreso inicial: %v", prog)
	}
	r = e.call("PUT", "/api/v1/lessons/l1/progress/hacer", tok, false, map[string]bool{"done": true}, "")
	if r.code != 200 || r.body["done"].(float64) != 1 || r.body["steps"].(map[string]any)["hacer"] == nil {
		t.Fatalf("marcar paso: %d %s", r.code, r.raw)
	}
	if r = e.call("PUT", "/api/v1/lessons/l1/progress/inventado", tok, false, map[string]bool{"done": true}, ""); r.code != 404 {
		t.Fatalf("paso inexistente: %d", r.code)
	}
	r = e.call("PUT", "/api/v1/lessons/l1/progress/hacer", tok, false, map[string]bool{"done": false}, "")
	if r.body["done"].(float64) != 0 {
		t.Fatalf("desmarcar: %s", r.raw)
	}
	r = e.call("GET", "/api/v1/courses/curso", tok, false, nil, "")
	l := r.body["modules"].([]any)[0].(map[string]any)["lessons"].([]any)[0].(map[string]any)
	if l["steps"].(float64) != 2 {
		t.Fatalf("steps en el curso: %v", l)
	}
	r = e.call("GET", "/api/v1/links", tok, false, nil, "")
	if r.code != 200 || len(r.list) != 4 { // 2 materiales + grabación + repo
		t.Fatalf("links: %d %s", r.code, r.raw)
	}
	r = e.call("GET", "/api/v1/materials/mat1/download", tok, false, nil, "")
	if r.code != 200 || r.body["url"] != "https://example.com" || r.body["expires_at"] == nil {
		t.Fatalf("download: %d %s", r.code, r.raw)
	}
}

func TestCourseFiles(t *testing.T) {
	e := newEnv(t)
	tok := e.register("ana@x.test")
	r := e.call("GET", "/api/v1/lessons/l1", tok, false, nil, "")
	mats := r.body["materials"].([]any)
	if mats[1].(map[string]any)["url"] != "/files/curso/materials/clase.pdf" {
		t.Fatalf("url del archivo: %s", r.raw)
	}
	r = e.call("GET", "/files/curso/materials/clase.pdf", tok, false, nil, "")
	if r.code != 200 || !strings.HasPrefix(string(r.raw), "%PDF") || r.hdr.Get("Content-Type") != "application/pdf" {
		t.Fatalf("archivo: %d %q %s", r.code, r.hdr.Get("Content-Type"), r.raw)
	}
	if r = e.call("GET", "/files/curso/materials/clase.pdf", "", false, nil, ""); r.code != 401 {
		t.Fatalf("sin sesión: %d", r.code)
	}
	if r = e.call("GET", "/files/curso/course.yaml", tok, false, nil, ""); r.code != 404 {
		t.Fatalf("archivo no referenciado: %d", r.code)
	}
	if r = e.call("GET", "/files/curso/materials/../course.yaml", tok, false, nil, ""); r.code == 200 {
		t.Fatalf("path traversal: %d", r.code)
	}
}

func TestSubmissionsAndGrades(t *testing.T) {
	e := newEnv(t)
	tok := e.register("ana@x.test")
	ptok := e.login("profe@x.test", "profe1234")
	r := e.call("GET", "/api/v1/assignments?course=curso", tok, false, nil, "")
	if r.code != 200 || len(r.list) != 1 || r.list[0]["status"] != "pending" {
		t.Fatalf("assignments: %d %s", r.code, r.raw)
	}
	r = e.call("GET", "/api/v1/assignments/t1", tok, false, nil, "")
	if r.code != 200 || r.body["max_score"].(float64) != 10 || r.body["autograde"] != false || r.body["description_md"] != "Enunciado.\n" {
		t.Fatalf("assignment: %d %s", r.code, r.raw)
	}
	bad := e.call("POST", "/api/v1/assignments/t1/submissions", tok, false, map[string]string{"repo_url": "ftp://x", "commit_sha": "zz"}, "")
	if bad.code != 400 {
		t.Fatalf("validación: %d %s", bad.code, bad.raw)
	}
	r = e.call("POST", "/api/v1/assignments/t1/submissions", tok, false, map[string]string{"repo_url": "https://github.com/ana/clase-01", "commit_sha": "ABCDEF1", "notes": "hola"}, "")
	if r.code != 201 || r.body["status"] != "queued" {
		t.Fatalf("submit: %d %s", r.code, r.raw)
	}
	id := r.body["id"].(string)
	r = e.call("GET", "/api/v1/submissions/"+id, tok, false, nil, "")
	if r.code != 200 || r.body["commit_sha"] != "abcdef1" || r.body["score"] != nil {
		t.Fatalf("submission: %d %s", r.code, r.raw)
	}
	// otro alumno no la ve
	other := e.register("otro@x.test")
	if r = e.call("GET", "/api/v1/submissions/"+id, other, false, nil, ""); r.code != 404 {
		t.Fatalf("entrega ajena: %d", r.code)
	}
	// el alumno no califica
	if r = e.call("POST", "/api/v1/submissions/"+id+"/grade", tok, false, map[string]any{"score": 10}, ""); r.code != 403 {
		t.Fatalf("alumno calificando: %d", r.code)
	}
	r = e.call("GET", "/api/v1/assignments/t1/submissions", ptok, false, nil, "")
	if r.code != 200 || len(r.list) != 1 || r.list[0]["user"] == nil {
		t.Fatalf("lista para el instructor: %d %s", r.code, r.raw)
	}
	r = e.call("POST", "/api/v1/submissions/"+id+"/grade", ptok, false, map[string]any{"score": 8, "feedback_md": "bien"}, "")
	if r.code != 200 || r.body["status"] != "graded" || r.body["score"].(float64) != 8 {
		t.Fatalf("grade: %d %s", r.code, r.raw)
	}
	r = e.call("GET", "/api/v1/grades?course=curso", tok, false, nil, "")
	if r.code != 200 || len(r.list) != 1 || r.list[0]["score"].(float64) != 8 || r.list[0]["max_score"].(float64) != 10 || r.list[0]["graded_at"] == nil {
		t.Fatalf("grades: %d %s", r.code, r.raw)
	}
	r = e.call("GET", "/api/v1/assignments?course=curso", tok, false, nil, "")
	if r.list[0]["status"] != "graded" {
		t.Fatalf("status tras calificar: %s", r.raw)
	}
}

func TestQuestions(t *testing.T) {
	e := newEnv(t)
	tok := e.register("ana@x.test")
	ptok := e.login("profe@x.test", "profe1234")
	r := e.call("POST", "/api/v1/lessons/l1/questions", tok, false, map[string]any{"body_md": "¿Por qué 429?", "code_ref": map[string]any{"path": "src/main.rs", "line": 3}, "video_ts": 120}, "")
	if r.code != 201 || !strings.HasPrefix(r.body["url"].(string), "http://lms.test/lessons/l1/#q-") {
		t.Fatalf("question: %d %s", r.code, r.raw)
	}
	qid := r.body["id"].(string)
	r = e.call("GET", "/api/v1/lessons/l1/questions", tok, false, nil, "")
	if r.code != 200 || len(r.list) != 1 || r.list[0]["code_ref"].(map[string]any)["line"].(float64) != 3 || r.list[0]["user_name"] != "Alumno" {
		t.Fatalf("list: %d %s", r.code, r.raw)
	}
	r = e.call("POST", "/api/v1/questions/"+qid+"/answers", ptok, false, map[string]string{"body_md": "Porque la cuota se agotó."}, "")
	if r.code != 201 || len(r.body["answers"].([]any)) != 1 {
		t.Fatalf("answer: %d %s", r.code, r.raw)
	}
	r = e.call("POST", "/api/v1/questions/"+qid+"/resolve", ptok, false, map[string]bool{"resolved": true}, "")
	if r.code != 200 || r.body["resolved"] != true {
		t.Fatalf("resolve: %d %s", r.code, r.raw)
	}
	r = e.call("POST", "/api/v1/lessons/l1/questions", tok, false, map[string]any{"body_md": "x", "objective_id": "nope"}, "")
	if r.code != 400 {
		t.Fatalf("objective inválido: %d", r.code)
	}
}

func TestCookieWritesNeedJSON(t *testing.T) {
	e := newEnv(t)
	tok := e.register("ana@x.test")
	r := e.call("PUT", "/api/v1/lessons/l1/progress/ver", tok, true, map[string]bool{"done": true}, "text/plain")
	if r.code != 403 {
		t.Fatalf("escritura con cookie sin JSON debe ser 403: %d %s", r.code, r.raw)
	}
	r = e.call("PUT", "/api/v1/lessons/l1/progress/ver", tok, true, map[string]bool{"done": true}, "")
	if r.code != 200 {
		t.Fatalf("con JSON: %d %s", r.code, r.raw)
	}
	r = e.call("POST", "/api/v1/auth/logout", tok, true, map[string]any{}, "")
	if r.code != 200 {
		t.Fatalf("logout: %d %s", r.code, r.raw)
	}
	if r = e.call("GET", "/api/v1/me", tok, false, nil, ""); r.code != 401 {
		t.Fatalf("token revocado: %d", r.code)
	}
}

func TestAdminAndReload(t *testing.T) {
	e := newEnv(t)
	tok := e.register("ana@x.test")
	ptok := e.login("profe@x.test", "profe1234")
	if r := e.call("GET", "/api/v1/admin/users", tok, false, nil, ""); r.code != 403 {
		t.Fatalf("alumno en admin: %d", r.code)
	}
	r := e.call("GET", "/api/v1/admin/users", ptok, false, nil, "")
	if r.code != 200 || len(r.list) != 2 {
		t.Fatalf("users: %d %s", r.code, r.raw)
	}
	r = e.call("POST", "/api/v1/admin/reload", ptok, false, map[string]any{}, "")
	if r.code != 200 {
		t.Fatalf("reload: %d %s", r.code, r.raw)
	}
	r = e.call("GET", "/api/v1/courses/curso/progress", ptok, false, nil, "")
	if r.code != 200 || len(r.body["students"].([]any)) != 1 {
		t.Fatalf("progress del curso: %d %s", r.code, r.raw)
	}
}

// Un alumno con cuenta local que entra luego por SSO con el mismo correo conserva su cuenta.
func TestOIDCReusesLocalAccount(t *testing.T) {
	e := newEnv(t)
	e.register("ana@x.test")
	local, err := e.db.UserByEmail(t.Context(), "ana@x.test")
	if err != nil {
		t.Fatal(err)
	}
	s := &Server{DB: e.db}
	c := &auth.Claims{Sub: "kc-123", Email: "Ana@x.test", Name: "Ana", Groups: []string{"/c1"}}
	c.RealmAccess.Roles = []string{"student", "offline_access"}
	u, err := s.upsertOIDC(t.Context(), c)
	if err != nil {
		t.Fatalf("upsertOIDC: %v", err)
	}
	if u.ID != local.ID || len(u.Cohorts) != 1 || u.Cohorts[0] != "c1" {
		t.Fatalf("debía reutilizar la cuenta local %s, obtuve %+v", local.ID, u)
	}
	// Y una cuenta nueva del realm se crea con el sub como id.
	c2 := &auth.Claims{Sub: "kc-456", Email: "nuevo@x.test", Name: "Nuevo"}
	u2, err := s.upsertOIDC(t.Context(), c2)
	if err != nil || u2.ID != "kc-456" || u2.Roles[0] != "student" {
		t.Fatalf("cuenta nueva: %+v %v", u2, err)
	}
}

func TestExamples(t *testing.T) {
	e := newEnv(t)
	tok := e.register("ana@x.test")
	ptok := e.login("profe@x.test", "profe1234")

	r := e.call("GET", "/api/v1/courses/curso/examples", tok, false, nil, "")
	if r.code != 200 || len(r.list) != 1 {
		t.Fatalf("el alumno solo ve el publicado: %d %s", r.code, r.raw)
	}
	ex := r.list[0]
	if ex["id"] != "e1" || ex["level"] != "intermedio" || ex["published"] != true || ex["lesson_id"] != "l1" ||
		ex["lesson_title"] != "Sesión publicada" || ex["summary"] != "Una línea" || len(ex["tags"].([]any)) != 2 ||
		ex["repo"].(map[string]any)["ref"] != "v1" {
		t.Fatalf("campos del ejemplo: %s", r.raw)
	}
	if _, ok := ex["content_html"]; ok {
		t.Fatalf("la lista no lleva el HTML: %s", r.raw)
	}
	r = e.call("GET", "/api/v1/courses/curso/examples", ptok, false, nil, "")
	if r.code != 200 || len(r.list) != 2 || r.list[1]["id"] != "e2" || r.list[1]["repo"] != nil || r.list[1]["level"] != "básico" {
		t.Fatalf("el instructor ve los dos, en orden: %s", r.raw)
	}
	if r = e.call("GET", "/api/v1/courses/nada/examples", tok, false, nil, ""); r.code != 404 || errCode(r) != "not_found" {
		t.Fatalf("curso inexistente: %d %s", r.code, r.raw)
	}

	r = e.call("GET", "/api/v1/examples/e1", tok, false, nil, "")
	if r.code != 200 || !strings.Contains(r.body["content_html"].(string), "<code>jmd status</code>") ||
		r.body["course"].(map[string]any)["slug"] != "curso" || r.body["prev"] != "" || r.body["next"] != "" {
		t.Fatalf("ejemplo para el alumno: %d %s", r.code, r.raw)
	}
	r = e.call("GET", "/api/v1/examples/e1", ptok, false, nil, "")
	if r.code != 200 || r.body["next"] != "e2" {
		t.Fatalf("el instructor tiene siguiente: %s", r.raw)
	}
	r = e.call("GET", "/api/v1/examples/e2", ptok, false, nil, "")
	if r.code != 200 || r.body["prev"] != "e1" || r.body["published"] != false || r.body["lesson_id"] != "" {
		t.Fatalf("borrador para el instructor: %d %s", r.code, r.raw)
	}
	if r = e.call("GET", "/api/v1/examples/e2", tok, false, nil, ""); r.code != 404 || errCode(r) != "not_found" {
		t.Fatalf("borrador para el alumno: %d %s", r.code, r.raw)
	}
	if r = e.call("GET", "/api/v1/examples/nope", ptok, false, nil, ""); r.code != 404 || errCode(r) != "not_found" {
		t.Fatalf("ejemplo inexistente: %d %s", r.code, r.raw)
	}

	// examples_total cuenta lo que ve cada uno.
	if r = e.call("GET", "/api/v1/courses/curso", tok, false, nil, ""); r.body["examples_total"].(float64) != 1 {
		t.Fatalf("examples_total del alumno: %s", r.raw)
	}
	if r = e.call("GET", "/api/v1/courses", ptok, false, nil, ""); r.list[0]["examples_total"].(float64) != 2 {
		t.Fatalf("examples_total del instructor: %s", r.raw)
	}

	// Con detalle=1 la lista trae, en una respuesta, lo mismo que cada curso por separado.
	for _, quien := range []string{tok, ptok} {
		uno := e.call("GET", "/api/v1/courses/curso", quien, false, nil, "")
		todos := e.call("GET", "/api/v1/courses?detalle=1", quien, false, nil, "")
		if todos.code != 200 || len(todos.list) == 0 || !reflect.DeepEqual(any(todos.list[0]), any(uno.body)) {
			t.Fatalf("detalle=1: %d %s ≠ %s", todos.code, todos.raw, uno.raw)
		}
	}

	// Fuera de la cohorte, ni la lista ni el detalle.
	u, _ := e.db.UserByEmail(t.Context(), "ana@x.test")
	_ = e.db.UpdateUserRoles(t.Context(), u.ID, []string{"student"}, []string{"c9"})
	if r = e.call("GET", "/api/v1/examples/e1", tok, false, nil, ""); r.code != 404 {
		t.Fatalf("ejemplo de otro curso: %d", r.code)
	}
}

// Las páginas con parámetro que no se prerenderizaron caen en /<sección>/_/.
func TestStaticShellFallback(t *testing.T) {
	web := fstest.MapFS{
		"index.html":               {Data: []byte("inicio")},
		"404.html":                 {Data: []byte("no está")},
		"lessons/_/index.html":     {Data: []byte("shell de sesiones")},
		"lessons/_/q-data.json":    {Data: []byte(`{"shell":true,"href":"/lessons/_/"}`)},
		"lessons/pa-01/index.html": {Data: []byte("pa-01 prerenderizada")},
		"verificar/_/index.html":   {Data: []byte("shell de verificar")},
	}
	h := (&Server{Web: web}).Handler()
	get := func(p string) *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest("GET", p, nil))
		return w
	}
	body := func(w *httptest.ResponseRecorder) string { b, _ := io.ReadAll(w.Result().Body); return string(b) }

	w := get("/lessons/pa-99/")
	if w.Code != 200 || body(w) != "shell de sesiones" || !strings.HasPrefix(w.Header().Get("Content-Type"), "text/html") ||
		w.Header().Get("Cache-Control") != "no-cache" {
		t.Fatalf("shell: %d %q %v", w.Code, body(w), w.Header())
	}
	w = get("/lessons/pa-99")
	if w.Code != 301 || w.Header().Get("Location") != "/lessons/pa-99/" {
		t.Fatalf("redirección: %d %v", w.Code, w.Header())
	}
	w = get("/lessons/pa-99/q-data.json")
	// La ruta genérica serializada se cambia por la pedida (si no, Qwik la pone en la barra).
	if w.Code != 200 || body(w) != `{"shell":true,"href":"/lessons/pa-99/"}` || !strings.HasPrefix(w.Header().Get("Content-Type"), "application/json") {
		t.Fatalf("q-data del shell: %d %q %v", w.Code, body(w), w.Header())
	}
	if w = get("/lessons/pa-01/"); w.Code != 200 || body(w) != "pa-01 prerenderizada" {
		t.Fatalf("la prerenderizada manda: %d %q", w.Code, body(w))
	}
	if w = get("/nope/x/"); w.Code != 404 || body(w) != "no está" {
		t.Fatalf("sección sin shell: %d %q", w.Code, body(w))
	}
	if w = get("/examples/x/"); w.Code != 404 {
		t.Fatalf("sección sin _ en el build: %d", w.Code)
	}
	if w = get("/lessons/a/b/"); w.Code != 404 {
		t.Fatalf("dos segmentos: %d", w.Code)
	}
	if w = get("/verificar/CD-2026-ABCDEF/"); w.Code != 200 || body(w) != "shell de verificar" {
		t.Fatalf("shell de verificar: %d %q", w.Code, body(w))
	}
}

// La IA del Estudio se configura desde el panel: lo guardado manda sobre el entorno, la clave
// nunca vuelve entera y, desactivada, /generate responde 503.
func TestLLMSettings(t *testing.T) {
	e := newEnv(t)
	tok := e.register("ana@x.test")
	ptok := e.login("profe@x.test", "profe1234")

	// Sin nada guardado ni entorno: desactivada para todos y 503 al generar.
	r := e.call("GET", "/api/v1/llm/status", tok, false, nil, "")
	if r.code != 200 || r.body["enabled"] != false {
		t.Fatalf("status inicial: %d %s", r.code, r.raw)
	}
	if r = e.call("POST", "/api/v1/generate", tok, false, map[string]string{"prompt": "una landing"}, ""); r.code != 503 {
		t.Fatalf("generate sin configurar: %d %s", r.code, r.raw)
	}
	// Solo el admin toca la configuración.
	if r = e.call("GET", "/api/v1/admin/llm", tok, false, nil, ""); r.code != 403 {
		t.Fatalf("alumno leyendo la config: %d", r.code)
	}
	r = e.call("GET", "/api/v1/admin/llm", ptok, false, nil, "")
	if r.code != 200 || r.body["key_set"] != false || r.body["url"] != "" || r.body["model"] != "auto" {
		t.Fatalf("config vacía: %d %s", r.code, r.raw)
	}
	// URL inválida y activar sin URL se rechazan.
	if r = e.call("PUT", "/api/v1/admin/llm", ptok, false, map[string]any{"url": "ftp://x", "model": "m", "enabled": true}, ""); r.code != 400 {
		t.Fatalf("url inválida: %d %s", r.code, r.raw)
	}
	if r = e.call("PUT", "/api/v1/admin/llm", ptok, false, map[string]any{"url": "", "model": "m", "enabled": true}, ""); r.code != 400 {
		t.Fatalf("activar sin url: %d %s", r.code, r.raw)
	}

	// Un modelo falso que contesta con <think> y vallas, para probar la ruta completa.
	var gotAuth string
	fake := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		gotAuth = req.Header.Get("Authorization")
		var in struct {
			Model    string    `json:"model"`
			Messages []chatMsg `json:"messages"`
		}
		_ = json.NewDecoder(req.Body).Decode(&in)
		content := "<think>pienso</think>\nAquí va:\n```html\n<!doctype html><html><body>hola</body></html>\n```\nListo."
		if len(in.Messages) == 1 { // la prueba de conexión
			content = "ok"
		}
		writeJSON(w, 200, map[string]any{"model": in.Model, "choices": []map[string]any{{"message": map[string]string{"role": "assistant", "content": content}}}})
	}))
	t.Cleanup(fake.Close)

	r = e.call("PUT", "/api/v1/admin/llm", ptok, false, map[string]any{"url": fake.URL + "/v1/chat/completions", "model": "qwen", "enabled": true, "key": "sk-secreta-1234"}, "")
	if r.code != 200 || r.body["key_set"] != true || r.body["key_hint"] != "…1234" || r.body["enabled"] != true {
		t.Fatalf("guardar: %d %s", r.code, r.raw)
	}
	if strings.Contains(string(r.raw), "secreta") {
		t.Fatalf("la clave no debe salir: %s", r.raw)
	}
	r = e.call("GET", "/api/v1/admin/llm", ptok, false, nil, "")
	if r.code != 200 || r.body["key_hint"] != "…1234" || r.body["model"] != "qwen" || strings.Contains(string(r.raw), "secreta") {
		t.Fatalf("leer tras guardar: %d %s", r.code, r.raw)
	}
	r = e.call("GET", "/api/v1/llm/status", tok, false, nil, "")
	if r.code != 200 || r.body["enabled"] != true || r.body["model"] != "qwen" || r.body["url"] != nil {
		t.Fatalf("status para el alumno: %d %s", r.code, r.raw)
	}
	// Probar conexión con lo guardado y con una clave distinta en el cuerpo.
	r = e.call("POST", "/api/v1/admin/llm/test", ptok, false, map[string]any{}, "")
	if r.code != 200 || r.body["ok"] != true || r.body["status"].(float64) != 200 || r.body["model"] != "qwen" || r.body["detail"] != "ok" {
		t.Fatalf("test: %d %s", r.code, r.raw)
	}
	if gotAuth != "Bearer sk-secreta-1234" {
		t.Fatalf("la prueba debe usar la clave guardada: %q", gotAuth)
	}
	e.call("POST", "/api/v1/admin/llm/test", ptok, false, map[string]any{"key": "otra"}, "")
	if gotAuth != "Bearer otra" {
		t.Fatalf("la prueba debe usar la clave del cuerpo si viene: %q", gotAuth)
	}
	// Generar: la config vigente llega al handler y la respuesta se limpia de <think> y vallas.
	r = e.call("POST", "/api/v1/generate", tok, false, map[string]string{"prompt": "una landing"}, "")
	if r.code != 200 || r.body["html"] != "<!doctype html><html><body>hola</body></html>" {
		t.Fatalf("generate: %d %s", r.code, r.raw)
	}
	// Guardar sin clave conserva la anterior; desactivar deja 503 sin reiniciar.
	r = e.call("PUT", "/api/v1/admin/llm", ptok, false, map[string]any{"url": fake.URL + "/v1/chat/completions", "model": "qwen", "enabled": false, "key": ""}, "")
	if r.code != 200 || r.body["key_hint"] != "…1234" || r.body["enabled"] != false {
		t.Fatalf("desactivar: %d %s", r.code, r.raw)
	}
	if r = e.call("POST", "/api/v1/generate", tok, false, map[string]string{"prompt": "una landing"}, ""); r.code != 503 {
		t.Fatalf("generate desactivado: %d %s", r.code, r.raw)
	}
	if r = e.call("GET", "/api/v1/llm/status", tok, false, nil, ""); r.body["enabled"] != false {
		t.Fatalf("status desactivado: %s", r.raw)
	}
	// Lo guardado sobrevive al caché: otro Server sobre la misma base lee la configuración.
	s2 := &Server{DB: e.db}
	cfg, err := s2.llmConfig(t.Context())
	if err != nil || cfg.Key != "sk-secreta-1234" || cfg.Enabled || cfg.Model != "qwen" {
		t.Fatalf("config desde la base: %+v %v", cfg, err)
	}
	// Y el entorno solo vale como valor inicial.
	s3 := &Server{DB: func() *store.DB {
		d, _ := store.Open(filepath.Join(t.TempDir(), "x.db"))
		t.Cleanup(func() { d.Close() })
		return d
	}(),
		LLM: LLMConfig{URL: "https://env.test/v1/chat/completions", Key: "k", Model: "auto"}}
	if cfg, _ = s3.llmConfig(t.Context()); !cfg.Enabled || cfg.URL != "https://env.test/v1/chat/completions" {
		t.Fatalf("entorno como inicial: %+v", cfg)
	}
}

func TestExtraerHTML(t *testing.T) {
	cases := map[string]string{
		"<!doctype html><html></html>":                                             "<!doctype html><html></html>",
		"```html\n<!doctype html><html></html>\n```":                               "<!doctype html><html></html>",
		"<think>a\nb</think>\nTexto previo\n```\n<html><body>x</body></html>\n```": "<html><body>x</body></html>",
		"Claro, aquí tienes:\n<!DOCTYPE html><html></html>\nEspero que sirva.":     "<!DOCTYPE html><html></html>",
		"<think>sin cerrar": "",
	}
	for in, want := range cases {
		if got := extraerHTML(in); got != want {
			t.Errorf("extraerHTML(%q) = %q, quería %q", in, got, want)
		}
	}
}

// Certificados verificables: emisión por el personal, un vigente por alumno y curso, el alumno solo
// ve los suyos, verificación y PDF públicos, anulación solo del admin y RUC validado.
func TestCertificados(t *testing.T) {
	e := newEnv(t)
	ptok := e.login("profe@x.test", "profe1234")
	ana := e.register("ana@x.test")
	beto := e.register("beto@x.test")
	var anaID string
	if r := e.call("GET", "/api/v1/me", ana, false, nil, ""); r.code == 200 {
		anaID = r.body["id"].(string)
	}

	// Configuración: por defecto y RUC inválido.
	r := e.call("GET", "/api/v1/admin/certificados/config", ptok, false, nil, "")
	if r.code != 200 || r.body["emisor"] != "Consultoría Digital" || r.body["ruc"] != "10732672546" || r.body["instructor"] != "Profe" || r.body["url"] != "http://lms.test" {
		t.Fatalf("config por defecto: %d %s", r.code, r.raw)
	}
	if r = e.call("GET", "/api/v1/admin/certificados/config", ana, false, nil, ""); r.code != 403 {
		t.Fatalf("config como alumno: %d", r.code)
	}
	r = e.call("PUT", "/api/v1/admin/certificados/config", ptok, false, map[string]any{"emisor": "CD", "ruc": "123", "instructor": "Profe", "cargo": "", "url": "http://lms.test"}, "")
	if r.code != 400 || errCode(r) != "bad_request" {
		t.Fatalf("RUC inválido: %d %s", r.code, r.raw)
	}
	r = e.call("PUT", "/api/v1/admin/certificados/config", ptok, false, map[string]any{"emisor": "Consultoría Digital", "ruc": "10732672546", "instructor": "Samuel Roncal", "cargo": "Instructor principal", "url": "http://lms.test"}, "")
	if r.code != 200 || r.body["instructor"] != "Samuel Roncal" || r.body["cargo"] != "Instructor principal" {
		t.Fatalf("guardar config: %d %s", r.code, r.raw)
	}

	// Emitir: alumno no puede; el personal sí; duplicado 409 con el código.
	if r = e.call("POST", "/api/v1/admin/certificados", ana, false, map[string]any{"user_id": anaID, "course_id": "curso", "tipo": "participacion"}, ""); r.code != 403 {
		t.Fatalf("emitir como alumno: %d", r.code)
	}
	if r = e.call("POST", "/api/v1/admin/certificados", ptok, false, map[string]any{"user_id": anaID, "course_id": "curso", "tipo": "otro"}, ""); r.code != 400 {
		t.Fatalf("tipo inválido: %d %s", r.code, r.raw)
	}
	r = e.call("POST", "/api/v1/admin/certificados", ptok, false, map[string]any{"user_id": anaID, "course_id": "curso", "tipo": "aprobacion", "horas": 8, "nota": "Excelente"}, "")
	if r.code != 201 {
		t.Fatalf("emitir: %d %s", r.code, r.raw)
	}
	code, _ := r.body["codigo"].(string)
	if !reCode.MatchString(code) || strings.ContainsAny(code[8:], "O0I1") {
		t.Fatalf("código con formato raro: %q", code)
	}
	if r.body["alumno"] != "Alumno" || r.body["curso"] != "Curso de prueba" || r.body["horas"].(float64) != 8 || r.body["instructor"] != "Samuel Roncal" || r.body["estado"] != "valido" {
		t.Fatalf("ficha emitida: %s", r.raw)
	}
	r = e.call("POST", "/api/v1/admin/certificados", ptok, false, map[string]any{"user_id": anaID, "course_id": "curso", "tipo": "participacion"}, "")
	if r.code != 409 || errCode(r) != "ya_emitido" || r.body["codigo"] != code {
		t.Fatalf("duplicado: %d %s", r.code, r.raw)
	}
	// El snapshot congela los datos: cambiar el instructor después no toca el certificado.
	e.call("PUT", "/api/v1/admin/certificados/config", ptok, false, map[string]any{"emisor": "Consultoría Digital", "ruc": "10732672546", "instructor": "Otra Persona", "cargo": "", "url": "http://lms.test"}, "")

	// Listas: el personal por curso; el alumno solo los suyos.
	if r = e.call("GET", "/api/v1/admin/certificados?course=curso", ptok, false, nil, ""); r.code != 200 || len(r.list) != 1 || r.list[0]["nota"] != "Excelente" {
		t.Fatalf("lista del personal: %d %s", r.code, r.raw)
	}
	if r = e.call("GET", "/api/v1/certificados", ana, false, nil, ""); r.code != 200 || len(r.list) != 1 || r.list[0]["codigo"] != code {
		t.Fatalf("mis certificados (ana): %d %s", r.code, r.raw)
	}
	if r = e.call("GET", "/api/v1/certificados", beto, false, nil, ""); r.code != 200 || len(r.list) != 0 {
		t.Fatalf("mis certificados (beto) debería estar vacía: %d %s", r.code, r.raw)
	}

	// Verificación pública: válido, sin datos privados; minúsculas valen; inexistente.
	r = e.call("GET", "/api/v1/verificar/"+strings.ToLower(code), "", false, nil, "")
	if r.code != 200 || r.body["estado"] != "valido" || r.body["alumno"] != "Alumno" || r.body["instructor"] != "Samuel Roncal" || r.body["tipo"] != "aprobacion" {
		t.Fatalf("verificar válido: %d %s", r.code, r.raw)
	}
	for _, k := range []string{"email", "nota", "user_id", "emitido_por"} {
		if _, ok := r.body[k]; ok {
			t.Fatalf("la verificación pública expone %q: %s", k, r.raw)
		}
	}
	if strings.Contains(string(r.raw), "ana@x.test") {
		t.Fatalf("la verificación pública lleva el email: %s", r.raw)
	}
	if r = e.call("GET", "/api/v1/verificar/CD-2026-ZZZZZZ", "", false, nil, ""); r.code != 200 || r.body["estado"] != "no_existe" {
		t.Fatalf("verificar inexistente: %d %s", r.code, r.raw)
	}
	if r = e.call("GET", "/api/v1/verificar/basura", "", false, nil, ""); r.code != 200 || r.body["estado"] != "no_existe" {
		t.Fatalf("verificar basura: %d %s", r.code, r.raw)
	}

	// PDF público.
	r = e.call("GET", "/api/v1/certificados/"+code+"/pdf", "", false, nil, "")
	if r.code != 200 || r.hdr.Get("Content-Type") != "application/pdf" || !bytes.HasPrefix(r.raw, []byte("%PDF")) {
		t.Fatalf("pdf: %d %q %d bytes", r.code, r.hdr.Get("Content-Type"), len(r.raw))
	}
	if r = e.call("GET", "/api/v1/certificados/CD-2026-ZZZZZZ/pdf", "", false, nil, ""); r.code != 404 {
		t.Fatalf("pdf inexistente: %d", r.code)
	}
	// Muestra (admin).
	if r = e.call("GET", "/api/v1/admin/certificados/muestra.pdf", ptok, false, nil, ""); r.code != 200 || !bytes.HasPrefix(r.raw, []byte("%PDF")) {
		t.Fatalf("muestra: %d", r.code)
	}
	if out := os.Getenv("LMS_PDF_OUT"); out != "" {
		_ = os.WriteFile(out, r.raw, 0o644)
	}
	if r = e.call("GET", "/api/v1/admin/certificados/muestra.pdf", ana, false, nil, ""); r.code != 403 {
		t.Fatalf("muestra como alumno: %d", r.code)
	}

	// Anular: solo admin; luego verificar dice anulado y el PDF sigue saliendo (con sello).
	if r = e.call("POST", "/api/v1/admin/certificados/"+code+"/anular", ana, false, map[string]any{}, ""); r.code != 403 {
		t.Fatalf("anular como alumno: %d", r.code)
	}
	if r = e.call("POST", "/api/v1/admin/certificados/"+code+"/anular", ptok, false, map[string]any{}, ""); r.code != 200 || r.body["estado"] != "anulado" {
		t.Fatalf("anular: %d %s", r.code, r.raw)
	}
	if r = e.call("POST", "/api/v1/admin/certificados/"+code+"/anular", ptok, false, map[string]any{}, ""); r.code != 409 {
		t.Fatalf("anular dos veces: %d", r.code)
	}
	r = e.call("GET", "/api/v1/verificar/"+code, "", false, nil, "")
	if r.code != 200 || r.body["estado"] != "anulado" || r.body["anulado_en"] == nil {
		t.Fatalf("verificar anulado: %d %s", r.code, r.raw)
	}
	if r = e.call("GET", "/api/v1/certificados/"+code+"/pdf", "", false, nil, ""); r.code != 200 {
		t.Fatalf("pdf anulado: %d", r.code)
	}
	// Tras anular se puede emitir otro al mismo alumno.
	if r = e.call("POST", "/api/v1/admin/certificados", ptok, false, map[string]any{"user_id": anaID, "course_id": "curso", "tipo": "participacion"}, ""); r.code != 201 || r.body["horas"].(float64) != 6 {
		t.Fatalf("reemitir: %d %s", r.code, r.raw)
	}
}

// Insignias Open Badges 3.0: perfil del emisor, logro JSON y SVG, credencial por certificado con
// identidad hasheada, VC-JWT que verifica con la clave de jwks.json y 410 al anular.
func TestOpenBadges(t *testing.T) {
	e := newEnv(t)
	ptok := e.login("profe@x.test", "profe1234")
	ana := e.register("ana@x.test")
	var anaID string
	if r := e.call("GET", "/api/v1/me", ana, false, nil, ""); r.code == 200 {
		anaID = r.body["id"].(string)
	}
	r := e.call("GET", "/api/v1/emisor.json", "", false, nil, "")
	if r.code != 200 || r.body["type"] != "Profile" || r.body["id"] != "http://lms.test/api/v1/emisor.json" || r.body["name"] != "Consultoría Digital" {
		t.Fatalf("emisor.json: %d %s", r.code, r.raw)
	}
	if ctx, _ := r.body["@context"].([]any); len(ctx) != 2 || ctx[1] != "https://purl.imsglobal.org/spec/ob/v3p0/context-3.0.3.json" {
		t.Fatalf("contexto OB3: %s", r.raw)
	}
	r = e.call("GET", "/api/v1/insignias/curso.json", "", false, nil, "")
	if r.code != 200 || r.body["name"] != "Curso de prueba" || r.body["creator"] != "http://lms.test/api/v1/emisor.json" {
		t.Fatalf("insignia json: %d %s", r.code, r.raw)
	}
	if img, _ := r.body["image"].(map[string]any); img["id"] != "http://lms.test/api/v1/insignias/curso.png" {
		t.Fatalf("imagen del logro (debe ser el PNG): %s", r.raw)
	}
	r = e.call("GET", "/api/v1/insignias/curso.svg", "", false, nil, "")
	if r.code != 200 || !strings.HasPrefix(r.hdr.Get("Content-Type"), "image/svg+xml") || !strings.Contains(string(r.raw), "<polygon") || !strings.Contains(string(r.raw), "&lt;/&gt;") || !strings.Contains(string(r.raw), "Curso de prueba") {
		t.Fatalf("insignia svg: %d %s", r.code, r.raw[:min(len(r.raw), 200)])
	}
	if r = e.call("GET", "/api/v1/insignias/nada.svg", "", false, nil, ""); r.code != 404 {
		t.Fatalf("insignia de curso inexistente: %d", r.code)
	}
	// Texto escapado en el SVG.
	if svg := insigniaSVG(`Curso <b>"x"</b> & más`, "Emisor & Co"); strings.Contains(svg, "<b>") || !strings.Contains(svg, "&amp;") {
		t.Fatalf("svg sin escapar: %s", svg)
	}

	// Credencial de un certificado válido.
	r = e.call("POST", "/api/v1/admin/certificados", ptok, false, map[string]any{"user_id": anaID, "course_id": "curso", "tipo": "aprobacion"}, "")
	if r.code != 201 {
		t.Fatalf("emitir: %d %s", r.code, r.raw)
	}
	code := r.body["codigo"].(string)
	r = e.call("GET", "/api/v1/certificados/"+code+"/badge.json", "", false, nil, "")
	if r.code != 200 {
		t.Fatalf("badge.json: %d %s", r.code, r.raw)
	}
	types, _ := r.body["type"].([]any)
	if len(types) != 2 || types[1] != "OpenBadgeCredential" || r.body["id"] != "http://lms.test/api/v1/certificados/"+code+"/badge.json" {
		t.Fatalf("tipo de la credencial: %s", r.raw)
	}
	if strings.Contains(string(r.raw), "ana@x.test") {
		t.Fatalf("la credencial revela el email: %s", r.raw)
	}
	subj := r.body["credentialSubject"].(map[string]any)
	ids := subj["identifier"].([]any)
	id0 := ids[0].(map[string]any)
	hash, _ := id0["identityHash"].(string)
	salt, _ := id0["salt"].(string)
	if id0["hashed"] != true || !strings.HasPrefix(hash, "sha256$") || salt == "" {
		t.Fatalf("identidad: %v", id0)
	}
	sum := sha256.Sum256([]byte("ana@x.test" + salt))
	if hash != "sha256$"+hex.EncodeToString(sum[:]) {
		t.Fatalf("el hash no cuadra con sha256(email+salt): %s", hash)
	}
	if ach := subj["achievement"].(map[string]any); ach["name"] != "Curso de prueba" {
		t.Fatalf("logro embebido: %v", ach)
	}
	if st := r.body["credentialStatus"].(map[string]any); st["type"] != "1EdTechRevocationList" {
		t.Fatalf("estado: %v", st)
	}

	// JWT firmado que verifica con la clave pública de jwks.json.
	r = e.call("GET", "/api/v1/certificados/"+code+"/badge.jwt", "", false, nil, "")
	if r.code != 200 || r.hdr.Get("Content-Type") != "application/jwt" {
		t.Fatalf("badge.jwt: %d %q", r.code, r.hdr.Get("Content-Type"))
	}
	parts := strings.Split(strings.TrimSpace(string(r.raw)), ".")
	if len(parts) != 3 {
		t.Fatalf("jwt con %d partes", len(parts))
	}
	hb, _ := base64.RawURLEncoding.DecodeString(parts[0])
	var hdr map[string]any
	_ = json.Unmarshal(hb, &hdr)
	if hdr["alg"] != "EdDSA" || hdr["typ"] != "JWT" || hdr["kid"] == "" {
		t.Fatalf("cabecera jwt: %s", hb)
	}
	r2 := e.call("GET", "/.well-known/jwks.json", "", false, nil, "")
	keys, _ := r2.body["keys"].([]any)
	if r2.code != 200 || len(keys) != 1 {
		t.Fatalf("jwks: %d %s", r2.code, r2.raw)
	}
	jwk := keys[0].(map[string]any)
	if jwk["kty"] != "OKP" || jwk["crv"] != "Ed25519" || jwk["kid"] != hdr["kid"] {
		t.Fatalf("jwk: %v", jwk)
	}
	pub, err := base64.RawURLEncoding.DecodeString(jwk["x"].(string))
	if err != nil || len(pub) != ed25519.PublicKeySize {
		t.Fatalf("x del jwk: %v", err)
	}
	sig, _ := base64.RawURLEncoding.DecodeString(parts[2])
	if !ed25519.Verify(ed25519.PublicKey(pub), []byte(parts[0]+"."+parts[1]), sig) {
		t.Fatal("la firma del JWT no verifica con la clave pública")
	}
	pb, _ := base64.RawURLEncoding.DecodeString(parts[1])
	var payload map[string]any
	_ = json.Unmarshal(pb, &payload)
	if payload["iss"] != "http://lms.test/api/v1/emisor.json" || payload["sub"] != code || payload["jti"] != "http://lms.test/api/v1/certificados/"+code+"/badge.json" {
		t.Fatalf("payload jwt: %s", pb)
	}
	if vc, _ := payload["vc"].(map[string]any); vc["name"] == nil {
		t.Fatalf("vc en el payload: %s", pb)
	}
	// La firma cambia si se altera el payload.
	if ed25519.Verify(ed25519.PublicKey(pub), []byte(parts[0]+"."+parts[1]+"x"), sig) {
		t.Fatal("una firma alterada no debería verificar")
	}

	// Anulado → 410 en JSON y JWT, y aparece en la lista de revocación.
	if r = e.call("POST", "/api/v1/admin/certificados/"+code+"/anular", ptok, false, map[string]any{}, ""); r.code != 200 {
		t.Fatalf("anular: %d %s", r.code, r.raw)
	}
	if r = e.call("GET", "/api/v1/certificados/"+code+"/badge.json", "", false, nil, ""); r.code != 410 || r.body["estado"] != "anulado" {
		t.Fatalf("badge anulado: %d %s", r.code, r.raw)
	}
	if r = e.call("GET", "/api/v1/certificados/"+code+"/badge.jwt", "", false, nil, ""); r.code != 410 {
		t.Fatalf("jwt anulado: %d", r.code)
	}
	r = e.call("GET", "/api/v1/insignias/revocados.json", "", false, nil, "")
	rev, _ := r.body["revokedCredentials"].([]any)
	if r.code != 200 || r.body["type"] != "1EdTechRevocationList" || len(rev) != 1 || rev[0].(map[string]any)["id"] != "http://lms.test/api/v1/certificados/"+code+"/badge.json" {
		t.Fatalf("revocados: %d %s", r.code, r.raw)
	}
	if r = e.call("GET", "/api/v1/certificados/CD-2026-ZZZZZZ/badge.json", "", false, nil, ""); r.code != 404 {
		t.Fatalf("badge inexistente: %d", r.code)
	}
}

// La clave de firma se guarda en DataDir con permisos 0600 y se reutiliza entre arranques.
func TestBadgeKeyPersiste(t *testing.T) {
	dir := t.TempDir()
	k1, err := loadOrCreateBadgeKey(dir)
	if err != nil {
		t.Fatal(err)
	}
	st, err := os.Stat(filepath.Join(dir, "badge-key.json"))
	if err != nil || st.Mode().Perm() != 0o600 {
		t.Fatalf("permisos de badge-key.json: %v %v", err, st)
	}
	k2, err := loadOrCreateBadgeKey(dir)
	if err != nil || !k1.Pub.Equal(k2.Pub) || k1.Kid != k2.Kid {
		t.Fatalf("la clave no se reutilizó: %v", err)
	}
	if k3, _ := loadOrCreateBadgeKey(""); k3 == nil || k3.Pub.Equal(k1.Pub) {
		t.Fatal("sin DataDir debe haber clave efímera distinta")
	}
}

// La ventana de cohorte manda mientras no venza; después vuelve la cohorte por defecto.
func TestCohorteNueva(t *testing.T) {
	ahora := time.Now()
	s := &Server{DefaultCohort: "base", CohortWindow: "grupo-3", CohortUntil: ahora.Add(time.Hour)}
	if got := s.cohorteNueva(ahora); got != "grupo-3" {
		t.Errorf("dentro de la ventana: %q", got)
	}
	if got := s.cohorteNueva(ahora.Add(2 * time.Hour)); got != "base" {
		t.Errorf("vencida: %q", got)
	}
	if got := (&Server{DefaultCohort: "base", CohortWindow: "grupo-3"}).cohorteNueva(ahora); got != "base" {
		t.Errorf("sin fecha de vencimiento no hay ventana: %q", got)
	}
	if got := (&Server{}).cohorteNueva(ahora); got != "" {
		t.Errorf("sin nada: %q", got)
	}
}

// Un registro dentro de la ventana queda en la cohorte de la ventana.
func TestRegistroEnVentana(t *testing.T) {
	e := newEnv(t)
	e.s.CohortWindow, e.s.CohortUntil = "grupo-3", time.Now().Add(time.Hour)
	r := e.call("POST", "/api/v1/auth/register", "", false, map[string]string{"email": "nuevo@x.test", "name": "Nuevo", "password": "nuevo-1234", "invite_code": "abc"}, "")
	if r.code != 201 {
		t.Fatalf("registro: %d %s", r.code, r.raw)
	}
	u, _ := e.db.UserByEmail(t.Context(), "nuevo@x.test")
	if len(u.Cohorts) != 1 || u.Cohorts[0] != "grupo-3" {
		t.Errorf("cohortes: %v", u.Cohorts)
	}
	e.s.CohortUntil = time.Now().Add(-time.Minute)
	e.call("POST", "/api/v1/auth/register", "", false, map[string]string{"email": "tarde@x.test", "name": "Tarde", "password": "tarde-1234", "invite_code": "abc"}, "")
	u2, _ := e.db.UserByEmail(t.Context(), "tarde@x.test")
	if len(u2.Cohorts) != 1 || u2.Cohorts[0] != "c1" {
		t.Errorf("tras vencer debe tomar la cohorte por defecto: %v", u2.Cohorts)
	}
}
