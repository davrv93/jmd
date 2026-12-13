package httpapi

import (
	"errors"
	"log/slog"
	"net/http"
	"regexp"
	"sort"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/davrv93/jmd/lms/api/internal/aula"
)

// «Mis claves»: cada alumno guarda sus propias claves (de Culqi, OpenRouter, Gemini o lo que su proyecto pida) con
// el nombre que quiera, y su aula las recibe como variables de entorno.
//
//	GET    /api/v1/claves           {claves: [{nombre, pista, largo}]}  nunca devuelve los valores
//	PUT    /api/v1/claves           {nombre, valor}  agrega o reemplaza una clave
//	DELETE /api/v1/claves/{nombre}  quita una clave
//
// Dónde viven: en el /trabajo del propio alumno (aula.ArchivoClaves, permisos 600), como un script de «export»
// que su terminal (ENV) y DeepSeek Harness (BASH_ENV) cargan solos. No se guardan en la base del LMS ni se registran:
// el valor pasa por la memoria del LMS solo mientras se reescribe el archivo, siempre por stdin de «docker exec»,
// nunca en argv. Solo actúan sobre el aula de quien llama.

const (
	clavesMax      = 40
	claveValorMax  = 4096
	claveNombreMax = 64
)

// reNombreClave: nombre de variable de entorno en mayúsculas (CULQI_SECRET_KEY, OPENROUTER_API_KEY…).
var reNombreClave = regexp.MustCompile(`^[A-Z_][A-Z0-9_]*$`)

// Nombres que el aula ya usa o que romperían la shell: no se dejan pisar.
var clavesReservadas = map[string]bool{
	"HOME": true, "PATH": true, "SHELL": true, "USER": true, "LOGNAME": true, "PWD": true, "OLDPWD": true,
	"TERM": true, "ENV": true, "BASH_ENV": true, "IFS": true, "PS1": true, "PS2": true, "PS4": true,
	"HOSTNAME": true, "LANG": true, "TZ": true, "TMPDIR": true, "NODE_OPTIONS": true, "PYTHONPATH": true,
	"PYTHONHOME": true, "PYTHONDONTWRITEBYTECODE": true, "HTTP_PROXY": true, "HTTPS_PROXY": true,
	"NO_PROXY": true, "ALL_PROXY": true,
}

var prefijosReservados = []string{"LD_", "JMD_", "JMRV_", "OSITO_", "AULA_", "DSH_", "BUN_"}

// Scripts que corren DENTRO del aula del alumno (usuario 10001, sh de busybox). El archivo se reescribe entero y de
// golpe (mktemp + mv) para que una shell que lo esté leyendo nunca vea medio archivo.
const (
	scriptClavesLeer     = `cat ` + aula.ArchivoClaves + ` 2>/dev/null || true`
	scriptClavesEscribir = `umask 077 && d=$(dirname ` + aula.ArchivoClaves + `) && mkdir -p "$d" && chmod 700 "$d" && ` +
		`t=$(mktemp "$d/.nuevo.XXXXXX") && cat > "$t" && chmod 600 "$t" && mv -f "$t" ` + aula.ArchivoClaves
	scriptClavesBorrar = `rm -f ` + aula.ArchivoClaves
)

// claveAlumno es una entrada del archivo.
type claveAlumno struct {
	Nombre string
	Valor  string
}

// validarNombreClave devuelve un mensaje para el alumno, o "" si el nombre sirve.
func validarNombreClave(n string) string {
	switch {
	case n == "":
		return "Escribe el nombre de la clave, por ejemplo CULQI_SECRET_KEY."
	case len(n) > claveNombreMax:
		return "El nombre es muy largo (máximo 64 caracteres)."
	case !reNombreClave.MatchString(n):
		return "El nombre va en MAYÚSCULAS, con letras, números y guion bajo, sin espacios y sin empezar por número (por ejemplo CULQI_SECRET_KEY)."
	case clavesReservadas[n]:
		return "«" + n + "» ya lo usa el aula; elige otro nombre."
	}
	for _, p := range prefijosReservados {
		if strings.HasPrefix(n, p) {
			return "Los nombres que empiezan por «" + p + "» los usa el aula; elige otro nombre."
		}
	}
	return ""
}

// validarValorClave devuelve un mensaje para el alumno, o "" si el valor sirve.
func validarValorClave(v string) string {
	switch {
	case v == "":
		return "Pega el valor de la clave."
	case len(v) > claveValorMax:
		return "El valor es muy largo (máximo 4096 caracteres)."
	case !utf8.ValidString(v):
		return "El valor tiene caracteres que no se pueden guardar."
	}
	for _, r := range v {
		if unicode.IsControl(r) {
			return "El valor no puede tener saltos de línea ni tabulaciones: pega solo la clave."
		}
	}
	return ""
}

