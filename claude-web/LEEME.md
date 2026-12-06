# Claude Web · taller de Design Thinking

Réplica académica de la interfaz web de Claude (claude.ai) para el taller de Design Thinking de JMD Learning.
Barra lateral con las cinco fases del taller (1 · El reto … 5 · Probar), herramientas como «Tu MVP en 15
minutos» y «Pídele código», selector de modelo y chats guardados en el navegador (`localStorage`, claves
`claudeweb.*`). Con `?visor` se oculta la barra lateral (así se ve dentro de las escenas del LIVE).

En producción: <https://jmd-learn.online/claude-web/>. Esta carpeta es la **fuente de verdad** desde el 06-12-2026;
la copia vieja de `~/Documents/deepseek-harness/default-workspace/claude-web/` ya no se edita.

## Motores (en este orden)

1. **Dentro del LMS:** `POST /api/v1/claude-web/chat` con la cookie de sesión. El servidor usa la clave de
   DeepSeek de la clase (el navegador nunca la ve) y lo cobra contra el tope diario del alumno, el mismo del
   relé de IA. Sin sesión responde 401 y se pasa al siguiente.
2. **Clave propia de DeepSeek** pegada en ⚙︎ (se guarda solo en ese navegador; llamada directa a api.deepseek.com).
3. **Plantillas del taller**, sin red.

## Modo código y artefactos

La fase 4 · Prototipo, la herramienta «Pídele código» y el botón «Código» del compositor piden UN archivo
HTML autocontenido (`modo: "codigo"`: el servidor añade sus reglas y sube la salida a 6000 tokens). Si la
respuesta trae HTML (o CSS y JS en bloques aparte, que se unen en un documento), se muestra como artefacto:
pestañas «Vista previa» / «Código», Copiar, «Descargar .html», «Abrir en pestaña» y «Guardar en trabajos».

El prototipo corre en `<iframe sandbox="allow-scripts" srcdoc=…>` **sin** `allow-same-origin` (origen
opaco: no ve cookies ni almacenamiento del LMS) y con esta CSP como primer elemento del documento:

    default-src 'none'; img-src data: blob:; media-src data: blob:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; font-src data:

Es decir: sin red, sin CDN. «Abrir en pestaña» abre una envoltura `blob:` sin scripts propios que contiene
el mismo iframe aislado.

## Trabajos de la clase

`/api/v1/claude-web/trabajos` (con sesión): el alumno ve los suyos y los compartidos con su cohorte; el
personal ve todos y filtra por cohorte. Tope de 200 KB por trabajo y 50 por alumno. Código en
`lms/api/internal/httpapi/claude_web_trabajos.go` y `lms/api/internal/store/trabajos_claude.go`.
Sin sesión se guarda en «Mis trabajos (solo en este navegador)» (`claudeweb.trabajos`, máximo 20).

## Pruebas

Abre `index.html?test=1` (servido por HTTP): pruebas internas del markdown, los artefactos y la CSP.

## Desplegar

nginx sirve los archivos estáticos desde `/var/www/claude-web/` en el EC2 de jmd-learn.online (dueño www-data).

```bash
# 1) respaldo en el servidor
ssh -i ~/Downloads/curdilmer.pem ubuntu@3.151.56.55 \
  'mkdir -p ~/backups-nginx && sudo cp -a /var/www/claude-web ~/backups-nginx/claude-web-antes-$(date +%Y%m%d-%H%M)'
# 2) subir y copiar (sin los ._* de macOS)
rsync -av --exclude '._*' --exclude 'LEEME.md' -e "ssh -i ~/Downloads/curdilmer.pem" \
  ~/Documents/jmd/claude-web/ ubuntu@3.151.56.55:~/claude-web-src/
ssh -i ~/Downloads/curdilmer.pem ubuntu@3.151.56.55 \
  "sudo rsync -a --exclude '._*' --exclude 'LEEME.md' ~/claude-web-src/ /var/www/claude-web/ && sudo chown -R www-data:www-data /var/www/claude-web"
```

Los cambios del API (`lms/api`) se despliegan aparte con `bash ~/desplegar-lms.sh` en el servidor.
