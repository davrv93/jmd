package store

import (
	"context"
	"errors"
	"path/filepath"
	"testing"
)

// Una base de antes de los trabajos gana la tabla al abrirse; cada alumno ve los suyos y los compartidos con
// su cohorte, el personal ve todos (y filtra por cohorte), y compartir y borrar responden ErrNotFound si no existe.
func TestTrabajosClaudeVisibilidad(t *testing.T) {
	ctx := context.Background()
	path := filepath.Join(t.TempDir(), "t.db")
	db, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := db.sql.Exec(`DROP TABLE claude_web_trabajos`); err != nil {
		t.Fatal(err)
	}
	db.Close()
	if db, err = Open(path); err != nil {
		t.Fatal(err)
	}
	defer db.Close()

	nuevo := func(nombre string, cohortes ...string) string {
		u := &User{Email: nombre + "@x", Name: nombre + " Pérez", Roles: []string{"student"}, Cohorts: cohortes}
		if err := db.CreateUser(ctx, u); err != nil {
			t.Fatal(err)
		}
		return u.ID
	}
	ana, beto, caro := nuevo("Ana", "g1"), nuevo("Beto", "g1"), nuevo("Caro", "g2")
	guarda := func(autor, titulo string, compartido bool, cohortes ...string) *TrabajoClaude {
		tr := &TrabajoClaude{UserID: autor, Titulo: titulo, Fase: "prototipo", Prompt: "p", HTML: "<p>ñ</p>", Modelo: "m", Compartido: compartido, Cohortes: cohortes}
		if err := db.CrearTrabajoClaude(ctx, tr); err != nil {
			t.Fatal(err)
		}
		return tr
	}
	a1 := guarda(ana, "privado de Ana", false, "g1")
	guarda(ana, "compartido de Ana", true, "g1")
	guarda(caro, "compartido de Caro", true, "g2")

	titulos := func(f FiltroTrabajosClaude) map[string]bool {
		ls, err := db.TrabajosClaude(ctx, f)
		if err != nil {
			t.Fatal(err)
		}
		m := map[string]bool{}
		for _, x := range ls {
			if x.HTML != "" {
				t.Fatalf("la lista no trae el HTML: %+v", x)
			}
			m[x.Titulo] = true
		}
		return m
	}
	if m := titulos(FiltroTrabajosClaude{ViewerID: beto, Cohortes: []string{"g1"}}); len(m) != 1 || !m["compartido de Ana"] {
		t.Fatalf("Beto ve solo el compartido de su clase: %v", m)
	}
	if m := titulos(FiltroTrabajosClaude{ViewerID: ana, Cohortes: []string{"g1"}}); len(m) != 2 {
		t.Fatalf("Ana ve los dos suyos: %v", m)
	}
	if m := titulos(FiltroTrabajosClaude{ViewerID: "sin-grupo"}); len(m) != 0 {
		t.Fatalf("sin cohorte no ve nada ajeno: %v", m)
	}
	if m := titulos(FiltroTrabajosClaude{Todos: true}); len(m) != 3 {
		t.Fatalf("personal ve todos: %v", m)
	}
	if m := titulos(FiltroTrabajosClaude{Todos: true, Cohorte: "g2"}); len(m) != 1 || !m["compartido de Caro"] {
		t.Fatalf("personal filtra por cohorte: %v", m)
	}

	got, err := db.TrabajoClaude(ctx, a1.ID)
	if err != nil || got.HTML != "<p>ñ</p>" || got.Bytes != len("<p>ñ</p>") || got.Nombre != "Ana Pérez" || got.Compartido {
		t.Fatalf("leer uno: %+v %v", got, err)
	}
	if n, _ := db.ContarTrabajosClaude(ctx, ana); n != 2 {
		t.Fatalf("contar: %d", n)
	}
	if err := db.CompartirTrabajoClaude(ctx, a1.ID, true); err != nil {
		t.Fatal(err)
	}
	if m := titulos(FiltroTrabajosClaude{ViewerID: beto, Cohortes: []string{"g1"}}); len(m) != 2 {
		t.Fatalf("tras compartir, Beto ve dos: %v", m)
	}
	if err := db.BorrarTrabajoClaude(ctx, a1.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := db.TrabajoClaude(ctx, a1.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("borrado: %v", err)
	}
	if err := db.BorrarTrabajoClaude(ctx, a1.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("borrar dos veces: %v", err)
	}
	if err := db.CompartirTrabajoClaude(ctx, "nada", true); !errors.Is(err, ErrNotFound) {
		t.Fatalf("compartir inexistente: %v", err)
	}
}
