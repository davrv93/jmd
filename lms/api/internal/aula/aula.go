// Package aula administra el contenedor de clase de cada alumno (imagen jmd/aula): lo crea con
// límites estrictos, lo reutiliza, ejecuta comandos dentro y lo apaga o borra. Nunca monta el
// socket de Docker ni usa la red por defecto.
package aula

import (
	"bufio"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net"
	"net/url"
	"os/exec"
	"path"
	"sort"
	"strings"
	"sync"
	"time"
)

// Aula guarda la configuración común de todos los contenedores de clase.
type Aula struct {
	Runtime string // "docker" o "podman"
	Imagen  string // por defecto jmd/aula:latest
	Red     string // red interna del aula; por defecto aula_net
	Token   string // token del gateway de IA que recibe el asistente (OSITO_TOKEN); vacío = sin IA en la nube
	Memoria string // tope de RAM (y de RAM+swap) del contenedor; por defecto MemoriaPorDefecto
	Clase   *Clase // base de Postgres e instancia de WhatsApp por alumno (clase 3); nil = sin ellas
	// PublicURL es LMS_PUBLIC_URL tal como lo definió el operador (vacío = no definida). Si está, el aula recibe
	// AULA_SUB, AULA_DSH_URL y AULA_DSH_HOST para que «aula dsh web» sepa bajo qué dirección pública lo
	// publica el LMS (/dsh/<sub>/). Entra en la firma: definirla o cambiarla recrea las aulas.
	PublicURL string

	// run permite sustituir la ejecución del binario en las pruebas.
	run func(ctx context.Context, args ...string) (string, error)

	candados sync.Map // userID → *sync.Mutex: un solo Crear a la vez por alumno (visor y terminal llegan juntos)
}

// MemoriaPorDefecto: el asistente (~45 MiB) más un backend Bun + Elysia (~25-40 MiB) y su «bun install»
// (pico de 150 MiB con caché de archivos incluida) caben en 192 MiB, pero justos, y los tmpfs de /tmp y del
// home (hasta 96 MiB) cuentan en el mismo tope. 384 MiB deja aire: con 13 alumnos son 5 GB de tope en un
// servidor de 8 GB, y el uso real ronda los 120 MiB por aula (medido el 13-10-2026, ver lms/aula/README.md).
const MemoriaPorDefecto = "384m"

// EtiquetaFirma marca cada contenedor con la huella de sus argumentos: si la configuración cambia (otra
// memoria, las variables de la clase 3), el aula se recrea sola la próxima vez que el alumno la abre.
const EtiquetaFirma = "jmd.aula.firma"

func (a *Aula) memoria() string {
	if a.Memoria == "" {
		return MemoriaPorDefecto
	}
	return a.Memoria
}

func (a *Aula) imagen() string {
	if a.Imagen == "" {
		return "jmd/aula:latest"
	}
	return a.Imagen
}

func (a *Aula) red() string {
	if a.Red == "" {
		return "aula_net"
	}
	return a.Red
}

func sufijo(userID string) string {
	h := sha256.Sum256([]byte(userID))
	return hex.EncodeToString(h[:])[:16]
}

// Nombre es el nombre del contenedor del alumno. No lleva datos personales: solo un hash.
func Nombre(userID string) string { return "curso-" + sufijo(userID) }

// Volumen es el volumen que guarda /trabajo del alumno.
func Volumen(userID string) string { return "trabajo-" + sufijo(userID) }

// Args devuelve los argumentos exactos de «docker run» del contenedor del alumno.
func (a *Aula) Args(userID string) []string {
	args := a.argsSinFirma(userID)
	// La etiqueta va antes de la imagen (los tres últimos son imagen y «sleep N»).
	n := len(args) - 3
	return append(append(args[:n:n], "--label", EtiquetaFirma+"="+firmaDe(args)), args[n:]...)
}

