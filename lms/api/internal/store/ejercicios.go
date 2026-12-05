package store

import (
	"context"
	"database/sql"
	"errors"
	"time"
)

// Ejercicios autocalificados: un intento es una fila. El ejercicio vive en el contenido (exercises/*.md);
// aquí solo queda lo que contestó el alumno, la ruta de su captura, el texto del OCR y la calificación.
// La foto va a LMS_DATA_DIR/exercises/<user>/<intento>.jpg, nunca a la base ni a git.

const tablaIntentosEjercicio = `CREATE TABLE IF NOT EXISTS exercise_attempts (
	id TEXT PRIMARY KEY,
	exercise_id TEXT NOT NULL,
	course_id TEXT NOT NULL,
	user_id TEXT NOT NULL,
	answers_json TEXT NOT NULL DEFAULT '{}',
	photo_path TEXT NOT NULL DEFAULT '',
	photo_sha TEXT NOT NULL DEFAULT '',
	ocr_text TEXT NOT NULL DEFAULT '',
	score REAL NOT NULL DEFAULT 0,
	max_score REAL NOT NULL DEFAULT 0,
	status TEXT NOT NULL DEFAULT 'calificado',
	detail_json TEXT NOT NULL DEFAULT '[]',
	feedback_md TEXT NOT NULL DEFAULT '',
	reviewed_by TEXT NOT NULL DEFAULT '',
	created_at TEXT NOT NULL,
	reviewed_at TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_exattempts_user_ex ON exercise_attempts (user_id, exercise_id);
CREATE INDEX IF NOT EXISTS idx_exattempts_created ON exercise_attempts (created_at);`

// indiceFotoSHA va aparte: en una base vieja la columna photo_sha la crea migrate() antes de este índice.
const indiceFotoSHA = `CREATE INDEX IF NOT EXISTS idx_exattempts_sha ON exercise_attempts (exercise_id, photo_sha)`

// IntentoEjercicio es un intento de un alumno en un ejercicio.
type IntentoEjercicio struct {
	ID          string
	ExerciseID  string
	CourseID    string
	UserID      string
	AnswersJSON string
	PhotoPath   string
	PhotoSHA    string // sha256 de la captura ya re-codificada (vacío si no hay)
	OCRText     string
	Score       float64
	MaxScore    float64
	Status      string // calificado | pendiente_revision
	DetailJSON  string
	FeedbackMD  string
	ReviewedBy  string
	CreatedAt   time.Time
	ReviewedAt  *time.Time

	// Solo en los listados del personal.
	UserName  string
	UserEmail string
}

// MejorEjercicio resume los intentos de un alumno en un ejercicio.
type MejorEjercicio struct {
	ExerciseID string
	Intentos   int
	Mejor      float64 // mejor puntaje
	MaxScore   float64
	Status     string // estado del intento con mejor puntaje
	AttemptID  string // ese intento
	Feedback   string
	Cuando     time.Time // cuándo se hizo el último intento
	Calificado *time.Time
}

const columnasIntento = `a.id, a.exercise_id, a.course_id, a.user_id, a.answers_json, a.photo_path, a.ocr_text, a.score,
	a.max_score, a.status, a.detail_json, a.feedback_md, a.reviewed_by, a.created_at, a.reviewed_at,
	COALESCE(u.name, ''), COALESCE(u.email, '')`

type escaner interface{ Scan(dest ...any) error }

func leerIntento(r escaner) (*IntentoEjercicio, error) {
	a := &IntentoEjercicio{}
	var creado, revisado string
	if err := r.Scan(&a.ID, &a.ExerciseID, &a.CourseID, &a.UserID, &a.AnswersJSON, &a.PhotoPath, &a.OCRText, &a.Score,
		&a.MaxScore, &a.Status, &a.DetailJSON, &a.FeedbackMD, &a.ReviewedBy, &creado, &revisado, &a.UserName, &a.UserEmail); err != nil {
		return nil, err
	}
	a.CreatedAt = parseTime(creado)
	if revisado != "" {
		t := parseTime(revisado)
		a.ReviewedAt = &t
	}
	return a, nil
}

// CrearIntentoEjercicio guarda un intento ya calificado. Si a.ID está vacío lo genera; CreatedAt, también.
func (d *DB) CrearIntentoEjercicio(ctx context.Context, a *IntentoEjercicio) error {
	if a.ID == "" {
		a.ID = NewID()
	}
	if a.CreatedAt.IsZero() {
		a.CreatedAt = time.Now().UTC()
	}
	if a.AnswersJSON == "" {
		a.AnswersJSON = "{}"
	}
	if a.DetailJSON == "" {
		a.DetailJSON = "[]"
	}
	_, err := d.sql.ExecContext(ctx, `INSERT INTO exercise_attempts (id, exercise_id, course_id, user_id, answers_json, photo_path,
		photo_sha, ocr_text, score, max_score, status, detail_json, feedback_md, reviewed_by, created_at, reviewed_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, '')`,
		a.ID, a.ExerciseID, a.CourseID, a.UserID, a.AnswersJSON, a.PhotoPath, a.PhotoSHA, a.OCRText, a.Score, a.MaxScore,
		a.Status, a.DetailJSON, a.FeedbackMD, a.CreatedAt.UTC().Format(time.RFC3339))
	return err
}

