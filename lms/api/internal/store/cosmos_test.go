package store

import (
	"context"
	"errors"
	"fmt"
	"path/filepath"
	"reflect"
	"sync"
	"testing"
)

func TestCosmosDrawOncePersistedUniqueAndClosed(t *testing.T) {
	ctx := context.Background()
	path := filepath.Join(t.TempDir(), "cosmos.db")
	db, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	prizes := []string{"Creative 100%", "Creative 50%", "Dev 100%", "Dev 50%", "Dev 30%", "Dev 70%", "Creative 30%", "Creative web S/10", "Dev web S/10"}
	for i := 0; i < 12; i++ {
		if err = db.CosmosRegister(ctx, CosmosEntry{Name: fmt.Sprintf("Persona %d", i), Phone: fmt.Sprintf("519%08d", i), Opinion: "opinión privada", Suggestion: "sugerencia privada"}); err != nil {
			t.Fatal(err)
		}
	}
	if err = db.CosmosRegister(ctx, CosmosEntry{Name: "Duplicado", Phone: "51900000000"}); !errors.Is(err, ErrCosmosDuplicate) {
		t.Fatalf("duplicate: %v", err)
	}
	var wg sync.WaitGroup
	var mu sync.Mutex
	wins := 0
	var saved CosmosState
	for i := 0; i < 5; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			draw, err := db.CosmosDraw(ctx, prizes)
			mu.Lock()
			defer mu.Unlock()
			if err == nil {
				wins++
				saved = draw
			} else if !errors.Is(err, ErrCosmosClosed) {
				t.Errorf("concurrent draw: %v", err)
			}
		}()
	}
	wg.Wait()
	if wins != 1 {
		t.Fatalf("successful draws: %d", wins)
	}
	seen := map[int64]bool{}
	for i, w := range saved.Winners {
		if seen[w.ID] {
			t.Fatal("winner repeated")
		}
		seen[w.ID] = true
		if w.Prize != prizes[i] || w.Phone != "" || w.Opinion != "" || w.Suggestion != "" {
			t.Fatalf("winner assignment or privacy: %+v", w)
		}
	}
	if len(seen) != 9 {
		t.Fatalf("expected 9 winners, got %d", len(seen))
	}
	if err = db.CosmosRegister(ctx, CosmosEntry{Name: "Tarde", Phone: "51999999999"}); !errors.Is(err, ErrCosmosClosed) {
		t.Fatalf("late entry: %v", err)
	}
	db.Close()
	db, err = Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	_, restored, err := db.CosmosRead(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(saved, restored) {
		t.Fatal("persisted result changed after reopen")
	}
}
func TestCosmosInsufficientEntriesDoesNotClose(t *testing.T) {
	db, err := Open(filepath.Join(t.TempDir(), "cosmos.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	ctx := context.Background()
	if _, err = db.CosmosDraw(ctx, []string{"Premio"}); !errors.Is(err, ErrCosmosEmpty) {
		t.Fatalf("empty draw: %v", err)
	}
	if err = db.CosmosRegister(ctx, CosmosEntry{Name: "Persona", Phone: "51987654321", Opinion: "bien", Suggestion: "más"}); err != nil {
		t.Fatal(err)
	}
	if _, err = db.CosmosDraw(ctx, []string{"Premio"}); err != nil {
		t.Fatal(err)
	}
}
