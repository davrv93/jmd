package httpapi

import (
	"context"
	"errors"
	"html"
	"log/slog"
	"net"
	"net/http"
	"net/http/httputil"
	"net/url"
	"path"
	"strings"
	"time"

	"github.com/davrv93/jmd/lms/api/internal/aula"
	"github.com/davrv93/jmd/lms/api/internal/content"
)

// Visor del modo LIVE: el LMS sirve, como estático, lo que el alumno guarda en /trabajo de su contenedor
// y reenvía las llamadas /api del asistente. Nada se monta en el proceso del LMS: todo pasa por el aula.

const maxVista = 5 << 20     // 5 MB por archivo
const maxDescarga = 20 << 20 // 20 MB por archivo descargable

// mimeVista: lista cerrada de extensiones servibles y su tipo. No se adivina por contenido.
var mimeVista = map[string]string{
	".html": "text/html; charset=utf-8", ".htm": "text/html; charset=utf-8",
	".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
	".json": "application/json; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png",
	".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp", ".ico": "image/x-icon",
	".txt": "text/plain; charset=utf-8", ".md": "text/plain; charset=utf-8",
	".woff": "font/woff", ".woff2": "font/woff2", ".map": "application/json; charset=utf-8", ".wasm": "application/wasm",
}

// mimeDescarga: formatos que el aula deja guardar. Los que también están en mimeVista conservan
// su vista en línea salvo que se pida ?descargar=1; los demás siempre salen como adjunto.
var mimeDescarga = map[string]string{
	".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
	".xls":  "application/vnd.ms-excel",
	".csv":  "text/csv; charset=utf-8",
	".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
	".pdf":  "application/pdf",
	".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
	".zip":  "application/zip",
	".txt":  "text/plain; charset=utf-8",
	".json": "application/json; charset=utf-8",
	".md":   "text/plain; charset=utf-8",
	".png":  "image/png",
	".jpg":  "image/jpeg",
}

func archivoDescargable(ruta string) bool {
	_, ok := mimeDescarga[strings.ToLower(path.Ext(ruta))]
	return ok
}

// contentDisposition produce el fallback ASCII primero y filename* UTF-8 después (RFC 6266 §4.3 y apéndice D).
func contentDisposition(ruta string) string {
	nombre := path.Base(ruta)
	var ascii strings.Builder
	for _, r := range nombre {
		if r >= 0x20 && r <= 0x7e && r != '"' && r != '\\' && r != '%' {
			ascii.WriteRune(r)
		} else {
			ascii.WriteByte('_')
		}
	}
	fallback := strings.TrimSpace(ascii.String())
	if fallback == "" || fallback == "." || fallback == ".." {
		fallback = "archivo"
	}
	utf8 := strings.ReplaceAll(url.QueryEscape(nombre), "+", "%20")
	return `attachment; filename="` + fallback + `"; filename*=UTF-8''` + utf8
}

// cspVista: la página del alumno sale a internet como en su laptop (CDN, Google Fonts, imágenes y APIs por HTTPS):
// lo que arma el agente casi siempre trae <script src="https://cdn…">. Corre en el origen del LMS y ya admitía JS
// en línea, así que abrir https: no le da acceso nuevo al LMS; sí le deja enviar datos fuera. Solo la abren su dueño
// y el instructor de su grupo (vistaAcceso). Sigue sin http: plano y solo se enmarca en el propio LMS.
const cspVista = "default-src 'self' https:; script-src 'self' 'unsafe-inline' 'unsafe-eval' https: blob:; " +
	"style-src 'self' 'unsafe-inline' https:; img-src 'self' data: blob: https:; font-src 'self' data: https:; " +
	"media-src 'self' blob: https:; connect-src 'self' https: wss:; worker-src 'self' blob:; frame-ancestors 'self'"

