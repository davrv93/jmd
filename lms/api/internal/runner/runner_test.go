package runner

import (
	"context"
	"os/exec"
	"slices"
	"strings"
	"testing"
	"time"
)

func TestNormalize(t *testing.T) {
	casos := map[string]string{
		"py": "python", "Python3": "python", "js": "node", "JavaScript": "node", "nodejs": "node",
		"sh": "bash", "shell": "bash", "golang": "go", "PHP": "php", "c": "c", "GCC": "c",
		"py-check": "python-check", "js-check": "node-check", "php-check": "php-check",
		"gcc-check": "c-check", "golang-check": "go-check",
	}
	for in, out := range casos {
		if got := normalize(in); got != out {
			t.Errorf("normalize(%q) = %q, quiero %q", in, got, out)
		}
	}
}

func TestLenguajesPublicos(t *testing.T) {
	ls := Languages()
	for _, l := range []string{"bash", "python", "node", "go", "php", "c"} {
		if !slices.Contains(ls, l) {
			t.Errorf("Languages() debería incluir %q: %v", l, ls)
		}
		if !Supported(l) {
			t.Errorf("Supported(%q) debería ser true", l)
		}
	}
	for _, l := range ls {
		if strings.HasSuffix(l, "-check") {
			t.Errorf("Languages() no debe incluir %q", l)
		}
	}
	// El endpoint público valida con Supported: las variantes -check quedan fuera.
	for k := range checks {
		if Supported(k) {
			t.Errorf("Supported(%q) debe ser false (solo uso interno)", k)
		}
		if _, ok := lookup(k); !ok {
			t.Errorf("lookup(%q) debería resolver la variante interna", k)
		}
	}
	if Supported("rust") {
		t.Error("rust no está soportado")
	}
	// Todo lenguaje público tiene su variante de comprobación, salvo los alias de bash.
	for _, l := range ls {
		if _, ok := checks[l+"-check"]; !ok {
			t.Errorf("falta la variante %s-check", l)
		}
	}
}

func TestPHPyCConfigurados(t *testing.T) {
	if l := supported["php"]; l.image != "php:8.3-cli-alpine" || !strings.Contains(l.script, "php /tmp/main.php") {
		t.Errorf("php: %#v", l)
	}
	if l := supported["c"]; l.image != "gcc:13" || !strings.Contains(l.script, "gcc -Wall -O0 -o /tmp/a.out /tmp/main.c") || !strings.HasSuffix(l.script, "/tmp/a.out") {
		t.Errorf("c: %#v", l)
	}
}

func TestRunSinConfigurar(t *testing.T) {
	var r *Runner
	if r.Available() {
		t.Error("nil no debe estar disponible")
	}
	if _, err := (&Runner{}).Run(context.Background(), "php", "x"); err != ErrUnavailable {
		t.Errorf("err = %v", err)
	}
	if _, err := (&Runner{Runtime: "docker-que-no-existe"}).Run(context.Background(), "rust", "x"); err == nil {
		t.Error("rust debería dar error de lenguaje no soportado")
	}
}

// Con docker real: PHP y C se ejecutan; las variantes -check detectan errores sin ejecutar.
func TestRunDockerPHPyC(t *testing.T) {
	if testing.Short() {
		t.Skip("modo corto")
	}
	if _, err := exec.LookPath("docker"); err != nil || exec.Command("docker", "info").Run() != nil {
		t.Skip("docker no disponible")
	}
	r := &Runner{Runtime: "docker", Timeout: 2 * time.Minute}
	ctx := context.Background()

	res, err := r.Run(ctx, "php", "<?php echo 'hola';")
	if err != nil || res.ExitCode != 0 || strings.TrimSpace(res.Stdout) != "hola" {
		t.Errorf("php: %#v %v", res, err)
	}
	res, err = r.Run(ctx, "c", "#include <stdio.h>\nint main(void){ puts(\"hola\"); return 0; }")
	if err != nil || res.ExitCode != 0 || strings.TrimSpace(res.Stdout) != "hola" {
		t.Errorf("c: %#v %v", res, err)
	}
	if res, _ = r.Run(ctx, "php-check", "<?php echo ;"); res.ExitCode == 0 {
		t.Errorf("php-check debería fallar: %#v", res)
	}
	if res, _ = r.Run(ctx, "c-check", "int main(void){ return x; }"); res.ExitCode == 0 {
		t.Errorf("c-check debería fallar: %#v", res)
	}
	if res, _ = r.Run(ctx, "python-check", "def f(:\n"); res.ExitCode == 0 {
		t.Errorf("python-check debería fallar: %#v", res)
	}
	if res, _ = r.Run(ctx, "node-check", "const a = ;"); res.ExitCode == 0 {
		t.Errorf("node-check debería fallar: %#v", res)
	}
	if res, _ = r.Run(ctx, "go-check", "package main\nfunc main() { x }\n"); res.ExitCode == 0 {
		t.Errorf("go-check debería fallar: %#v", res)
	}
}
