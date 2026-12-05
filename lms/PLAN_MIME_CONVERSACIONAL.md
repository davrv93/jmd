# Plan: Mime, bot de IA conversacional del LMS

Rama `feat/mime-multimodal` (worktree `~/Documents/jmd-mime-multimodal`). Diciembre de 2026.

## Objetivo

Mime pasa de ser un buscador con citas, que vive dentro de un curso, a una asistente que:

1. Vive en todo el LMS como **botón flotante** y sabe dónde está el alumno (curso, lección, paso, ejercicio).
2. **Guía**: responde «¿qué hago ahora?» con el progreso real del alumno.
3. **Conversa**: recuerda lo que se habló, entiende preguntas de seguimiento («¿y en Windows?») y sigue citando la fuente.
4. **Genera código** en PHP, JavaScript, TypeScript, React, Vue, Node, C, Go, Python, Bash y SQL, y lo **comprueba** antes de mostrarlo.
5. Se **mide**: reglas, plantillas y un banco de pruebas deciden si una versión sale o no sale.

## Decisiones de fondo

**No se entrena un modelo de lenguaje desde cero ni se hace fine-tuning por ahora.**
- El servidor del LMS tiene 2 vCPU y no corre ningún modelo local. Un modelo que escriba buen código en diez lenguajes no cabe ahí ni en CPU ni en tiempo de respuesta.
- Un fine-tuning necesita miles de pares pregunta/respuesta validados que todavía no tenemos. La fase 5 los junta.
- Lo que sí es nuestro, y es lo que hace útil a Mime: el índice del curso, la memoria de la conversación, el enrutador de intenciones, las guardas, las plantillas de respuesta y el banco de pruebas.

**Arquitectura: RAG conversacional + un modelo por API para redactar y programar.**
- Recuperación: el índice que ya existe (BM25 + vectores potion int8, en CPU, ~5 ms).
- Redacción y código: DeepSeek con la clave del sistema que el LMS ya tiene, con tope diario por alumno.
- Verificación: el `runner` del LMS, que ya ejecuta bash, python, node y go en contenedores aislados.

**En ejercicios calificados, Mime da pistas, nunca la respuesta.** Las respuestas modelo y las reglas de los ejercicios nunca entran en su contexto.

## Lo que ya está hecho

| Pieza | Estado |
|---|---|
| Tutor con citas (Programación agéntica) | En producción desde el 05-12-2026 (`de5d6d7d`) |
| Captura de pantalla con OCR (tesseract spa+eng) | En la rama, probado en local |
| Pregunta hablada (servicio `stt`, faster-whisper) | En la rama, probado con un `stt` simulado |
| Mascota con 16 estados | En producción |

Resultados de la parte multimodal, medidos con el índice real (3.936 fragmentos):
- Capturas del tema: 6 de 7 responden con la cita correcta.
- Capturas fuera del tema: 9 de 10 dicen «no está en el curso». El caso dudoso es Windows Update, que cae en la escena «Instalaciones».
- Pruebas de Go: 8 paquetes en verde, incluidas las de captura y voz con cookie y con Bearer.

## Estado de la implementación (05-12-2026)

**Desplegado el 05-12-2026** (`65687ee8`; front `a2681f22`, que lo incluye). Producción usa `LMS_TUTOR=*`, `LMS_TUTOR_REDACTAR=1` y `LMS_STT_URL=http://stt:8000`. El `stt` publica el puerto 18696, porque `pogo-ia` ocupa 18610. Banco de código en producción: 17/17 pass@1, p50 3,5 s.

Ajustes que salieron en el despliegue:
- `deepseek-flash` razona antes de responder y el razonamiento cuenta en `max_tokens`. Con 1.800, React llegó vacío. Los topes son ahora: código 4.000, general 2.000, redacción 1.500 y pistas 1.200. Un contenido vacío es un error.
- Go se revisa con `go/parser`, en proceso. En el runner, con 0,5 CPU y la caché vacía, compilar tardaba 21–51 s, por encima del tope de 15 s.

