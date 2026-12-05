package tutor

import (
	"regexp"
	"strings"
	"sync"
	"time"
)

// Conversación de Mime: memoria corta por alumno y curso, enrutador de intenciones por reglas y
// reformulación de las preguntas de seguimiento («¿y en Windows?») antes de buscar en el curso.

// Intencion es lo que el alumno quiere de un mensaje.
type Intencion string

const (
	IntSaludo  Intencion = "saludo" // hola, gracias: respuesta fija, sin buscar
	IntGuia    Intencion = "guia"   // qué hago ahora, qué me falta, cuándo es la clase: sale del progreso
	IntCurso   Intencion = "curso"  // pregunta del material: búsqueda con citas
	IntCodigo  Intencion = "codigo" // pedido de código: se genera y se comprueba antes de mostrarlo
	IntPista   Intencion = "pista"  // pide la respuesta de un ejercicio calificado: solo pistas
	IntGeneral Intencion = "general"
)

// Turno es un mensaje de la conversación.
type Turno struct {
	ID        string    `json:"id,omitempty"` // la respuesta de Mime y su pregunta comparten ID (para las opiniones)
	Rol       string    `json:"rol"`          // alumno | mime
	Texto     string    `json:"texto"`
	Intencion Intencion `json:"intencion,omitempty"`
	Consulta  string    `json:"-"` // con qué se buscó en el curso (para el seguimiento)
	Lenguaje  string    `json:"-"` // lenguaje del último código pedido (para «y ahora en PHP»)
	En        time.Time `json:"en"`
}

// Memoria guarda los últimos turnos de cada conversación, solo en memoria: se pierden al reiniciar y
// caducan a las 24 h. No se usan para nada más que dar contexto a la siguiente pregunta.
type Memoria struct {
	MaxTurnos int           // por conversación; 0 = 12 (6 preguntas y sus respuestas)
	TTL       time.Duration // 0 = 24 h
	MaxHilos  int           // conversaciones a la vez; 0 = 5000 (se descartan las más viejas)

	mu    sync.Mutex
	hilos map[string]*hilo
}

type hilo struct {
	turnos []Turno
	ultimo time.Time
}

func (m *Memoria) lim() (int, time.Duration, int) {
	t, ttl, h := m.MaxTurnos, m.TTL, m.MaxHilos
	if t <= 0 {
		t = 12
	}
	if ttl <= 0 {
		ttl = 24 * time.Hour
	}
	if h <= 0 {
		h = 5000
	}
	return t, ttl, h
}

// Turnos devuelve una copia de la conversación (vacía si caducó).
func (m *Memoria) Turnos(clave string) []Turno {
	m.mu.Lock()
	defer m.mu.Unlock()
	_, ttl, _ := m.lim()
	h := m.hilos[clave]
	if h == nil {
		return nil
	}
	if time.Since(h.ultimo) > ttl {
		delete(m.hilos, clave)
		return nil
	}
	return append([]Turno(nil), h.turnos...)
}

// Agregar suma turnos y recorta a los últimos MaxTurnos.
func (m *Memoria) Agregar(clave string, ts ...Turno) {
	m.mu.Lock()
	defer m.mu.Unlock()
	maxT, ttl, maxH := m.lim()
	if m.hilos == nil {
		m.hilos = map[string]*hilo{}
	}
	ahora := time.Now()
	h := m.hilos[clave]
	if h == nil || ahora.Sub(h.ultimo) > ttl {
		h = &hilo{}
		m.hilos[clave] = h
	}
	for _, t := range ts {
		if t.En.IsZero() {
			t.En = ahora
		}
		h.turnos = append(h.turnos, t)
	}
	if len(h.turnos) > maxT {
		h.turnos = append([]Turno(nil), h.turnos[len(h.turnos)-maxT:]...)
	}
	h.ultimo = ahora
	if len(m.hilos) > maxH {
		m.podar(ahora, ttl, maxH)
	}
}

// Borrar olvida una conversación («empezar de nuevo»).
func (m *Memoria) Borrar(clave string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	delete(m.hilos, clave)
}

// podar quita las caducadas y, si aún sobran, las más viejas. Con el candado tomado.
func (m *Memoria) podar(ahora time.Time, ttl time.Duration, maxH int) {
	var masVieja string
	for len(m.hilos) > maxH {
		masVieja = ""
		var t time.Time
		for k, h := range m.hilos {
			if ahora.Sub(h.ultimo) > ttl {
				delete(m.hilos, k)
				continue
			}
			if masVieja == "" || h.ultimo.Before(t) {
				masVieja, t = k, h.ultimo
			}
		}
		if len(m.hilos) > maxH && masVieja != "" {
			delete(m.hilos, masVieja)
		}
	}
}

