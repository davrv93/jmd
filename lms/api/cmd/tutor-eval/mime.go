package main

// Mediciones de Mime (fase 4 del plan PLAN_MIME_CONVERSACIONAL.md):
//
//   - intenciones: acierto del enrutador de reglas (tutor.ClasificarCon) contra un juego etiquetado.
//   - seguimiento: preguntas cortas que dependen de la anterior («¿y en Windows?»). Se mide el top-3
//     buscando el mensaje tal cual y buscando la reformulación (tutor.Reformular).
//   - capturas: texto como lo devuelve el OCR de una captura. Dentro del curso debe responder (y, si el
//     caso trae fuentes, acertarlas); fuera del curso debe decir que no lo encuentra.
//   - código: pedidos por lenguaje a DeepSeek con el mismo prompt que el chat, comprobados con el runner
//     (pass@1) y con una corrección como en producción (pass tras corregir). Necesita DEEPSEEK_API_KEY y,
//     para ejecutar, -runner docker. Se corre en el servidor, no en el laptop.

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"sort"
	"strings"
	"time"

	"github.com/davrv93/jmd/lms/api/internal/codigo"
	"github.com/davrv93/jmd/lms/api/internal/runner"
	"github.com/davrv93/jmd/lms/api/internal/tutor"
	"gopkg.in/yaml.v3"
)

type casoIntencion struct {
	Msg       string `yaml:"msg"`
	Ejercicio bool   `yaml:"ejercicio"`
	Previa    string `yaml:"previa"` // intención del turno anterior del alumno (vacío = sin conversación)
	Quiero    string `yaml:"quiero"`
}

type casoSeguimiento struct {
	Previa      string   `yaml:"previa"`
	Seguimiento string   `yaml:"seguimiento"`
	Esperado    []string `yaml:"esperado"`
}

type casoCaptura struct {
	Nombre   string   `yaml:"nombre"`
	Pregunta string   `yaml:"pregunta"`
	Leido    string   `yaml:"leido"`
	Esperado []string `yaml:"esperado"`
	Fuera    bool     `yaml:"fuera"`
}

type casoCodigo struct {
	Lenguaje string `yaml:"lenguaje"`
	Pedido   string `yaml:"pedido"`
	Salida   string `yaml:"salida"` // texto que debe aparecer en stdout si se ejecuta (vacío = basta con que pase)
}

func cargarYAML(ruta string, dst any) {
	raw, err := os.ReadFile(ruta)
	salir(err)
	salir(yaml.Unmarshal(raw, dst))
}

func evalIntenciones(ruta string) {
	var juego struct {
		Casos []casoIntencion `yaml:"intenciones"`
	}
	cargarYAML(ruta, &juego)
	if len(juego.Casos) == 0 {
		return
	}
	bien := 0
	var fallos []string
	for _, c := range juego.Casos {
		var previos []tutor.Turno
		if c.Previa != "" {
			previos = []tutor.Turno{{Rol: "alumno", Intencion: tutor.Intencion(c.Previa)}, {Rol: "mime"}}
		}
		got := tutor.ClasificarCon(c.Msg, c.Ejercicio, previos)
		if string(got) == c.Quiero {
			bien++
		} else {
			fallos = append(fallos, fmt.Sprintf("  ✗ %q → %s (quiero %s)", c.Msg, got, c.Quiero))
		}
	}
	fmt.Printf("\nintenciones: %d/%d bien\n", bien, len(juego.Casos))
	for _, f := range fallos {
		fmt.Println(f)
	}
}

