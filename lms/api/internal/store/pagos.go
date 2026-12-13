package store

import (
	"context"
	"database/sql"
	"errors"
	"strings"
)

// Pagos en línea (Culqi) de la inscripción por enlace. Un token de Culqi se cobra una sola vez: la columna token es
// UNIQUE y el cobro se reserva ANTES de llamar a Culqi (ReservarPago), así dos envíos del mismo token no cobran dos
// veces. La tabla se crea sola la primera vez que se usa.

// ErrPagoRepetido: ese token ya se reservó o se cobró.
var ErrPagoRepetido = errors.New("ese pago ya se procesó")

// Pago es un intento de cobro con su resultado.
type Pago struct {
	ID       string `json:"id"`
	Token    string `json:"-"`
	Grupo    string `json:"grupo"`
	Email    string `json:"email"`
	Nombre   string `json:"nombre"`
	UserID   string `json:"user_id,omitempty"`
	Monto    int    `json:"monto"` // céntimos
	Moneda   string `json:"moneda"`
	Estado   string `json:"estado"` // reservado | pagado | rechazado | error
	Cargo    string `json:"cargo,omitempty"`
	Metodo   string `json:"metodo,omitempty"` // tarjeta | yape
	Nota     string `json:"nota,omitempty"`
	CreadoEn string `json:"creado_en"`
}

func (d *DB) pagosInit(ctx context.Context) error {
	_, err := d.sql.ExecContext(ctx, `CREATE TABLE IF NOT EXISTS pagos (
		id TEXT PRIMARY KEY, token TEXT NOT NULL UNIQUE, grupo TEXT NOT NULL, email TEXT NOT NULL, nombre TEXT NOT NULL DEFAULT '',
		user_id TEXT NOT NULL DEFAULT '', monto INTEGER NOT NULL, moneda TEXT NOT NULL, estado TEXT NOT NULL, cargo TEXT NOT NULL DEFAULT '',
		metodo TEXT NOT NULL DEFAULT '', nota TEXT NOT NULL DEFAULT '', creado_en TEXT NOT NULL, actualizado_en TEXT NOT NULL);
	CREATE INDEX IF NOT EXISTS pagos_grupo ON pagos (grupo, creado_en);`)
	return err
}

// ReservarPago guarda el intento antes de cobrar. ErrPagoRepetido si el token ya está.
func (d *DB) ReservarPago(ctx context.Context, p *Pago) error {
	if err := d.pagosInit(ctx); err != nil {
		return err
	}
	p.ID, p.Estado, p.CreadoEn = NewID(), "reservado", now()
	_, err := d.sql.ExecContext(ctx, `INSERT INTO pagos (id, token, grupo, email, nombre, user_id, monto, moneda, estado, metodo, creado_en, actualizado_en)
		VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`, p.ID, p.Token, p.Grupo, p.Email, p.Nombre, p.UserID, p.Monto, p.Moneda, p.Estado, p.Metodo, p.CreadoEn, p.CreadoEn)
	if err != nil && strings.Contains(err.Error(), "UNIQUE") {
		return ErrPagoRepetido
	}
	return err
}

// CerrarPago anota el resultado del cobro.
func (d *DB) CerrarPago(ctx context.Context, id, estado, cargo, userID, nota string) error {
	_, err := d.sql.ExecContext(ctx, `UPDATE pagos SET estado = ?, cargo = ?, user_id = CASE WHEN ? = '' THEN user_id ELSE ? END, nota = ?, actualizado_en = ? WHERE id = ?`,
		estado, cargo, userID, userID, nota, now(), id)
	return err
}

// LiberarPago borra una reserva que no llegó a cobrarse (Culqi pidió 3DS o rechazó la tarjeta): el mismo token puede
// volver a intentarse, ya autenticado.
func (d *DB) LiberarPago(ctx context.Context, id string) error {
	_, err := d.sql.ExecContext(ctx, `DELETE FROM pagos WHERE id = ? AND estado = 'reservado'`, id)
	return err
}

// PagoPorToken devuelve el pago de ese token; ErrNotFound si no hay.
func (d *DB) PagoPorToken(ctx context.Context, token string) (*Pago, error) {
	if err := d.pagosInit(ctx); err != nil {
		return nil, err
	}
	return d.unPago(d.sql.QueryRowContext(ctx, `SELECT `+columnasPago+` FROM pagos WHERE token = ?`, token))
}

// Pagos devuelve los últimos n pagos, del más reciente al más antiguo.
func (d *DB) Pagos(ctx context.Context, n int) ([]Pago, error) {
	if err := d.pagosInit(ctx); err != nil {
		return nil, err
	}
	rows, err := d.sql.QueryContext(ctx, `SELECT `+columnasPago+` FROM pagos ORDER BY creado_en DESC LIMIT ?`, n)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Pago{}
	for rows.Next() {
		p, err := d.unPago(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *p)
	}
	return out, rows.Err()
}

const columnasPago = `id, token, grupo, email, nombre, user_id, monto, moneda, estado, cargo, metodo, nota, creado_en`

func (d *DB) unPago(r interface{ Scan(...any) error }) (*Pago, error) {
	var p Pago
	err := r.Scan(&p.ID, &p.Token, &p.Grupo, &p.Email, &p.Nombre, &p.UserID, &p.Monto, &p.Moneda, &p.Estado, &p.Cargo, &p.Metodo, &p.Nota, &p.CreadoEn)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	return &p, nil
}
