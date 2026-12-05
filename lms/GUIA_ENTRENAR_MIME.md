# Guía paso a paso: entrenar a Mime (texto, capturas, voz y código)

Diciembre de 2026. Mime está en producción desde el 05-12-2026 (`65687ee8`). Esta guía dice qué se puede entrenar, con qué herramienta y cómo saber si mejoró.

## 0. Antes de empezar: qué se entrena y qué no

Mime no es un modelo único. Es una cadena de piezas, y cada una se mejora por separado:

| Pieza | Qué hace hoy | ¿Se entrena? | Herramienta |
|---|---|---|---|
| Buscador del curso | BM25 + vectores potion int8 recortados al vocabulario del curso | Sí: vocabulario, sinónimos y umbrales | `tutor_modelo.sh`, `tutor-eval` |
| Enrutador de intenciones | Reglas (`ClasificarCon`) | Sí: un clasificador fastText con mensajes reales | fastText; DeepSeek o Claude para etiquetar |
| Lector de capturas | tesseract + reglas que eligen la línea del error | Las reglas sí; el OCR no hace falta | Playwright para fabricar capturas; Claude con visión para etiquetarlas |
| Voz | faster-whisper `base` | No conviene; se le da el vocabulario del curso | `stt/app.py` |
| Redacción y código | DeepSeek (`deepseek-flash`) con prompt fijo | Solo al final, con un LoRA para uso sin conexión | MLX en la Mac; DeepSeek o Claude como profesor |

**Regla de oro:** nada sale a producción si `tutor-eval` empeora. Primero se mide, después se cambia y al final se vuelve a medir.

**Cómo encaja cada herramienta:**
- **DeepSeek**: genera datos sintéticos en volumen. Es barato y ya tiene clave en el LMS.
- **Claude**: es el juez. Filtra los datos malos y etiqueta las capturas con visión. Se usa poco y donde importa.
- **Claude Code o Codex**: escriben y corren los scripts de cada paso. Cada paso abajo trae el encargo listo para pegarles.

## 1. Línea base (30 minutos)

Mide cómo está Mime hoy y guarda los números. Desde `lms/api`:

```bash
# Buscador: top-1, top-3, «no está» bien dados y latencia
go run ./cmd/tutor-eval -cursos ../content/courses -familia programacion-agentica \
  -trans ~/Documents/jmd-tutor-datos/transcripciones \
  -modelo ~/Documents/jmd-tutor-datos/modelo/potion-tutor-int8.pjge

# Conversación y capturas
go run ./cmd/tutor-eval -solo-mime -mime internal/tutor/testdata/mime-programacion-agentica.yaml \
  -trans ~/Documents/jmd-tutor-datos/transcripciones \
  -modelo ~/Documents/jmd-tutor-datos/modelo/potion-tutor-int8.pjge
```

El banco de código necesita Docker y la clave, así que corre en el servidor. Se compila para Linux, se sube a `/tmp` y se corre con la clave del LMS sin imprimirla:

```bash
DEEPSEEK_API_KEY=… ./tutor-eval -cursos ~/jmd/lms/content/courses -solo-mime \
  -codigo mime-codigo.yaml -runner docker
```

Números del 05-12-2026:

| Medida | Resultado |
|---|---|
| Intenciones | 29/29 |
| Seguimiento, top-3 | 4/8 sin reformular, 8/8 reformulando |
| Capturas del curso | 8/8 |
| Capturas fuera del curso | 9/10 (falla Windows Update) |
| Código, pass@1 | 17/17, p50 3,5 s y p95 6,5 s |

El banco actual es fácil: todo da 100 %. El paso 2 lo hace difícil, para que los cambios se noten.

## 2. Hacer el banco de pruebas más difícil (DeepSeek genera y Claude filtra)

Un banco de 30 preguntas no distingue una mejora de la suerte. La meta son unas 300 preguntas por curso.

1. **Generar.** Para cada fragmento del curso (lección, escena, ejemplo), DeepSeek escribe 3 preguntas como las escribe un alumno: sin tildes, con faltas, cortas y a veces en spanglish. La clave del fragmento queda como fuente esperada.
2. **Agregar casos difíciles:**
   - preguntas trampa que parecen del curso y no lo son;
   - seguimientos de 2 y 3 turnos;
   - pedidos de código ambiguos («hazlo en el otro»).