// Firma es la huella de la configuración actual del aula del alumno (la que lleva su etiqueta).
func (a *Aula) Firma(userID string) string { return firmaDe(a.argsSinFirma(userID)) }

func firmaDe(args []string) string {
	h := sha256.Sum256([]byte(strings.Join(args, "\x00")))
	return hex.EncodeToString(h[:])[:16]
}

func (a *Aula) argsSinFirma(userID string) []string {
	mem := a.memoria()
	args := []string{
		"run", "-d", "--name", Nombre(userID), "--hostname", "aula",
		// --init: el PID 1 es «sleep», que no recoge a los hijos huérfanos; cada «bun» que el agente deja en
		// segundo plano y muere quedaba zombi, contaba en --pids-limit y a los 96 «docker exec» fallaba con
		// «unable to spawn stage-2: Resource temporarily unavailable» (27-10-2026, 91 zombis en un aula).
		"--init",
		// pids: asistente + «bun install» + Bun sirviendo llegaron a 24 (medido), pero en la clase 2 del G5 el agente
		// con sus herramientas, el visor y la terminal tocaron el tope de 96. 256 deja aire; la memoria sigue topada.
		"--memory", mem, "--memory-swap", mem, "--cpus", "0.5", "--pids-limit", "256",
		"--cap-drop", "ALL", "--security-opt", "no-new-privileges", "--read-only",
		"--tmpfs", "/tmp:rw,exec,size=64m",
		"--tmpfs", "/home/alumno:rw,size=32m,uid=10001,gid=10001",
		"-v", Volumen(userID) + ":/trabajo",
		"--network", a.red(),
		"-e", "HOME=/home/alumno", "-e", "JMD_URL=http://ai-orchestrator:4000",
		// jmd ve, desde cualquier carpeta, las skills propias (que el LMS escribe en /trabajo/skills) y las del
		// curso. Las del curso no pueden ir en ~/.config/jmd/skills: el home es un tmpfs y tapa el enlace
		// que trae la imagen.
		"-e", "JMD_SKILLS=/trabajo/skills:/opt/skills-curso",
		"--user", "10001:10001", "--workdir", "/trabajo",
	}
	if a.Token != "" {
		// jmd lee la clave de JMD_API_KEY; el asistente, OSITO_TOKEN.
		args = append(args, "-e", "OSITO_TOKEN="+a.Token, "-e", "JMD_TOKEN="+a.Token, "-e", "JMD_API_KEY="+a.Token)
	}
	args = append(args, a.entornoDsh(userID)...)
	args = append(args, a.Clase.entorno(userID)...)
	return append(args, a.imagen(), "sleep", "2147483647")
}

// entornoDsh: las variables con las que «aula dsh web» arma --public-url y --trusted-host. Solo si PublicURL
// está definida y es una URL con host.
func (a *Aula) entornoDsh(userID string) []string {
	base := strings.TrimRight(strings.TrimSpace(a.PublicURL), "/")
	if base == "" {
		return nil
	}
	u, err := url.Parse(base)
	if err != nil || u.Host == "" || (u.Scheme != "http" && u.Scheme != "https") {
		return nil
	}
	return []string{
		"-e", "AULA_SUB=" + userID,
		"-e", "AULA_DSH_URL=" + base + "/dsh/" + url.PathEscape(userID) + "/",
		"-e", "AULA_DSH_HOST=" + u.Host,
	}
}

func (a *Aula) exec(ctx context.Context, args ...string) (string, error) {
	if a.run != nil {
		return a.run(ctx, args...)
	}
	out, err := exec.CommandContext(ctx, a.Runtime, args...).CombinedOutput()
	return strings.TrimSpace(string(out)), err
}

