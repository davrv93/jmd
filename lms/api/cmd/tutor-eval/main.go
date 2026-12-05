// tutor-eval mide el tutor IA contra un juego de preguntas con su fuente esperada: acierto top-1 y
// top-3, respuestas «no está en el curso» bien y mal dadas, latencia p50/p95 y memoria. No toca la
// base ni la red (salvo el banco de código, que llama a DeepSeek).
//
// Mime (conversación, capturas y código):
//
//	go run ./cmd/tutor-eval -solo-mime -mime internal/tutor/testdata/mime-programacion-agentica.yaml
//	DEEPSEEK_API_KEY=… go run ./cmd/tutor-eval -solo-mime -codigo internal/tutor/testdata/mime-codigo.yaml -runner docker
//
//	go run ./cmd/tutor-eval -cursos ../content/courses -familia programacion-agentica \
//	  -trans ~/Documents/jmd-tutor-datos/transcripciones -modelo ~/Documents/jmd-tutor-datos/modelo/potion-tutor-int8.pjge
package main

import (
	"flag"
	"fmt"
	"os"
	"runtime"
	"sort"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/davrv93/jmd/lms/api/internal/tutor"
	"gopkg.in/yaml.v3"
)

type pregunta struct {
	P        string   `yaml:"p"`
	Esperado []string `yaml:"esperado"`
	Fuera    bool     `yaml:"fuera"`
}

func main() {
	cursos := flag.String("cursos", "../content/courses", "carpeta lms/content/courses")
	familia := flag.String("familia", "programacion-agentica", "familia de cursos")
	trans := flag.String("trans", "", "carpeta con las transcripciones limpias (<lección>.vtt)")
	modelo := flag.String("modelo", "", "modelo .pjge (vacío = solo BM25)")
	preguntas := flag.String("preguntas", "internal/tutor/testdata/preguntas-programacion-agentica.yaml", "juego de preguntas")
	detalle := flag.Bool("detalle", false, "imprime el top-3 de cada pregunta con la configuración por defecto")
	mime := flag.String("mime", "", "juego de Mime: intenciones, seguimiento y capturas (YAML)")
	bancoCodigo := flag.String("codigo", "", "banco de código por lenguaje (YAML); necesita DEEPSEEK_API_KEY")
	llmURL := flag.String("llm-url", "https://api.deepseek.com/chat/completions", "endpoint chat/completions para el banco de código")
	llmModelo := flag.String("llm-modelo", "deepseek-flash", "modelo para el banco de código (el mismo del chat)")
	runtime_ := flag.String("runner", "", "docker | podman para ejecutar el código del banco (vacío = solo sintaxis donde se pueda)")
	soloMime := flag.Bool("solo-mime", false, "omite el barrido de configuraciones del buscador")
	flag.Parse()

	var juego struct {
		Preguntas []pregunta `yaml:"preguntas"`
	}
	if !*soloMime {
		raw, err := os.ReadFile(*preguntas)
		salir(err)
		salir(yaml.Unmarshal(raw, &juego))
	}

	var m0 runtime.MemStats
	runtime.GC()
	runtime.ReadMemStats(&m0)
	t0 := time.Now()
	c, err := tutor.Recolectar(*cursos, *familia, *trans)
	salir(err)
	var mod *tutor.Modelo
	if *modelo != "" {
		mod, err = tutor.CargarArchivo(*modelo)
		salir(err)
	}
	ix := tutor.NuevoIndice(c, mod, tutor.OpcionesPorDefecto())
	construir := time.Since(t0)
	var m1 runtime.MemStats
	runtime.GC()
	runtime.ReadMemStats(&m1)
	cuenta := map[string]int{}
	for _, f := range c.Fragmentos {
		cuenta[f.Tipo]++
	}
	fmt.Printf("corpus: %d cursos, %d fragmentos %v\n", len(c.Cursos), len(c.Fragmentos), cuenta)
	fmt.Printf("índice construido en %v · heap tras GC %.1f MB (Δ %.1f MB)\n", construir.Round(time.Millisecond),
		float64(m1.HeapAlloc)/1e6, (float64(m1.HeapAlloc)-float64(m0.HeapAlloc))/1e6)

	type config struct {
		nombre string
		o      func(o *tutor.Opciones)
	}
	configs := []config{
		{"bm25 sin título", func(o *tutor.Opciones) { o.PesoVector = 0; o.PesoTitulo = 0 }},
		{"bm25 sin video", func(o *tutor.Opciones) { o.PesoVector = 0; o.MinCoberturaVideo = 2 }},
	}
	for _, tit := range []float64{0.6, 1, 1.5} {
		for _, v := range []float64{0, 0.2, 0.3, 0.5} {
			if v > 0 && mod == nil {
				continue
			}
			for _, banda := range []bool{false, true} {
				if v == 0 && banda {
					continue
				}
				tit, v, banda := tit, v, banda
				n := fmt.Sprintf("t=%.1f v=%.1f", tit, v)
				if banda {
					n += " banda"
				}
				configs = append(configs, config{n, func(o *tutor.Opciones) {
					o.PesoTitulo, o.PesoVector = tit, v
					if !banda {
						o.MinCoberturaDudosa = 0
					}
				}})
			}
		}
	}
	if *soloMime {
		ix.Opc = tutor.OpcionesPorDefecto()
		if *mime != "" {
			evalIntenciones(*mime)
			evalSeguimiento(ix, *mime)
			evalCapturas(ix, *mime)
		}
		if *bancoCodigo != "" {
			evalCodigo(*bancoCodigo, *llmURL, *llmModelo, *runtime_)
		}
		return
	}
	fmt.Printf("\n%-22s %6s %6s %8s %8s %9s %9s\n", "configuración", "top1", "top3", "fuera✓", "nosé✗", "p50", "p95")
	for _, cfg := range configs {
		o := tutor.OpcionesPorDefecto()
		cfg.o(&o)
		ix.Opc = o
		r := evaluar(ix, juego.Preguntas, false)
		fmt.Printf("%-22s %6s %6s %8s %8s %9v %9v\n", cfg.nombre, r.top1, r.top3, r.fueraOK, r.nosMal, r.p50, r.p95)
	}

	// Barrido del umbral de cobertura con la configuración por defecto.
	ix.Opc = tutor.OpcionesPorDefecto()
	fmt.Printf("\numbrales de cobertura escrito/video (config. por defecto, v=%.1f):\n", ix.Opc.PesoVector)
	for _, u := range []float64{0.4, 0.5, 0.6} {
		for _, uv := range []float64{0.7, 0.75, 0.8, 0.9} {
			ix.Opc.MinCobertura, ix.Opc.MinCoberturaVideo = u, uv
			r := evaluar(ix, juego.Preguntas, false)
			fmt.Printf("  %.2f/%.2f → top1 %s · top3 %s · fuera bien %s · «no sé» indebidos %s\n", u, uv, r.top1, r.top3, r.fueraOK, r.nosMal)
		}
	}
	ix.Opc = tutor.OpcionesPorDefecto()
	if *detalle {
		evaluar(ix, juego.Preguntas, true)
	}
	var ru syscall.Rusage
	_ = syscall.Getrusage(syscall.RUSAGE_SELF, &ru)
	maxrss := float64(ru.Maxrss)
	if runtime.GOOS == "darwin" {
		maxrss /= 1e6 // bytes en macOS
	} else {
		maxrss /= 1e3 // KB en Linux
	}
	fmt.Printf("\nRSS máximo del proceso: %.1f MB\n", maxrss)
}