3. **Filtrar con Claude.** Se le da la pregunta, el fragmento y su respuesta esperada, y responde `válida` o `inválida`, con el motivo. Se descartan las inválidas y las duplicadas.
4. **Revisar a mano 1 de cada 10.** Si más de 2 de cada 10 están mal, se ajusta el prompt del paso 1 y se repite.
5. **Guardar** en `internal/tutor/testdata/` con el formato de `preguntas-programacion-agentica.yaml` y `mime-*.yaml`.

**Encargo para Claude Code o Codex:**
> En `lms/`, escribe `scripts/banco_sintetico.py`. Lee los fragmentos del curso parseando `content/courses/<curso>/` igual que `tutor.Recolectar` (`internal/tutor`). Pide a DeepSeek (OpenAI-compatible, `https://api.deepseek.com/chat/completions`, clave en `DEEPSEEK_API_KEY`) 3 preguntas de alumno por fragmento. Valida cada una con Claude (clave en `ANTHROPIC_API_KEY`). Escribe un YAML con el formato de `internal/tutor/testdata/preguntas-programacion-agentica.yaml`. No imprimas las claves. Guarda la salida fuera del repo si lleva texto de las grabaciones.

## 3. Capturas: fabricar casos multimodales

Las capturas son lo multimodal de verdad. Las reglas de `captura.go` se ajustan con casos reales. Como todavía no hay capturas de alumnos, se fabrican:

1. **Errores reales del curso.** DeepSeek lista, por cada lección, los errores que puede ver un alumno: comandos mal escritos, MCP que no arranca, puerto ocupado, clave inválida. Se piden con el texto exacto que imprime cada herramienta.
2. **Renderizarlos como captura** con Playwright, usando Chrome sin ventana (`chrome-headless-shell`). Cada error se pinta en varias variantes:
   - terminal oscura y clara;
   - VS Code;
   - ventana de navegador;
   - foto de celular a la pantalla (inclinada y con brillo).
3. **Etiquetar con Claude con visión.** Se le da la imagen y la lista de fuentes del curso. Responde qué error es y qué fragmento lo resuelve. Esa es la fuente esperada.
4. **Fuera del curso:** capturas de bancos, recetas, facturas, redes sociales y avisos del sistema. Deben dar «no está en el curso».
5. **Medir.** Se pasan por tesseract igual que en el LMS y se suman a `capturas:` de `mime-programacion-agentica.yaml` con `leido:` = el texto del OCR.
6. **Ajustar** `MejorConsultaCaptura` (líneas de error, mínimo de términos conocidos) hasta que suba el acierto sin que suban los falsos positivos. El caso de Windows Update de hoy es el primero a resolver.

**Encargo:**
> Escribe `scripts/capturas_sinteticas.mjs` con Playwright y `chrome-headless-shell` (nunca un Chrome con ventana). Toma un JSON de errores `{leccion, herramienta, texto}` y renderiza 4 variantes por error en PNG. Después corre `tesseract <png> - -l spa+eng` y escribe los casos en el formato de `capturas:` de `internal/tutor/testdata/mime-programacion-agentica.yaml`.

No hace falta entrenar un modelo de visión: el OCR ya lee bien la terminal. Si en el futuro las capturas son diagramas o interfaces sin texto, se evalúa mandar la imagen a un modelo con visión (Claude) solo cuando el OCR lea menos de 20 caracteres.

## 4. Enrutador entrenado (cuando haya mensajes reales)

Las reglas aciertan 29/29 en el banco, pero los alumnos escriben de formas que no previmos.

1. **Juntar** los mensajes reales. Están en los registros (`tutor: chat … intencion=`) y en `<DataDir>/tutor/opiniones.jsonl`, que ya viene anonimizado. Hacen falta unos 500.
2. **Etiquetar.** Claude etiqueta cada mensaje con una de las 5 intenciones y tú revisas los dudosos. Los mensajes donde la regla y Claude no coinciden son los que más enseñan.
3. **Entrenar fastText supervisado** con n-gramas de 2 y 3 caracteres, que aguantan las faltas. Pesa menos de 1 MB.
4. **Comparar** contra las reglas en el mismo juego de prueba, que no se usa para entrenar.
5. **Integrar solo si gana.** La regla de ejercicio calificado se queda siempre en reglas: es una guarda de seguridad.