// Crear deja corriendo el contenedor del alumno. Devuelve true si ya existía y se reutilizó (también
// cuando se recrea por un cambio de configuración: su /trabajo es el mismo).
func (a *Aula) Crear(ctx context.Context, userID string) (bool, error) {
	c, _ := a.candados.LoadOrStore(userID, &sync.Mutex{})
	mu := c.(*sync.Mutex)
	mu.Lock()
	defer mu.Unlock()

	nombre := Nombre(userID)
	args := a.Args(userID)
	firma := a.Firma(userID)
	out, err := a.exec(ctx, "inspect", "-f", `{{.State.Running}} {{index .Config.Labels "`+EtiquetaFirma+`"}}`, nombre)
	reutilizado := false
	if err == nil {
		campos := strings.Fields(out)
		if len(campos) == 2 && campos[1] == firma {
			if campos[0] == "true" {
				return true, nil
			}
			if !a.imagenVieja(ctx, nombre) {
				a.prepararClase(ctx, userID)
				if o, err := a.exec(ctx, "start", nombre); err != nil {
					return false, fmt.Errorf("no se pudo arrancar el aula: %s", o)
				}
				return true, nil
			}
			// Parada y con una imagen anterior a la última reconstrucción de jmd/aula: la firma no lo
			// ve (lleva el nombre de la imagen, no su id), así que sin esto el alumno seguiría con las
			// skills viejas para siempre. Se recrea como abajo.
		}
		// Aula de antes del último cambio (otra memoria, sin las variables de la clase 3, otra imagen): se
		// recrea con la configuración nueva. El volumen /trabajo no se toca.
		slog.Info("aula: se recrea con la configuración nueva", "contenedor", nombre)
		if o, err := a.exec(ctx, "rm", "-f", nombre); err != nil {
			return false, fmt.Errorf("no se pudo renovar el aula: %s", o)
		}
		reutilizado = true
	}
	a.prepararClase(ctx, userID)
	if o, err := a.exec(ctx, args...); err != nil {
		return false, fmt.Errorf("no se pudo crear el aula: %s", o)
	}
	return reutilizado, nil
}

// prepararClase crea, si faltan, la base de Postgres y la instancia de Evolution Go del alumno. Un fallo
// se registra y no impide el aula: quien no esté en la clase 3 no debe notar nada.
func (a *Aula) prepararClase(ctx context.Context, userID string) {
	c := a.Clase
	if c.PGActivo() {
		pctx, cancel := context.WithTimeout(ctx, 20*time.Second)
		if out, err := a.ExecStdin(pctx, c.PG, scriptPG, []byte(c.sqlBase(userID))); err != nil {
			slog.Warn("aula: no se pudo preparar la base del alumno", "contenedor", Nombre(userID), "salida", out, "err", err)
		}
		cancel()
	}
	if c.EvoActivo() {
		if err := c.asegurarInstancia(ctx, userID); err != nil {
			slog.Warn("aula: no se pudo preparar la instancia de WhatsApp", "contenedor", Nombre(userID), "err", err)
			return
		}
		// Las bases de evolution-go viven en el mismo aula-pg: ahí se deja el webhook sin arrancar WhatsApp.
		if c.PGActivo() {
			pctx, cancel := context.WithTimeout(ctx, 20*time.Second)
			if out, err := a.ExecStdin(pctx, c.PG, scriptPGEvo, []byte(c.sqlWebhook(userID))); err != nil {
				slog.Warn("aula: no se pudo fijar el webhook de WhatsApp", "contenedor", Nombre(userID), "salida", out, "err", err)
			}
			cancel()
		}
	}
}

// Estado devuelve "corriendo", "parado" o "ninguno".
func (a *Aula) Estado(ctx context.Context, userID string) string {
	out, err := a.exec(ctx, "inspect", "-f", "{{.State.Running}}", Nombre(userID))
	switch {
	case err != nil:
		return "ninguno"
	case out == "true":
		return "corriendo"
	}
	return "parado"
}

// Exec ejecuta un comando de shell dentro del contenedor, con tope de 20 s.
func (a *Aula) Exec(ctx context.Context, nombre string, cmd ...string) (string, error) {
	if len(cmd) == 0 {
		return "", errors.New("falta el comando")
	}
	ctx, cancel := context.WithTimeout(ctx, 20*time.Second)
	defer cancel()
	return a.exec(ctx, "exec", nombre, "sh", "-c", strings.Join(cmd, " "))
}

