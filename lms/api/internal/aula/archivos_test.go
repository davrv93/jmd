package aula

import (
	"context"
	"fmt"
	"strings"
	"testing"
)

func TestArchivosDeFiltraOrdenaYLimita(t *testing.T) {
	out := `100 20 /trabajo/informe final.pdf
300 10 /trabajo/datos/ventas.csv
400 1 /trabajo/node_modules/x.js
500 1 /trabajo/a/b/c/d.txt
200 5 /trabajo/a/reporte.xlsx
600 1 /etc/passwd
mal 1 /trabajo/x.txt`
	got := archivosDe(out)
	if len(got) != 3 {
		t.Fatalf("archivos filtrados: %+v", got)
	}
	quiero := []string{"datos/ventas.csv", "a/reporte.xlsx", "informe final.pdf"}
	for i, ruta := range quiero {
		if got[i].Ruta != ruta {
			t.Errorf("%d: %q, quiero %q", i, got[i].Ruta, ruta)
		}
	}

	var muchas strings.Builder
	for i := 0; i < 305; i++ {
		fmt.Fprintf(&muchas, "%d 1 /trabajo/f%03d.txt\n", i, i)
	}
	if n := len(archivosDe(muchas.String())); n != 300 {
		t.Fatalf("límite: %d", n)
	}
}

func TestListarArchivosUsaProfundidadYExclusiones(t *testing.T) {
	var script string
	a := &Aula{run: func(_ context.Context, args ...string) (string, error) {
		script = strings.Join(args, " ")
		return "", nil
	}}
	if _, err := a.ListarArchivos(context.Background(), "curso-x"); err != nil {
		t.Fatal(err)
	}
	for _, quiere := range []string{"-maxdepth 3", "node_modules", ".git", ".cache", ".agents", ".dsh", "head -n 300"} {
		if !strings.Contains(script, quiere) {
			t.Errorf("el listado debe contener %q: %s", quiere, script)
		}
	}
}
