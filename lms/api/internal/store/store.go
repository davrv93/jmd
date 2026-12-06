// Package store es la base de datos del LMS (SQLite, sin CGO): usuarios, sesiones, progreso,
// preguntas y entregas. El temario no está aquí: lo lee el paquete content desde archivos.
package store

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	_ "modernc.org/sqlite"
)

// ErrNotFound se devuelve cuando no existe la fila.
var ErrNotFound = errors.New("no encontrado")

// DB envuelve la conexión.
type DB struct{ sql *sql.DB }

// Open abre (o crea) la base de datos y aplica el esquema.
func Open(path string) (*DB, error) {
	dsn := fmt.Sprintf("file:%s?_pragma=journal_mode(WAL)&_pragma=busy_timeout(5000)&_pragma=foreign_keys(1)", path)
	db, err := sql.Open("sqlite", dsn)
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1)
	if _, err := db.Exec(schema); err != nil {
		db.Close()
		return nil, fmt.Errorf("esquema: %w", err)
	}
	if err := migrate(db); err != nil {
		db.Close()
		return nil, fmt.Errorf("migración: %w", err)
	}
	return &DB{sql: db}, nil
}

// migrate añade columnas que el CREATE TABLE IF NOT EXISTS no crea en bases ya existentes.
// Cada entrada es idempotente: solo se aplica si la columna falta.
func migrate(db *sql.DB) error {
	adds := []struct{ table, column, ddl string }{
		// Insignias por clase (10-2026): vacío = certificado del curso completo.
		{"certificates", "lesson_id", "ALTER TABLE certificates ADD COLUMN lesson_id TEXT NOT NULL DEFAULT ''"},
		// Calificación por criterio de la rúbrica (10-2026): JSON con el nivel de cada criterio.
		{"submissions", "rubric_json", "ALTER TABLE submissions ADD COLUMN rubric_json TEXT NOT NULL DEFAULT ''"},
	}
	for _, a := range adds {
		has, err := hasColumn(db, a.table, a.column)
		if err != nil {
			return err
		}
		if has {
			continue
		}
		if _, err := db.Exec(a.ddl); err != nil {
			return fmt.Errorf("%s.%s: %w", a.table, a.column, err)
		}
	}
	// El índice del número de rifa va AQUÍ y no en el schema: en una base ya
	// existente la columna «numero» recién se creó en los adds de arriba.
	// Parcial (WHERE numero IS NOT NULL): las filas viejas sin número no lo
	// bloquean; las nuevas no pueden repetirlo dentro del mismo sorteo.
	// Laboratorio de ideas (ver laboratorio.go): la idea de cada alumno por curso.
	if _, err := db.Exec(tablaLaboratorios); err != nil {
		return fmt.Errorf("tabla laboratorios: %w", err)
	}
	// Trabajos de la clase del Claude Web (ver trabajos_claude.go): un prototipo HTML por fila.
	if _, err := db.Exec(tablaTrabajosClaude); err != nil {
		return fmt.Errorf("tabla claude_web_trabajos: %w", err)
	}
	// Ejercicios autocalificados (ver ejercicios.go): un intento por fila.
	if _, err := db.Exec(tablaIntentosEjercicio); err != nil {
		return fmt.Errorf("tabla exercise_attempts: %w", err)
	}
	// photo_sha llegó después de la tabla: en una base que ya la tenía se añade aquí, y luego su índice.
	if has, err := hasColumn(db, "exercise_attempts", "photo_sha"); err != nil {
		return err
	} else if !has {
		if _, err := db.Exec("ALTER TABLE exercise_attempts ADD COLUMN photo_sha TEXT NOT NULL DEFAULT ''"); err != nil {
			return fmt.Errorf("exercise_attempts.photo_sha: %w", err)
		}
	}
	if _, err := db.Exec(indiceFotoSHA); err != nil {
		return fmt.Errorf("índice photo_sha: %w", err)
	}
	if _, err := db.Exec(`CREATE TABLE IF NOT EXISTS visitas_publicas (
		ruta TEXT NOT NULL, huella TEXT NOT NULL, veces INTEGER NOT NULL DEFAULT 1, ultima TEXT NOT NULL,
		PRIMARY KEY (ruta, huella));`); err != nil {
		return fmt.Errorf("tabla visitas_publicas: %w", err)
	}
	if _, err := db.Exec(`CREATE TABLE IF NOT EXISTS sorteo_gol (
		sorteo_id TEXT NOT NULL, email TEXT NOT NULL, nombre TEXT NOT NULL, user_id TEXT NOT NULL, premio TEXT NOT NULL,
		pct INTEGER NOT NULL, precio INTEGER NOT NULL, codigo TEXT NOT NULL, creado_en TEXT NOT NULL,
		PRIMARY KEY (sorteo_id, user_id));
		CREATE UNIQUE INDEX IF NOT EXISTS sorteo_gol_email ON sorteo_gol (sorteo_id, email);
		CREATE UNIQUE INDEX IF NOT EXISTS sorteo_gol_premio ON sorteo_gol (sorteo_id, premio) WHERE premio <> 'descuento';`); err != nil {
		return fmt.Errorf("tabla sorteo_gol: %w", err)
	}
	if _, err := db.Exec(`CREATE UNIQUE INDEX IF NOT EXISTS sorteo_jugadas_numero
		ON sorteo_jugadas (sorteo_id, numero) WHERE numero IS NOT NULL`); err != nil {
		return fmt.Errorf("índice sorteo jugadas: %w", err)
	}
	if _, err := db.Exec(`CREATE UNIQUE INDEX IF NOT EXISTS sorteo_premios_numero
		ON sorteo_premios (sorteo_id, numero) WHERE numero IS NOT NULL`); err != nil {
		return fmt.Errorf("índice sorteo premios: %w", err)
	}
	// Copia única e idempotente de las tablas viejas del sorteo (clave por
	// user_id) a las nuevas (clave por correo). INSERT OR IGNORE: repetirlo en
	// cada arranque no duplica ni pisa lo que el servidor ya escribió.
	if ok, err := tableExists(db, "sorteo_participantes"); err != nil {
		return err
	} else if ok {
		// La columna «numero» existe si ya corrió el deploy que la añadió; si no,
		// se copia NULL y el backfill le da número al abrir.
		numExpr := "NULL"
		if has, err := hasColumn(db, "sorteo_participantes", "numero"); err != nil {
			return err
		} else if has {
			numExpr = "numero"
		}
		if _, err := db.Exec(`INSERT OR IGNORE INTO sorteo_jugadas (sorteo_id, email, user_id, numero, creada_en)
			SELECT sorteo_id, lower(trim(email)), COALESCE(user_id,''), ` + numExpr + `, creada_en
			FROM sorteo_participantes WHERE trim(COALESCE(email,'')) <> ''`); err != nil {
			return fmt.Errorf("copiar participantes del sorteo: %w", err)
		}
	}
	if ok, err := tableExists(db, "sorteo_ganadores"); err != nil {
		return err
	} else if ok {
		numExpr := "NULL"
		if has, err := hasColumn(db, "sorteo_ganadores", "numero"); err != nil {
			return err
		} else if has {
			numExpr = "numero"
		}
		if _, err := db.Exec(`INSERT OR IGNORE INTO sorteo_premios (sorteo_id, email, nombre, numero, posicion, sorteado_en)
			SELECT sorteo_id, lower(trim(email)), nombre, ` + numExpr + `, posicion, sorteado_en
			FROM sorteo_ganadores WHERE trim(COALESCE(email,'')) <> ''`); err != nil {
			return fmt.Errorf("copiar ganadores del sorteo: %w", err)
		}
	}
	return nil
}