// scriptConsola avisa al panel de los errores de la página (T-4.6) y lleva las llamadas a «/api/…» (fetch,
// XMLHttpRequest, EventSource) a «/vista/<tú>/api/…»: los agentes escriben fetch("/api/x") como en localhost y,
// sin esto, en el visor esa llamada cae en el LMS y no en el puerto 8766 del aula. Solo se inserta en HTML.
const scriptConsola = `<script>(function(){var b=location.pathname.split("/").slice(0,3).join("/"),o=location.origin,R=/^\/(api|imagenes)\//;function f(u){if(typeof u!=="string")return u;if(u.indexOf(o+"/")===0&&R.test(u.slice(o.length)))u=u.slice(o.length);return R.test(u)?b+u:u}var F=window.fetch;if(F)window.fetch=function(i,c){if(typeof i==="string")i=f(i);else if(i&&i.url){var g=f(i.url);if(g!==i.url)i=new Request(g,i)}return F.call(this,i,c)};var X=XMLHttpRequest.prototype.open;XMLHttpRequest.prototype.open=function(m,u){arguments[1]=f(u);return X.apply(this,arguments)};var E=window.EventSource;if(E){window.EventSource=function(u,c){return new E(f(u),c)};window.EventSource.prototype=E.prototype}var D=Object.getOwnPropertyDescriptor(HTMLImageElement.prototype,"src");if(D&&D.set)Object.defineProperty(HTMLImageElement.prototype,"src",{configurable:true,enumerable:D.enumerable,get:D.get,set:function(v){D.set.call(this,f(v))}})})();window.addEventListener("error",function(e){parent.postMessage({tipo:"consola",nivel:"error",mensaje:String(e.message),archivo:e.filename,linea:e.lineno},location.origin)});window.addEventListener("unhandledrejection",function(e){parent.postMessage({tipo:"consola",nivel:"error",mensaje:String(e.reason)},location.origin)});</script>`

// inyectarConsola pone scriptConsola antes de </head>, o al inicio si no hay cabecera.
func inyectarConsola(html []byte) []byte {
	s := string(html)
	if i := strings.Index(strings.ToLower(s), "</head>"); i >= 0 {
		return []byte(s[:i] + scriptConsola + s[i:])
	}
	return []byte(scriptConsola + s)
}

// vistaAcceso valida que el que pregunta sea el dueño, el admin o un instructor de su grupo.
func (s *Server) vistaAcceso(w http.ResponseWriter, r *http.Request, p *Principal, sub string) bool {
	if !s.puedeVerAlumno(r.Context(), p, sub) {
		writeErr(w, 403, "forbidden", "ese visor es de otra persona")
		return false
	}
	return true
}

// vistaRuta normaliza la ruta pedida. Vacía, terminada en / o sin extensión (una carpeta) es su index.html;
// un «trabajo/» al inicio sobra porque el visor ya parte de /trabajo. ok=false si es peligrosa.
func vistaRuta(raw string) (string, bool) {
	if strings.ContainsRune(raw, 0) || strings.Contains(raw, "..") {
		return "", false
	}
	raw = strings.TrimPrefix(strings.TrimPrefix(raw, "/"), "trabajo/")
	if raw == "trabajo" {
		raw = ""
	}
	if raw != "" && !strings.HasSuffix(raw, "/") && path.Ext(raw) == "" {
		raw += "/"
	}
	if raw == "" || strings.HasSuffix(raw, "/") {
		raw += "index.html"
	}
	clean := path.Clean(raw)
	if clean == "." || !content.SafeRel(clean) {
		return "", false
	}
	return clean, true
}

