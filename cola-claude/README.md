# Cola de Claude

Instrucciones remotas para el simulador `jmd-learn.online/claude-web/`. El alumno diseña el prompt y lo encola con el
botón **Laptop del instructor**. El instructor lo ejecuta con Claude Code real en su laptop, lo audita y lo publica.
El alumno ve el estado en vivo (puesto en la cola, herramientas que usa Claude), y al publicarse: la nota de auditoría,
el prompt ajustado si lo hubo, cada paso de Claude Code con su contenido, la respuesta, los archivos y una vista previa.

## Trabajador (laptop del instructor)

```bash
node ~/Documents/jmd/cola-claude/trabajador.mjs
```

Lee la clave de `~/.cola-claude.env` (la deja ahí `desplegar.sh` la primera vez). Por cada encargo:

- `e` ejecutar · `m` modificar el prompt (abre `$EDITOR`, por defecto nano; `EDITOR="code --wait"` para VS Code)
- `o` cambiar el modelo · `r` rechazar con nota · `s` dejarlo para después · `p` pausar la cola

Al terminar, la auditoría: `p` publicar · `n` publicar con nota · `c` pedirle una corrección a Claude (misma sesión)
· `a` abrir la carpeta · `v` ver el HTML en el navegador · `t` ver la respuesta · `r` rechazar · `x` devolver a la cola.

Cada encargo trabaja en `~/Downloads/cola-claude/<fecha>-<alumno>-<id>/`. Si el alumno sigue escribiendo en el mismo
chat, el encargo nuevo continúa la misma carpeta y la misma sesión de Claude (`--resume`).

**Aislamiento.** Claude corre con `--restricted --safe-mode --strict-mcp-config --tools Read,Write,Edit,Glob,Grep
--permission-mode acceptEdits`: sin Bash, sin red, sin MCP ni CLAUDE.md del instructor, y las herramientas de archivo
confinadas a la carpeta del encargo (probado: leer `~/.zshrc` o escribir en `~` se deniega). Las rutas de la Mac se
reemplazan por rutas relativas antes de publicar.

## Servidor

`servidor.mjs`, Node sin dependencias, contenedor `cola-claude` en `127.0.0.1:18832`, datos en `~/cola-claude/datos`.
Los archivos publicados se sirven con `Content-Security-Policy: sandbox`, así un HTML del alumno no lee cookies ni el
almacenamiento de jmd-learn.online. Topes: 2 encargos abiertos y 15 por día por alumno, 40 por hora por IP.

```bash
node --test                                         # pruebas
LLAVE=~/Downloads/curdilmer.pem ./desplegar.sh      # servicio + simulador (web | servicio para uno solo)
```