// tableExists dice si la tabla (o vista) existe en esta base.
func tableExists(db *sql.DB, nombre string) (bool, error) {
	var n int
	err := db.QueryRow(`SELECT count(*) FROM sqlite_master WHERE type IN ('table','view') AND name = ?`, nombre).Scan(&n)
	return n > 0, err
}

func hasColumn(db *sql.DB, table, column string) (bool, error) {
	rows, err := db.Query("PRAGMA table_info(" + table + ")")
	if err != nil {
		return false, err
	}
	defer rows.Close()
	for rows.Next() {
		var cid int
		var name, typ string
		var notnull, pk int
		var dflt sql.NullString
		if err := rows.Scan(&cid, &name, &typ, &notnull, &dflt, &pk); err != nil {
			return false, err
		}
		if name == column {
			return true, nil
		}
	}
	return false, rows.Err()
}

// Close cierra la conexión.
func (d *DB) Close() error { return d.sql.Close() }

const schema = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL DEFAULT '',
  roles TEXT NOT NULL DEFAULT '[]',
  cohorts TEXT NOT NULL DEFAULT '[]',
  provider TEXT NOT NULL DEFAULT 'local',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS progress (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lesson_id TEXT NOT NULL,
  step_id TEXT NOT NULL,
  done_at TEXT NOT NULL,
  PRIMARY KEY (user_id, lesson_id, step_id)
);
CREATE TABLE IF NOT EXISTS submissions (
  id TEXT PRIMARY KEY,
  assignment_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  repo_url TEXT NOT NULL,
  commit_sha TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'queued',
  score REAL,
  max_score REAL NOT NULL DEFAULT 0,
  feedback_md TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  graded_at TEXT
);
CREATE INDEX IF NOT EXISTS submissions_user ON submissions(user_id, assignment_id, created_at);
CREATE TABLE IF NOT EXISTS questions (
  id TEXT PRIMARY KEY,
  lesson_id TEXT NOT NULL,
  objective_id TEXT NOT NULL DEFAULT '',
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body_md TEXT NOT NULL,
  code_path TEXT NOT NULL DEFAULT '',
  code_line INTEGER NOT NULL DEFAULT 0,
  video_ts INTEGER NOT NULL DEFAULT 0,
  resolved INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS questions_lesson ON questions(lesson_id, created_at);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);
