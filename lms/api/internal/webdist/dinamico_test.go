package webdist

import (
	"io/fs"
	"os"
	"path/filepath"
	"testing"
	"testing/fstest"
)

func leer(t *testing.T, f fs.FS, n string) string {
	t.Helper()
	b, err := fs.ReadFile(f, n)
	if err != nil {
		return "ERR"
	}
	return string(b)
}

func TestDinamicoCambiaDeBuildSinReiniciar(t *testing.T) {
	raiz := t.TempDir()
	incrustado := fstest.MapFS{"index.html": {Data: []byte("viejo")}, "solo-viejo.js": {Data: []byte("x")}}
	actual := filepath.Join(raiz, "actual")
	f := Dinamico(actual, incrustado)

	// Sin carpeta: el front del binario.
	if got := leer(t, f, "index.html"); got != "viejo" {
		t.Fatalf("sin carpeta: %q", got)
	}
	for _, rel := range []string{"r1", "r2"} {
		d := filepath.Join(raiz, "releases", rel)
		os.MkdirAll(d, 0o755)
		os.WriteFile(filepath.Join(d, "index.html"), []byte(rel), 0o644)
	}
	cambiar := func(rel string) {
		tmp := actual + ".tmp"
		os.Remove(tmp)
		if err := os.Symlink(filepath.Join("releases", rel), tmp); err != nil {
			t.Fatal(err)
		}
		if err := os.Rename(tmp, actual); err != nil {
			t.Fatal(err)
		}
	}
	cambiar("r1")
	if got := leer(t, f, "index.html"); got != "r1" {
		t.Fatalf("r1: %q", got)
	}
	if got := leer(t, f, "solo-viejo.js"); got != "ERR" {
		t.Fatalf("mezcló el incrustado con el disco: %q", got)
	}
	cambiar("r2")
	if got := leer(t, f, "index.html"); got != "r2" {
		t.Fatalf("r2: %q", got)
	}
	if o := Origen(f); o != "disco:r2" {
		t.Fatalf("origen: %q", o)
	}
}