var (
	reSaludo = regexp.MustCompile(`^(hola|holi|buenas|buenos dias|buenas tardes|buenas noches|hey|gracias|muchas gracias|mil gracias|ok|okay|vale|listo|perfecto|genial|chau|adios|hasta luego|que tal|como estas)( mime)?$`)
	reGuia   = regexp.MustCompile(`\b(que hago|que sigue|que me toca|por donde (empiezo|sigo|comienzo)|que me falta|mi progreso|en que voy|como voy|que tengo pendiente|tareas pendientes|ejercicios pendientes|proxima clase|siguiente clase|cuando es (la|mi) (clase|sesion)|cuando es el live|a que hora es|que debo hacer|que tengo que hacer|guiame|guia me|ayudame a empezar|no se por donde)\b`)
	// Verbos de pedido de código y lo que se pide (sin acentos: el texto ya viene plegado).
	reVerboCodigo   = regexp.MustCompile(`\b(genera|generame|escribe|escribeme|hazme|haz|crea|creame|dame|muestrame|programa|programame|implementa|implementame|codifica|refactoriza|corrige|arregla|optimiza|convierte|traduce|pasa|reescribe|completa|necesito|quiero)\b`)
	reObjetoCodigo  = regexp.MustCompile(`\b(codigo|script|funcion|funciones|clase|componente|endpoint|api rest|crud|programa|snippet|ejemplo en|ejemplo de codigo|consulta sql|query|algoritmo|metodo|modulo|servidor|formulario|hook|test|prueba unitaria|regex|expresion regular)\b`)
	reLenguaje      = regexp.MustCompile(`\b(php|laravel|javascript|js|typescript|ts|react|jsx|tsx|vue|nuxt|node|nodejs|express|bun|elysia|golang|go|lenguaje c|en c|c\+\+|python|django|flask|fastapi|bash|shell|sql|postgres|postgresql|mysql|sqlite|html|css)\b`)
	rePideRespuesta = regexp.MustCompile(`\b(respuesta|respuestas|resuelve|resuelvelo|resolver|solucion|solucionalo|cual es la correcta|cual es la buena|cual marco|que marco|hazlo por mi|hazme el ejercicio|dame la clave|la alternativa correcta|que opcion)\b`)
	reSeguimiento   = regexp.MustCompile(`^(y |pero |entonces |o sea|osea|eso |esto |esa |ese |lo mismo|y si |tambien |ahora |otra vez|de nuevo|mas |explicalo|explicame mas|no entendi|no entiendo|por que|como asi|en windows|en mac|en linux|y en )`)
	reTecnico       = regexp.MustCompile(`\b(api|servidor|base de datos|docker|git|github|http|json|yaml|funcion|variable|framework|libreria|npm|pip|terminal|consola|comando|error|excepcion|bucle|array|arreglo|objeto|clase|herencia|async|await|promesa|callback|closure|middleware|token|jwt|oauth|frontend|backend|deploy|despliegue|contenedor|kubernetes|linux|windows|macos|ssh|sql|regex|algoritmo|compilar|compilador|depurar|debug|test|prueba|mcp|llm|modelo|embedding|rag|prompt|agente|ia)\b`)
)

var reNoPalabra = regexp.MustCompile(`[^\p{L}\p{N}+#]+`)

// plano deja el mensaje en minúsculas, sin acentos ni signos y con un espacio entre palabras.
func plano(msg string) string {
	return strings.TrimSpace(reNoPalabra.ReplaceAllString(Plegar(msg), " "))
}

// Clasificar decide la intención de un mensaje. enEjercicio: el alumno está en un ejercicio calificado.
// Solo reglas: son auditables y no gastan nada; lo que no encaja es una pregunta del curso.
func Clasificar(msg string, enEjercicio bool) Intencion {
	t := plano(msg)
	if t == "" {
		return IntSaludo
	}
	if reSaludo.MatchString(t) {
		return IntSaludo
	}
	pideCodigo := PideCodigo(msg)
	if enEjercicio && (rePideRespuesta.MatchString(t) || pideCodigo) {
		return IntPista
	}
	if reGuia.MatchString(t) {
		return IntGuia
	}
	if pideCodigo {
		return IntCodigo
	}
	return IntCurso
}

