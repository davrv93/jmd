# Ejercicios autocalificados

El alumno resuelve un quiz o una práctica con simulador dentro del LMS y recibe su puntaje al instante, con el
desglose por criterio. La calificación es automática y explicable. Contrato de origen:
`lms/PLAN_EJERCICIOS_AUTOCALIFICADOS.md`. Código: `internal/content/exercises.go` (formato), `internal/calificador`
(calificación), `internal/store/ejercicios.go` (intentos), `internal/httpapi/ejercicios*.go` (API).

## Formato: `courses/<slug>/exercises/<id>.md`

Front matter YAML + el enunciado en Markdown. **La lectura del YAML es estricta**: una clave que no existe
(`plantilla:` en vez de `template:`) es un error de contenido, porque en silencio cambiaría la nota. Un error
en cualquier ejercicio impide cargar el catálogo, igual que con tareas y ejemplos. El `id` es único en todo el
catálogo (y distinto del de cualquier tarea).

```yaml
---
id: tvi-e01                 # obligatorio
title: "Pedido de punta a punta"   # obligatorio
lesson: tvi-01              # opcional; debe ser una sesión de ESTE curso
kind: practica              # quiz | practica (por defecto: practica si hay simulator o evidence, si no quiz)
points: 20                  # total. Falta o 0 = suma de las partes
attempts: 3                 # 0 = sin límite; vale el mejor
published: true             # por defecto true
due_at: 2026-12-13T23:59:00-05:00
simulator: {name: "Tienda demo", url: https://davrv93.github.io/curso-tienda-virtual/tienda/}
questions: [...]
evidence: {...}
---
Enunciado…
```

### Puntos

Cada pregunta tiene `points` (si falta o es 0 vale 1) y la captura tiene `evidence.points` (si falta vale 10).
Si `points` del ejercicio es mayor que 0 y no coincide con la suma de las partes, **cada parte se escala**
(`points / suma`) para que el máximo sea exactamente `points`; el desglose ya viene escalado.

### Preguntas

| `type` | `answer` | Cómo se califica |
|---|---|---|
| `single` | `[1]`, un índice desde 0 | Todo o nada |
| `multiple` | `[0, 2]` | Proporcional: cada correcta suma 1/n y **cada incorrecta marcada resta** 1/n, sin bajar de 0 |
| `short` | `["HOGAR20", "hogar 20"]` | Se normaliza (minúsculas, sin tildes, sin espacios de más, sin puntuación en los bordes) y se compara también ignorando todos los espacios. `regex:` opcional (sobre el texto ya normalizado) |
| `open` | no lleva | Reglas + plantilla + embedding (abajo). Sin `grading` queda `pendiente_revision` |

`single` y `multiple` piden `options` (≥ 2). `multiple` no puede marcar todas las opciones. `explain` se muestra
**después** de calificar, junto al resultado de esa pregunta.

### Pregunta abierta: `grading`

```yaml
grading:
  reference:                 # respuestas modelo (embedding); la mejor coincidencia manda
    - "Porque no se firma con certificado digital ni se envía a SUNAT…"
  template: ["Problema:", "Solución:"]   # secciones obligatorias
  rules:
    - {any: ["SUNAT", "OSE"], points: 2, msg: "Menciona a SUNAT o al OSE."}
    - {must: ["certificado"], points: 1, msg: "…"}
    - {min_words: 15, points: 1, msg: "Explica con al menos 15 palabras."}
    - {forbid: ["no sé"], points: 0, msg: "Respuesta vacía."}
  weights: {rules: 0.5, template: 0, embedding: 0.5}
```

Puntos de la pregunta = `points` × (w_reglas·r + w_plantilla·p + w_embedding·e), con r, p y e de 0 a 1.

- **Reglas.** Una regla se cumple si se cumplen TODAS sus condiciones: `any` (al menos un término), `must` (todos),
  `forbid` (ninguno), `regex` y `min_words`. Si se cumple suma sus `points`; si no, se muestra su `msg`. `r` =
  puntos ganados / puntos de todas las reglas, así que los `points` de las reglas son **relativos entre sí**, no
  absolutos. Los términos se comparan sin tildes ni mayúsculas, **al comienzo de una palabra**: «certificado»
  encuentra «certificados»; «ose» no encuentra «rosa». Las `regex` se aplican al texto normalizado (en minúsculas
  y sin tildes). **Una regla con `points: 0` es un veto**: si no se cumple, la pregunta entera vale 0. Un `forbid`
  con tilde («no sé») exige esa tilde en el texto: sin eso «no se manda» vetaría una respuesta buena.
- **Plantilla.** Cada sección debe aparecer («Problema:» pide los dos puntos o un guion) y traer al menos una
  palabra después, hasta la siguiente sección. `p` = secciones completas / secciones pedidas.
