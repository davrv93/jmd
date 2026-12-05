package tutor

import (
	"crypto/sha1"
	"fmt"
	"html"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"

	"gopkg.in/yaml.v3"
)

// Tipos de fragmento.
const (
	TipoLeccion = "leccion" // sección del .md de la lección
	TipoEscena  = "escena"  // diapositiva del modo LIVE (escena.html + comandos de escena.yaml)
	TipoEjemplo = "ejemplo"
	TipoTarea   = "tarea"
	TipoVideo   = "video" // ventana de la transcripción de Zoom (limpia)
)

// Fragmento es la unidad que se busca y se cita.
type Fragmento struct {
	Clave  string // canónica e independiente del grupo: «leccion/02/1-apertura-que-es-edge-ai/0»
	Tipo   string
	Clase  int    // número de la sesión (1, 2, 3…; 0 = sin sesión)
	Titulo string // «Qué es un agente», «1. Apertura: qué es Edge AI»
	Texto  string
	// Para la cita: en qué curso y lección está cada versión. Con la misma clave en varios grupos se
	// guarda la versión del grupo más reciente y aquí todos los grupos que la tienen.
	Lecciones map[string]string // curso → id de lección (o de ejemplo/tarea)
	// Solo video: grabación de qué curso/lección y segundo de inicio.
	Curso   string
	Leccion string
	Segundo int
	Marcas  []Marca // dónde empieza cada línea de la transcripción dentro de Texto
}

// Marca: la línea de la transcripción que empieza en el byte Ini de Texto se dijo en el segundo Seg.
type Marca struct {
	Ini, Seg int
}

// SegundoDe devuelve el segundo de la línea de la ventana que más términos comparte con la
// pregunta (para citar «minuto 12» y no el inicio de la ventana).
func (f *Fragmento) SegundoDe(pregunta string) int {
	if len(f.Marcas) == 0 {
		return f.Segundo
	}
	q := map[string]bool{}
	for _, t := range Terminos(pregunta) {
		q[t] = true
	}
	mejor, seg := -1, f.Segundo
	for i, m := range f.Marcas {
		fin := len(f.Texto)
		if i+1 < len(f.Marcas) {
			fin = f.Marcas[i+1].Ini
		}
		n := 0
		for _, t := range unicos(Terminos(f.Texto[m.Ini:fin])) {
			if q[t] {
				n++
			}
		}
		if n > mejor {
			mejor, seg = n, m.Seg
		}
	}
	return seg
}

// Corpus son los fragmentos de una familia de cursos (p. ej. programacion-agentica y sus grupos).
type Corpus struct {
	Familia    string
	Cursos     []string                  // ids, del grupo más reciente al más antiguo
	Leccion    map[string]map[int]string // curso → número de sesión → id de lección
	Titulos    map[string]string         // id de lección → título
	Fragmentos []*Fragmento
}

// Familia de un curso: el id sin el sufijo de grupo («programacion-agentica-g10» → «programacion-agentica»).
var reGrupo = regexp.MustCompile(`-g(\d+)$`)

func Familia(cursoID string) string { return reGrupo.ReplaceAllString(cursoID, "") }

func numeroGrupo(cursoID string) int {
	if m := reGrupo.FindStringSubmatch(cursoID); m != nil {
		n, _ := strconv.Atoi(m[1])
		return n
	}
	return 1
}

type frente struct {
	ID        string     `yaml:"id"`
	Title     string     `yaml:"title"`
	Summary   string     `yaml:"summary"`
	Lesson    string     `yaml:"lesson"`
	Published *bool      `yaml:"published"`
	StartsAt  *time.Time `yaml:"starts_at"`
	Rubric    []struct {
		Criterion string `yaml:"criterion"`
	} `yaml:"rubric"`
}

type escenaYAML struct {
	ID       string `yaml:"id"`
	Titulo   string `yaml:"titulo"`
	Oculta   bool   `yaml:"oculta"`
	Comandos []struct {
		Titulo string `yaml:"titulo"`
		Cmd    string `yaml:"cmd"`
	} `yaml:"comandos"`
}

// partirFrente separa el YAML del cuerpo de un .md con «---».
func partirFrente(raw []byte) (frente, string, error) {
	var f frente
	s := string(raw)
	if !strings.HasPrefix(s, "---") {
		return f, s, nil
	}
	resto := s[3:]
	i := strings.Index(resto, "\n---")
	if i < 0 {
		return f, s, nil
	}
	if err := yaml.Unmarshal([]byte(resto[:i]), &f); err != nil {
		return f, "", err
	}
	cuerpo := resto[i+4:]
	return f, strings.TrimLeft(cuerpo, "-\n"), nil
}