## 5. Buscador: vocabulario y umbrales

1. **Rehacer el vocabulario** cuando entren cursos nuevos o transcripciones limpias:

   ```bash
   DESTILAR=… PYTHON=… lms/scripts/tutor_modelo.sh <transcripciones-limpias> <salida-fuera-del-repo>
   ```

   Después se copia `modelo.pjge` a `<LMS_DATA_DIR>/tutor/modelo.pjge`.
2. **Limpiar las transcripciones** de los otros cursos con `scripts/tutor_transcripciones.py`. Hoy solo el piloto las tiene limpias.
3. **Barrer umbrales.** `tutor-eval` ya prueba pesos y umbrales; se eligen los que mejoran top-1 sin subir los «no sé» indebidos.
4. **Sinónimos del curso** («mcp» = «servidor de herramientas»). Salen de las preguntas que fallan en el banco del paso 2.

## 6. Voz: vocabulario, no entrenamiento

faster-whisper `base` confunde los términos técnicos: «MCP», «OpenCode», «Elysia». Afinarlo no compensa. Es más barato y rápido darle el vocabulario:

1. Agregar a `stt/app.py` un `initial_prompt` (opción de faster-whisper que hoy no se usa) con los 50 términos más frecuentes del curso, enviados por el LMS según el curso.
2. Grabar 30 preguntas reales tuyas, leídas en voz alta, con su texto. Medir la tasa de error de palabras (WER) con y sin vocabulario.
3. Si sigue fallando, probar el modelo `small`. Pide ~820 MB en vez de ~380 MB: medir la RAM del servidor antes.

## 7. Código: comparar generadores y, al final, un LoRA

1. **Hacer el banco más difícil**, con 10 casos por lenguaje:
   - CRUD con PDO;
   - React con `useEffect`;
   - Vue con props;
   - C con punteros;
   - SQL.
   Con «salida» esperada siempre que se pueda.
2. **Comparar generadores** con el mismo banco. `tutor-eval -codigo` habla con cualquier endpoint compatible con OpenAI (`-llm-url` y `-llm-modelo`):
   - DeepSeek, que es el actual;
   - Claude, por un proxy compatible con OpenAI o con un adaptador del formato de Anthropic;
   - un modelo local servido con `mlx_lm.server` en la Mac, que también es compatible con OpenAI.

   Se compara pass@1, pass tras corregir, latencia y costo por cada 100 pedidos.
3. **Datos para un LoRA (fase 5).** Cada código que pasó la verificación y recibió 👍 es un ejemplo bueno: el pedido, el contexto del curso y la respuesta. DeepSeek y Claude sirven de profesores para llenar los huecos, y solo entra lo que corre en el runner.
4. **LoRA con MLX** sobre Qwen2.5-Coder de 1,5B o 3B en la Mac (`mlx_lm.lora`), cuando haya 2.000 a 3.000 ejemplos validados. El objetivo es que Mime funcione sin conexión en la laptop del alumno, no reemplazar a DeepSeek en el servidor.
5. **Medir el LoRA** con el mismo banco (`-llm-url http://127.0.0.1:8080/v1/chat/completions`). Solo vale si queda cerca de DeepSeek en pass@1.

## 8. Ciclo de cada mejora

1. Medir la línea base (paso 1).
2. Cambiar una sola cosa.
3. Medir otra vez con el mismo banco.
4. Si mejora y nada empeora:
   - commit en una rama;
   - desplegar fuera de clases y fuera del sábado;
   - anotar los números en `PLAN_MIME_CONVERSACIONAL.md`.
5. Cada semana, revisar las 👎 (`GET /api/v1/tutor-opiniones`): cada una es un caso nuevo para el banco.

## Cuidados

- **Las claves no se imprimen nunca**, ni en registros ni en los scripts que escriban Claude Code o Codex.
- **El texto de las grabaciones y los mensajes de alumnos no entran al repo.** Van a una carpeta fuera, como `~/Documents/jmd-tutor-datos`.
- **Antes de mandar mensajes de alumnos a DeepSeek o Claude, se anonimizan** (`anonimizar` ya quita correos, teléfonos y claves).
- **Costos:** generar 300 preguntas con DeepSeek cuesta centavos. Claude como juez cuesta más: úsalo solo para filtrar y etiquetar.