// ExecStdin ejecuta un script de shell dentro del contenedor y le pasa stdin (para escribir archivos
// sin interpolar su contenido en la línea de comandos). Tope de 20 s.
func (a *Aula) ExecStdin(ctx context.Context, nombre, script string, stdin []byte) (string, error) {
	return a.ExecTope(ctx, nombre, script, stdin, 20*time.Second)
}

// ExecTope es ExecStdin con otro tope de tiempo (p. ej. «aula dsh abrir», que espera a que dsh web conteste).
// stdin puede ser nil. Nada de stdin aparece en la línea de comandos del host.
func (a *Aula) ExecTope(ctx context.Context, nombre, script string, stdin []byte, tope time.Duration) (string, error) {
	if a.run != nil {
		return a.run(ctx, "exec-stdin", nombre, script, string(stdin))
	}
	ctx, cancel := context.WithTimeout(ctx, tope)
	defer cancel()
	cmd := exec.CommandContext(ctx, a.Runtime, "exec", "-i", nombre, "sh", "-c", script)
	cmd.Stdin = bytes.NewReader(stdin)
	out, err := cmd.CombinedOutput()
	return strings.TrimSpace(string(out)), err
}

// Inicio devuelve cuándo arrancó el contenedor del alumno (State.StartedAt) si está corriendo, o "" si no lo
// está o no existe. Cambia cada vez que el aula se enciende o se recrea: el relé de IA del LMS lo usa para que el
// token de un aula caduque solo al apagarla.
func (a *Aula) Inicio(ctx context.Context, userID string) string {
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	out, err := a.exec(ctx, "inspect", "-f", "{{.State.Running}} {{.State.StartedAt}}", Nombre(userID))
	if err != nil {
		return ""
	}
	corriendo, inicio, ok := strings.Cut(strings.TrimSpace(out), " ")
	if !ok || corriendo != "true" || inicio == "" || strings.HasPrefix(inicio, "0001-") {
		return ""
	}
	return inicio
}

// ExecStream ejecuta un script de shell dentro del contenedor (en /trabajo), le pasa stdin y entrega la
// salida (stdout y stderr juntos) línea a línea mientras corre. El tope lo pone ctx.
func (a *Aula) ExecStream(ctx context.Context, nombre, script string, stdin []byte, linea func(string)) error {
	cmd := exec.CommandContext(ctx, a.Runtime, "exec", "-i", "-w", "/trabajo", nombre, "sh", "-c", script)
	cmd.Stdin = bytes.NewReader(stdin)
	pr, pw := io.Pipe()
	cmd.Stdout, cmd.Stderr = pw, pw
	if err := cmd.Start(); err != nil {
		return err
	}
	fin := make(chan error, 1)
	go func() {
		err := cmd.Wait()
		_ = pw.Close()
		fin <- err
	}()
	sc := bufio.NewScanner(pr)
	sc.Buffer(make([]byte, 64<<10), 1<<20)
	for sc.Scan() {
		linea(sc.Text())
	}
	_, _ = io.Copy(io.Discard, pr) // una línea de más de 1 MB: se descarta el resto para no trabar al proceso
	return <-fin
}

// Parar detiene el contenedor sin borrarlo: el volumen /trabajo se conserva.
func (a *Aula) Parar(ctx context.Context, nombre string) error {
	_, err := a.exec(ctx, "stop", "-t", "2", nombre)
	return err
}

// imagenVieja dice si el contenedor (parado) usa otra imagen que la que hoy tiene la etiqueta del aula.
// Ante cualquier duda (error, respuesta rara) dice que no: es mejor arrancar el aula que recrearla.
func (a *Aula) imagenVieja(ctx context.Context, nombre string) bool {
	suya, err := a.exec(ctx, "inspect", "-f", "{{.Image}}", nombre)
	if err != nil || !strings.HasPrefix(suya, "sha256:") {
		return false
	}
	actual, err := a.exec(ctx, "image", "inspect", "-f", "{{.Id}}", a.imagen())
	if err != nil || !strings.HasPrefix(actual, "sha256:") {
		return false
	}
	return suya != actual
}