-- Nombre completo y correo que el alumno confirma para su certificado (10-2026). El nombre va al
-- certificado al emitirlo; el correo es donde lo recibe. Uno por alumno.
CREATE TABLE IF NOT EXISTS datos_certificado (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  nombre TEXT NOT NULL,
  correo TEXT NOT NULL,
  actualizado_en TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS certificates (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  course_id TEXT NOT NULL,
  tipo TEXT NOT NULL,
  horas INTEGER NOT NULL DEFAULT 0,
  nota TEXT NOT NULL DEFAULT '',
  emitido_por TEXT NOT NULL,
  emitido_en TEXT NOT NULL,
  anulado_en TEXT,
  snapshot_json TEXT NOT NULL DEFAULT '{}',
  lesson_id TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS certificates_user ON certificates(user_id, emitido_en);
CREATE INDEX IF NOT EXISTS certificates_course ON certificates(course_id, emitido_en);
CREATE TABLE IF NOT EXISTS answers (
  id TEXT PRIMARY KEY,
  question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body_md TEXT NOT NULL,
  created_at TEXT NOT NULL
);
-- Sorteo de cupos (10-2026): un correo participa una vez; como máximo
-- MaxGanadores ganan en la ventana. Los ganadores entran a la cohorte premio.
-- Sorteo de cupos (10-2026): participa CUALQUIER correo, con cuenta o sin
-- ella. El número se sortea al anotarse y no cambia. Las tablas viejas
-- (sorteo_participantes/sorteo_ganadores, con clave por user_id) se copian en
-- migrate() y quedan solo como respaldo.
CREATE TABLE IF NOT EXISTS sorteo_jugadas (
  sorteo_id TEXT NOT NULL,
  email TEXT NOT NULL,
  user_id TEXT NOT NULL DEFAULT '',
  numero INTEGER,
  creada_en TEXT NOT NULL,
  PRIMARY KEY (sorteo_id, email)
);
CREATE TABLE IF NOT EXISTS sorteo_premios (
  sorteo_id TEXT NOT NULL,
  email TEXT NOT NULL,
  nombre TEXT NOT NULL DEFAULT '',
  numero INTEGER,
  posicion INTEGER NOT NULL,
  sorteado_en TEXT NOT NULL,
  PRIMARY KEY (sorteo_id, email)
);
CREATE TABLE IF NOT EXISTS live_sessions (
  lesson_id TEXT PRIMARY KEY,
  estado TEXT NOT NULL DEFAULT 'preparando',
  escena TEXT NOT NULL DEFAULT '',
  paso TEXT NOT NULL DEFAULT '',
  visible INTEGER NOT NULL DEFAULT 1,
  modo TEXT NOT NULL DEFAULT 'guiado',
  mensaje TEXT NOT NULL DEFAULT '',
  iniciada_por TEXT NOT NULL DEFAULT '',
  iniciada_en TEXT,
  cerrada_en TEXT,
  actualizada_en TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS live_evidencias (
  user_id TEXT NOT NULL,
  lesson_id TEXT NOT NULL,
  escena TEXT NOT NULL,
  tipo TEXT NOT NULL,
  detalle TEXT NOT NULL DEFAULT '',
  t TEXT NOT NULL,
  PRIMARY KEY (user_id, lesson_id, escena, tipo)
);
CREATE TABLE IF NOT EXISTS skills (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, nombre TEXT NOT NULL, descripcion TEXT NOT NULL DEFAULT '', cuerpo TEXT NOT NULL, modelo_destino TEXT NOT NULL DEFAULT 'generico', variantes_json TEXT NOT NULL DEFAULT '{}', version INTEGER NOT NULL DEFAULT 1, origen TEXT NOT NULL DEFAULT 'propia', compartida INTEGER NOT NULL DEFAULT 0, creada_en TEXT NOT NULL, actualizada_en TEXT NOT NULL, UNIQUE (user_id, nombre));
-- Opiniones de las clases (11-2026): una por alumno y sesión (volver a enviarla la edita), de 1 a 5
-- estrellas y un texto corto. El personal puede ocultarlas (moderación); los demás les dan «me gusta».
CREATE TABLE IF NOT EXISTS opiniones (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  course_id TEXT NOT NULL,
  lesson_id TEXT NOT NULL,
  estrellas INTEGER NOT NULL CHECK (estrellas BETWEEN 1 AND 5),
  texto TEXT NOT NULL DEFAULT '',
  oculta INTEGER NOT NULL DEFAULT 0,
  oculta_por TEXT NOT NULL DEFAULT '',
  creada_en TEXT NOT NULL,
  actualizada_en TEXT NOT NULL,
  UNIQUE (user_id, lesson_id)
);
CREATE INDEX IF NOT EXISTS opiniones_curso ON opiniones (course_id);
CREATE TABLE IF NOT EXISTS opinion_likes (
  opinion_id TEXT NOT NULL REFERENCES opiniones(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  creado_en TEXT NOT NULL,
  PRIMARY KEY (opinion_id, user_id)
);
`

// NewID genera un id aleatorio no adivinable (32 hex).
func NewID() string {
	var b [16]byte
	if _, err := rand.Read(b[:]); err != nil {
		panic(err)
	}
	return hex.EncodeToString(b[:])
}

func now() string { return time.Now().UTC().Format(time.RFC3339) }

func parseTime(s string) time.Time {
	t, _ := time.Parse(time.RFC3339, s)
	return t
}

func jsonList(v []string) string {
	if v == nil {
		v = []string{}
	}
	b, _ := json.Marshal(v)
	return string(b)
}

func parseList(s string) []string {
	var out []string
	_ = json.Unmarshal([]byte(s), &out)
	if out == nil {
		out = []string{}
	}
	return out
}

// --- usuarios ------------------------------------------------------------------------------

// User es una cuenta: local (con contraseña) u OIDC (sin ella).
type User struct {
	ID           string
	Email        string
	Name         string
	PasswordHash string
	Roles        []string
	Cohorts      []string
	Provider     string
	CreatedAt    time.Time
}

// HasRole dice si el usuario tiene el rol.
func (u *User) HasRole(role string) bool {
	for _, r := range u.Roles {
		if r == role {
			return true
		}
	}
	return false
}

func scanUser(row interface{ Scan(...any) error }) (*User, error) {
	var u User
	var roles, cohorts, created string
	if err := row.Scan(&u.ID, &u.Email, &u.Name, &u.PasswordHash, &roles, &cohorts, &u.Provider, &created); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, err
	}
	u.Roles, u.Cohorts, u.CreatedAt = parseList(roles), parseList(cohorts), parseTime(created)
	return &u, nil
}

const userCols = "id, email, name, password_hash, roles, cohorts, provider, created_at"

// CreateUser inserta una cuenta. El email se guarda en minúsculas.
func (d *DB) CreateUser(ctx context.Context, u *User) error {
	if u.ID == "" {
		u.ID = NewID()
	}
	if u.Provider == "" {
		u.Provider = "local"
	}
	u.Email = strings.ToLower(strings.TrimSpace(u.Email))
	_, err := d.sql.ExecContext(ctx, "INSERT INTO users ("+userCols+") VALUES (?,?,?,?,?,?,?,?)",
		u.ID, u.Email, u.Name, u.PasswordHash, jsonList(u.Roles), jsonList(u.Cohorts), u.Provider, now())
	return err
}

// UpsertOIDCUser crea o actualiza la cuenta que llega por OIDC (id = sub).
func (d *DB) UpsertOIDCUser(ctx context.Context, u *User) error {
	u.Email = strings.ToLower(strings.TrimSpace(u.Email))
	u.Provider = "oidc"
	_, err := d.sql.ExecContext(ctx, `INSERT INTO users (`+userCols+`) VALUES (?,?,?,?,?,?,?,?)
		ON CONFLICT(id) DO UPDATE SET email=excluded.email, name=excluded.name, roles=excluded.roles,
		cohorts=excluded.cohorts, provider=excluded.provider`,
		u.ID, u.Email, u.Name, "", jsonList(u.Roles), jsonList(u.Cohorts), u.Provider, now())
	return err
}

// UserByEmail busca por email.
func (d *DB) UserByEmail(ctx context.Context, email string) (*User, error) {
	email = strings.ToLower(strings.TrimSpace(email))
	return scanUser(d.sql.QueryRowContext(ctx, "SELECT "+userCols+" FROM users WHERE email = ?", email))
}

// UserByID busca por id.
func (d *DB) UserByID(ctx context.Context, id string) (*User, error) {
	return scanUser(d.sql.QueryRowContext(ctx, "SELECT "+userCols+" FROM users WHERE id = ?", id))
}

// Users lista todas las cuentas.
func (d *DB) Users(ctx context.Context) ([]*User, error) {
	rows, err := d.sql.QueryContext(ctx, "SELECT "+userCols+" FROM users ORDER BY created_at")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []*User
	for rows.Next() {
		u, err := scanUser(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, u)
	}
	return out, rows.Err()
}

// UpdateUserName cambia el nombre visible (el que sale en certificados e insignias nuevas).
func (d *DB) UpdateUserName(ctx context.Context, id, name string) error {
	res, err := d.sql.ExecContext(ctx, "UPDATE users SET name = ? WHERE id = ?", name, id)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNotFound
	}
	return nil
}

// UpdateUserRoles cambia roles y cohortes.
func (d *DB) UpdateUserRoles(ctx context.Context, id string, roles, cohorts []string) error {
	res, err := d.sql.ExecContext(ctx, "UPDATE users SET roles = ?, cohorts = ? WHERE id = ?", jsonList(roles), jsonList(cohorts), id)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNotFound
	}
	return nil
}

// --- sesiones ------------------------------------------------------------------------------

// CreateSession guarda el hash de un token con su caducidad.
func (d *DB) CreateSession(ctx context.Context, tokenHash, userID, label string, ttl time.Duration) error {
	_, err := d.sql.ExecContext(ctx, "INSERT INTO sessions (token_hash, user_id, label, created_at, expires_at) VALUES (?,?,?,?,?)",
		tokenHash, userID, label, now(), time.Now().UTC().Add(ttl).Format(time.RFC3339))
	return err
}

// UserBySession devuelve el usuario de un token vigente.
func (d *DB) UserBySession(ctx context.Context, tokenHash string) (*User, error) {
	return scanUser(d.sql.QueryRowContext(ctx, `SELECT u.id, u.email, u.name, u.password_hash, u.roles, u.cohorts, u.provider, u.created_at
		FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?`, tokenHash, now()))
}

// DeleteSession revoca un token.
func (d *DB) DeleteSession(ctx context.Context, tokenHash string) error {
	_, err := d.sql.ExecContext(ctx, "DELETE FROM sessions WHERE token_hash = ?", tokenHash)
	return err
}

// --- progreso ------------------------------------------------------------------------------

// SetProgress marca o desmarca un paso del ciclo de una sesión.
func (d *DB) SetProgress(ctx context.Context, userID, lessonID, stepID string, done bool) error {
	if !done {
		_, err := d.sql.ExecContext(ctx, "DELETE FROM progress WHERE user_id = ? AND lesson_id = ? AND step_id = ?", userID, lessonID, stepID)
		return err
	}
	_, err := d.sql.ExecContext(ctx, "INSERT OR IGNORE INTO progress (user_id, lesson_id, step_id, done_at) VALUES (?,?,?,?)",
		userID, lessonID, stepID, now())
	return err
}

// Progress devuelve step_id → fecha para una sesión y un usuario.
func (d *DB) Progress(ctx context.Context, userID, lessonID string) (map[string]time.Time, error) {
	rows, err := d.sql.QueryContext(ctx, "SELECT step_id, done_at FROM progress WHERE user_id = ? AND lesson_id = ?", userID, lessonID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[string]time.Time{}
	for rows.Next() {
		var step, at string
		if err := rows.Scan(&step, &at); err != nil {
			return nil, err
		}
		out[step] = parseTime(at)
	}
	return out, rows.Err()
}

// ProgressCount cuenta pasos hechos por sesión para un usuario (lesson_id → n).
func (d *DB) ProgressCount(ctx context.Context, userID string) (map[string]int, error) {
	rows, err := d.sql.QueryContext(ctx, "SELECT lesson_id, COUNT(*) FROM progress WHERE user_id = ? GROUP BY lesson_id", userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[string]int{}
	for rows.Next() {
		var id string
		var n int
		if err := rows.Scan(&id, &n); err != nil {
			return nil, err
		}
		out[id] = n
	}
	return out, rows.Err()
}

// ProgressByUser devuelve, para varias sesiones, user_id → lesson_id → pasos hechos.
func (d *DB) ProgressByUser(ctx context.Context, lessonIDs []string) (map[string]map[string]int, error) {
	out := map[string]map[string]int{}
	if len(lessonIDs) == 0 {
		return out, nil
	}
	args := make([]any, len(lessonIDs))
	for i, id := range lessonIDs {
		args[i] = id
	}
	q := "SELECT user_id, lesson_id, COUNT(*) FROM progress WHERE lesson_id IN (?" + strings.Repeat(",?", len(lessonIDs)-1) + ") GROUP BY user_id, lesson_id"
	rows, err := d.sql.QueryContext(ctx, q, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var uid, lid string
		var n int
		if err := rows.Scan(&uid, &lid, &n); err != nil {
			return nil, err
		}
		if out[uid] == nil {
			out[uid] = map[string]int{}
		}
		out[uid][lid] = n
	}
	return out, rows.Err()
}

// --- entregas ------------------------------------------------------------------------------

// Submission es una entrega: repo + commit, con su estado y nota.
type Submission struct {
	ID           string
	AssignmentID string
	UserID       string
	RepoURL      string
	CommitSHA    string
	Notes        string
	Status       string
	Score        *float64
	MaxScore     float64
	FeedbackMD   string
	CreatedAt    time.Time
	GradedAt     *time.Time
	RubricJSON   string // calificación por criterio (JSON); vacío = solo nota global
}

const subCols = "id, assignment_id, user_id, repo_url, commit_sha, notes, status, score, max_score, feedback_md, created_at, graded_at, rubric_json"

func scanSubmission(row interface{ Scan(...any) error }) (*Submission, error) {
	var s Submission
	var score sql.NullFloat64
	var created string
	var graded sql.NullString
	if err := row.Scan(&s.ID, &s.AssignmentID, &s.UserID, &s.RepoURL, &s.CommitSHA, &s.Notes, &s.Status, &score, &s.MaxScore, &s.FeedbackMD, &created, &graded, &s.RubricJSON); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, err
	}
	if score.Valid {
		v := score.Float64
		s.Score = &v
	}
	s.CreatedAt = parseTime(created)
	if graded.Valid {
		t := parseTime(graded.String)
		s.GradedAt = &t
	}
	return &s, nil
}

// CreateSubmission inserta una entrega en estado queued.
func (d *DB) CreateSubmission(ctx context.Context, s *Submission) error {
	if s.ID == "" {
		s.ID = NewID()
	}
	if s.Status == "" {
		s.Status = "queued"
	}
	s.CreatedAt = time.Now().UTC()
	_, err := d.sql.ExecContext(ctx, "INSERT INTO submissions (id, assignment_id, user_id, repo_url, commit_sha, notes, status, max_score, created_at) VALUES (?,?,?,?,?,?,?,?,?)",
		s.ID, s.AssignmentID, s.UserID, s.RepoURL, s.CommitSHA, s.Notes, s.Status, s.MaxScore, s.CreatedAt.Format(time.RFC3339))
	return err
}

// Submission busca por id.
func (d *DB) Submission(ctx context.Context, id string) (*Submission, error) {
	return scanSubmission(d.sql.QueryRowContext(ctx, "SELECT "+subCols+" FROM submissions WHERE id = ?", id))
}

// Submissions lista las entregas de una tarea; con userID, solo las de ese usuario.
func (d *DB) Submissions(ctx context.Context, assignmentID, userID string) ([]*Submission, error) {
	q := "SELECT " + subCols + " FROM submissions WHERE assignment_id = ?"
	args := []any{assignmentID}
	if userID != "" {
		q += " AND user_id = ?"
		args = append(args, userID)
	}
	q += " ORDER BY created_at DESC"
	rows, err := d.sql.QueryContext(ctx, q, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []*Submission{}
	for rows.Next() {
		s, err := scanSubmission(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, s)
	}
	return out, rows.Err()
}

// LatestSubmissions devuelve, para un usuario, la entrega más reciente de cada tarea.
func (d *DB) LatestSubmissions(ctx context.Context, userID string) (map[string]*Submission, error) {
	rows, err := d.sql.QueryContext(ctx, "SELECT "+subCols+" FROM submissions WHERE user_id = ? ORDER BY created_at ASC", userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[string]*Submission{}
	for rows.Next() {
		s, err := scanSubmission(rows)
		if err != nil {
			return nil, err
		}
		out[s.AssignmentID] = s // la última en orden ascendente gana
	}
	return out, rows.Err()
}

// GradeSubmission pone nota y comentarios.
func (d *DB) GradeSubmission(ctx context.Context, id string, score float64, feedback, rubricJSON string) error {
	res, err := d.sql.ExecContext(ctx, "UPDATE submissions SET status = 'graded', score = ?, feedback_md = ?, rubric_json = ?, graded_at = ? WHERE id = ?",
		score, feedback, rubricJSON, now(), id)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNotFound
	}
	return nil
}

// --- preguntas -----------------------------------------------------------------------------

// Question es un hilo de una sesión.
type Question struct {
	ID          string
	LessonID    string
	ObjectiveID string
	UserID      string
	UserName    string
	BodyMD      string
	CodePath    string
	CodeLine    int
	VideoTS     int
	Resolved    bool
	CreatedAt   time.Time
	Answers     []*Answer
}

// Answer es una respuesta a una pregunta.
type Answer struct {
	ID         string
	QuestionID string
	UserID     string
	UserName   string
	BodyMD     string
	CreatedAt  time.Time
}

// CreateQuestion inserta una pregunta.
func (d *DB) CreateQuestion(ctx context.Context, q *Question) error {
	if q.ID == "" {
		q.ID = NewID()
	}
	q.CreatedAt = time.Now().UTC()
	_, err := d.sql.ExecContext(ctx, "INSERT INTO questions (id, lesson_id, objective_id, user_id, body_md, code_path, code_line, video_ts, created_at) VALUES (?,?,?,?,?,?,?,?,?)",
		q.ID, q.LessonID, q.ObjectiveID, q.UserID, q.BodyMD, q.CodePath, q.CodeLine, q.VideoTS, q.CreatedAt.Format(time.RFC3339))
	return err
}

// Question busca una pregunta con sus respuestas.
func (d *DB) Question(ctx context.Context, id string) (*Question, error) {
	qs, err := d.questions(ctx, "q.id = ?", id)
	if err != nil {
		return nil, err
	}
	if len(qs) == 0 {
		return nil, ErrNotFound
	}
	return qs[0], nil
}

// Questions lista las preguntas de una sesión con sus respuestas.
func (d *DB) Questions(ctx context.Context, lessonID string) ([]*Question, error) {
	return d.questions(ctx, "q.lesson_id = ?", lessonID)
}

func (d *DB) questions(ctx context.Context, where string, arg any) ([]*Question, error) {
	rows, err := d.sql.QueryContext(ctx, `SELECT q.id, q.lesson_id, q.objective_id, q.user_id, u.name, q.body_md, q.code_path, q.code_line, q.video_ts, q.resolved, q.created_at
		FROM questions q JOIN users u ON u.id = q.user_id WHERE `+where+` ORDER BY q.created_at DESC`, arg)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []*Question{}
	byID := map[string]*Question{}
	for rows.Next() {
		var q Question
		var resolved int
		var created string
		if err := rows.Scan(&q.ID, &q.LessonID, &q.ObjectiveID, &q.UserID, &q.UserName, &q.BodyMD, &q.CodePath, &q.CodeLine, &q.VideoTS, &resolved, &created); err != nil {
			return nil, err
		}
		q.Resolved, q.CreatedAt, q.Answers = resolved == 1, parseTime(created), []*Answer{}
		out = append(out, &q)
		byID[q.ID] = &q
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if len(out) == 0 {
		return out, nil
	}
	ids := make([]any, len(out))
	for i, q := range out {
		ids[i] = q.ID
	}
	arows, err := d.sql.QueryContext(ctx, `SELECT a.id, a.question_id, a.user_id, u.name, a.body_md, a.created_at FROM answers a JOIN users u ON u.id = a.user_id
		WHERE a.question_id IN (?`+strings.Repeat(",?", len(ids)-1)+`) ORDER BY a.created_at ASC`, ids...)
	if err != nil {
		return nil, err
	}
	defer arows.Close()
	for arows.Next() {
		var a Answer
		var created string
		if err := arows.Scan(&a.ID, &a.QuestionID, &a.UserID, &a.UserName, &a.BodyMD, &created); err != nil {
			return nil, err
		}
		a.CreatedAt = parseTime(created)
		if q := byID[a.QuestionID]; q != nil {
			q.Answers = append(q.Answers, &a)
		}
	}
	return out, arows.Err()
}

// CreateAnswer inserta una respuesta.
func (d *DB) CreateAnswer(ctx context.Context, a *Answer) error {
	if a.ID == "" {
		a.ID = NewID()
	}
	a.CreatedAt = time.Now().UTC()
	_, err := d.sql.ExecContext(ctx, "INSERT INTO answers (id, question_id, user_id, body_md, created_at) VALUES (?,?,?,?,?)",
		a.ID, a.QuestionID, a.UserID, a.BodyMD, a.CreatedAt.Format(time.RFC3339))
	return err
}

// ResolveQuestion marca (o desmarca) una pregunta como resuelta.
func (d *DB) ResolveQuestion(ctx context.Context, id string, resolved bool) error {
	v := 0
	if resolved {
		v = 1
	}
	res, err := d.sql.ExecContext(ctx, "UPDATE questions SET resolved = ? WHERE id = ?", v, id)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNotFound
	}
	return nil
}

// UnansweredCount cuenta preguntas sin respuesta ni resolver por sesión.
func (d *DB) UnansweredCount(ctx context.Context) (map[string]int, error) {
	rows, err := d.sql.QueryContext(ctx, `SELECT lesson_id, COUNT(*) FROM questions q WHERE resolved = 0
		AND NOT EXISTS (SELECT 1 FROM answers a WHERE a.question_id = q.id) GROUP BY lesson_id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[string]int{}
	for rows.Next() {
		var id string
		var n int
		if err := rows.Scan(&id, &n); err != nil {
			return nil, err
		}
		out[id] = n
	}
	return out, rows.Err()
}

// --- evidencias del LIVE ---------------------------------------------------------------------

// PonerEvidencia registra que el alumno cumplió la escena (por el detector o por el visor). Es
// idempotente: repetir el mismo tipo no cambia nada.
func (d *DB) PonerEvidencia(ctx context.Context, userID, lessonID, escena, tipo, detalle string) error {
	_, err := d.sql.ExecContext(ctx, "INSERT OR IGNORE INTO live_evidencias (user_id, lesson_id, escena, tipo, detalle, t) VALUES (?,?,?,?,?,?)",
		userID, lessonID, escena, tipo, detalle, now())
	return err
}

// EvidenciaExiste dice si el alumno tiene alguna evidencia en la escena.
func (d *DB) EvidenciaExiste(ctx context.Context, userID, lessonID, escena string) (bool, error) {
	var n int
	err := d.sql.QueryRowContext(ctx, "SELECT COUNT(*) FROM live_evidencias WHERE user_id = ? AND lesson_id = ? AND escena = ?",
		userID, lessonID, escena).Scan(&n)
	return n > 0, err
}

// EvidenciaTipos devuelve los tipos de evidencia del alumno en una escena (vacío si ninguno).
func (d *DB) EvidenciaTipos(ctx context.Context, userID, lessonID, escena string) ([]string, error) {
	rows, err := d.sql.QueryContext(ctx, "SELECT tipo FROM live_evidencias WHERE user_id = ? AND lesson_id = ? AND escena = ? ORDER BY tipo", userID, lessonID, escena)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []string
	for rows.Next() {
		var t string
		if err := rows.Scan(&t); err != nil {
			return nil, err
		}
		out = append(out, t)
	}
	return out, rows.Err()
}

// QuitarEvidencia borra una evidencia concreta (para «deshacer» el Lo logré).
func (d *DB) QuitarEvidencia(ctx context.Context, userID, lessonID, escena, tipo string) error {
	_, err := d.sql.ExecContext(ctx, "DELETE FROM live_evidencias WHERE user_id = ? AND lesson_id = ? AND escena = ? AND tipo = ?", userID, lessonID, escena, tipo)
	return err
}

// ContarEvidencias cuenta las evidencias de un tipo que el alumno tiene en todas las sesiones.
func (d *DB) ContarEvidencias(ctx context.Context, userID, tipo string) (int, error) {
	var n int
	err := d.sql.QueryRowContext(ctx, "SELECT COUNT(*) FROM live_evidencias WHERE user_id = ? AND tipo = ?", userID, tipo).Scan(&n)
	return n, err
}

// EscenasConEvidencia lista las escenas donde el alumno tiene una evidencia de ese tipo.
func (d *DB) EscenasConEvidencia(ctx context.Context, userID, lessonID, tipo string) ([]string, error) {
	rows, err := d.sql.QueryContext(ctx, "SELECT escena FROM live_evidencias WHERE user_id = ? AND lesson_id = ? AND tipo = ? ORDER BY escena", userID, lessonID, tipo)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []string{}
	for rows.Next() {
		var e string
		if err := rows.Scan(&e); err != nil {
			return nil, err
		}
		out = append(out, e)
	}
	return out, rows.Err()
}

// --- ajustes -------------------------------------------------------------------------------

// Setting devuelve el valor guardado para una clave; ErrNotFound si nunca se guardó.
func (d *DB) Setting(ctx context.Context, key string) (string, error) {
	var v string
	err := d.sql.QueryRowContext(ctx, "SELECT value FROM settings WHERE key = ?", key).Scan(&v)
	if errors.Is(err, sql.ErrNoRows) {
		return "", ErrNotFound
	}
	return v, err
}

// SetSetting guarda (o reemplaza) el valor de una clave.
func (d *DB) SetSetting(ctx context.Context, key, value string) error {
	_, err := d.sql.ExecContext(ctx, `INSERT INTO settings (key, value, updated_at) VALUES (?,?,?)
		ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`, key, value, now())
	return err
}

// --- certificados --------------------------------------------------------------------------

// Certificate es un certificado emitido a un alumno por un curso. ID es el código público
// (CD-AAAA-XXXXXX). Snapshot congela los datos tal y como estaban al emitir. LessonID vacío es
// el certificado del curso completo; con valor, una insignia de clase (microcredencial).
type Certificate struct {
	ID         string
	UserID     string
	CourseID   string
	LessonID   string
	Tipo       string // participacion | aprobacion
	Horas      int
	Nota       string
	EmitidoPor string
	EmitidoEn  time.Time
	AnuladoEn  *time.Time
	Snapshot   string // JSON
}

// Anulado dice si el certificado fue revocado.
func (c *Certificate) Anulado() bool { return c.AnuladoEn != nil }

const certCols = "id, user_id, course_id, tipo, horas, nota, emitido_por, emitido_en, anulado_en, snapshot_json, lesson_id"

func scanCertificate(row interface{ Scan(...any) error }) (*Certificate, error) {
	var c Certificate
	var emitido string
	var anulado sql.NullString
	if err := row.Scan(&c.ID, &c.UserID, &c.CourseID, &c.Tipo, &c.Horas, &c.Nota, &c.EmitidoPor, &emitido, &anulado, &c.Snapshot, &c.LessonID); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, err
	}
	c.EmitidoEn = parseTime(emitido)
	if anulado.Valid {
		t := parseTime(anulado.String)
		c.AnuladoEn = &t
	}
	return &c, nil
}

// ErrDuplicate indica que la clave primaria ya existe.
var ErrDuplicate = errors.New("duplicado")

// CreateCertificate inserta un certificado con el id (código) ya puesto.
func (d *DB) CreateCertificate(ctx context.Context, c *Certificate) error {
	if c.EmitidoEn.IsZero() {
		c.EmitidoEn = time.Now().UTC()
	}
	if c.Snapshot == "" {
		c.Snapshot = "{}"
	}
	_, err := d.sql.ExecContext(ctx, "INSERT INTO certificates (id, user_id, course_id, tipo, horas, nota, emitido_por, emitido_en, snapshot_json, lesson_id) VALUES (?,?,?,?,?,?,?,?,?,?)",
		c.ID, c.UserID, c.CourseID, c.Tipo, c.Horas, c.Nota, c.EmitidoPor, c.EmitidoEn.Format(time.RFC3339), c.Snapshot, c.LessonID)
	if err != nil && strings.Contains(err.Error(), "UNIQUE") {
		return ErrDuplicate
	}
	return err
}

// Certificate busca por código.
func (d *DB) Certificate(ctx context.Context, id string) (*Certificate, error) {
	return scanCertificate(d.sql.QueryRowContext(ctx, "SELECT "+certCols+" FROM certificates WHERE id = ?", id))
}

// ActiveCertificate devuelve el certificado vigente (no anulado) de un alumno en un curso y, si
// lessonID no está vacío, en esa clase (lessonID vacío = el certificado del curso completo).
func (d *DB) ActiveCertificate(ctx context.Context, userID, courseID, lessonID string) (*Certificate, error) {
	return scanCertificate(d.sql.QueryRowContext(ctx, "SELECT "+certCols+" FROM certificates WHERE user_id = ? AND course_id = ? AND lesson_id = ? AND anulado_en IS NULL ORDER BY emitido_en DESC LIMIT 1", userID, courseID, lessonID))
}

// CertificatesClase lista los certificados de un curso con un ámbito concreto: lessonID vacío
// son los del curso completo; con valor, las insignias de esa clase.
func (d *DB) CertificatesClase(ctx context.Context, courseID, lessonID string) ([]*Certificate, error) {
	rows, err := d.sql.QueryContext(ctx, "SELECT "+certCols+" FROM certificates WHERE course_id = ? AND lesson_id = ? ORDER BY emitido_en DESC", courseID, lessonID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	return scanCertificates(rows)
}

// Certificates lista certificados: por curso (courseID) y/o por alumno (userID); vacío = sin filtro.
func (d *DB) Certificates(ctx context.Context, courseID, userID string) ([]*Certificate, error) {
	q := "SELECT " + certCols + " FROM certificates WHERE 1=1"
	var args []any
	if courseID != "" {
		q += " AND course_id = ?"
		args = append(args, courseID)
	}
	if userID != "" {
		q += " AND user_id = ?"
		args = append(args, userID)
	}
	q += " ORDER BY emitido_en DESC"
	rows, err := d.sql.QueryContext(ctx, q, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	return scanCertificates(rows)
}

func scanCertificates(rows *sql.Rows) ([]*Certificate, error) {
	out := []*Certificate{}
	for rows.Next() {
		c, err := scanCertificate(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

// RevokeCertificate anula un certificado; ErrNotFound si no existe o ya estaba anulado.
func (d *DB) RevokeCertificate(ctx context.Context, id string) error {
	res, err := d.sql.ExecContext(ctx, "UPDATE certificates SET anulado_en = ? WHERE id = ? AND anulado_en IS NULL", now(), id)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNotFound
	}
	return nil
}

// --- live ----------------------------------------------------------------------------------

// LiveSession es el estado del modo LIVE de una clase (una fila por lección).
type LiveSession struct {
	LessonID      string
	Estado        string
	Escena        string
	Paso          string
	Visible       bool
	Modo          string
	Mensaje       string
	IniciadaPor   string
	IniciadaEn    *time.Time
	CerradaEn     *time.Time
	ActualizadaEn time.Time
}

const liveCols = "lesson_id, estado, escena, paso, visible, modo, mensaje, iniciada_por, iniciada_en, cerrada_en, actualizada_en"

func scanLive(row interface{ Scan(...any) error }) (*LiveSession, error) {
	var s LiveSession
	var visible int
	var iniciada, cerrada, actualizada sql.NullString
	if err := row.Scan(&s.LessonID, &s.Estado, &s.Escena, &s.Paso, &visible, &s.Modo, &s.Mensaje, &s.IniciadaPor, &iniciada, &cerrada, &actualizada); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, err
	}
	s.Visible = visible == 1
	if iniciada.Valid {
		t := parseTime(iniciada.String)
		s.IniciadaEn = &t
	}
	if cerrada.Valid {
		t := parseTime(cerrada.String)
		s.CerradaEn = &t
	}
	s.ActualizadaEn = parseTime(actualizada.String)
	return &s, nil
}

// LiveSession devuelve el estado del LIVE de una lección; ErrNotFound si nunca se inició.
func (d *DB) LiveSession(ctx context.Context, lessonID string) (*LiveSession, error) {
	return scanLive(d.sql.QueryRowContext(ctx, "SELECT "+liveCols+" FROM live_sessions WHERE lesson_id = ?", lessonID))
}

// LivesActivas devuelve los ids de las lecciones con el LIVE en marcha.
func (d *DB) LivesActivas(ctx context.Context) ([]string, error) {
	rows, err := d.sql.QueryContext(ctx, "SELECT lesson_id FROM live_sessions WHERE estado = 'en_vivo' ORDER BY actualizada_en DESC")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []string{}
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		out = append(out, id)
	}
	return out, rows.Err()
}

// UpsertLiveSession guarda el estado del LIVE (crea o actualiza la fila de la lección).
func (d *DB) UpsertLiveSession(ctx context.Context, s *LiveSession) error {
	s.ActualizadaEn = time.Now().UTC()
	v := 0
	if s.Visible {
		v = 1
	}
	var iniciada, cerrada any
	if s.IniciadaEn != nil {
		iniciada = s.IniciadaEn.Format(time.RFC3339)
	}
	if s.CerradaEn != nil {
		cerrada = s.CerradaEn.Format(time.RFC3339)
	}
	_, err := d.sql.ExecContext(ctx, `INSERT INTO live_sessions (`+liveCols+`) VALUES (?,?,?,?,?,?,?,?,?,?,?)
		ON CONFLICT(lesson_id) DO UPDATE SET estado=excluded.estado, escena=excluded.escena, paso=excluded.paso,
		visible=excluded.visible, modo=excluded.modo, mensaje=excluded.mensaje, iniciada_por=excluded.iniciada_por,
		iniciada_en=excluded.iniciada_en, cerrada_en=excluded.cerrada_en, actualizada_en=excluded.actualizada_en`,
		s.LessonID, s.Estado, s.Escena, s.Paso, v, s.Modo, s.Mensaje, s.IniciadaPor, iniciada, cerrada, s.ActualizadaEn.Format(time.RFC3339))
	return err
}

// --- datos para el certificado ----------------------------------------------------------------

// DatosCertificado es el nombre completo y el correo que el alumno confirma para su certificado.
type DatosCertificado struct {
	UserID        string
	Nombre        string
	Correo        string
	ActualizadoEn time.Time
}

// DatosCertificado devuelve los datos del alumno o ErrNotFound si aún no los llenó.
func (d *DB) DatosCertificado(ctx context.Context, userID string) (*DatosCertificado, error) {
	var dc DatosCertificado
	var act string
	err := d.sql.QueryRowContext(ctx, "SELECT user_id, nombre, correo, actualizado_en FROM datos_certificado WHERE user_id = ?", userID).
		Scan(&dc.UserID, &dc.Nombre, &dc.Correo, &act)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	dc.ActualizadoEn, _ = time.Parse(time.RFC3339, act)
	return &dc, nil
}

// SetDatosCertificado crea o reemplaza los datos del alumno.
func (d *DB) SetDatosCertificado(ctx context.Context, dc *DatosCertificado) error {
	dc.ActualizadoEn = time.Now().UTC()
	_, err := d.sql.ExecContext(ctx, `INSERT INTO datos_certificado (user_id, nombre, correo, actualizado_en) VALUES (?,?,?,?)
		ON CONFLICT(user_id) DO UPDATE SET nombre = excluded.nombre, correo = excluded.correo, actualizado_en = excluded.actualizado_en`,
		dc.UserID, dc.Nombre, dc.Correo, dc.ActualizadoEn.Format(time.RFC3339))
	return err
}

// TodosDatosCertificado devuelve los datos de todos los alumnos que los llenaron, por user_id.
func (d *DB) TodosDatosCertificado(ctx context.Context) (map[string]*DatosCertificado, error) {
	rows, err := d.sql.QueryContext(ctx, "SELECT user_id, nombre, correo, actualizado_en FROM datos_certificado")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[string]*DatosCertificado{}
	for rows.Next() {
		var dc DatosCertificado
		var act string
		if err := rows.Scan(&dc.UserID, &dc.Nombre, &dc.Correo, &act); err != nil {
			return nil, err
		}
		dc.ActualizadoEn, _ = time.Parse(time.RFC3339, act)
		out[dc.UserID] = &dc
	}
	return out, rows.Err()
}