// Recolectar lee los cursos de la familia bajo cursosDir y las transcripciones limpias de transDir
// (<lección>.vtt; vacío = sin transcripciones).
func Recolectar(cursosDir, familia, transDir string) (*Corpus, error) {
	ents, err := os.ReadDir(cursosDir)
	if err != nil {
		return nil, err
	}
	c := &Corpus{Familia: familia, Leccion: map[string]map[int]string{}, Titulos: map[string]string{}}
	for _, e := range ents {
		if e.IsDir() && (e.Name() == familia || Familia(e.Name()) == familia && reGrupo.MatchString(e.Name())) {
			c.Cursos = append(c.Cursos, e.Name())
		}
	}
	if len(c.Cursos) == 0 {
		return nil, fmt.Errorf("tutor: no hay cursos de la familia %q", familia)
	}
	// Del grupo más reciente al más antiguo: la primera versión de cada clave es la que se queda.
	sort.Slice(c.Cursos, func(i, j int) bool { return numeroGrupo(c.Cursos[i]) > numeroGrupo(c.Cursos[j]) })

	porClave := map[string]*Fragmento{}
	porTexto := map[[20]byte]*Fragmento{}
	agregar := func(f *Fragmento, curso, id string) {
		f.Texto = strings.TrimSpace(f.Texto)
		if len(Terminos(f.Texto)) < 4 {
			return
		}
		// Misma clave en otro grupo: la versión más reciente ya está; solo se anota este grupo.
		if previo := porClave[f.Clave]; previo != nil {
			if _, ya := previo.Lecciones[curso]; !ya {
				previo.Lecciones[curso] = id
			}
			return
		}
		// Mismo texto con otra clave (un título cambiado, o el mismo párrafo en dos tareas): se queda
		// uno, y el enlace de cada grupo apunta al primer documento que lo trae, nunca se pisa.
		h := sha1.Sum([]byte(strings.Join(strings.Fields(Plegar(f.Texto)), " ")))
		if previo := porTexto[h]; previo != nil {
			if _, ya := previo.Lecciones[curso]; !ya {
				previo.Lecciones[curso] = id
			}
			return
		}
		f.Lecciones = map[string]string{curso: id}
		porClave[f.Clave] = f
		porTexto[h] = f
		c.Fragmentos = append(c.Fragmentos, f)
	}

	for _, curso := range c.Cursos {
		dir := filepath.Join(cursosDir, curso)
		c.Leccion[curso] = map[int]string{}
		publicadas := map[string]bool{}
		numDe := map[string]int{}
		// Lecciones.
		mds, _ := filepath.Glob(filepath.Join(dir, "lessons", "*.md"))
		sort.Strings(mds)
		for _, ruta := range mds {
			raw, err := os.ReadFile(ruta)
			if err != nil {
				return nil, err
			}
			f, cuerpo, err := partirFrente(raw)
			if err != nil || f.ID == "" {
				continue
			}
			num := numeroArchivo(filepath.Base(ruta))
			c.Leccion[curso][num] = f.ID
			c.Titulos[f.ID] = f.Title
			numDe[f.ID] = num
			// Una lección en borrador no entra al índice (su contenido aún no se ha dado).
			if f.Published != nil && !*f.Published {
				continue
			}
			publicadas[f.ID] = true
			for k, sec := range secciones(cuerpo) {
				for j, trozo := range trocear(sec.texto, 170) {
					agregar(&Fragmento{
						Clave: fmt.Sprintf("leccion/%02d/%s/%d", num, slug(sec.titulo, k), j),
						Tipo:  TipoLeccion, Clase: num, Titulo: sec.titulo, Texto: trozo,
					}, curso, f.ID)
				}
			}
		}
		// Escenas del LIVE.
		escenas, _ := filepath.Glob(filepath.Join(dir, "live", "*", "*", "escena.yaml"))
		sort.Strings(escenas)
		for _, ruta := range escenas {
			lid := filepath.Base(filepath.Dir(filepath.Dir(ruta)))
			if !publicadas[lid] {
				continue
			}
			raw, err := os.ReadFile(ruta)
			if err != nil {
				continue
			}
			var y escenaYAML
			if yaml.Unmarshal(raw, &y) != nil || y.Oculta {
				continue
			}
			htm, _ := os.ReadFile(filepath.Join(filepath.Dir(ruta), "escena.html"))
			texto := textoDeHTML(htm)
			for _, cmd := range y.Comandos {
				texto += "\n" + cmd.Titulo + ": " + cmd.Cmd
			}
			carpeta := filepath.Base(filepath.Dir(ruta))
			for j, trozo := range trocear(texto, 170) {
				agregar(&Fragmento{
					Clave: fmt.Sprintf("escena/%02d/%s/%d", numDe[lid], quitarNumero(carpeta), j),
					Tipo:  TipoEscena, Clase: numDe[lid], Titulo: y.Titulo, Texto: trozo,
				}, curso, lid)
			}
		}
		// Ejemplos y tareas.
		for _, sub := range []struct{ glob, tipo string }{
			{"examples/*.md", TipoEjemplo}, {"examples/_archivo/*.md", TipoEjemplo}, {"assignments/*.md", TipoTarea},
		} {
			rutas, _ := filepath.Glob(filepath.Join(dir, sub.glob))
			sort.Strings(rutas)
			for _, ruta := range rutas {
				raw, err := os.ReadFile(ruta)
				if err != nil {
					continue
				}
				f, cuerpo, err := partirFrente(raw)
				if err != nil || f.ID == "" || (f.Published != nil && !*f.Published) {
					continue
				}
				if f.Lesson != "" && !publicadas[f.Lesson] {
					continue
				}
				intro := f.Summary
				for _, r := range f.Rubric {
					intro += "\n- " + r.Criterion
				}
				base := strings.TrimSuffix(filepath.Base(ruta), ".md")
				secs := secciones(intro + "\n\n" + cuerpo)
				for k, sec := range secs {
					titulo := f.Title
					if sec.titulo != "" && k > 0 {
						titulo = f.Title + " › " + sec.titulo
					}
					for j, trozo := range trocear(sec.texto, 170) {
						agregar(&Fragmento{
							Clave: fmt.Sprintf("%s/%s/%d/%d", sub.tipo, quitarNumero(base), k, j),
							Tipo:  sub.tipo, Clase: numDe[f.Lesson], Titulo: titulo, Texto: trozo,
						}, curso, f.ID)
					}
				}
			}
		}
		// Transcripciones de las grabaciones de este curso.
		if transDir != "" {
			for num, lid := range c.Leccion[curso] {
				raw, err := os.ReadFile(filepath.Join(transDir, lid+".vtt"))
				if err != nil {
					continue
				}
				for _, v := range ventanasVTT(string(raw), 110) {
					agregar(&Fragmento{
						Clave: fmt.Sprintf("video/%s/%d", lid, v.seg),
						Tipo:  TipoVideo, Clase: num, Titulo: c.Titulos[lid], Texto: v.texto,
						Curso: curso, Leccion: lid, Segundo: v.seg, Marcas: v.marcas,
					}, curso, lid)
				}
			}
		}
	}
	return c, nil
}