// Borrar elimina el contenedor. Nunca borra el volumen del alumno.
func (a *Aula) Borrar(ctx context.Context, nombre string) error {
	_, err := a.exec(ctx, "rm", "-f", nombre)
	return err
}

// Listar devuelve los nombres de todos los contenedores de aula, corriendo o no.
func (a *Aula) Listar(ctx context.Context) ([]string, error) {
	out, err := a.exec(ctx, "ps", "-a", "--filter", "name=curso-", "--format", "{{.Names}}")
	if err != nil {
		return nil, err
	}
	res := []string{}
	for _, l := range strings.Split(out, "\n") {
		if l = strings.TrimSpace(l); l != "" {
			res = append(res, l)
		}
	}
	return res, nil
}

// AsegurarRed crea la red interna del aula (sin salida a internet) y conecta el gateway de IA a ella.
func (a *Aula) AsegurarRed(ctx context.Context, gateway string) error {
	if out, err := a.exec(ctx, "network", "create", "--internal", a.red()); err != nil && !strings.Contains(out, "already exists") {
		return fmt.Errorf("no se pudo crear la red del aula: %s", out)
	}
	if gateway == "" {
		return nil
	}
	if out, err := a.exec(ctx, "network", "connect", "--alias", "ai-orchestrator", a.red(), gateway); err != nil &&
		!strings.Contains(out, "already exists") && !strings.Contains(out, "already connected") {
		return fmt.Errorf("no se pudo conectar el gateway al aula: %s", out)
	}
	return nil
}

// ShellCmd arma «docker exec -it» a la shell del contenedor del alumno, ya dentro de /trabajo.
// El llamador la ejecuta con un PTY.
func (a *Aula) ShellCmd(ctx context.Context, userID string) *exec.Cmd {
	return exec.CommandContext(ctx, a.Runtime, "exec", "-it", "-e", "TERM=xterm-256color", "-w", "/trabajo", Nombre(userID), "sh")
}

// Errores de Leer.
var (
	ErrNoExiste = errors.New("el archivo no existe")
	ErrGrande   = errors.New("el archivo es demasiado grande")
)

// Leer devuelve el contenido de un archivo de /trabajo del alumno (ruta relativa a /trabajo, ya validada
// por el llamador). Falla con ErrNoExiste si no es un archivo y con ErrGrande si pasa de max bytes.
func (a *Aula) Leer(ctx context.Context, nombre, ruta string, max int64) ([]byte, error) {
	if a.run != nil {
		out, err := a.run(ctx, "leer", nombre, ruta)
		if err != nil {
			return nil, ErrNoExiste
		}
		return []byte(out), nil
	}
	ctx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	script := `f="/trabajo/$1"; test -f "$f" || exit 3; s=$(stat -c %s "$f"); [ "$s" -le "$2" ] || exit 4; cat "$f"`
	cmd := exec.CommandContext(ctx, a.Runtime, "exec", nombre, "sh", "-c", script, "--", ruta, fmt.Sprint(max))
	out, err := cmd.Output()
	if err != nil {
		var ee *exec.ExitError
		if errors.As(err, &ee) {
			switch ee.ExitCode() {
			case 3:
				return nil, ErrNoExiste
			case 4:
				return nil, ErrGrande
			}
		}
		return nil, err
	}
	return out, nil
}

// ErrDir: la carpeta pedida a Version no es un solo segmento limpio.
var ErrDir = errors.New("carpeta no válida")

