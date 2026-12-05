package codigo

import (
	"context"
	"errors"
	"os/exec"
	"strings"
	"testing"
	"time"
	"unicode/utf8"

	"github.com/davrv93/jmd/lms/api/internal/runner"
)

// ---- ExtraerBloques ----

func TestExtraerBloques(t *testing.T) {
	texto := "Mira:\n\n```tsx\nconst a = <div/>;\n```\n\ntexto\n\n~~~python\nprint(1)\n~~~\n\n```\nsin lenguaje\n```\n\n````md\n```js\ninterno\n```\n````\n\n```vue title=\"A.vue\"\n<template><p/></template>\n```\n"
	bs := ExtraerBloques(texto)
	quiero := []Bloque{
		{"tsx", "const a = <div/>;"},
		{"python", "print(1)"},
		{"", "sin lenguaje"},
		{"", "```js\ninterno\n```"}, // «md» no se verifica; la cerca interna no cierra la externa
		{"vue", "<template><p/></template>"},
	}
	if len(bs) != len(quiero) {
		t.Fatalf("bloques = %d, quiero %d: %#v", len(bs), len(quiero), bs)
	}
	for i := range quiero {
		if bs[i] != quiero[i] {
			t.Errorf("bloque %d = %#v, quiero %#v", i, bs[i], quiero[i])
		}
	}
}

func TestExtraerBloquesBordes(t *testing.T) {
	// Sin cerrar (respuesta truncada).
	if bs := ExtraerBloques("```go\nfmt.Println(1)"); len(bs) != 1 || bs[0].Lenguaje != "go" || bs[0].Codigo != "fmt.Println(1)" {
		t.Errorf("sin cerrar: %#v", bs)
	}
	// Código en línea no es bloque.
	if bs := ExtraerBloques("usa ```js``` así"); len(bs) != 0 {
		t.Errorf("en línea: %#v", bs)
	}
	// Sin bloques.
	if bs := ExtraerBloques("hola"); len(bs) != 0 {
		t.Errorf("sin bloques: %#v", bs)
	}
	// Sangría dentro de una lista y CRLF.
	bs := ExtraerBloques("1. paso\r\n   ```bash\r\n   ls -la\r\n   ```\r\n")
	if len(bs) != 1 || bs[0].Lenguaje != "bash" || bs[0].Codigo != "ls -la" {
		t.Errorf("lista: %#v", bs)
	}
	// «react» con tipos es TSX; sin tipos, JSX.
	bs = ExtraerBloques("```react\ninterface P { a: string }\nexport const X = (p: P) => <b>{p.a}</b>;\n```\n```react\nexport const Y = () => <b/>;\n```")
	if len(bs) != 2 || bs[0].Lenguaje != "tsx" || bs[1].Lenguaje != "jsx" {
		t.Errorf("react: %#v", bs)
	}
	// Cerca de ~~~ no se cierra con ```.
	bs = ExtraerBloques("~~~c\nint x;\n```\n~~~")
	if len(bs) != 1 || bs[0].Codigo != "int x;\n```" {
		t.Errorf("mezcla de cercas: %#v", bs)
	}
}

func TestNormalizar(t *testing.T) {
	casos := map[string]string{
		"PHP": "php", "js": "javascript", "JavaScript": "javascript", "mjs": "javascript",
		"node": "node", "nodejs": "node", "ts": "typescript", "TypeScript": "typescript",
		"jsx": "jsx", "react": "jsx", "tsx": "tsx", "vue": "vue", "c": "c", "gcc": "c",
		"go": "go", "golang": "go", "py": "python", "python3": "python", "sh": "bash",
		"shell": "bash", "bash": "bash", "zsh": "bash", "sql": "sql", "postgresql": "sql",
		"html": "html", "css": "css", "language-ts": "typescript",
		"": "", "rust": "", "c++": "", "json": "", "  Py  ": "python",
	}
	for in, out := range casos {
		if got := Normalizar(in); got != out {
			t.Errorf("Normalizar(%q) = %q, quiero %q", in, got, out)
		}
	}
}

// ---- PareceServidor ----