// ClasificarCon es Clasificar con la conversación: un seguimiento corto de un pedido de código («ahora en
// PHP», «agrégale validación», «y con async?») sigue siendo un pedido de código.
func ClasificarCon(msg string, enEjercicio bool, previos []Turno) Intencion {
	in := Clasificar(msg, enEjercicio)
	if in != IntCurso {
		return in
	}
	for i := len(previos) - 1; i >= 0; i-- {
		if previos[i].Rol != "alumno" {
			continue
		}
		if previos[i].Intencion != IntCodigo {
			return in
		}
		t := plano(msg)
		if reSeguimiento.MatchString(t) || reLenguaje.MatchString(t) || reCambioCodigo.MatchString(t) || len(strings.Fields(t)) <= 3 {
			return IntCodigo
		}
		return in
	}
	return in
}

// reCambioCodigo: pedidos de cambio sobre el código anterior.
var reCambioCodigo = regexp.MustCompile(`\b(agregale|agrega|anadele|anade|quitale|quita|cambia|cambiale|mejoralo|mejora|hazlo|ponle|usa|usando|con async|con await|con tipos|con validacion|con pruebas|con tests|sin librerias|mas corto|mas simple|comentalo|explica el codigo)\b`)

// PideCodigo: el mensaje pide escribir o arreglar código (verbo + objeto o lenguaje), o trae código pegado.
func PideCodigo(msg string) bool {
	if strings.Contains(msg, "```") || pareceCodigo(msg) {
		return true
	}
	t := plano(msg)
	if !reVerboCodigo.MatchString(t) {
		return false
	}
	return reObjetoCodigo.MatchString(t) || reLenguaje.MatchString(t)
}

// pareceCodigo: varias líneas con la pinta de un programa pegado.
func pareceCodigo(msg string) bool {
	lineas := strings.Split(msg, "\n")
	if len(lineas) < 3 {
		return false
	}
	n := 0
	for _, l := range lineas {
		l = strings.TrimSpace(l)
		if strings.HasSuffix(l, ";") || strings.HasSuffix(l, "{") || l == "}" || strings.HasPrefix(l, "def ") ||
			strings.HasPrefix(l, "func ") || strings.HasPrefix(l, "<?php") || strings.HasPrefix(l, "import ") ||
			strings.HasPrefix(l, "const ") || strings.HasPrefix(l, "#include") {
			n++
		}
	}
	return n >= 2
}

// EsTecnico: la pregunta es de tecnología aunque no esté en el curso (se puede responder «en general»).
func EsTecnico(msg string) bool {
	t := plano(msg)
	return reTecnico.MatchString(t) || reLenguaje.MatchString(t)
}

// LenguajePedido devuelve el lenguaje que nombra el mensaje («react», «php»…) o el del último código de
// la conversación; "" si no hay ninguno.
func LenguajePedido(msg string, previos []Turno) string {
	t := plano(msg)
	if m := reLenguaje.FindString(t); m != "" {
		switch m {
		case "en c", "lenguaje c":
			return "c"
		case "nodejs", "express", "bun", "elysia":
			return "node"
		case "laravel":
			return "php"
		case "nuxt":
			return "vue"
		case "django", "flask", "fastapi":
			return "python"
		case "postgres", "postgresql", "mysql", "sqlite":
			return "sql"
		case "golang":
			return "go"
		case "js":
			return "javascript"
		case "ts":
			return "typescript"
		case "shell":
			return "bash"
		}
		return m
	}
	for i := len(previos) - 1; i >= 0; i-- {
		if previos[i].Lenguaje != "" {
			return previos[i].Lenguaje
		}
	}
	return ""
}

// Reformular completa una pregunta de seguimiento con el tema del turno anterior del alumno, para que la
// búsqueda en el curso no pierda el hilo: «¿y en Windows?» tras «cómo instalo OpenCode» busca
// «cómo instalo OpenCode ¿y en Windows?». Una pregunta que se sostiene sola queda igual.
func Reformular(msg string, previos []Turno) string {
	msg = strings.TrimSpace(msg)
	var anterior string
	for i := len(previos) - 1; i >= 0; i-- {
		if previos[i].Rol == "alumno" && previos[i].Consulta != "" {
			anterior = previos[i].Consulta
			break
		}
	}
	if anterior == "" {
		return msg
	}
	t := plano(msg)
	if reSeguimiento.MatchString(t) || len(strings.Fields(t)) <= 3 {
		// Del turno anterior basta su primera línea (en una captura, la línea del error).
		if i := strings.IndexByte(anterior, '\n'); i > 0 {
			anterior = anterior[:i]
		}
		return anterior + " " + msg
	}
	return msg
}