// DirValido: un solo segmento de ruta con letras, dígitos, «.», «_» o «-»; nada de «/», «.» ni «..».
func DirValido(dir string) bool {
	if dir == "" || dir == "." || dir == ".." || len(dir) > 128 {
		return false
	}
	for _, c := range dir {
		if !(c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z' || c >= '0' && c <= '9' || c == '.' || c == '_' || c == '-') {
			return false
		}
	}
	return true
}

// versionScript: «base.css.proy». base = huella de fechas, tamaños y nombres de los archivos de la
// carpeta (sin .css); css = la de los .css (si solo cambia esta, el visor cambia las hojas sin recargar);
// proy = la lista de index.html de /trabajo (cambia cuando aparece un proyecto nuevo, aunque se mire otro).
// Se saltan logs, cachés y dependencias: escribir en .bun-cache no debe recargar la página.
const versionScript = `cd /trabajo 2>/dev/null || exit 0; d=.; [ -n "$1" ] && d="./$1"
l=$(find "$d" \( -name '*.log' -o -name __pycache__ -o -name .git -o -name node_modules -o -name .bun-cache -o -name .cache -o -name .npm \) -prune -o -type f -exec stat -c '%Y %s %n' {} + 2>/dev/null | sort)
b=$(printf '%s\n' "$l" | grep -v '\.css$' | md5sum | cut -c1-12)
c=$(printf '%s\n' "$l" | grep '\.css$' | md5sum | cut -c1-6)
p=$(find . -maxdepth 3 \( -name node_modules -o -name .git -o -name .bun-cache -o -name .cache -o -name .npm \) -prune -o -name index.html -print 2>/dev/null | sort | md5sum | cut -c1-6)
echo "$b.$c.$p"`

// Version es una huella corta del contenido de /trabajo/<dir> (o de todo /trabajo si dir está vacío),
// sin contar logs ni cachés. Cambia cuando el alumno guarda un archivo: el visor la sondea para refrescarse.
func (a *Aula) Version(ctx context.Context, nombre, dir string) (string, error) {
	if dir != "" && !DirValido(dir) {
		return "", ErrDir
	}
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	out, err := a.exec(ctx, "exec", nombre, "sh", "-c", versionScript, "--", dir)
	return strings.TrimSpace(out), err
}

// Dial abre una conexión TCP al puerto del contenedor del alumno SIN depender de la red: lanza
// «exec -i python3 -c <RelayAula> <puerto>» dentro del contenedor y usa su entrada y salida como conexión. Así el
// LMS funciona igual si corre en el host o en un contenedor, y el aula puede seguir en una red interna.
//
// No es «nc»: el nc de busybox 1.37 (Alpine) NO sale cuando el servidor cierra mientras su stdin sigue abierto
// (se queda en CLOSE_WAIT hasta que se cierra la entrada). Con nc, si dsh moría o cerraba un WebSocket, el LMS no
// veía EOF y el navegador se quedaba con el socket abierto para siempre (medido en el e2e del 31-10-2026: dsh caído
// y la interfaz «Deep diving» sin error). El relé sale en cuanto el servidor cierra; el cierre de la entrada se
// pasa como semicierre (shutdown SHUT_WR), igual que nc. python3 viene en jmd/aula (el asistente lo usa).
func (a *Aula) Dial(ctx context.Context, userID string, puerto int) (net.Conn, error) {
	cmd := exec.Command(a.Runtime, "exec", "-i", Nombre(userID), "python3", "-I", "-S", "-c", RelayAula, fmt.Sprint(puerto))
	in, err := cmd.StdinPipe()
	if err != nil {
		return nil, err
	}
	out, err := cmd.StdoutPipe()
	if err != nil {
		return nil, err
	}
	if err := cmd.Start(); err != nil {
		return nil, err
	}
	return &conexionExec{cmd: cmd, in: in, out: out}, nil
}