- **Embedding.** Similitud coseno con la mejor `reference`, con bge-m3 de Workers AI (el cliente de
  `live_embeddings.go`). Pasa a 0–1 por tramos: por debajo de 0,55 vale 0 y desde 0,85 vale 1. **Si Workers AI no
  responde o no hay credenciales** se usa el respaldo léxico en CPU (coseno TF-IDF sobre raíces de 5 letras, sin
  palabras vacías), con tramos más bajos (0,10 → 0, 0,45 → 1) porque el coseno léxico de una buena paráfrasis es
  bajo. El detalle del criterio dice la `fuente` usada (`bge-m3` o `lexico`).
- **Pesos.** Solo cuentan los motores presentes (hay reglas que puntúan, hay `template`, hay `reference`) con
  peso mayor que 0; los pesos se renormalizan a 1. Sin `weights`, todos los presentes pesan igual. Si ningún
  motor presente tiene peso, pesan igual.

Una buena `reference` es la respuesta que daría un alumno que entendió, en 1–3 frases, y 2–3 variantes si hay
más de una forma válida. Las reglas sirven para lo que la similitud no distingue (nombres propios, cifras).

### Evidencia: la captura

```yaml
evidence:
  photo: required            # required | optional | none (por defecto required si hay bloque evidence)
  prompt: "Captura del vendedor con tu número de pedido"
  points: 10
  review: auto               # auto | fail | always (por defecto auto)
  ocr:
    must: ["#KI-"]           # todas
    any: ["Kallpi", "Kallpa"]# al menos una
    forbid: ["error"]        # ninguna
```

La mitad de `points` es por una imagen válida; la otra mitad, por las reglas OCR (cada elemento de `must` vale
uno, el grupo `any` vale uno, el grupo `forbid` vale uno; se prorratea). Sin reglas OCR, la imagen válida vale el
total. El OCR corre con `tesseract` (`--psm 6` y `--psm 11`, `spa+eng` si está el idioma `spa`, si no `eng`; la
imagen se pasa a grises, se invierte si es oscura y se lleva a ~1600 px de ancho; tope de 20 s). El texto leído y
los términos se comparan **sin tildes ni mayúsculas, sin espacios y tolerando las confusiones del OCR** (l, 1, |
por i; 0 por o; guiones largos), así «#Kl—» cuenta como «#KI-».

Si el servidor no tiene `tesseract`, o el OCR falla o se agota, el intento queda **`pendiente_revision`** con el
puntaje provisional (la mitad por la imagen) y el instructor lo califica con `review`. Con `review: fail` también
queda pendiente cuando el OCR no encontró todo (recomendado para interfaces oscuras como `dsh`, donde el OCR es
ruidoso); con `review: always`, siempre.

## API (todas bajo `/api/v1`)

Acceso: inscritos en el curso (una cohorte del curso) y el personal (instructor o admin). Los ejercicios con
`published: false`, o de una sesión sin publicar, los ve solo el personal. Quien no tiene acceso recibe **404**.
Errores: `{"error": {"code", "message"}}`.

| Método | Ruta | Respuesta |
|---|---|---|
| GET | `/courses/{slug}/exercises` | Lista de resúmenes (abajo) |
| GET | `/exercises/{id}` | Resumen + `description_html`, `questions`, `evidence`, `my_attempts`, `course_slug`, `course_title`, `lesson_title` |
| POST | `/exercises/{id}/attempts` | 201 con el intento calificado |
| GET | `/exercises/{id}/attempts` | Los intentos del alumno, el más nuevo primero. El personal ve los de todos, o con `?user=<id>` los de uno |
| GET | `/attempts/{id}/photo` | `image/jpeg`; solo su autor y el personal (a otros, 404) |
| POST | `/attempts/{id}/review` | Solo personal. `{"score": 17.5, "feedback_md": "…"}`; deja el intento `calificado` |

**Resumen** (lista y detalle): `id, title, kind, lesson_id, course_id, points, attempts, due_at, closed, simulator
{name,url}, photo ("required"|"optional"|"none"), questions (cantidad en la lista, objetos en el detalle),
published, best_score (null si no hay intentos), status ("sin_empezar"|"calificado"|"pendiente_revision": el del
intento de mejor puntaje), attempts_used, attempts_left (null = sin límite), last_attempt_at`.

**Pregunta** (detalle): `id, type, prompt, options, points` y, en las abiertas con plantilla, `template` (las
secciones que se piden: el alumno necesita saber la estructura). **Nunca** `answer`, `explain`, `grading`,
`reference`, `rules` ni `weights`; hay pruebas que lo verifican. **`evidence`**: `{photo, prompt, points}` o `null`.

**POST /exercises/{id}/attempts**
- `multipart/form-data`: `answers` = JSON `{"q1": 1, "q2": "HOGAR20", "q3": "texto", "q4": [0, 2]}` (en
  single basta el índice o `[índice]`) y `photo` = archivo (opcional según `evidence.photo`).
- También acepta `application/json` `{"answers": {...}}` para ejercicios sin captura.
- Con **cookie**, el multipart solo se acepta si el `Origin` es el propio sitio (o, sin `Origin`, si
  `Sec-Fetch-Site` es `same-origin`/`none`); el resto de escrituras con cookie siguen exigiendo JSON. Con
  `Authorization: Bearer` no aplica.
