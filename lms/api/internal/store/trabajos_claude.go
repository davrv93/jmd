package store

import (
	"context"
	"database/sql"
	"errors"
	"strings"
	"time"
)

// Trabajos de la clase del «Claude Web» (taller de Design Thinking, 12-2026): el prototipo de un solo
// archivo HTML que el alumno le pidió a Claude, guardado con su título, la fase, el prompt y el modelo. El
// autor sale de la sesión; las cohortes se copian del alumno al guardar, así «compartir con la clase» se
// refiere a la clase en la que estaba cuando lo hizo. El HTML nunca se sirve como página desde el LMS: el
// API lo devuelve dentro de un JSON y el front lo pinta en un iframe aislado.

const tablaTrabajosClaude = `CREATE TABLE IF NOT EXISTS claude_web_trabajos (
	id TEXT PRIMARY KEY, user_id TEXT NOT NULL, titulo TEXT NOT NULL, fase TEXT NOT NULL, prompt TEXT NOT NULL,
	html TEXT NOT NULL, modelo TEXT NOT NULL, compartido INTEGER NOT NULL DEFAULT 0, cohortes TEXT NOT NULL DEFAULT '[]',
	creado_en TEXT NOT NULL, actualizado_en TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS claude_web_trabajos_autor ON claude_web_trabajos (user_id, creado_en);`

// TrabajoClaude es un prototipo guardado. HTML viene vacío en las listas (solo Bytes).
type TrabajoClaude struct {
	ID            string
	UserID        string
	Nombre        string // users.name del autor
	Titulo        string
	Fase          string
	Prompt        string
	HTML          string
	Bytes         int
	Modelo        string
	Compartido    bool
	Cohortes      []string
	CreadoEn      time.Time
	ActualizadoEn time.Time
}

// FiltroTrabajosClaude: qué trabajos ve quien pregunta.
type FiltroTrabajosClaude struct {
	ViewerID string
	Cohortes []string // las del que pregunta: ve los compartidos con ellas
	Todos    bool     // personal: todos, sin importar si están compartidos
	Cohorte  string   // personal: solo los de esta cohorte ("" = todas)
	Limite   int
}

const trabajoClaudeCols = `t.id, t.user_id, COALESCE(u.name, ''), t.titulo, t.fase, t.prompt, %s, length(CAST(t.html AS BLOB)),
	t.modelo, t.compartido, t.cohortes, t.creado_en, t.actualizado_en
	FROM claude_web_trabajos t LEFT JOIN users u ON u.id = t.user_id`

func scanTrabajoClaude(row interface{ Scan(...any) error }) (*TrabajoClaude, error) {
	t := &TrabajoClaude{}
	var compartido int
	var cohortes, creado, actualizado string
	err := row.Scan(&t.ID, &t.UserID, &t.Nombre, &t.Titulo, &t.Fase, &t.Prompt, &t.HTML, &t.Bytes, &t.Modelo,
		&compartido, &cohortes, &creado, &actualizado)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	t.Compartido = compartido != 0
	t.Cohortes = parseList(cohortes)
	t.CreadoEn, t.ActualizadoEn = parseTime(creado), parseTime(actualizado)
	return t, nil
}

// CrearTrabajoClaude guarda un trabajo nuevo; pone el id y las fechas.
func (d *DB) CrearTrabajoClaude(ctx context.Context, t *TrabajoClaude) error {
	t.ID = NewID()
	ahora := now()
	v := 0
	if t.Compartido {
		v = 1
	}
	_, err := d.sql.ExecContext(ctx, `INSERT INTO claude_web_trabajos
		(id, user_id, titulo, fase, prompt, html, modelo, compartido, cohortes, creado_en, actualizado_en)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		t.ID, t.UserID, t.Titulo, t.Fase, t.Prompt, t.HTML, t.Modelo, v, jsonList(t.Cohortes), ahora, ahora)
	if err != nil {
		return err
	}
	t.CreadoEn, t.ActualizadoEn = parseTime(ahora), parseTime(ahora)
	t.Bytes = len(t.HTML)
	return nil
}

// ContarTrabajosClaude: cuántos trabajos tiene guardados el alumno (para el tope por alumno).
func (d *DB) ContarTrabajosClaude(ctx context.Context, userID string) (int, error) {
	var n int
	err := d.sql.QueryRowContext(ctx, `SELECT count(*) FROM claude_web_trabajos WHERE user_id = ?`, userID).Scan(&n)
	return n, err
}

// TrabajoClaude devuelve un trabajo con su HTML (ErrNotFound si no existe). La visibilidad la decide el API.
func (d *DB) TrabajoClaude(ctx context.Context, id string) (*TrabajoClaude, error) {
	q := `SELECT ` + strings.Replace(trabajoClaudeCols, "%s", "t.html", 1) + ` WHERE t.id = ?`
	return scanTrabajoClaude(d.sql.QueryRowContext(ctx, q, id))
}

// TrabajosClaude lista los trabajos visibles para quien pregunta, el más reciente primero, sin el HTML.
// Un alumno ve los suyos y los compartidos con alguna de sus cohortes; el personal (Todos) ve todos, y con
// Cohorte solo los de esa cohorte.
func (d *DB) TrabajosClaude(ctx context.Context, f FiltroTrabajosClaude) ([]*TrabajoClaude, error) {
	q := `SELECT ` + strings.Replace(trabajoClaudeCols, "%s", "''", 1)
	args := []any{}
	switch {
	case f.Todos && f.Cohorte != "":
		q += ` WHERE EXISTS (SELECT 1 FROM json_each(t.cohortes) j WHERE j.value = ?)`
		args = append(args, f.Cohorte)
	case f.Todos:
	default:
		q += ` WHERE t.user_id = ?`
		args = append(args, f.ViewerID)
		if len(f.Cohortes) > 0 {
			q += ` OR (t.compartido = 1 AND EXISTS (SELECT 1 FROM json_each(t.cohortes) j WHERE j.value IN (?` +
				strings.Repeat(", ?", len(f.Cohortes)-1) + `)))`
			for _, c := range f.Cohortes {
				args = append(args, c)
			}
		}
	}
	limite := f.Limite
	if limite <= 0 || limite > 500 {
		limite = 200
	}
	q += ` ORDER BY t.creado_en DESC, t.id DESC LIMIT ?`
	args = append(args, limite)
	rows, err := d.sql.QueryContext(ctx, q, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []*TrabajoClaude{}
	for rows.Next() {
		t, err := scanTrabajoClaude(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, t)
	}
	return out, rows.Err()
}

// CompartirTrabajoClaude pone o quita «compartir con la clase».
func (d *DB) CompartirTrabajoClaude(ctx context.Context, id string, compartido bool) error {
	v := 0
	if compartido {
		v = 1
	}
	res, err := d.sql.ExecContext(ctx, `UPDATE claude_web_trabajos SET compartido = ?, actualizado_en = ? WHERE id = ?`, v, now(), id)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNotFound
	}
	return nil
}

// BorrarTrabajoClaude elimina el trabajo.
func (d *DB) BorrarTrabajoClaude(ctx context.Context, id string) error {
	res, err := d.sql.ExecContext(ctx, `DELETE FROM claude_web_trabajos WHERE id = ?`, id)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNotFound
	}
	return nil
}
