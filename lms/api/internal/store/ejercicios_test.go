package store

import (
	"context"
	"path/filepath"
	"testing"
	"time"
)

// La tabla se crea al abrir (también en una base vieja), los intentos se listan del más nuevo al más viejo,
// vale el mejor puntaje y la revisión del instructor lo cambia.
func TestIntentosEjercicio(t *testing.T) {
	ctx := context.Background()
	path := filepath.Join(t.TempDir(), "e.db")
	db, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := db.sql.Exec(`DROP TABLE exercise_attempts`); err != nil {
		t.Fatal(err)
	}
	db.Close()
	db, err = Open(path) // base «vieja»: gana la tabla al abrir
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()

	ana := &User{Email: "ana@x", Name: "Ana", Roles: []string{"student"}}
	beto := &User{Email: "beto@x", Name: "Beto", Roles: []string{"student"}}
	for _, u := range []*User{ana, beto} {
		if err := db.CreateUser(ctx, u); err != nil {
			t.Fatal(err)
		}
	}
	base := time.Date(2026, 12, 5, 10, 0, 0, 0, time.UTC)
	nuevo := func(user *User, score float64, status string, min int) *IntentoEjercicio {
		a := &IntentoEjercicio{ExerciseID: "e1", CourseID: "c", UserID: user.ID, Score: score, MaxScore: 20, Status: status,
			CreatedAt: base.Add(time.Duration(min) * time.Minute)}
		if err := db.CrearIntentoEjercicio(ctx, a); err != nil {
			t.Fatal(err)
		}
		return a
	}
	a1 := nuevo(ana, 8, "calificado", 0)
	a2 := nuevo(ana, 15, "pendiente_revision", 1)
	nuevo(ana, 12, "calificado", 2)
	nuevo(beto, 5, "calificado", 3)

	if n, _ := db.ContarIntentosEjercicio(ctx, "e1", ana.ID); n != 3 {
		t.Errorf("intentos de Ana: %d", n)
	}
	lista, err := db.IntentosEjercicio(ctx, "e1", ana.ID)
	if err != nil || len(lista) != 3 || lista[0].Score != 12 || lista[2].ID != a1.ID {
		t.Fatalf("lista de Ana: %v %v", lista, err)
	}
	if lista[0].UserName != "Ana" {
		t.Errorf("nombre: %q", lista[0].UserName)
	}
	todos, _ := db.IntentosEjercicio(ctx, "e1", "")
	if len(todos) != 4 || todos[0].UserName != "Beto" {
		t.Errorf("todos: %d", len(todos))
	}

	mejores, err := db.MejoresEjercicios(ctx, ana.ID)
	if err != nil {
		t.Fatal(err)
	}
	m := mejores["e1"]
	if m == nil || m.Mejor != 15 || m.Intentos != 3 || m.Status != "pendiente_revision" || m.AttemptID != a2.ID {
		t.Fatalf("mejor: %+v", m)
	}

	// El instructor califica la pendiente a mano.
	if err := db.RevisarIntentoEjercicio(ctx, a2.ID, 18, "Bien la captura.", "profe"); err != nil {
		t.Fatal(err)
	}
	r, err := db.IntentoEjercicio(ctx, a2.ID)
	if err != nil || r.Score != 18 || r.Status != "calificado" || r.ReviewedAt == nil || r.ReviewedBy != "profe" || r.FeedbackMD != "Bien la captura." {
		t.Fatalf("revisado: %+v %v", r, err)
	}
	if err := db.RevisarIntentoEjercicio(ctx, "no-existe", 1, "", "profe"); err != ErrNotFound {
		t.Errorf("revisar un intento inexistente: %v", err)
	}
	if _, err := db.IntentoEjercicio(ctx, "no-existe"); err != ErrNotFound {
		t.Errorf("buscar un intento inexistente: %v", err)
	}
}