- Una pregunta sin responder vale 0. Una pregunta que no existe, o una respuesta con forma inválida, da 400 y no
  gasta intento.
- Errores: 400 `foto_requerida`; 403 `vencido` (pasó `due_at`; el personal puede probar igual), 403
  `sin_intentos` (el personal no tiene tope); 413 `too_large` (foto de más de 5 MB); 415 `foto_invalida` (no es
  JPEG/PNG/WebP por sus bytes; el nombre y el `Content-Type` del cliente no cuentan); 400 `foto_invalida`
  (ilegible, o de más de 40 megapíxeles); 429 `tope` (20 intentos por alumno y por hora, entre todos los ejercicios).
- Respuesta 201: el intento más `attempts_left`:

```json
{"id":"…","exercise_id":"tvi-e01","course_id":"tienda-virtual","score":17.5,"max_score":20,"status":"calificado",
 "detail":[{"id":"q1","points":2,"max":2,"ok":true,"feedback":["Correcto.","En la demo se abre el simulador."]},
           {"id":"q3","points":3.2,"max":6,"ok":false,"feedback":["Menciona a SUNAT."],"motores":{"rules":0.5,"embedding":0.7},"fuente":"bge-m3"},
           {"id":"photo","points":5,"max":10,"ok":false,"pendiente":true,"feedback":["Captura recibida.","No se lee «#KI-» en la captura."]}],
 "feedback_md":"","answers":{"q1":1},"has_photo":true,"created_at":"…","reviewed_at":null,"attempts_left":2}
```

El criterio de la captura tiene `id: "photo"` y va al final. `pendiente: true` marca lo que espera al instructor.
Al personal (en `GET …/attempts`) cada intento le añade `user {id,name,email}`, `ocr_text` y `reviewed_by`.

**Notas.** `GET /grades` suma el mejor intento de cada ejercicio con intentos: `assignment_id` = id del
ejercicio, `kind: "ejercicio"`, `exercise_id`, `status` `"graded"` o `"pendiente_revision"`, `score`, `max_score`,
`graded_at`, `feedback_md`, `submission_id` = id del intento, `rubrica: []`.

## Qué ve el alumno de la corrección

La retroalimentación de un intento sirve para el siguiente (vale el mejor), así que el alumno ve la corrección
por niveles (campo `correccion` del intento):

- `oculta`: le quedan intentos (`attempts > 0`). Solo ve el total; cada criterio llega sin puntos, sin
  `feedback`, sin `faltan` y con `oculto: true`. La captura sí se muestra completa.
- `sin_motores`: ejercicio sin tope de intentos (`attempts: 0`). Ve el desglose, sin `motores` ni `fuente`.
- `completa`: se acabaron los intentos, venció `due_at`, o es personal.

Una abierta trae `faltan` (reglas no cumplidas y secciones sin escribir) aparte de `feedback`. El OCR compara
sin «#» y sin tildes: los términos de `ocr` se escriben como se ven en pantalla. Una captura idéntica (sha256) a la
de otro alumno en el mismo ejercicio deja el intento en `pendiente_revision`. Las fotos se aceptan hasta 16 MP y 8000 px
por lado, y solo 2 se procesan a la vez en todo el servidor; el OCR, también 2.

## Fotos y datos personales

La captura se valida por sus bytes, se decodifica y se **vuelve a codificar como JPEG** (se pierden el EXIF, la
ubicación y cualquier carga oculta; antes se aplica la orientación EXIF y se reduce a 2000 px de lado). Se guarda
en `LMS_DATA_DIR/exercises/<user>/<intento>.jpg` con permisos 0600 (carpeta 0700), nunca en el contenido ni en
git, y los logs no registran su contenido ni el texto del OCR. Las fotos de los alumnos son datos personales.
Al borrar un usuario no se borran sus capturas: hay que limpiar `exercises/<user>/` aparte.

## Despliegue y operación

- Tabla `exercise_attempts` (se crea sola al abrir la base; migración idempotente).
- La ruta `/exercises/<id>/` del front está en `shellSections` (sin eso F5 daría 404).
- `lms/Dockerfile` instala `tesseract-ocr` con `eng` y `spa` (`--build-arg WITH_OCR=0` lo omite): **+82 MB**
  medidos con `alpine:3.22`. Hay que **confirmar que `~/desplegar-lms.sh` construye con ese Dockerfile**.
- Embeddings: `CLOUDFLARE_ACCOUNT_ID`/`CF_ACCOUNT_ID` y `CLOUDFLARE_TOKEN`/`CF_API_TOKEN` (las mismas del LIVE).
  Sin ellas, respaldo léxico. Los vectores de las respuestas modelo se guardan en un caché en memoria.
- Pruebas: `go test ./internal/calificador ./internal/content ./internal/store ./internal/httpapi`. La de OCR
  real (`TestTesseractLeeCapturas`) se salta si no hay `tesseract`. Hoy fallan en este worktree, por previo,
  `TestRealContent`, `TestIdentidadRealValida` y `TestPortadaHackathonReal` (faltan los `.mp4` ignorados por git).