func evalSeguimiento(ix *tutor.Indice, ruta string) {
	var juego struct {
		Casos []casoSeguimiento `yaml:"seguimiento"`
	}
	cargarYAML(ruta, &juego)
	if len(juego.Casos) == 0 {
		return
	}
	var crudo, reform int
	for _, c := range juego.Casos {
		previos := []tutor.Turno{{Rol: "alumno", Texto: c.Previa, Consulta: c.Previa}, {Rol: "mime"}}
		q := tutor.Reformular(c.Seguimiento, previos)
		a := enTop3(ix, c.Seguimiento, c.Esperado)
		b := enTop3(ix, q, c.Esperado)
		if a {
			crudo++
		}
		if b {
			reform++
		}
		fmt.Printf("  %s→%s  %q tras %q\n", marca(a), marca(b), c.Seguimiento, c.Previa)
	}
	fmt.Printf("seguimiento: top-3 sin reformular %d/%d · reformulando %d/%d\n", crudo, len(juego.Casos), reform, len(juego.Casos))
}

func evalCapturas(ix *tutor.Indice, ruta string) {
	var juego struct {
		Casos []casoCaptura `yaml:"capturas"`
	}
	cargarYAML(ruta, &juego)
	if len(juego.Casos) == 0 {
		return
	}
	var dentro, dentroBien, fuera, fueraBien int
	fmt.Println("\ncapturas (texto OCR):")
	for _, c := range juego.Casos {
		q := ix.MejorConsultaCaptura(c.Pregunta, c.Leido)
		responde := false
		fuente := len(c.Esperado) == 0
		if q != "" {
			con := ix.Consultar(q, 3)
			responde = con.Responde
			if responde && len(c.Esperado) > 0 {
				for _, r := range con.Principal() {
					if acierta(r.F, c.Esperado) {
						fuente = true
						break
					}
				}
			}
		}
		var ok bool
		if c.Fuera {
			fuera++
			ok = !responde
			if ok {
				fueraBien++
			}
		} else {
			dentro++
			ok = responde && fuente
			if ok {
				dentroBien++
			}
		}
		fmt.Printf("  %s %-22s responde=%-5v consulta=%q\n", marca(ok), c.Nombre, responde, recorta(q, 70))
	}
	fmt.Printf("capturas: dentro del curso %d/%d · fuera del curso bien rechazadas %d/%d\n", dentroBien, dentro, fueraBien, fuera)
}