// IntentoEjercicio busca un intento por id (ErrNotFound si no existe).
func (d *DB) IntentoEjercicio(ctx context.Context, id string) (*IntentoEjercicio, error) {
	a, err := leerIntento(d.sql.QueryRowContext(ctx, `SELECT `+columnasIntento+` FROM exercise_attempts a
		LEFT JOIN users u ON u.id = a.user_id WHERE a.id = ?`, id))
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrNotFound
	}
	return a, err
}

// IntentosEjercicio lista los intentos de un ejercicio, el más reciente primero. userID vacío = de todos.
func (d *DB) IntentosEjercicio(ctx context.Context, exerciseID, userID string) ([]*IntentoEjercicio, error) {
	q := `SELECT ` + columnasIntento + ` FROM exercise_attempts a LEFT JOIN users u ON u.id = a.user_id WHERE a.exercise_id = ?`
	args := []any{exerciseID}
	if userID != "" {
		q += ` AND a.user_id = ?`
		args = append(args, userID)
	}
	rows, err := d.sql.QueryContext(ctx, q+` ORDER BY a.created_at DESC, a.id DESC`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []*IntentoEjercicio{}
	for rows.Next() {
		a, err := leerIntento(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, a)
	}
	return out, rows.Err()
}

// ContarIntentosEjercicio cuenta los intentos de un alumno en un ejercicio.
func (d *DB) ContarIntentosEjercicio(ctx context.Context, exerciseID, userID string) (int, error) {
	var n int
	err := d.sql.QueryRowContext(ctx, `SELECT COUNT(*) FROM exercise_attempts WHERE exercise_id = ? AND user_id = ?`,
		exerciseID, userID).Scan(&n)
	return n, err
}

// MejoresEjercicios devuelve, por ejercicio, el mejor intento del alumno y cuántos lleva (vale el mejor).
// En empate de puntaje gana el más reciente.
func (d *DB) MejoresEjercicios(ctx context.Context, userID string) (map[string]*MejorEjercicio, error) {
	rows, err := d.sql.QueryContext(ctx, `SELECT exercise_id, id, score, max_score, status, feedback_md, created_at, reviewed_at
		FROM exercise_attempts WHERE user_id = ? ORDER BY created_at ASC, id ASC`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[string]*MejorEjercicio{}
	for rows.Next() {
		var ex, id, status, fb, creado, revisado string
		var score, max float64
		if err := rows.Scan(&ex, &id, &score, &max, &status, &fb, &creado, &revisado); err != nil {
			return nil, err
		}
		m := out[ex]
		if m == nil {
			m = &MejorEjercicio{ExerciseID: ex, Mejor: -1}
			out[ex] = m
		}
		m.Intentos++
		m.Cuando = parseTime(creado)
		if score >= m.Mejor {
			m.Mejor, m.MaxScore, m.Status, m.AttemptID, m.Feedback = score, max, status, id, fb
			m.Calificado = nil
			if revisado != "" {
				t := parseTime(revisado)
				m.Calificado = &t
			} else {
				t := parseTime(creado)
				m.Calificado = &t
			}
		}
	}
	return out, rows.Err()
}

// RevisarIntentoEjercicio fija el puntaje y el comentario del instructor y deja el intento «calificado».
func (d *DB) RevisarIntentoEjercicio(ctx context.Context, id string, score float64, feedback, revisor string) error {
	res, err := d.sql.ExecContext(ctx, `UPDATE exercise_attempts SET score = ?, feedback_md = ?, status = 'calificado',
		reviewed_by = ?, reviewed_at = ? WHERE id = ?`, score, feedback, revisor, now(), id)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNotFound
	}
	return nil
}

// FotoDeOtroAlumno dice si otro alumno ya envió, en este ejercicio, una captura idéntica (mismo sha256).
// Reusar la propia captura entre intentos es legítimo; copiar la de un compañero, no.
func (d *DB) FotoDeOtroAlumno(ctx context.Context, exerciseID, sha, userID string) (bool, error) {
	if sha == "" {
		return false, nil
	}
	var n int
	err := d.sql.QueryRowContext(ctx, `SELECT COUNT(*) FROM exercise_attempts WHERE exercise_id = ? AND photo_sha = ? AND user_id <> ?`,
		exerciseID, sha, userID).Scan(&n)
	return n > 0, err
}