**Visión propia (rama, sin desplegar).** Cuando el OCR no deja nada que buscar (foto de la pantalla, diagrama, imagen sin letras), la captura va a Qwen2.5-VL-3B (Q4_K_M, llama.cpp, contenedor `vision`, perfil `vision`, `LMS_VISION_URL`). El modelo devuelve JSON con esquema obligatorio: `texto` (líneas leídas) y `que_es`. En el curso solo se busca con `texto`; buscar con la descripción en prosa hacía que un perro o una receta «estuvieran en el curso». Tope: 15 imágenes por alumno y día, de a una.

Medido en una Mac con 2 hilos, sobre 10 imágenes que el OCR no lee bien:
- Fotos del curso: 2 de 3 con la fuente correcta (terminal con error y lámina).
- Imágenes ajenas: 5 de 5 rechazadas (banco, receta, WhatsApp, factura, flyer).
- Imágenes sin texto: 2 de 2 responden «Veo esto: …» y piden la pregunta.
- Tiempo: 3–10 s por imagen a 640 px.

Se descartó SmolVLM-500M: responde una palabra y no lee fotos. Falta medir la velocidad y la RAM en el servidor (2 vCPU, ~3 GB por mmap) antes de encenderlo.

Para seguir mejorándolo: [GUIA_ENTRENAR_MIME.md](GUIA_ENTRENAR_MIME.md).

Lo que sigue se escribió antes del despliegue. Pruebas de Go: 330 en verde en 13 paquetes. Front: `tsc`, `eslint` y `vite build` limpios (el único error de `tsc` es el de `mascota-anim.ts`, que ya estaba). Prueba de punta a punta en Chrome sin ventana contra un LMS local con DeepSeek y `stt` simulados: todo en verde, también a 390 px de ancho.

| Fase | Hecho | Falta |
|---|---|---|
| 1 · Botón flotante y guía | `MimeFlotante` en `layout.tsx`: en todas las pantallas con sesión, salvo el login y el LIVE. Se esconde y lo recuerda; el botón «Pregúntale a Mime» del curso lo vuelve a abrir. `GET /api/v1/tutor-contexto?ruta=` dice curso, lección y ejercicio. La guía sale del progreso, sin LLM: siguiente paso, ejercicios y tareas pendientes, próxima clase. `LMS_TUTOR=*` habilita todos los cursos; cada índice se arma la primera vez que se usa. | Soltar índices sin uso. Medir la RAM con todos cargados (en el servidor). Limpiar las transcripciones de los demás cursos. El staff solo ve el botón dentro de un curso, porque no tiene cursos «propios». |
| 2 · Conversación | Memoria de 12 turnos (6 preguntas con sus respuestas) por alumno y curso, solo en RAM y con caducidad a las 24 h. Reformulación del seguimiento por reglas. Enrutador por reglas (`ClasificarCon`): saludo, guía, curso, código, pista; un seguimiento corto de un pedido de código sigue siendo código. 👍 y 👎 a `<DataDir>/tutor/opiniones.jsonl`, anonimizado. El historial se rearma con su código al recargar. | Respuesta en streaming (SSE). Reformular con DeepSeek cuando las reglas no alcancen. Clasificador entrenado (fase 5). |
| 3 · Código | Runner con PHP (`php:8.3-cli-alpine`) y C (`gcc:13`). TS, React (JSX/TSX) y Vue se revisan con esbuild. Una sola corrección con el error real. Insignia «Probado: corre / compila / Sintaxis correcta / Falló / Sin probar». Prompt único en `internal/codigo/prompt.go`. Tope propio de 40 códigos por alumno y día, además del tope común de 600 peticiones y 4 M de tokens. En ejercicios calificados solo hay pistas; una guarda tapa la que revele la respuesta (texto de la respuesta, opción correcta, «opción X» o similitud léxica ≥ 0,55). | SQL se muestra «sin probar». Vista previa de React y Vue en un iframe. La guarda de pistas es léxica, no por embeddings. |
| 4 · Medición | `cmd/tutor-eval -solo-mime` con `-mime` (intenciones, seguimiento, capturas) y `-codigo` (banco por lenguaje, pass@1 y pass tras corregir). Juegos en `internal/tutor/testdata/mime-*.yaml`. | Correr el banco de código en el servidor (clave y docker). Comprobar las reglas de plantilla en cada respuesta. |
| 5 · Aprender | Opiniones guardadas y `GET /api/v1/tutor-opiniones` para el staff. | Revisión por el instructor, reentrenar el enrutador y ajustar los umbrales. |