// RelayAula: relé stdin/stdout <-> 127.0.0.1:<argv[1]> (ver Dial). Sale con el EOF del servidor; el EOF de la
// entrada solo cierra la mitad de escritura. Exportado para probarlo sin contenedor.
const RelayAula = `import os,socket,select,sys
s=socket.create_connection(("127.0.0.1",int(sys.argv[1])))
f=[0,s]
while 1:
 for x in select.select(f,[],[])[0]:
  if x==0:
   b=os.read(0,65536)
   if b: s.sendall(b)
   else: s.shutdown(socket.SHUT_WR); f.remove(0)
  else:
   b=s.recv(65536)
   if not b: sys.exit(0)
   v=memoryview(b)
   while v: v=v[os.write(1,v):]
`

// conexionExec adapta un proceso a net.Conn. No soporta plazos: el llamador usa cierres con contexto.
type conexionExec struct {
	cmd  *exec.Cmd
	in   io.WriteCloser
	out  io.ReadCloser
	once sync.Once
}

type direccionExec struct{}

func (direccionExec) Network() string { return "exec" }
func (direccionExec) String() string  { return "aula" }

func (c *conexionExec) Read(p []byte) (int, error)  { return c.out.Read(p) }
func (c *conexionExec) Write(p []byte) (int, error) { return c.in.Write(p) }
func (c *conexionExec) Close() error {
	c.once.Do(func() {
		_ = c.in.Close()
		if c.cmd.Process != nil {
			_ = c.cmd.Process.Kill()
		}
		go func() { _ = c.cmd.Wait() }()
	})
	return nil
}
func (c *conexionExec) LocalAddr() net.Addr                { return direccionExec{} }
func (c *conexionExec) RemoteAddr() net.Addr               { return direccionExec{} }
func (c *conexionExec) SetDeadline(t time.Time) error      { return nil }
func (c *conexionExec) SetReadDeadline(t time.Time) error  { return nil }
func (c *conexionExec) SetWriteDeadline(t time.Time) error { return nil }

// Proyecto es una carpeta de /trabajo con un index.html que el visor puede mostrar.
type Proyecto struct {
	Ruta   string `json:"ruta"`   // relativa a /trabajo, p. ej. "veterinaria/index.html"
	Nombre string `json:"nombre"` // para mostrar
	Mod    int64  `json:"mod"`    // última modificación (segundos Unix)
}

// Archivo es un archivo de /trabajo que puede mostrarse en el panel del aula.
// Descargable lo completa la capa HTTP, que es la dueña de la lista de tipos permitidos.
type Archivo struct {
	Ruta        string    `json:"ruta"`
	Bytes       int64     `json:"bytes"`
	Modificado  time.Time `json:"modificado"`
	Descargable bool      `json:"descargable"`
}

var carpetasArchivosOmitidas = map[string]bool{
	"node_modules": true,
	".git":         true,
	".cache":       true,
	".agents":      true,
	".dsh":         true,
}

// ListarArchivos devuelve hasta 300 archivos de /trabajo, a no más de tres niveles y del más
// reciente al más antiguo. El filtrado se repite al interpretar la salida para no depender solo de find.
func (a *Aula) ListarArchivos(ctx context.Context, nombre string) ([]Archivo, error) {
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	script := `find /trabajo -mindepth 1 -maxdepth 3 \( -name node_modules -o -name .git -o -name .cache -o -name .agents -o -name .dsh \) -prune -o -type f -exec stat -c '%Y %s %n' {} + 2>/dev/null | sort -nr | head -n 300`
	out, err := a.exec(ctx, "exec", nombre, "sh", "-c", script)
	if err != nil {
		return nil, err
	}
	return archivosDe(out), nil
}

