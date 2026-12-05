package calificador

import (
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"math"
	"sync"
)

// Embedder convierte textos en vectores. La implementación de producción llama a Workers AI (bge-m3);
// si falla o no hay credenciales, el calificador usa similitud léxica en CPU.
type Embedder interface {
	Embed(ctx context.Context, textos []string) ([][]float64, error)
	// Modelo identifica el modelo (para el detalle del intento y para la clave del caché).
	Modelo() string
}

// Fuentes de la similitud.
const (
	FuenteEmbedding = "bge-m3"
	FuenteLexico    = "lexico"
)

// Tramos de la escala de similitud a nota (0..1): por debajo de ini vale 0, desde fin vale 1, y entre medio
// sube en línea recta. Los del embedding son los del contrato; los del respaldo léxico son más bajos porque
// el coseno de bolsas de palabras de una buena paráfrasis ronda 0,3–0,5 (calibrados en embedding_test.go).
var (
	TramoEmbedding = [2]float64{0.55, 0.85}
	TramoLexico    = [2]float64{0.10, 0.45}
)

// Escala pasa una similitud al rango 0..1 por tramos.
func Escala(sim float64, tramo [2]float64) float64 {
	switch {
	case sim <= tramo[0]:
		return 0
	case sim >= tramo[1]:
		return 1
	}
	return (sim - tramo[0]) / (tramo[1] - tramo[0])
}

// Coseno es la similitud coseno de dos vectores (0 si alguno es nulo o de otro largo).
func Coseno(a, b []float64) float64 {
	if len(a) != len(b) || len(a) == 0 {
		return 0
	}
	var dot, na, nb float64
	for i := range a {
		dot += a[i] * b[i]
		na += a[i] * a[i]
		nb += b[i] * b[i]
	}
	if na == 0 || nb == 0 {
		return 0
	}
	return dot / (math.Sqrt(na) * math.Sqrt(nb))
}

// SimilitudLexica es el coseno TF-IDF entre la respuesta y la mejor respuesta modelo. El IDF se calcula
// sobre las respuestas modelo (un término que aparece en todas pesa 1; uno que solo está en una, más), y
// las fichas son raíces de 5 letras sin palabras vacías. Es determinista y no necesita red.
func SimilitudLexica(referencias []string, respuesta string) float64 {
	docs := make([][]string, len(referencias))
	df := map[string]int{}
	for i, r := range referencias {
		docs[i] = fichas(r)
		vistas := map[string]bool{}
		for _, f := range docs[i] {
			if !vistas[f] {
				vistas[f] = true
				df[f]++
			}
		}
	}
	idf := func(t string) float64 {
		if n := df[t]; n > 0 {
			return 1 + math.Log(float64(len(docs))/float64(n))
		}
		return 1
	}
	vector := func(fs []string) map[string]float64 {
		tf := map[string]float64{}
		for _, f := range fs {
			tf[f]++
		}
		for t, n := range tf {
			tf[t] = (1 + math.Log(n)) * idf(t)
		}
		return tf
	}
	cos := func(a, b map[string]float64) float64 {
		var dot, na, nb float64
		for t, v := range a {
			na += v * v
			dot += v * b[t]
		}
		for _, v := range b {
			nb += v * v
		}
		if na == 0 || nb == 0 {
			return 0
		}
		return dot / (math.Sqrt(na) * math.Sqrt(nb))
	}
	resp := vector(fichas(respuesta))
	var mejor float64
	for _, d := range docs {
		if s := cos(vector(d), resp); s > mejor {
			mejor = s
		}
	}
	return mejor
}

// Similitud mide cuánto se parece la respuesta a las respuestas modelo: con embedding si el Embedder
// responde, y si no (nil, sin credenciales, error de red) con el respaldo léxico. Devuelve la similitud
// ya pasada a 0..1 por tramos y la fuente usada.
func Similitud(ctx context.Context, emb Embedder, referencias []string, respuesta string) (nota float64, fuente string) {
	if emb != nil {
		vs, err := emb.Embed(ctx, append(append([]string{}, referencias...), respuesta))
		if err == nil && len(vs) == len(referencias)+1 {
			var mejor float64
			for i := range referencias {
				if s := Coseno(vs[i], vs[len(vs)-1]); s > mejor {
					mejor = s
				}
			}
			return Escala(mejor, TramoEmbedding), FuenteEmbedding
		}
	}
	return Escala(SimilitudLexica(referencias, respuesta), TramoLexico), FuenteLexico
}

// ConCache envuelve un Embedder y recuerda los vectores de los textos ya vistos (las respuestas modelo se
// repiten en cada intento): una llamada solo pide los que faltan. El caché es acotado.
type ConCache struct {
	E   Embedder
	Max int // máximo de vectores guardados (por defecto 2000)

	mu sync.Mutex
	m  map[[32]byte][]float64
}

func (c *ConCache) Modelo() string { return c.E.Modelo() }

func (c *ConCache) Embed(ctx context.Context, textos []string) ([][]float64, error) {
	if c.E == nil {
		return nil, errors.New("sin embedder")
	}
	clave := func(t string) [32]byte { return sha256.Sum256([]byte(c.E.Modelo() + "\x00" + t)) }
	out := make([][]float64, len(textos))
	var faltan []string
	var donde []int
	c.mu.Lock()
	for i, t := range textos {
		if v, ok := c.m[clave(t)]; ok {
			out[i] = v
		} else {
			faltan = append(faltan, t)
			donde = append(donde, i)
		}
	}
	c.mu.Unlock()
	if len(faltan) == 0 {
		return out, nil
	}
	vs, err := c.E.Embed(ctx, faltan)
	if err != nil {
		return nil, err
	}
	if len(vs) != len(faltan) {
		return nil, fmt.Errorf("el modelo devolvió %d vectores para %d textos", len(vs), len(faltan))
	}
	max := c.Max
	if max == 0 {
		max = 2000
	}
	c.mu.Lock()
	if c.m == nil || len(c.m)+len(vs) > max {
		c.m = map[[32]byte][]float64{}
	}
	for k, i := range donde {
		out[i] = vs[k]
		c.m[clave(faltan[k])] = vs[k]
	}
	c.mu.Unlock()
	return out, nil
}