Mediciones locales con el índice real (3.936 fragmentos):
- Intenciones: 29 de 29.
- Seguimiento, top-3: 4 de 8 si se busca el mensaje tal cual y 8 de 8 reformulando.
- Capturas del curso: 8 de 8 responden con la fuente esperada.
- Capturas fuera del curso: 9 de 10 dicen «no está en el curso». Falla el aviso de Windows Update.

### Para desplegar

1. Fusionar la rama a `main` y subirla.
2. En el servidor, encender el `stt`: `docker compose --profile stt up -d --build stt`.
3. En `~/jmd/.env`: `LMS_STT_URL=http://stt:8000`, `LMS_TUTOR=*` (o las familias elegidas) y `LMS_TUTOR_REDACTAR=1`.
4. Bajar la imagen `php:8.3-cli-alpine` (`gcc:13` ya está).
5. `bash ~/desplegar-lms.sh`. Reinicia el LMS y corta el SSE de los LIVE: nunca durante una clase ni entre la puesta del sol del viernes y la del sábado.
6. Medir la RAM con los índices cargados y correr el banco de código:
   `DEEPSEEK_API_KEY=… go run ./cmd/tutor-eval -solo-mime -codigo internal/tutor/testdata/mime-codigo.yaml -runner docker`

## Fases

Cada fase termina con su prueba. No se pasa a la siguiente si el banco de pruebas empeora.

### Fase 1 · Botón flotante y guía

- Botón flotante con Mime en todas las pantallas del alumno, no solo en el curso. Se puede esconder y recuerda esa preferencia.
- Contexto automático: curso, lección y paso donde está el alumno. En un ejercicio, solo el enunciado.
- Modo guía, sin LLM: «¿qué hago ahora?», «¿qué me falta?», «¿cuándo es mi próxima clase?». Sale de la API de progreso y de la agenda.
- Índice para todos los cursos activos, no solo el piloto.
  - Limpiar las transcripciones de cada curso con `tutor_transcripciones.py`.
  - Medir la RAM: un índice por familia, cargado solo cuando se usa y soltado tras un rato sin uso.
- **Prueba:** la RAM del contenedor `lms` con todos los índices cargados, y la latencia p95 por debajo de 50 ms en la búsqueda.

### Fase 2 · Conversación

- **Memoria de la conversación:** los últimos 6 turnos, guardados en el servidor por alumno y curso y borrados a las 24 h. No se usan para nada más.
- **Reformular el seguimiento:** «¿y en Windows?» se convierte en «cómo instalar OpenCode en Windows» antes de buscar.
  - Primero con reglas, usando el tema del turno anterior.
  - Si no alcanza, con DeepSeek en una llamada corta.
- **Enrutador de intenciones**, primero con reglas y después con un clasificador fastText/potion entrenado con preguntas reales:
  - guía y progreso;
  - pregunta del curso;
  - pedido de código;
  - ayuda en un ejercicio calificado (solo pistas);
  - saludo y charla;
  - fuera de tema.
- **Respuesta en streaming (SSE)**, siempre con las fuentes al pie.
- Botones 👍 y 👎 en cada respuesta, que alimentan la fase 5.
- **Prueba:** conversaciones de 3 a 5 turnos en el banco de pruebas, donde el seguimiento acierte la fuente igual que la pregunta directa.

### Fase 3 · Código en varios lenguajes

- **Plantilla de respuesta por lenguaje:** qué hace, el código comentado, cómo correrlo y cómo probarlo, y de qué parte del curso sale el estilo.
- **Contexto del curso:** si el curso enseña Bun + Elysia, Mime no responde con Express. Las convenciones salen del índice.
- **Verificación antes de mostrar:**

