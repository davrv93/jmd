package tutor

import (
	"math"
	"sort"
	"strings"
)

// Indice es la búsqueda híbrida sobre un Corpus: BM25F en Go puro (título y texto por separado) y,
// si hay modelo, coseno con embeddings estáticos (model2vec int8). Es de solo lectura una vez
// construido: seguro para búsquedas concurrentes.
type Indice struct {
	Corpus *Corpus
	Modelo *Modelo // nil = solo BM25
	Opc    Opciones

	texto, titulo campo
	vec           [][]float32
}

// campo es un índice invertido BM25 de un campo de los fragmentos.
type campo struct {
	post     map[string][]posting
	largo    []float32
	promedio float64
}

type posting struct {
	doc int32
	tf  float32
}

func nuevoCampo(n int) campo { return campo{post: map[string][]posting{}, largo: make([]float32, n)} }

func (c *campo) agregar(doc int, terms []string) {
	tf := map[string]float32{}
	for _, t := range terms {
		tf[t]++
	}
	c.largo[doc] = float32(len(terms))
	for t, v := range tf {
		c.post[t] = append(c.post[t], posting{int32(doc), v})
	}
}

func (c *campo) cerrar() {
	var total float64
	for _, l := range c.largo {
		total += float64(l)
	}
	if len(c.largo) > 0 {
		c.promedio = math.Max(total/float64(len(c.largo)), 1)
	}
}

// Opciones de la búsqueda. Los valores por defecto salen de la evaluación del piloto
// (go run ./cmd/tutor-eval con testdata/preguntas-*.yaml).
type Opciones struct {
	K1, B      float64
	PesoTitulo float64 // peso del BM25 del título frente al del texto
	PesoVector float64 // peso del coseno en la fusión (0 = solo BM25)
	// Cobertura mínima (parte del peso IDF de la pregunta que aparece en el fragmento) para responder
	// con material escrito; las transcripciones, que hablan de todo, piden más.
	MinCobertura      float64
	MinCoberturaVideo float64
	// Banda dudosa: con cobertura entre MinCoberturaDudosa y MinCobertura se responde solo si el
	// coseno del modelo confirma que el fragmento habla de lo mismo (falta una palabra, no el tema).
	MinCoberturaDudosa float64
	MinCosenoDudosa    float64
}

func OpcionesPorDefecto() Opciones {
	return Opciones{K1: 1.2, B: 0.75, PesoTitulo: 1.5, PesoVector: 0.2, MinCobertura: 0.5, MinCoberturaVideo: 0.75,
		MinCoberturaDudosa: 0.4, MinCosenoDudosa: 0.45}
}

// NuevoIndice indexa el corpus. modelo puede ser nil.
func NuevoIndice(c *Corpus, modelo *Modelo, o Opciones) *Indice {
	n := len(c.Fragmentos)
	ix := &Indice{Corpus: c, Modelo: modelo, Opc: o, texto: nuevoCampo(n), titulo: nuevoCampo(n)}
	for i, f := range c.Fragmentos {
		ix.texto.agregar(i, Terminos(f.Texto))
		ix.titulo.agregar(i, Terminos(f.Titulo))
	}
	ix.texto.cerrar()
	ix.titulo.cerrar()
	if modelo != nil {
		ix.vec = make([][]float32, n)
		for i, f := range c.Fragmentos {
			ix.vec[i] = modelo.Embeber(f.Titulo + ". " + f.Texto)
		}
	}
	return ix
}

func (ix *Indice) idf(df int) float64 {
	n := float64(len(ix.Corpus.Fragmentos))
	return math.Log(1 + (n-float64(df)+0.5)/(float64(df)+0.5))
}

// Resultado de una búsqueda.
type Resultado struct {
	F         *Fragmento
	Puntaje   float64
	Lexico    float64
	Coseno    float64
	Cobertura float64 // parte del peso (IDF) de la pregunta que aparece en el fragmento
}

// Filtro elige qué fragmentos entran en una búsqueda (nil = todos).
type Filtro func(*Fragmento) bool

func SoloEscritos(f *Fragmento) bool { return f.Tipo != TipoVideo }
func SoloVideo(f *Fragmento) bool    { return f.Tipo == TipoVideo }