func evalCodigo(ruta, url, modelo, runtime string) {
	var juego struct {
		Casos []casoCodigo `yaml:"codigo"`
	}
	cargarYAML(ruta, &juego)
	if len(juego.Casos) == 0 {
		return
	}
	clave := strings.TrimSpace(os.Getenv("DEEPSEEK_API_KEY"))
	if clave == "" {
		fmt.Println("\ncódigo: omitido (define DEEPSEEK_API_KEY para medirlo)")
		return
	}
	rn := &runner.Runner{Runtime: runtime, Timeout: 20 * time.Second}
	fmt.Printf("\ncódigo (%s · runner %q):\n", modelo, runtime)
	type cuenta struct{ n, pass1, passFix, sinProbar int }
	por := map[string]*cuenta{}
	var lat []time.Duration
	for _, c := range juego.Casos {
		k := por[c.Lenguaje]
		if k == nil {
			k = &cuenta{}
			por[c.Lenguaje] = k
		}
		k.n++
		usuario := "Pedido del alumno:\n" + c.Pedido + "\n(Lenguaje: " + c.Lenguaje + ")"
		ini := time.Now()
		texto, err := llamarLLM(url, modelo, clave, codigo.Sistema, usuario)
		lat = append(lat, time.Since(ini))
		if err != nil {
			fmt.Printf("  ✗ %-10s %s: %v\n", c.Lenguaje, recorta(c.Pedido, 50), err)
			continue
		}
		bs := codigo.ExtraerBloques(texto)
		if len(bs) == 0 {
			fmt.Printf("  ✗ %-10s %s: sin bloque de código\n", c.Lenguaje, recorta(c.Pedido, 50))
			continue
		}
		lg := codigo.Normalizar(bs[0].Lenguaje)
		if lg == "" {
			lg = codigo.Normalizar(c.Lenguaje)
		}
		ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
		v := codigo.Verificar(ctx, rn, lg, bs[0].Codigo)
		cancel()
		pasa := func(v codigo.Verificacion) bool {
			return v.Estado == codigo.EstadoOK && (c.Salida == "" || v.Como != codigo.ComoEjecutado || strings.Contains(v.Salida, c.Salida))
		}
		res := "✗"
		switch {
		case v.Estado == codigo.EstadoSinVerificar:
			k.sinProbar++
			res = "·"
		case pasa(v):
			k.pass1++
			k.passFix++
			res = "✓"
		default:
			// Una corrección con el error real, como en el chat.
			arreglo := fmt.Sprintf("%s\n\nEste %s falló al probarlo:\n%s\n\nCódigo:\n```%s\n%s\n```\n\nDevuelve SOLO el archivo corregido completo en un bloque.",
				usuario, lg, v.Detalle+v.Salida, lg, bs[0].Codigo)
			if t2, err := llamarLLM(url, modelo, clave, codigo.Sistema, arreglo); err == nil {
				if b2 := codigo.ExtraerBloques(t2); len(b2) > 0 {
					ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
					v2 := codigo.Verificar(ctx, rn, lg, b2[0].Codigo)
					cancel()
					if pasa(v2) {
						k.passFix++
						res = "✓ tras corregir"
					}
				}
			}
		}
		fmt.Printf("  %-15s %-10s %-9s %s\n", res, c.Lenguaje, v.Como, recorta(c.Pedido, 60))
	}
	langs := make([]string, 0, len(por))
	for l := range por {
		langs = append(langs, l)
	}
	sort.Strings(langs)
	fmt.Printf("\n%-12s %5s %8s %15s %11s\n", "lenguaje", "casos", "pass@1", "tras corregir", "sin probar")
	var tn, t1, tf int
	for _, l := range langs {
		k := por[l]
		fmt.Printf("%-12s %5d %8d %15d %11d\n", l, k.n, k.pass1, k.passFix, k.sinProbar)
		tn, t1, tf = tn+k.n, t1+k.pass1, tf+k.passFix
	}
	sort.Slice(lat, func(a, b int) bool { return lat[a] < lat[b] })
	fmt.Printf("%-12s %5d %8d %15d · latencia p50 %v p95 %v\n", "total", tn, t1, tf,
		lat[len(lat)/2].Round(100*time.Millisecond), lat[len(lat)*95/100].Round(100*time.Millisecond))
}

func llamarLLM(url, modelo, clave, sistema, usuario string) (string, error) {
	cuerpo, _ := json.Marshal(map[string]any{
		"model":       modelo,
		"messages":    []map[string]string{{"role": "system", "content": sistema}, {"role": "user", "content": usuario}},
		"temperature": 0.2,
		"max_tokens":  1800,
		"stream":      false,
	})
	req, err := http.NewRequest(http.MethodPost, url, bytes.NewReader(cuerpo))
	if err != nil {
		return "", err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+clave)
	resp, err := (&http.Client{Timeout: 90 * time.Second}).Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	datos, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("HTTP %d", resp.StatusCode)
	}
	var out struct {
		Choices []struct {
			Message struct {
				Content string `json:"content"`
			} `json:"message"`
		} `json:"choices"`
	}
	if err := json.Unmarshal(datos, &out); err != nil || len(out.Choices) == 0 {
		return "", errors.New("respuesta ilegible")
	}
	return out.Choices[0].Message.Content, nil
}

func enTop3(ix *tutor.Indice, q string, esperado []string) bool {
	con := ix.Consultar(q, 3)
	if !con.Responde {
		return false
	}
	for _, r := range con.Principal() {
		if acierta(r.F, esperado) {
			return true
		}
	}
	return false
}

func marca(b bool) string {
	if b {
		return "✓"
	}
	return "✗"
}

func recorta(s string, n int) string {
	s = strings.ReplaceAll(s, "\n", " ⏎ ")
	if r := []rune(s); len(r) > n {
		return string(r[:n]) + "…"
	}
	return s
}