// comillasShell encierra v entre comillas simples para sh: lo de adentro queda literal ($, `, \ y espacios incluidos).
func comillasShell(v string) string {
	return "'" + strings.ReplaceAll(v, "'", `'\''`) + "'"
}

// sinComillasShell deshace comillasShell. ok=false si la cadena no tiene esa forma exacta.
func sinComillasShell(s string) (string, bool) {
	if len(s) < 2 || s[0] != '\'' || s[len(s)-1] != '\'' {
		return "", false
	}
	cuerpo := s[1 : len(s)-1]
	partes := strings.Split(cuerpo, `'\''`)
	for _, p := range partes {
		if strings.Contains(p, "'") {
			return "", false
		}
	}
	return strings.Join(partes, "'"), true
}

// archivoClaves arma el script que cargan las shells del aula. Ordenado por nombre para que el archivo sea estable.
func archivoClaves(cs []claveAlumno) string {
	sort.Slice(cs, func(i, j int) bool { return cs[i].Nombre < cs[j].Nombre })
	var b strings.Builder
	b.WriteString("# Mis claves (jmd-learn.online/claves/). Lo escribe el LMS: cámbialas desde esa página.\n")
	for _, c := range cs {
		b.WriteString("export " + c.Nombre + "=" + comillasShell(c.Valor) + "\n")
	}
	return b.String()
}

// leerArchivoClaves interpreta lo que escribió archivoClaves. Las líneas que no reconoce (alguien editó el archivo a
// mano) se ignoran: se perderán al volver a guardar desde la página, que es la que manda.
func leerArchivoClaves(txt string) []claveAlumno {
	vistos := map[string]int{}
	var out []claveAlumno
	for _, l := range strings.Split(txt, "\n") {
		resto, ok := strings.CutPrefix(strings.TrimSpace(l), "export ")
		if !ok {
			continue
		}
		nombre, crudo, ok := strings.Cut(resto, "=")
		if !ok || validarNombreClave(nombre) != "" {
			continue
		}
		valor, ok := sinComillasShell(crudo)
		if !ok || validarValorClave(valor) != "" {
			continue
		}
		if i, ya := vistos[nombre]; ya {
			out[i].Valor = valor
			continue
		}
		vistos[nombre] = len(out)
		out = append(out, claveAlumno{nombre, valor})
	}
	return out
}

// pistaClave: los 4 últimos caracteres, solo si la clave es lo bastante larga como para no delatarla.
func pistaClave(v string) string {
	if utf8.RuneCountInString(v) < 12 {
		return ""
	}
	r := []rune(v)
	return "…" + string(r[len(r)-4:])
}

func vistaClaves(cs []claveAlumno) map[string]any {
	lista := make([]map[string]any, 0, len(cs))
	for _, c := range cs {
		lista = append(lista, map[string]any{"nombre": c.Nombre, "pista": pistaClave(c.Valor), "largo": utf8.RuneCountInString(c.Valor)})
	}
	return map[string]any{"claves": lista, "maximo": clavesMax, "archivo": aula.ArchivoClaves}
}

var errAulaApagada = errors.New("aula no enciende")

// clavesDelAula enciende el aula de quien llama y lee su archivo de claves.
func (s *Server) clavesDelAula(r *http.Request, p *Principal) ([]claveAlumno, error) {
	if _, err := s.Aula.Crear(r.Context(), p.ID); err != nil {
		slog.Warn("claves: no se pudo encender el aula", "aula", aula.Nombre(p.ID), "err", err)
		return nil, errAulaApagada
	}
	tocarAula(p.ID)
	out, err := s.Aula.ExecStdin(r.Context(), aula.Nombre(p.ID), scriptClavesLeer, nil)
	if err != nil {
		// La salida podría traer valores: no se registra.
		slog.Warn("claves: no se pudo leer el archivo", "aula", aula.Nombre(p.ID), "err", err)
		return nil, err
	}
	return leerArchivoClaves(out), nil
}

func (s *Server) escribirClaves(r *http.Request, p *Principal, cs []claveAlumno) error {
	script, datos := scriptClavesEscribir, []byte(archivoClaves(cs))
	if len(cs) == 0 {
		script, datos = scriptClavesBorrar, nil
	}
	if out, err := s.Aula.ExecStdin(r.Context(), aula.Nombre(p.ID), script, datos); err != nil {
		slog.Warn("claves: no se pudo escribir el archivo", "aula", aula.Nombre(p.ID), "salida_bytes", len(out), "err", err)
		return err
	}
	return nil
}