// Buscar devuelve los k mejores fragmentos que pasan el filtro.
func (ix *Indice) Buscar(q string, k int, filtro Filtro) []Resultado {
	terms := unicos(Terminos(q))
	if len(terms) > 64 {
		terms = terms[:64]
	}
	if len(terms) == 0 || len(ix.Corpus.Fragmentos) == 0 {
		return nil
	}
	o := ix.Opc
	lex := map[int32]float64{}
	tiene := map[int32]uint64{} // bit i = el fragmento contiene el término i (en título o texto)
	pesos := make([]float64, len(terms))
	var pesoTotal float64
	for i, t := range terms {
		pt, ptit := ix.texto.post[t], ix.titulo.post[t]
		// df: fragmentos con el término en cualquiera de los dos campos (aprox. por el mayor).
		w := ix.idf(max(len(pt), len(ptit)))
		pesos[i] = w
		pesoTotal += w
		for _, c := range []struct {
			c    *campo
			ps   []posting
			peso float64
		}{{&ix.texto, pt, 1}, {&ix.titulo, ptit, o.PesoTitulo}} {
			for _, p := range c.ps {
				norm := o.K1 * (1 - o.B + o.B*float64(c.c.largo[p.doc])/c.c.promedio)
				lex[p.doc] += c.peso * w * float64(p.tf) * (o.K1 + 1) / (float64(p.tf) + norm)
				tiene[p.doc] |= 1 << uint(i)
			}
		}
	}
	var qv []float32
	if ix.Modelo != nil && o.PesoVector > 0 {
		qv = ix.Modelo.Embeber(q)
		if esCero(qv) {
			qv = nil
		}
	}
	// El BM25 se normaliza al máximo de la consulta (dentro del filtro) para sumarlo con el coseno.
	maxLex := 0.0
	for d, v := range lex {
		if filtro == nil || filtro(ix.Corpus.Fragmentos[d]) {
			maxLex = math.Max(maxLex, v)
		}
	}
	cand := make([]Resultado, 0, 64)
	agregar := func(i int32) {
		f := ix.Corpus.Fragmentos[i]
		if filtro != nil && !filtro(f) {
			return
		}
		r := Resultado{F: f, Lexico: lex[i]}
		if qv != nil {
			r.Coseno = punto(qv, ix.vec[i])
		}
		l := 0.0
		if maxLex > 0 {
			l = r.Lexico / maxLex
		}
		r.Puntaje = (1-o.PesoVector)*l + o.PesoVector*math.Max(r.Coseno, 0)
		var c float64
		for b := range terms {
			if tiene[i]&(1<<uint(b)) != 0 {
				c += pesos[b]
			}
		}
		if pesoTotal > 0 {
			r.Cobertura = c / pesoTotal
		}
		cand = append(cand, r)
	}
	if qv != nil {
		for i := range ix.Corpus.Fragmentos {
			agregar(int32(i))
		}
	} else {
		for i := range lex {
			agregar(i)
		}
	}
	sort.Slice(cand, func(a, b int) bool {
		if cand[a].Puntaje != cand[b].Puntaje {
			return cand[a].Puntaje > cand[b].Puntaje
		}
		return cand[a].F.Clave < cand[b].F.Clave
	})
	if len(cand) > k {
		cand = cand[:k]
	}
	return cand
}

// Consulta es lo que decide el tutor ante una pregunta: con qué fragmentos escritos responde, qué
// minuto de una grabación cita y si de verdad hay algo en el curso.
type Consulta struct {
	Responde bool
	Escritos []Resultado // lecciones, escenas, ejemplos y tareas (lo principal)
	Video    []Resultado // la mejor ventana de una grabación, si pasa su umbral
}