func archivosDe(out string) []Archivo {
	res := make([]Archivo, 0, 64)
	for _, linea := range strings.Split(out, "\n") {
		campos := strings.SplitN(strings.TrimSpace(linea), " ", 3)
		if len(campos) != 3 || !strings.HasPrefix(campos[2], "/trabajo/") {
			continue
		}
		ruta := strings.TrimPrefix(campos[2], "/trabajo/")
		partes := strings.Split(ruta, "/")
		if len(partes) == 0 || len(partes) > 3 || ruta == "." || path.IsAbs(ruta) || path.Clean(ruta) != ruta || strings.ContainsRune(ruta, 0) || strings.Contains(ruta, "\\") {
			continue
		}
		omitida := false
		for _, parte := range partes {
			if carpetasArchivosOmitidas[parte] {
				omitida = true
				break
			}
		}
		if omitida {
			continue
		}
		var mod, bytes int64
		if _, err := fmt.Sscan(campos[0], &mod); err != nil || mod < 0 {
			continue
		}
		if _, err := fmt.Sscan(campos[1], &bytes); err != nil || bytes < 0 {
			continue
		}
		res = append(res, Archivo{Ruta: ruta, Bytes: bytes, Modificado: time.Unix(mod, 0).UTC()})
	}
	sort.SliceStable(res, func(i, j int) bool { return res[i].Modificado.After(res[j].Modificado) })
	if len(res) > 300 {
		res = res[:300]
	}
	return res
}

// Proyectos lista, del más reciente al más antiguo, las carpetas de /trabajo (hasta 3 niveles) que tienen
// un index.html: lo que el alumno va creando. El asistente («osito/frontend») va con su nombre propio y el
// resto de /trabajo/osito no cuenta. El index.html de la raíz es solo la puerta al asistente y no se lista.
func (a *Aula) Proyectos(ctx context.Context, nombre string) ([]Proyecto, error) {
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	script := `find /trabajo -maxdepth 4 \( -name node_modules -o -name .git -o -name __pycache__ -o -name .bun-cache -o -path /trabajo/osito \) -prune -o -type f -name '*.html' -exec stat -c '%Y %n' {} + 2>/dev/null; [ -f /trabajo/osito/frontend/index.html ] && stat -c '%Y %n' /trabajo/osito/frontend/index.html`
	out, _ := a.exec(ctx, "exec", nombre, "sh", "-c", script)
	return proyectosDe(out), nil
}

// proyectosDe arma la lista del visor con la salida de «stat -c '%Y %n'»: cada carpeta con index.html es un
// proyecto; en una carpeta SIN index.html, cada página .html suelta también lo es (p. ej. reportes/ventas.html o
// mesa-ayuda/public/p5-obra.html). Las demás páginas de una carpeta con index.html no se listan: se llega por sus
// enlaces. Más recientes primero; como mucho 60.
func proyectosDe(out string) []Proyecto {
	type pagina struct {
		ruta string
		mod  int64
	}
	var paginas []pagina
	conIndex := map[string]bool{}
	for _, l := range strings.Split(out, "\n") {
		campos := strings.SplitN(strings.TrimSpace(l), " ", 2)
		if len(campos) != 2 || !strings.HasPrefix(campos[1], "/trabajo/") {
			continue
		}
		var mod int64
		if _, err := fmt.Sscan(campos[0], &mod); err != nil {
			continue
		}
		ruta := strings.TrimPrefix(campos[1], "/trabajo/")
		if ruta == "index.html" { // la portada que redirige al asistente
			continue
		}
		if path.Base(ruta) == "index.html" {
			conIndex[path.Dir(ruta)] = true
		}
		paginas = append(paginas, pagina{ruta, mod})
	}
	res := []Proyecto{}
	for _, pg := range paginas {
		dir, base := path.Dir(pg.ruta), path.Base(pg.ruta)
		var nom string
		switch {
		case pg.ruta == "osito/frontend/index.html":
			nom = "Mi asistente (Robo)"
		case base == "index.html":
			nom = dir
		case conIndex[dir]:
			continue
		default:
			nom = pg.ruta
		}
		res = append(res, Proyecto{Ruta: pg.ruta, Nombre: nom, Mod: pg.mod})
	}
	sort.SliceStable(res, func(i, j int) bool { return res[i].Mod > res[j].Mod })
	if len(res) > 60 {
		res = res[:60]
	}
	return res
}