| Lenguaje | Cómo se comprueba |
|---|---|
| Python, Node/JS, Go, Bash | `runner` actual: se ejecuta con un ejemplo |
| PHP | Nueva imagen `php:8.3-cli-alpine` en el runner: `php -l` y ejecución |
| C | Nueva imagen con gcc: compilar con `-Wall` y ejecutar |
| TypeScript, React, Vue | `esbuild` en el sandbox: que compile; React y Vue se previsualizan en un iframe aislado |
| SQL | Ejecución en SQLite o en el PostgreSQL de las aulas, sin datos reales |

  - El resultado se muestra como insignia: «✓ compila», «✓ corre con el ejemplo», «✗ falló: …».
  - Si falla, Mime lo corrige una vez con el error y vuelve a probar. Si falla de nuevo, lo muestra con la advertencia.
- **Ejercicios calificados:** si el alumno pide el código de un ejercicio que vale nota, Mime da una pista y el enlace a la lección.
  - Una guarda compara el código generado con la respuesta modelo, usando el mismo calificador de embeddings.
  - Si se parece demasiado, no lo muestra.
- **Tope por alumno:** propio del tutor, más bajo que el de Claude Web (hoy 600 peticiones y 4 M de tokens al día).
- **Prueba:** banco de prompts de código con pruebas unitarias por lenguaje; se mide pass@1 con verificación y sin ella.

### Fase 4 · Medición: reglas, plantillas y banco de pruebas

Se amplía `cmd/tutor-eval`, que ya mide acierto top-1/top-3, «no está» correctos, latencia y memoria.

- **Reglas** que se comprueban en cada respuesta:
  - ninguna cifra, nombre ni URL que no esté en las fuentes; es la guarda que ya existe;
  - no revelar respuestas de ejercicios;
  - no inventar comandos que no existen en el curso cuando la pregunta es del curso;
  - responder en el idioma del alumno.
- **Plantillas:** cada tipo de respuesta tiene sus secciones obligatorias. Se validan igual que las plantillas de los ejercicios.
- **Banco de pruebas** por curso: preguntas con su fuente esperada, conversaciones de varios turnos, capturas reales, prompts de código con pruebas, preguntas fuera de tema y preguntas trampa.
- **Métricas para liberar una versión:**
  - top-1 de citas igual o mejor que la versión anterior;
  - 0 respuestas de ejercicios reveladas;
  - pass@1 de código por lenguaje;
  - p95 de latencia;
  - costo por día;
  - proporción de 👍.

### Fase 5 · Aprender de los alumnos

- Las 👍 y 👎, con la pregunta anonimizada, forman un conjunto de datos revisado por el instructor.
- Con ese conjunto se reentrena el enrutador y se ajustan los umbrales del índice.
- Si se juntan unos 2.000 a 3.000 pares validados, se evalúa un LoRA de un Qwen-Coder chico para que Mime funcione sin conexión en la laptop del alumno. No en el servidor.

## Riesgos y cuidados

- **Privacidad:** las capturas y el audio no se guardan. La memoria de la conversación se borra a las 24 h. Las transcripciones solo entran limpias.
- **Costo:** cada respuesta con DeepSeek cuenta contra un tope diario por alumno. Sin clave o con el tope alcanzado, Mime vuelve a responder solo con citas.
- **Servidor:** el `stt` usa ~150 MB en reposo y ~380 MB al transcribir. El runner ya está limitado por contenedor. No hornear imágenes nuevas en horario de clase.
- **Código ejecutado:** siempre en el runner aislado, sin red y con tope de tiempo, nunca en el contenedor del LMS.

## Pendiente de decisión

1. Qué modelo genera el código. Recomendado: DeepSeek, que ya tiene clave en el sistema. Alternativas: Claude u OpenAI, mejores en algunos lenguajes y más caros.
2. Si en los ejercicios calificados Mime da solo pistas. Recomendado: sí.
3. Cuándo desplegar la parte multimodal. Necesita:
   - el contenedor `stt` encendido (`docker compose --profile stt up -d --build stt`);
   - `LMS_STT_URL=http://stt:8000` en `~/jmd/.env`;
   - `desplegar-lms.sh`, que reinicia el LMS: nunca durante un LIVE.
