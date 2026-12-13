package httpapi

import (
	"context"
	"strings"
	"sync"
	"testing"
)

// aulaConClaves es el aula falsa con un archivo de claves por contenedor: entiende los tres scripts de claves.
type aulaConClaves struct {
	*aulaFalsa
	mu      sync.Mutex
	archivo map[string]string // contenedor → contenido de aula.ArchivoClaves
	scripts []string
}

func (a *aulaConClaves) ExecStdin(ctx context.Context, nombre, script string, stdin []byte) (string, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.archivo == nil {
		a.archivo = map[string]string{}
	}
	a.scripts = append(a.scripts, script)
	switch script {
	case scriptClavesLeer:
		return a.archivo[nombre], nil
	case scriptClavesEscribir:
		a.archivo[nombre] = string(stdin)
		return "", nil
	case scriptClavesBorrar:
		delete(a.archivo, nombre)
		return "", nil
	}
	return a.aulaFalsa.ExecStdin(ctx, nombre, script, stdin)
}

// unArchivo devuelve el único archivo de claves guardado (la prueba usa una sola cuenta).
func (a *aulaConClaves) unArchivo() (string, bool) {
	a.mu.Lock()
	defer a.mu.Unlock()
	for _, v := range a.archivo {
		return v, true
	}
	return "", false
}

func TestComillasShellIdaYVuelta(t *testing.T) {
	for _, v := range []string{"valor-de-prueba-123", "con espacio", `a'b`, `''`, `$HOME y $(rm -rf /) y ` + "`id`", `\n literal`, "ñandú-ü"} {
		q := comillasShell(v)
		got, ok := sinComillasShell(q)
		if !ok || got != v {
			t.Errorf("%q → %s → %q (%v)", v, q, got, ok)
		}
	}
	if _, ok := sinComillasShell(`'a'b'`); ok {
		t.Error("una comilla suelta adentro no es válida")
	}
}

func TestArchivoClavesSeLeeIgual(t *testing.T) {
	cs := []claveAlumno{{"OPENROUTER_API_KEY", "falsa-openrouter"}, {"CULQI_SECRET_KEY", "falsa-'rara' $X"}}
	txt := archivoClaves(cs)
	if !strings.HasPrefix(strings.SplitN(txt, "\n", 3)[1], "export CULQI_SECRET_KEY=") {
		t.Errorf("debe ir ordenado por nombre:\n%s", txt)
	}
	got := leerArchivoClaves(txt + "export ROTO=sin-comillas\necho hola\nexport PATH='/x'\n")
	if len(got) != 2 || got[0].Valor != "falsa-'rara' $X" || got[1].Nombre != "OPENROUTER_API_KEY" {
		t.Errorf("lectura: %+v", got)
	}
}

func TestValidarNombreClave(t *testing.T) {
	for _, n := range []string{"CULQI_SECRET_KEY", "OPENAI_API_KEY", "_X", "A1"} {
		if m := validarNombreClave(n); m != "" {
			t.Errorf("%s debe servir: %s", n, m)
		}
	}
	for _, n := range []string{"", "1ABC", "con espacio", "minusculas", "PATH", "BASH_ENV", "LD_PRELOAD", "JMD_TOKEN", "AULA_SUB", "DSH_HOME", "A-B", strings.Repeat("A", 65)} {
		if validarNombreClave(n) == "" {
			t.Errorf("%q no debe servir", n)
		}
	}
	if validarValorClave("a\nb") == "" || validarValorClave("a\tb") == "" || validarValorClave("") == "" {
		t.Error("saltos de línea, tabulaciones y vacío no sirven")
	}
	if pistaClave("corta") != "" || pistaClave("valor-inventado-abcd") != "…abcd" {
		t.Error("pista")
	}
}

func TestClavesDelAlumnoEnSuAula(t *testing.T) {
	e := newEnv(t)
	f := &aulaConClaves{aulaFalsa: &aulaFalsa{}}
	e.setAula(f)
	profe := e.login("profe@x.test", "profe1234")

	if r := e.call("GET", "/api/v1/claves", profe, false, nil, ""); r.code != 200 || len(r.body["claves"].([]any)) != 0 {
		t.Fatalf("vacío: %d %s", r.code, r.raw)
	}
	valor := "valor-inventado-para-prueba-wxyz"
	r := e.call("PUT", "/api/v1/claves", profe, false, map[string]any{"nombre": " mi_clave_secreta ", "valor": "MI_CLAVE_SECRETA=\"" + valor + "\""}, "")
	if r.code != 200 || r.body["guardada"] != "MI_CLAVE_SECRETA" {
		t.Fatalf("guardar: %d %s", r.code, r.raw)
	}
	if strings.Contains(string(r.raw), valor) {
		t.Fatal("la respuesta no debe traer el valor")
	}
	lista := r.body["claves"].([]any)
	if len(lista) != 1 || lista[0].(map[string]any)["pista"] != "…wxyz" {
		t.Errorf("lista: %s", r.raw)
	}
	if got, _ := f.unArchivo(); !strings.Contains(got, "export MI_CLAVE_SECRETA='"+valor+"'") {
		t.Errorf("archivo en el aula:\n%s", got)
	}
	for _, sc := range f.scripts {
		if strings.Contains(sc, valor) {
			t.Fatal("el valor nunca va en el script (argv), solo por stdin")
		}
	}

	// Reemplazar, agregar otra, quitar.
	e.call("PUT", "/api/v1/claves", profe, false, map[string]any{"nombre": "MI_CLAVE_SECRETA", "valor": "otro-valor-inventado-1234"}, "")
	r = e.call("PUT", "/api/v1/claves", profe, false, map[string]any{"nombre": "OTRA_API_KEY", "valor": "falsa-otra"}, "")
	if r.code != 200 || len(r.body["claves"].([]any)) != 2 || r.body["reemplazada"] != false {
		t.Fatalf("segunda: %s", r.raw)
	}
	if got, _ := f.unArchivo(); strings.Contains(got, valor) {
		t.Error("el valor viejo debe desaparecer al reemplazar")
	}
	if r := e.call("PUT", "/api/v1/claves", profe, false, map[string]any{"nombre": "PATH", "valor": "/x"}, ""); r.code != 400 {
		t.Errorf("nombre reservado: %d", r.code)
	}
	if r := e.call("DELETE", "/api/v1/claves/NO_EXISTE", profe, false, nil, ""); r.code != 404 {
		t.Errorf("quitar inexistente: %d", r.code)
	}
	e.call("DELETE", "/api/v1/claves/MI_CLAVE_SECRETA", profe, false, nil, "")
	r = e.call("DELETE", "/api/v1/claves/otra_api_key", profe, false, nil, "")
	if r.code != 200 || len(r.body["claves"].([]any)) != 0 {
		t.Fatalf("quitar todas: %d %s", r.code, r.raw)
	}
	if _, queda := f.unArchivo(); queda {
		t.Error("sin claves, el archivo se borra")
	}
}

func TestClavesSinAula503(t *testing.T) {
	e := newEnv(t)
	profe := e.login("profe@x.test", "profe1234")
	if r := e.call("GET", "/api/v1/claves", profe, false, nil, ""); r.code != 503 {
		t.Fatalf("sin motor: %d", r.code)
	}
}