var reNumArchivo = regexp.MustCompile(`^(\d+)`)

func numeroArchivo(nombre string) int {
	if m := reNumArchivo.FindStringSubmatch(nombre); m != nil {
		n, _ := strconv.Atoi(m[1])
		return n
	}
	return 0
}

var reNumPrefijo = regexp.MustCompile(`^\d+[a-z]?-`)

func quitarNumero(s string) string { return reNumPrefijo.ReplaceAllString(s, "") }

func slug(t string, k int) string {
	t = strings.Join(Tokens(t), "-")
	if len(t) > 48 {
		t = t[:48]
	}
	if t == "" {
		return strconv.Itoa(k)
	}
	return t
}

type seccion struct{ titulo, texto string }

// secciones parte el markdown por títulos «##» (los «###» quedan dentro, con su texto).
func secciones(md string) []seccion {
	var out []seccion
	cur := seccion{}
	enCodigo := false
	for _, l := range strings.Split(md, "\n") {
		if strings.HasPrefix(strings.TrimSpace(l), "```") {
			enCodigo = !enCodigo
			continue
		}
		if !enCodigo && strings.HasPrefix(l, "## ") {
			if strings.TrimSpace(cur.texto) != "" {
				out = append(out, cur)
			}
			cur = seccion{titulo: limpiarMD(strings.TrimPrefix(l, "## "))}
			continue
		}
		if enCodigo {
			cur.texto += l + "\n"
		} else {
			cur.texto += limpiarMD(l) + "\n"
		}
	}
	if strings.TrimSpace(cur.texto) != "" {
		out = append(out, cur)
	}
	return out
}

var (
	reEnlaceMD = regexp.MustCompile(`!?\[([^\]]*)\]\([^)]*\)`)
	reMarcas   = regexp.MustCompile("\\*\\*|__|`")
	reTabla    = regexp.MustCompile(`^\s*\|?[\s:|-]+\|[\s:|-]*$`)
)

func limpiarMD(l string) string {
	if reTabla.MatchString(l) {
		return ""
	}
	l = reEnlaceMD.ReplaceAllString(l, "$1")
	l = reMarcas.ReplaceAllString(l, "")
	l = strings.TrimLeft(l, "#> ")
	l = strings.ReplaceAll(l, "|", " · ")
	return l
}