func (s *Server) clavesListo(w http.ResponseWriter, r *http.Request, p *Principal) bool {
	if !s.aulaListo(w) {
		return false
	}
	if r.Method != http.MethodGet && !s.dshOrigenValido(r, p) {
		writeErr(w, 403, "forbidden", "origen no permitido")
		return false
	}
	return true
}

func errorAulaClaves(w http.ResponseWriter, err error) {
	if errors.Is(err, errAulaApagada) {
		writeErr(w, 503, "aula_no_enciende", "No pude encender tu aula. Prueba otra vez en un momento; si sigue igual, avisa al instructor.")
		return
	}
	writeErr(w, 500, "claves_no_disponibles", "No pude leer tus claves en tu aula. Prueba otra vez.")
}

// clavesListar: GET /api/v1/claves.
func (s *Server) clavesListar(w http.ResponseWriter, r *http.Request, p *Principal) {
	if !s.clavesListo(w, r, p) {
		return
	}
	cs, err := s.clavesDelAula(r, p)
	if err != nil {
		errorAulaClaves(w, err)
		return
	}
	writeJSON(w, 200, vistaClaves(cs))
}

// clavesGuardar: PUT /api/v1/claves {nombre, valor}.
func (s *Server) clavesGuardar(w http.ResponseWriter, r *http.Request, p *Principal) {
	if !s.clavesListo(w, r, p) {
		return
	}
	var in struct {
		Nombre string `json:"nombre"`
		Valor  string `json:"valor"`
	}
	if !readJSON(w, r, &in) {
		return
	}
	nombre := strings.ToUpper(strings.TrimSpace(in.Nombre))
	valor := strings.TrimSpace(in.Valor)
	in.Valor = ""
	// Quien pega «NOMBRE=valor» entero en el campo del valor.
	if v, ok := strings.CutPrefix(valor, nombre+"="); ok && nombre != "" {
		valor = strings.TrimSpace(v)
	}
	// Comillas que vienen de copiar desde un .env.
	if len(valor) >= 2 && (valor[0] == '"' && valor[len(valor)-1] == '"' || valor[0] == '\'' && valor[len(valor)-1] == '\'') {
		valor = valor[1 : len(valor)-1]
	}
	if m := validarNombreClave(nombre); m != "" {
		writeErr(w, 400, "nombre_invalido", m)
		return
	}
	if m := validarValorClave(valor); m != "" {
		writeErr(w, 400, "valor_invalido", m)
		return
	}
	cs, err := s.clavesDelAula(r, p)
	if err != nil {
		errorAulaClaves(w, err)
		return
	}
	reemplazada := false
	for i := range cs {
		if cs[i].Nombre == nombre {
			cs[i].Valor, reemplazada = valor, true
		}
	}
	if !reemplazada {
		if len(cs) >= clavesMax {
			writeErr(w, 400, "demasiadas_claves", "Ya tienes 40 claves. Quita alguna que no uses para agregar otra.")
			return
		}
		cs = append(cs, claveAlumno{nombre, valor})
	}
	valor = ""
	if err := s.escribirClaves(r, p, cs); err != nil {
		writeErr(w, 500, "clave_no_guardada", "No pude guardar la clave en tu aula. Prueba otra vez.")
		return
	}
	v := vistaClaves(cs)
	v["guardada"], v["reemplazada"] = nombre, reemplazada
	writeJSON(w, 200, v)
}

// clavesQuitar: DELETE /api/v1/claves/{nombre}.
func (s *Server) clavesQuitar(w http.ResponseWriter, r *http.Request, p *Principal) {
	if !s.clavesListo(w, r, p) {
		return
	}
	nombre := strings.ToUpper(strings.TrimSpace(r.PathValue("nombre")))
	cs, err := s.clavesDelAula(r, p)
	if err != nil {
		errorAulaClaves(w, err)
		return
	}
	quedan := cs[:0]
	for _, c := range cs {
		if c.Nombre != nombre {
			quedan = append(quedan, c)
		}
	}
	if len(quedan) == len(cs) {
		notFound(w, "esa clave")
		return
	}
	if err := s.escribirClaves(r, p, quedan); err != nil {
		writeErr(w, 500, "clave_no_quitada", "No pude quitar la clave de tu aula. Prueba otra vez.")
		return
	}
	writeJSON(w, 200, vistaClaves(quedan))
}