type resultado struct{ top1, top3, fueraOK, nosMal, p50, p95 string }

func evaluar(ix *tutor.Indice, ps []pregunta, detalle bool) resultado {
	var t1, t3, dentro, fuera, fueraOK, nosMal int
	var lat []time.Duration
	for _, p := range ps {
		ini := time.Now()
		con := ix.Consultar(p.P, 3)
		lat = append(lat, time.Since(ini))
		res := con.Principal()
		responde := con.Responde
		if p.Fuera {
			fuera++
			if !responde {
				fueraOK++
			}
		} else {
			dentro++
			if !responde {
				nosMal++
			} else {
				for i, r := range res {
					if acierta(r.F, p.Esperado) {
						if i == 0 {
							t1++
						}
						t3++
						break
					}
				}
			}
		}
		if detalle {
			marca := "  "
			if (!p.Fuera && responde && len(res) > 0 && acierta(res[0].F, p.Esperado)) || (p.Fuera && !responde) {
				marca = "✓ "
			}
			fmt.Printf("\n%s%s  (responde=%v)\n", marca, p.P, responde)
			for _, r := range append(ix.Buscar(p.P, 3, tutor.SoloEscritos), ix.Buscar(p.P, 1, tutor.SoloVideo)...) {
				fmt.Printf("     %.3f lex=%.2f cos=%.2f cob=%.2f  %s\n", r.Puntaje, r.Lexico, r.Coseno, r.Cobertura, r.F.Clave)
			}
		}
	}
	sort.Slice(lat, func(a, b int) bool { return lat[a] < lat[b] })
	pc := func(n, d int) string { return fmt.Sprintf("%d/%d", n, d) }
	return resultado{pc(t1, dentro), pc(t3, dentro), pc(fueraOK, fuera), pc(nosMal, dentro),
		lat[len(lat)/2].Round(time.Microsecond).String(), lat[len(lat)*95/100].Round(time.Microsecond).String()}
}

func acierta(f *tutor.Fragmento, esperado []string) bool {
	for _, e := range esperado {
		if strings.HasPrefix(e, "clase:") {
			if n, _ := strconv.Atoi(strings.TrimPrefix(e, "clase:")); n == f.Clase {
				return true
			}
			continue
		}
		if strings.HasPrefix(f.Clave, e) {
			return true
		}
	}
	return false
}

func salir(err error) {
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