func TestPareceServidor(t *testing.T) {
	servidores := []struct{ lang, code string }{
		{"javascript", "const app = express();\napp.listen(3000);"},
		{"node", "http.createServer((q, r) => r.end('x'));"},
		{"go", "package main\nimport \"net/http\"\nfunc main() { http.ListenAndServe(\":8080\", nil) }"},
		{"javascript", "Bun.serve({ port: 3000, fetch() { return new Response('x') } })"},
		{"python", "import uvicorn\nuvicorn.run(app)"},
		{"python", "from flask import Flask\napp = Flask(__name__)"},
		{"python", "app.run(debug=True)"},
		{"python", "import socket\ns = socket.socket()"},
		{"c", "int fd = accept(s, 0, 0);"},
		{"javascript", "while (true) { tick(); }"},
		{"c", "for (;;) { work(); }"},
		{"go", "package main\nfunc main() {\n for {\n  work()\n }\n}"},
		{"python", "while True:\n    work()"},
		{"python", "nombre = input('Nombre: ')"},
		{"javascript", "const rl = require('readline').createInterface({input: process.stdin});"},
		{"c", "int n; scanf(\"%d\", &n);"},
		{"c", "char b[10]; fgets(b, 10, stdin);"},
		{"go", "var n int\nfmt.Scanln(&n)"},
		{"bash", "echo hola\nread nombre\necho $nombre"},
	}
	for _, c := range servidores {
		if !PareceServidor(c.lang, c.code) {
			t.Errorf("debería parecer servidor/interactivo (%s): %q", c.lang, c.code)
		}
	}
	normales := []struct{ lang, code string }{
		{"python", "print('hola')"},
		{"javascript", "console.log([1,2,3].map(x => x * 2));"},
		{"go", "package main\nimport \"fmt\"\nfunc main() { fmt.Println(\"hola\") }"},
		{"c", "#include <stdio.h>\nint main(void) { printf(\"hola\\n\"); return 0; }"},
		{"php", "<?php echo 'hola';"},
		{"bash", "for i in 1 2 3; do echo $i; done\nreadonly X=1"},
		{"javascript", "while (true) { if (ok()) break; }"},
		{"python", "while True:\n    if listo():\n        break"},
	}
	for _, c := range normales {
		if PareceServidor(c.lang, c.code) {
			t.Errorf("no debería parecer servidor (%s): %q", c.lang, c.code)
		}
	}
}

// ---- Verificar con un Ejecutor falso ----

type falso struct {
	disponible bool
	res        runner.Result
	err        error
	langs      []string
}

func (f *falso) Available() bool { return f.disponible }
func (f *falso) Run(_ context.Context, lang, _ string) (runner.Result, error) {
	f.langs = append(f.langs, lang)
	return f.res, f.err
}

func TestVerificarEjecuta(t *testing.T) {
	f := &falso{disponible: true, res: runner.Result{Stdout: "hola\n"}}
	v := Verificar(context.Background(), f, "py", "print('hola')")
	if v.Estado != "ok" || v.Como != "ejecutado" || v.Salida != "hola" {
		t.Errorf("ok: %#v", v)
	}
	if len(f.langs) != 1 || f.langs[0] != "python" {
		t.Errorf("lang recibido: %v", f.langs)
	}

	// JavaScript se ejecuta como node.
	f = &falso{disponible: true}
	Verificar(context.Background(), f, "js", "console.log(1)")
	if f.langs[0] != "node" {
		t.Errorf("js → %v", f.langs)
	}
	for lang, quiero := range map[string]string{"php": "php", "c": "c", "sh": "bash"} {
		f = &falso{disponible: true}
		Verificar(context.Background(), f, lang, "x")
		if f.langs[0] != quiero {
			t.Errorf("%s → %v, quiero %s", lang, f.langs, quiero)
		}
	}
}

func TestVerificarSoloComprueba(t *testing.T) {
	casos := []struct{ lang, code, runner, como string }{
		{"javascript", "app.listen(3000)", "node-check", "sintaxis"},
		{"python", "x = input()", "python-check", "sintaxis"},
		{"c", "int main(){ int n; scanf(\"%d\", &n); }", "c-check", "compilado"},
		{"php", "<?php $s = stream_socket_server('tcp://0.0.0.0:80');", "php-check", "sintaxis"},
		{"bash", "read x", "bash-check", "sintaxis"},
	}
	for _, c := range casos {
		f := &falso{disponible: true}
		v := Verificar(context.Background(), f, c.lang, c.code)
		if len(f.langs) != 1 || f.langs[0] != c.runner {
			t.Errorf("%s: runner = %v, quiero %s", c.lang, f.langs, c.runner)
		}
		if v.Estado != "ok" || v.Como != c.como || v.Salida != "" {
			t.Errorf("%s: %#v", c.lang, v)
		}
	}
}

