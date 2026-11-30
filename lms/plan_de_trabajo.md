# Plan de trabajo: descargas del aula

## Objetivo y alcance
Permitir listar y descargar desde el LIVE los archivos generados en `/trabajo`, con control de acceso, rutas seguras, límite de 20 MB, cabeceras RFC 6266, interfaz accesible y soporte para la vista del instructor.

## Referencias consultadas
- Encargo: `/private/tmp/claude-501/-Users-david-roncal-Downloads-PjgFactSalud-completo/510e9da2-0483-44ea-ae85-800afb693b54/scratchpad/ENCARGO-DESCARGAS-AULA.md`
- Código existente: `api/internal/httpapi/vista.go`, `api/internal/aula/aula.go`, `web/src/components/live-alumno.tsx`, `web/src/components/live-pantallas.tsx`
- Diseño: `DESIGN.md`, `web/src/global.css`
- RFC 6266: https://www.rfc-editor.org/rfc/rfc6266.txt

## Etapas y actividades

### Etapa 1: API y aula
| ID | Actividad | Entregable | Criterio de aceptación | Estado | Último cambio | Verificación |
|---|---|---|---|---|---|---|
| E1-A1 | Listar archivos seguros de `/trabajo` | `Aula.ListarArchivos` y pruebas | Profundidad ≤3, exclusiones, máximo 300, orden reciente | ✅ Hecha | 2026-11-25 | Cumple: pruebas de filtrado, orden, límite y script aprobadas |
| E1-A2 | Servir descargas autorizadas | Cambios en `vista.go` | Tipos/MIME permitidos, 20 MB, RFC 6266, sin alterar visor HTML | ✅ Hecha | 2026-11-25 | Cumple: MIME, adjunto, UTF-8, tope y HTML en línea probados |
| E1-A3 | Exponer endpoint de listado | `GET /api/v1/vista/{sub}/archivos` | Mismo acceso que visor y respuesta JSON estable | ✅ Hecha | 2026-11-25 | Cumple: dueño/instructor 200 y alumno ajeno 403 |
| E1-A4 | Probar seguridad y respuestas | Tests Go | Casos exigidos por el encargo pasan | ✅ Hecha | 2026-11-25 | Cumple: `go test ./...`, 248 pruebas aprobadas |

### Etapa 2: interfaz web
| ID | Actividad | Entregable | Criterio de aceptación | Estado | Último cambio | Verificación |
|---|---|---|---|---|---|---|
| E2-A1 | Crear panel Archivos reutilizable | Componente Qwik y cliente API | Lista, filtro, tamaño, antigüedad, actualizar y descargar | ✅ Hecha | 2026-11-25 | Cumple: componente compilado con estados de carga, error y vacío |
| E2-A2 | Integrar pestaña del alumno | Cambios en `live-alumno.tsx` | Pestaña accesible y móvil con el `sub` del visor | ✅ Hecha | 2026-11-25 | Cumple: tab/tabpanel y barra móvil desplazable con acciones de 44 px |
| E2-A3 | Integrar vista del instructor | Cambios en `live-pantallas.tsx` | Lista los archivos del alumno observado | ✅ Hecha | 2026-11-25 | Cumple: pestaña usa exactamente `props.sub`, igual que su visor |
| E2-A4 | Aplicar estilo existente | Cambios en `global.css` | Coherente con DESIGN.md, estados y controles táctiles | ✅ Hecha | 2026-11-25 | Cumple: detector sin patrones nuevos; solo avisos preexistentes del CSS global |

### Etapa 3: verificación
| ID | Actividad | Entregable | Criterio de aceptación | Estado | Último cambio | Verificación |
|---|---|---|---|---|---|---|
| E3-A1 | Verificar API | Resultado `go test ./...` | Todas las pruebas pasan | ✅ Hecha | 2026-11-25 | Cumple: 248 aprobadas en 9 paquetes |
| E3-A2 | Verificar web | Resultados TypeScript, lint y build | Los tres comandos pasan | ✅ Hecha | 2026-11-25 | Cumple: tsc y build aprobados; lint 0 errores, 1 aviso preexistente |
| E3-A3 | Revisión final | Informe de cambios y rutas | Encargo completo, sin commit/push/despliegue | ✅ Hecha | 2026-11-25 | Cumple: diff revisado y `git diff --check` limpio |

## Puntos de control
- Inicio: árbol de trabajo revisado; se preservan todos los cambios ajenos existentes.
- API: pruebas específicas aprobadas antes de integrar la web (220 casos en los paquetes afectados).
- Final: pruebas completas y build aprobados; plan actualizado a v2.

## Cambios y decisiones
- Se usará un componente de archivos compartido entre el panel del alumno y la pantalla que el instructor abre para un alumno, para garantizar que ambos empleen el mismo `sub` que su visor.
- El archivo del plan se guarda en el repositorio; el entorno no ofrece una herramienta de memoria ni `SendUserFile`.

## Verificación final
- API: `go test ./...` aprobado, 248 pruebas en 9 paquetes.
- Web: `npm run build.types` aprobado.
- Web lint: `npx eslint "src/**/*.ts*"` con 0 errores y un aviso preexistente en `src/routes/sorteo/[id]/index.tsx`; el lint integrado en `npm run build` también terminó correctamente.
- Web build: `npm run build` aprobado; 30 páginas SSG generadas.
- Integridad: `git diff --check` sin errores.
- No se hizo commit, push ni despliegue.

## Historial de versiones
- v1 (2026-11-25): plan inicial tras revisar el encargo y el código relevante.
- v2 (2026-11-25): implementación y verificaciones completas.