// vistaServir: GET /vista/{sub}/{ruta...}.
func (s *Server) vistaServir(w http.ResponseWriter, r *http.Request, p *Principal) {
	sub := r.PathValue("sub")
	if !s.vistaAcceso(w, r, p, sub) {
		return
	}
	if !s.aulaListo(w) {
		return
	}
	// Aula apagada (15 min sin uso, o se borró el contenedor): si la pide su dueño, el visor la enciende; si la
	// mira el instructor, una página que lo dice (antes salía un 500 con X-Frame-Options DENY: «rechazó la conexión»).
	if s.Aula.Estado(r.Context(), sub) != "corriendo" {
		if sub != p.ID {
			vistaApagada(w)
			return
		}
		if _, err := s.Aula.Crear(r.Context(), sub); err != nil {
			slog.Warn("visor: no se pudo encender el aula", "aula", aula.Nombre(sub), "err", err)
			vistaApagada(w)
			return
		}
	}
	// Lo que el agente escribe cambia en cada corrida: «api/chat» relativo desde una carpeta, una URL armada con la
	// carpeta de la página o la imagen /imagenes/x.png del backend. Si la ruta pasa por «api/» va al backend; si pasa
	// por «imagenes/» y no hay tal archivo en /trabajo, también (el backend sirve sus imágenes).
	if destino, ok := rutaBackend(r.PathValue("ruta")); ok {
		if strings.HasPrefix(destino, "/api/") {
			s.vistaReenviar(w, r, p, sub, destino)
			return
		}
		if _, err := s.Aula.Leer(r.Context(), aula.Nombre(sub), r.PathValue("ruta"), 1); errors.Is(err, aula.ErrNoExiste) {
			s.vistaReenviar(w, r, p, sub, destino)
			return
		}
	}
	ruta, ok := vistaRuta(r.PathValue("ruta"))
	if !ok {
		writeErr(w, 400, "ruta_invalida", "ruta no permitida")
		return
	}
	ext := strings.ToLower(path.Ext(ruta))
	ctVista, vistaOK := mimeVista[ext]
	ctDescarga, descargaOK := mimeDescarga[ext]
	descargar := descargaOK && (r.URL.Query().Get("descargar") == "1" || !vistaOK)
	if !vistaOK && !descargaOK {
		writeErr(w, 415, "tipo_no_permitido", "ese tipo de archivo no se sirve en el visor")
		return
	}
	ct, max := ctVista, int64(maxVista)
	if descargar {
		ct, max = ctDescarga, int64(maxDescarga)
	}
	raw, err := s.Aula.Leer(r.Context(), aula.Nombre(sub), ruta, max)
	switch {
	case errors.Is(err, aula.ErrNoExiste):
		vistaVacia(w, ruta)
		return
	case errors.Is(err, aula.ErrGrande):
		if descargar {
			writeErr(w, 413, "demasiado_grande", "el archivo pasa de 20 MB")
		} else {
			writeErr(w, 413, "demasiado_grande", "el archivo pasa de 5 MB")
		}
		return
	case err != nil:
		internal(w, err)
		return
	}
	tocarAula(sub)
	if !descargar && strings.HasPrefix(ct, "text/html") {
		raw = inyectarConsola(raw)
	}
	h := w.Header()
	h.Set("Content-Type", ct)
	h.Set("Cache-Control", "no-store")
	h.Set("X-Content-Type-Options", "nosniff")
	if descargar {
		h.Set("Content-Disposition", contentDisposition(ruta))
	} else {
		h.Set("X-Frame-Options", "SAMEORIGIN")
		h.Set("Content-Security-Policy", cspVista)
	}
	w.WriteHeader(200)
	_, _ = w.Write(raw)
}

// vistaVacia responde 404 con una página amable (el visor la muestra dentro de su marco).
func vistaVacia(w http.ResponseWriter, ruta string) {
	h := w.Header()
	h.Set("Content-Type", "text/html; charset=utf-8")
	h.Set("Cache-Control", "no-store")
	h.Set("X-Frame-Options", "SAMEORIGIN")
	h.Set("X-Content-Type-Options", "nosniff")
	w.WriteHeader(404)
	_, _ = w.Write([]byte(`<!doctype html><meta charset="utf-8"><meta name="color-scheme" content="light dark">` +
		`<body style="font-family:system-ui,sans-serif;max-width:34rem;margin:3rem auto;padding:0 1rem;line-height:1.5">` +
		`<h2>Todavía no hay nada aquí</h2><p>No existe <code>` + html.EscapeString(ruta) + `</code> en tu carpeta de trabajo.</p>` +
		`<p>En la terminal prueba: <code>aula nuevo html</code> y escribe <code>html/index.html</code> en la barra de arriba.</p>`))
}