// trocear parte un texto en trozos de ~n palabras sin cortar párrafos si se puede; los párrafos más
// largos se cortan por frases.
func trocear(t string, n int) []string {
	var out []string
	var cur []string
	nCur := 0
	cerrar := func() {
		if nCur > 0 {
			out = append(out, strings.Join(cur, "\n"))
		}
		cur, nCur = nil, 0
	}
	for _, p := range strings.Split(t, "\n") {
		p = strings.TrimSpace(p)
		if p == "" {
			continue
		}
		w := len(strings.Fields(p))
		if w > n {
			cerrar()
			palabras := strings.Fields(p)
			for i := 0; i < len(palabras); i += n {
				fin := min(i+n, len(palabras))
				out = append(out, strings.Join(palabras[i:fin], " "))
			}
			continue
		}
		if nCur+w > n {
			cerrar()
		}
		cur = append(cur, p)
		nCur += w
	}
	cerrar()
	// Un último trozo muy corto se pega al anterior.
	if len(out) > 1 && len(strings.Fields(out[len(out)-1])) < n/4 {
		out[len(out)-2] += "\n" + out[len(out)-1]
		out = out[:len(out)-1]
	}
	return out
}

var (
	reBloqueNoTexto = regexp.MustCompile(`(?is)<(style|script|head|template)\b.*?</(style|script|head|template)>|<!--.*?-->`)
	reEtiquetaBloq  = regexp.MustCompile(`(?i)</?(p|div|li|h[1-6]|br|tr|section|article|header|footer|ul|ol|pre|figure|figcaption|blockquote|table|main|aside|nav|text|tspan|button|label|summary|details)\b[^>]*>`)
	reEtiqueta      = regexp.MustCompile(`<[^>]*>`)
	reEspacios      = regexp.MustCompile(`[ \t\r\f\v]+`)
)

// textoDeHTML saca el texto visible de una escena: sin estilos, scripts ni comentarios; cada bloque
// en su línea.
func textoDeHTML(b []byte) string {
	s := reBloqueNoTexto.ReplaceAllString(string(b), " ")
	s = reEtiquetaBloq.ReplaceAllString(s, "\n")
	s = reEtiqueta.ReplaceAllString(s, " ")
	s = html.UnescapeString(s)
	var lineas []string
	for _, l := range strings.Split(s, "\n") {
		l = strings.TrimSpace(reEspacios.ReplaceAllString(l, " "))
		if l != "" {
			lineas = append(lineas, l)
		}
	}
	return strings.Join(lineas, "\n")
}

type ventana struct {
	seg    int
	texto  string
	marcas []Marca
}

// ventanasVTT agrupa las líneas de la transcripción en ventanas de ~n palabras que se solapan a la
// mitad, cada una con su segundo de inicio.
func ventanasVTT(vtt string, n int) []ventana {
	type cue struct {
		seg   int
		texto string
		w     int
	}
	var cues []cue
	for _, b := range strings.Split(strings.ReplaceAll(vtt, "\r\n", "\n"), "\n\n") {
		lineas := strings.Split(strings.TrimSpace(b), "\n")
		for i, l := range lineas {
			if !strings.Contains(l, "-->") {
				continue
			}
			t := strings.TrimSpace(strings.Join(lineas[i+1:], " "))
			t = strings.TrimPrefix(strings.TrimPrefix(t, "Instructor: "), "Alumno: ")
			if t == "" {
				break
			}
			cues = append(cues, cue{seg: segundosVTT(l), texto: t, w: len(strings.Fields(t))})
			break
		}
	}
	var out []ventana
	for i := 0; i < len(cues); {
		var b strings.Builder
		var marcas []Marca
		w, j := 0, i
		for ; j < len(cues) && w < n; j++ {
			if b.Len() > 0 {
				b.WriteByte(' ')
			}
			marcas = append(marcas, Marca{Ini: b.Len(), Seg: cues[j].seg})
			b.WriteString(cues[j].texto)
			w += cues[j].w
		}
		out = append(out, ventana{seg: cues[i].seg, texto: b.String(), marcas: marcas})
		if j >= len(cues) {
			break
		}
		// Avanza la mitad de la ventana.
		mitad, k := 0, i
		for ; k < j && mitad < w/2; k++ {
			mitad += cues[k].w
		}
		if k == i {
			k++
		}
		i = k
	}
	return out
}

func segundosVTT(l string) int {
	ini := strings.TrimSpace(strings.SplitN(l, "-->", 2)[0])
	partes := strings.Split(strings.SplitN(ini, ".", 2)[0], ":")
	seg := 0
	for _, p := range partes {
		v, _ := strconv.Atoi(p)
		seg = seg*60 + v
	}
	return seg
}