// Consultar busca primero en el material escrito y aparte en las grabaciones. Las transcripciones
// hablan de todo (saludos, chistes, problemas de audio): solo se citan si cubren la pregunta mejor
// que el umbral del video, y solo responden solas si el material escrito no alcanza.
func (ix *Indice) Consultar(q string, k int) Consulta {
	var c Consulta
	esc := ix.Buscar(q, k, SoloEscritos)
	vid := ix.Buscar(q, 1, SoloVideo)
	if len(vid) > 0 && vid[0].Cobertura >= ix.Opc.MinCoberturaVideo {
		c.Video = vid
	}
	if len(esc) > 0 && ix.basta(esc[0]) {
		c.Responde, c.Escritos = true, esc
	} else if c.Video != nil {
		c.Responde = true
	}
	return c
}

func (ix *Indice) basta(r Resultado) bool {
	o := ix.Opc
	return r.Cobertura >= o.MinCobertura ||
		(ix.Modelo != nil && o.MinCoberturaDudosa > 0 && r.Cobertura >= o.MinCoberturaDudosa && r.Coseno >= o.MinCosenoDudosa)
}

// Principal: los resultados con que se responde, en orden (escritos y, si no hay, el video).
func (c Consulta) Principal() []Resultado {
	if len(c.Escritos) > 0 {
		return c.Escritos
	}
	return c.Video
}

func unicos(ts []string) []string {
	vistos := map[string]bool{}
	out := ts[:0:0]
	for _, t := range ts {
		if !vistos[t] {
			vistos[t] = true
			out = append(out, t)
		}
	}
	return out
}

func punto(a, b []float32) float64 {
	var s float32
	for i := range a {
		s += a[i] * b[i]
	}
	return float64(s)
}

func esCero(v []float32) bool {
	for _, x := range v {
		if x != 0 {
			return false
		}
	}
	return true
}

// Extracto: las frases del fragmento que más términos de la pregunta tienen (máx. ~n caracteres),
// en su orden original.
func Extracto(q, texto string, n int) string {
	terms := map[string]bool{}
	for _, t := range Terminos(q) {
		terms[t] = true
	}
	frases := partirFrases(texto)
	if len(frases) == 0 {
		return ""
	}
	type fr struct {
		i int
		p float64
	}
	var ps []fr
	for i, f := range frases {
		var p float64
		for _, t := range unicos(Terminos(f)) {
			if terms[t] {
				p++
			}
		}
		ps = append(ps, fr{i, p})
	}
	sort.SliceStable(ps, func(a, b int) bool { return ps[a].p > ps[b].p })
	elegidas := map[int]bool{}
	largo := 0
	for _, x := range ps {
		if largo > 0 && (x.p == 0 || largo+len(frases[x.i]) > n) {
			continue
		}
		elegidas[x.i] = true
		largo += len(frases[x.i])
		// Con la frase ganadora va la siguiente: suele traer el «cómo».
		if x.i+1 < len(frases) && !elegidas[x.i+1] && largo+len(frases[x.i+1]) <= n {
			elegidas[x.i+1] = true
			largo += len(frases[x.i+1])
		}
		if largo >= n*2/3 {
			break
		}
	}
	var out []string
	ultimo := -2
	for i, f := range frases {
		if !elegidas[i] {
			continue
		}
		if ultimo >= 0 && i != ultimo+1 {
			out = append(out, "…")
		}
		out = append(out, f)
		ultimo = i
	}
	s := strings.Join(out, " ")
	if len(s) > n+120 {
		s = recortar(s, n+120)
	}
	return s
}

func partirFrases(t string) []string {
	var out []string
	for _, l := range strings.Split(t, "\n") {
		l = strings.TrimSpace(l)
		if l == "" {
			continue
		}
		ini := 0
		rs := []rune(l)
		for i, r := range rs {
			if (r == '.' || r == '?' || r == '!') && i+1 < len(rs) && rs[i+1] == ' ' && i-ini > 20 {
				out = append(out, strings.TrimSpace(string(rs[ini:i+1])))
				ini = i + 1
			}
		}
		if s := strings.TrimSpace(string(rs[ini:])); s != "" {
			out = append(out, s)
		}
	}
	return out
}

func recortar(s string, n int) string {
	rs := []rune(s)
	if len(rs) <= n {
		return s
	}
	corte := string(rs[:n])
	if i := strings.LastIndex(corte, " "); i > n/2 {
		corte = corte[:i]
	}
	return corte + "…"
}