// vistaApagada: el aula no está encendida (página propia, enmarcable en el LMS, en vez de un error).
func vistaApagada(w http.ResponseWriter) {
	h := w.Header()
	h.Set("Content-Type", "text/html; charset=utf-8")
	h.Set("Cache-Control", "no-store")
	h.Set("X-Frame-Options", "SAMEORIGIN")
	h.Set("X-Content-Type-Options", "nosniff")
	w.WriteHeader(503)
	_, _ = w.Write([]byte(`<!doctype html><meta charset="utf-8"><meta name="color-scheme" content="light dark">` +
		`<body style="font-family:system-ui,sans-serif;max-width:34rem;margin:3rem auto;padding:0 1rem;line-height:1.5">` +
		`<h2>El aula está apagada</h2><p>Se enciende sola cuando su dueño abre el visor, la terminal o DeepSeek Harness. Pulsa recargar en unos segundos.</p>`))
}

// vistaVersion: GET /api/v1/vista/version (el propio alumno) y /api/v1/vista/{sub}/version (personal).
func (s *Server) vistaVersion(w http.ResponseWriter, r *http.Request, p *Principal) {
	sub := r.PathValue("sub")
	if sub == "" {
		sub = p.ID
	}
	if !s.vistaAcceso(w, r, p, sub) {
		return
	}
	if !s.aulaListo(w) {
		return
	}
	// ?dir=<carpeta>: la huella solo de ese proyecto (un segmento). Vacío = todo /trabajo.
	dir := r.URL.Query().Get("dir")
	if dir != "" && !aula.DirValido(dir) {
		badRequest(w, "dir debe ser una sola carpeta (letras, números, . _ -)")
		return
	}
	v, err := s.Aula.Version(r.Context(), aula.Nombre(sub), dir)
	if err != nil {
		writeJSON(w, 200, map[string]any{"version": "", "t": time.Now().UTC().Format(time.RFC3339)})
		return
	}
	writeJSON(w, 200, map[string]any{"version": v, "t": time.Now().UTC().Format(time.RFC3339)})
}

// vistaProyectos: GET /api/v1/vista/proyectos (el propio alumno) y /api/v1/vista/{sub}/proyectos (personal).
func (s *Server) vistaProyectos(w http.ResponseWriter, r *http.Request, p *Principal) {
	sub := r.PathValue("sub")
	if sub == "" {
		sub = p.ID
	}
	if !s.vistaAcceso(w, r, p, sub) {
		return
	}
	if !s.aulaListo(w) {
		return
	}
	lista, err := s.Aula.Proyectos(r.Context(), aula.Nombre(sub))
	if err != nil || lista == nil {
		lista = []aula.Proyecto{}
	}
	writeJSON(w, 200, lista)
}

// vistaArchivos: GET /api/v1/vista/{sub}/archivos. Lista /trabajo para el dueño o el instructor de su grupo.
func (s *Server) vistaArchivos(w http.ResponseWriter, r *http.Request, p *Principal) {
	sub := r.PathValue("sub")
	if !s.vistaAcceso(w, r, p, sub) {
		return
	}
	if !s.aulaListo(w) {
		return
	}
	// Igual que el visor: el dueño puede encender su aula al abrir el panel. El instructor no enciende
	// contenedores ajenos; si está apagado recibe una lista vacía y puede actualizar cuando el alumno entre.
	if s.Aula.Estado(r.Context(), sub) != "corriendo" && sub == p.ID {
		if _, err := s.Aula.Crear(r.Context(), sub); err != nil {
			internal(w, err)
			return
		}
	}
	lista, err := s.Aula.ListarArchivos(r.Context(), aula.Nombre(sub))
	if err != nil || lista == nil {
		lista = []aula.Archivo{}
	} else {
		tocarAula(sub)
	}
	for i := range lista {
		lista[i].Descargable = archivoDescargable(lista[i].Ruta)
	}
	writeJSON(w, 200, lista)
}

// restoPermitido: cualquier ruta bajo /api/ del puerto 8766 del aula (el asistente o, en la clase 3, el
// backend Bun del alumno), siempre que sea relativa y limpia: sin «..», «.», barras dobles, «\\» ni NUL.
func restoPermitido(resto string) bool {
	return !strings.ContainsRune(resto, 0) && len(resto) <= 512 && content.SafeRel(resto)
}

// metodosVista: lo que el dueño puede mandar a su backend. El personal solo GET.
var metodosVista = []string{http.MethodGet, http.MethodPost, http.MethodPut, http.MethodPatch, http.MethodDelete}

