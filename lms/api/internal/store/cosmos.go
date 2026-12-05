package store

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/json"
	"errors"
	"math/big"
	"time"
)

var ErrCosmosClosed = errors.New("las inscripciones ya cerraron")
var ErrCosmosDuplicate = errors.New("este teléfono ya participa")
var ErrCosmosEmpty = errors.New("no hay suficientes participantes")

type CosmosEntry struct {
	ID         int64  `json:"id"`
	Name       string `json:"name"`
	Phone      string `json:"phone,omitempty"`
	Opinion    string `json:"opinion,omitempty"`
	Suggestion string `json:"suggestion,omitempty"`
	Prize      string `json:"prize,omitempty"`
}
type CosmosState struct {
	Started int64         `json:"started"`
	Prize   string        `json:"prize"`
	Winners []CosmosEntry `json:"winners"`
}

func (d *DB) cosmosInit(ctx context.Context) error {
	_, err := d.sql.ExecContext(ctx, `CREATE TABLE IF NOT EXISTS cosmos_entries (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, phone TEXT NOT NULL UNIQUE, opinion TEXT NOT NULL, suggestion TEXT NOT NULL, consent_version TEXT NOT NULL DEFAULT 'cosmos-v1', created_at TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS cosmos_draw (id INTEGER PRIMARY KEY CHECK(id=1), started INTEGER NOT NULL, prize TEXT NOT NULL, winners TEXT NOT NULL);`)
	return err
}
func (d *DB) CosmosRead(ctx context.Context) ([]CosmosEntry, CosmosState, error) {
	state := CosmosState{Winners: []CosmosEntry{}}
	if err := d.cosmosInit(ctx); err != nil {
		return nil, state, err
	}
	rows, err := d.sql.QueryContext(ctx, `SELECT id,name,phone,opinion,suggestion FROM cosmos_entries ORDER BY id`)
	if err != nil {
		return nil, state, err
	}
	entries := []CosmosEntry{}
	for rows.Next() {
		var e CosmosEntry
		if err = rows.Scan(&e.ID, &e.Name, &e.Phone, &e.Opinion, &e.Suggestion); err != nil {
			rows.Close()
			return nil, state, err
		}
		entries = append(entries, e)
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return nil, state, err
	}
	var encoded string
	err = d.sql.QueryRowContext(ctx, `SELECT started,prize,winners FROM cosmos_draw WHERE id=1`).Scan(&state.Started, &state.Prize, &encoded)
	if err == nil {
		err = json.Unmarshal([]byte(encoded), &state.Winners)
	} else if errors.Is(err, sql.ErrNoRows) {
		err = nil
	}
	return entries, state, err
}
func (d *DB) CosmosRegister(ctx context.Context, e CosmosEntry) error {
	if err := d.cosmosInit(ctx); err != nil {
		return err
	}
	tx, err := d.sql.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var count int
	if err = tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM cosmos_draw`).Scan(&count); err != nil {
		return err
	}
	if count > 0 {
		return ErrCosmosClosed
	}
	if err = tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM cosmos_entries WHERE phone=?`, e.Phone).Scan(&count); err != nil {
		return err
	}
	if count > 0 {
		return ErrCosmosDuplicate
	}
	_, err = tx.ExecContext(ctx, `INSERT INTO cosmos_entries(name,phone,opinion,suggestion,created_at) VALUES(?,?,?,?,?)`, e.Name, e.Phone, e.Opinion, e.Suggestion, time.Now().UTC().Format(time.RFC3339))
	if err != nil {
		return err
	}
	return tx.Commit()
}
func (d *DB) CosmosDraw(ctx context.Context, prizes []string) (CosmosState, error) {
	state := CosmosState{}
	if err := d.cosmosInit(ctx); err != nil {
		return state, err
	}
	tx, err := d.sql.BeginTx(ctx, nil)
	if err != nil {
		return state, err
	}
	defer tx.Rollback()
	var exists int
	if err = tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM cosmos_draw`).Scan(&exists); err != nil {
		return state, err
	}
	if exists > 0 {
		return state, ErrCosmosClosed
	}
	rows, err := tx.QueryContext(ctx, `SELECT id,name FROM cosmos_entries ORDER BY id`)
	if err != nil {
		return state, err
	}
	pool := []CosmosEntry{}
	for rows.Next() {
		var e CosmosEntry
		if err = rows.Scan(&e.ID, &e.Name); err != nil {
			rows.Close()
			return state, err
		}
		pool = append(pool, e)
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return state, err
	}
	count := len(prizes)
	if count < 1 || count > len(pool) || count > 20 {
		return state, ErrCosmosEmpty
	}
	state = CosmosState{Started: time.Now().UnixMilli(), Prize: "9 premios · Creative Pack y Dev Pack", Winners: []CosmosEntry{}}
	for i := 0; i < count; i++ {
		n, err := rand.Int(rand.Reader, big.NewInt(int64(len(pool))))
		if err != nil {
			return state, err
		}
		j := int(n.Int64())
		winner := pool[j]
		winner.Prize = prizes[i]
		state.Winners = append(state.Winners, winner)
		pool = append(pool[:j], pool[j+1:]...)
	}
	encoded, err := json.Marshal(state.Winners)
	if err != nil {
		return state, err
	}
	_, err = tx.ExecContext(ctx, `INSERT INTO cosmos_draw(id,started,prize,winners) VALUES(1,?,?,?)`, state.Started, state.Prize, string(encoded))
	if err != nil {
		return state, err
	}
	return state, tx.Commit()
}