func TestVerificarFallos(t *testing.T) {
	f := &falso{disponible: true, res: runner.Result{ExitCode: 1, Stderr: "File \"/tmp/main.py\", line 1\n  SyntaxError: x"}}
	v := Verificar(context.Background(), f, "python", "x =")
	if v.Estado != "fallo" || v.Como != "ejecutado" || !strings.Contains(v.Detalle, "SyntaxError") || strings.Contains(v.Detalle, "/tmp/") {
		t.Errorf("fallo: %#v", v)
	}

	f = &falso{disponible: true, res: runner.Result{TimedOut: true, ExitCode: 0, Stderr: "\n[se agotó el tiempo de 15s]"}}
	v = Verificar(context.Background(), f, "python", "import time\ntime.sleep(99)")
	if v.Estado != "fallo" || !strings.Contains(v.Detalle, "tiempo") {
		t.Errorf("timeout: %#v", v)
	}

	// Sin stderr: se informa el código de salida.
	f = &falso{disponible: true, res: runner.Result{ExitCode: 3}}
	if v = Verificar(context.Background(), f, "c", "x"); v.Estado != "fallo" || !strings.Contains(v.Detalle, "3") {
		t.Errorf("exit 3: %#v", v)
	}

	// Detalle largo se recorta a 600 runas.
	f = &falso{disponible: true, res: runner.Result{ExitCode: 1, Stderr: strings.Repeat("ñ", 5000)}}
	v = Verificar(context.Background(), f, "bash", "x")
	if n := utf8.RuneCountInString(v.Detalle); n > 601 {
		t.Errorf("detalle de %d runas", n)
	}

	// Error del runner → sin_verificar (y JS cae a esbuild).
	f = &falso{disponible: true, err: errors.New("docker roto")}
	if v = Verificar(context.Background(), f, "python", "print(1)"); v.Estado != "sin_verificar" {
		t.Errorf("err: %#v", v)
	}
	if v = Verificar(context.Background(), f, "javascript", "let a = 1;"); v.Estado != "ok" || v.Como != "sintaxis" {
		t.Errorf("err js: %#v", v)
	}
}

func TestVerificarSinRunner(t *testing.T) {
	for _, ej := range []Ejecutor{nil, &falso{disponible: false}, (*runner.Runner)(nil)} {
		v := Verificar(context.Background(), ej, "python", "print(1)")
		if v.Estado != "sin_verificar" || !strings.Contains(v.Detalle, "no ejecuta código") {
			t.Errorf("python sin runner: %#v", v)
		}
		if v = Verificar(context.Background(), ej, "js", "const a = (1 + 2;"); v.Estado != "fallo" || v.Como != "sintaxis" || v.Detalle == "" {
			t.Errorf("js roto sin runner: %#v", v)
		}
		if v = Verificar(context.Background(), ej, "javascript", "const a = await Promise.resolve(1); console.log(a)"); v.Estado != "ok" {
			t.Errorf("js con await sin runner: %#v", v)
		}
	}
}

func TestVerificarSinSoporte(t *testing.T) {
	for _, l := range []string{"sql", "html", "css", "", "rust"} {
		v := Verificar(context.Background(), &falso{disponible: true}, l, "algo")
		if v.Estado != "sin_verificar" || v.Detalle != "Este lenguaje no se comprueba automáticamente." {
			t.Errorf("%q: %#v", l, v)
		}
	}
	v := Verificar(context.Background(), nil, "python", strings.Repeat("a", 41<<10))
	if v.Estado != "sin_verificar" || !strings.Contains(v.Detalle, "largo") {
		t.Errorf("grande: %#v", v)
	}
	if v = Verificar(context.Background(), nil, "python", "  \n"); v.Estado != "sin_verificar" {
		t.Errorf("vacío: %#v", v)
	}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if v = Verificar(ctx, &falso{disponible: true}, "python", "print(1)"); v.Estado != "sin_verificar" {
		t.Errorf("ctx cancelado: %#v", v)
	}
}

// ---- esbuild real ----