// vistaAPI: GET|POST|PUT|PATCH|DELETE /vista/{sub}/api/{resto...}. Reenvía al puerto 8766 del contenedor del
// alumno (su asistente o su propio backend). Solo el dueño escribe; el personal solo mira (GET).
func (s *Server) vistaAPI(w http.ResponseWriter, r *http.Request, p *Principal) {
	sub := r.PathValue("sub")
	if !s.vistaAcceso(w, r, p, sub) {
		return
	}
	if !s.aulaListo(w) {
		return
	}
	// El personal puede mirar (GET) pero nunca actuar en nombre del alumno.
	if r.Method != http.MethodGet && sub != p.ID {
		writeErr(w, 403, "forbidden", "solo el dueño puede enviar a su aula")
		return
	}
	if r.Header.Get("Upgrade") != "" {
		writeErr(w, 400, "sin_websocket", "el visor no admite WebSocket")
		return
	}
	resto := r.PathValue("resto")
	if !restoPermitido(resto) {
		notFound(w, "la ruta")
		return
	}
	s.vistaReenviar(w, r, p, sub, "/api/"+resto)
}

// vistaAnidada: PUT|POST|PATCH|DELETE /vista/{sub}/{ruta...} cuando la ruta pasa por «api/» más abajo (p. ej.
// /vista/<tú>/mickey/api/chat, de un fetch("api/chat") relativo): va al mismo backend que /vista/<tú>/api/chat.
func (s *Server) vistaAnidada(w http.ResponseWriter, r *http.Request, p *Principal) {
	sub := r.PathValue("sub")
	if !s.vistaAcceso(w, r, p, sub) || !s.aulaListo(w) {
		return
	}
	destino, ok := rutaBackend(r.PathValue("ruta"))
	if !ok || !strings.HasPrefix(destino, "/api/") {
		notFound(w, "la ruta")
		return
	}
	s.vistaReenviar(w, r, p, sub, destino)
}

// rutaBackend: si la ruta pedida (relativa a /vista/<sub>/) pasa por un segmento «api» o «imagenes» con algo
// detrás, la ruta equivalente en el backend del aula (/api/… o /imagenes/…). Lo de antes del segmento se ignora.
func rutaBackend(ruta string) (string, bool) {
	partes := strings.Split(ruta, "/")
	for i := 0; i < len(partes)-1; i++ {
		if partes[i] == "api" || partes[i] == "imagenes" {
			resto := strings.Join(partes[i+1:], "/")
			if !restoPermitido(resto) {
				return "", false
			}
			return "/" + partes[i] + "/" + resto, true
		}
	}
	return "", false
}

// vistaReenviar lleva la petición al puerto 8766 del aula del alumno (destino = /api/… o /imagenes/…). Solo el
// dueño escribe; el personal solo mira (GET).
func (s *Server) vistaReenviar(w http.ResponseWriter, r *http.Request, p *Principal, sub, destino string) {
	if r.Method != http.MethodGet && sub != p.ID {
		writeErr(w, 403, "forbidden", "solo el dueño puede enviar a su aula")
		return
	}
	if r.Header.Get("Upgrade") != "" {
		writeErr(w, 400, "sin_websocket", "el visor no admite WebSocket")
		return
	}
	tocarAula(sub)
	r.Body = http.MaxBytesReader(w, r.Body, 10<<20)
	proxy := &httputil.ReverseProxy{
		Rewrite: func(pr *httputil.ProxyRequest) {
			pr.Out.URL = &url.URL{Scheme: "http", Host: "asistente", Path: destino, RawQuery: pr.In.URL.RawQuery}
			pr.Out.Host = "asistente"
			pr.Out.Header.Del("Cookie")
			pr.Out.Header.Del("Authorization")
		},
		Transport: &http.Transport{
			DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) {
				return s.Aula.Dial(ctx, sub, 8766)
			},
			DisableKeepAlives:     true,
			ResponseHeaderTimeout: 180 * time.Second,
		},
		FlushInterval: -1,
		ErrorHandler: func(w http.ResponseWriter, _ *http.Request, err error) {
			writeErr(w, 503, "asistente_apagado", "Nada escucha en el puerto 8766 de tu aula: arranca tu asistente (aula iniciar) o tu backend")
		},
	}
	proxy.ServeHTTP(w, r)
}