func TestVerificarEsbuild(t *testing.T) {
	ctx := context.Background()
	ok := func(lang, code, como string) {
		t.Helper()
		if v := Verificar(ctx, nil, lang, code); v.Estado != "ok" || v.Como != como {
			t.Errorf("%s debería ser ok/%s: %#v\n%s", lang, como, v, code)
		}
	}
	mal := func(lang, code, contiene string) Verificacion {
		t.Helper()
		v := Verificar(ctx, nil, lang, code)
		if v.Estado != "fallo" || !strings.Contains(v.Detalle, contiene) {
			t.Errorf("%s debería fallar con %q: %#v", lang, contiene, v)
		}
		return v
	}

	ok("tsx", "import { useState } from 'react';\nexport function C({ n }: { n: number }) {\n  const [a, setA] = useState<number>(n);\n  return <button onClick={() => setA(a + 1)}>{a}</button>;\n}\n", "compilado")
	mal("tsx", "export function C() {\n  return <div>;\n}\n", "")
	ok("typescript", "interface A { x: number }\nconst a: A = { x: 1 };\nexport default a;", "compilado")
	mal("typescript", "const a: number = ;", "1:")
	ok("jsx", "const A = () => <p>hola</p>;", "compilado")
	mal("jsx", "const A = () => <p>hola;", "")

	// Vue.
	ok("vue", "<script setup lang=\"ts\">\nimport { ref } from 'vue'\nconst n = ref<number>(0)\n</script>\n\n<template>\n  <button @click=\"n++\">{{ n }}</button>\n</template>\n", "compilado")
	v := mal("vue", "<template>\n  <p>x</p>\n</template>\n\n<script>\nexport default {\n  data() { return { a: 1 }\n}\n</script>\n", "")
	if !strings.Contains(v.Detalle, "línea") {
		t.Errorf("vue roto sin línea: %#v", v)
	}
	ok("vue", "<template>\n  <div class=\"a\">\n    <img src=\"x.png\">\n    <MiBoton />\n    <!-- <p> -->\n  </div>\n</template>\n", "sintaxis")
	mal("vue", "<template>\n  <div>\n    <p>hola\n  </div>\n</template>\n", "se esperaba </p>")
	mal("vue", "<template>\n  <div>\n</template>\n", "no se cierra")
	mal("vue", "<style>a{}</style>", "ni <template> ni <script>")
	// «script setup» TS con tipos no debe fallar si se trata como JS por error: se detecta lang="ts".
	ok("vue", "<script lang='ts'>\nexport default { data(): { a: number } { return { a: 1 } } }\n</script>", "compilado")
}

// La línea del error de un <script> se ajusta al archivo .vue completo.
func TestVueLineaAjustada(t *testing.T) {
	sfc := "<template>\n  <p>x</p>\n</template>\n<script>\nconst a = ;\n</script>\n"
	v := Verificar(context.Background(), nil, "vue", sfc)
	if v.Estado != "fallo" || !strings.Contains(v.Detalle, "línea 5:") {
		t.Errorf("línea ajustada: %#v", v)
	}
}

// Nunca entra en pánico con basura.
func TestVerificarNoEntraEnPanico(t *testing.T) {
	basura := []string{"\x00\xff\xfe", "<<<>>>", "<template", "</template>", "<script>", strings.Repeat("<div>", 3000)}
	for _, l := range []string{"vue", "tsx", "typescript", "jsx", "javascript", "python", "c"} {
		for _, b := range basura {
			_ = Verificar(context.Background(), nil, l, b)
		}
	}
}

// ---- Integración con docker real (se omite sin docker) ----

func TestVerificarConDockerReal(t *testing.T) {
	if testing.Short() {
		t.Skip("modo corto")
	}
	if _, err := exec.LookPath("docker"); err != nil || exec.Command("docker", "info").Run() != nil {
		t.Skip("docker no disponible")
	}
	r := &runner.Runner{Runtime: "docker", Timeout: 2 * time.Minute}
	ctx := context.Background()

	v := Verificar(ctx, r, "php", "<?php echo 'hola php';")
	if v.Estado != "ok" || v.Como != "ejecutado" || strings.TrimSpace(v.Salida) != "hola php" {
		t.Errorf("php: %#v", v)
	}
	v = Verificar(ctx, r, "c", "#include <stdio.h>\nint main(void){ printf(\"hola c\\n\"); return 0; }")
	if v.Estado != "ok" || v.Como != "ejecutado" || strings.TrimSpace(v.Salida) != "hola c" {
		t.Errorf("c: %#v", v)
	}
	v = Verificar(ctx, r, "c", "int main(void){ return x; }")
	if v.Estado != "fallo" || v.Detalle == "" {
		t.Errorf("c roto: %#v", v)
	}
}

func TestVerificarGo(t *testing.T) {
	f := &falso{disponible: true}
	v := Verificar(context.Background(), f, "go", "package main\nimport \"net/http\"\nfunc main() { http.ListenAndServe(\":8080\", nil) }")
	if v.Estado != "ok" || v.Como != "sintaxis" || len(f.langs) != 0 {
		t.Errorf("servidor válido: %#v (runner %v)", v, f.langs)
	}
	if v = Verificar(context.Background(), f, "go", "func f() int { return 1 }"); v.Estado != "ok" {
		t.Errorf("sin package: %#v", v)
	}
	if v = Verificar(context.Background(), f, "go", "package main\nfunc main() { fmt.Println(\"x\" }"); v.Estado != "fallo" || !strings.Contains(v.Detalle, "main.go:2") {
		t.Errorf("sintaxis rota: %#v", v)
	}
}
