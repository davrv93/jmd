# Fundamentos de síntesis de voz

Domingo 6 de diciembre · 17:30–19:30 · Lima · 120 min. Sesión 1 de 2 de «Generación de voces con IA» (Pack Creative AI). Unas 7 personas.

Entregable de la sesión: tres audios del mismo guion original de 30 segundos y una comparación documentada.

## Minuto a minuto

| Hora | Escena | Min | Qué pasa |
|---|---|---|---|
| 17:30 | 00-bienvenida | 6 | Agenda, requisitos y pregunta para el chat: una voz que recuerden y por qué se entendía. |
| 17:36 | 00a-del-texto-a-la-onda | 10 | Teoría 1: texto → unidades de sonido → espectrograma mel → vocoder → onda (Tacotron 2). |
| 17:46 | 00b-la-voz-lee-lo-que-escribes | 9 | Teoría 2: segmentar, puntuar, escribir como se dice; estilo aparte en Gemini. |
| 17:55 | 00c-una-voz-es-de-alguien | 8 | Teoría 3: consentimiento; caso FCC 2024; requisitos de Voice replication. |
| 18:03 | 01-genera-en-ai-studio | 12 | Demostración y práctica: primera voz en AI Studio, descarga de variante-a.wav. |
| 18:15 | 02-voz-local-con-piper | 12 | Piper en la propia compu: instalar, bajar voz es_MX-claude-high y generar un WAV. |
| 18:27 | 03-formato-y-niveles | 8 | WAV maestro, picos, sonoridad pareja, pausas con ruido de sala, exportar. |
| 18:35 | Pausa | 5 | Sin escena. |
| 18:40 | 04-laboratorio-tres-variantes | 35 | Laboratorio: guion, variantes A/B/C y comparación con checklist. |
| 19:15 | 05-compara-y-verifica | 10 | Escuchar dos o tres variantes en vivo y revisar las tablas. |
| 19:25 | 06-tarea-y-cierre | 5 | Entrega y anuncio de la sesión 2 (domingo 13, 17:30). |

Las escenas suman 115 min; con la pausa, 120.

## Una voz sintética es una cadena de traducciones

| Paso | Figura | Relato |
|---|---|---|
| 1 | Texto → unidades de sonido | El modelo no lee letras como tú: el texto se normaliza y se pasa a caracteres o fonemas. Piper usa espeak-ng para eso. |
| 2 | Espectrograma mel | En Tacotron 2, una red secuencia a secuencia predice el espectrograma: ahí se deciden duración, pausas y entonación. |
| 3 | Vocoder y onda | Un WaveNet modificado convierte el espectrograma en muestras. El WAV de Gemini trae 24 000 por segundo, en mono. |
| 4 | 4,53 vs 4,58 | Tacotron 2 obtuvo MOS 4,53 frente a 4,58 de grabaciones profesionales (inglés, una sola hablante; aclarado en el aparte). |
| 5 | El punto recorre la cadena | Tú controlas la entrada (texto) y la salida (escucha y revisión): puente a la teoría 2. |

Shen, J. et al. (2018). Natural TTS Synthesis by Conditioning WaveNet on Mel Spectrogram Predictions. ICASSP 2018, arXiv:1712.05884 · van den Oord, A. et al. (2016). WaveNet: A Generative Model for Raw Audio, arXiv:1609.03499.

## La voz lee lo que escribes, no lo que piensas

| Paso | Figura | Relato |
|---|---|---|
| 1 | Segmenta | Una oración, una idea: respiración y posibilidad de regenerar solo un trozo. |
| 2 | Puntúa | Coma, punto, pregunta y exclamación marcan pausas y entonación. |
| 3 | Escribe como se dice | «S/ 25.50», «15/12», «IGV» se escriben como se quieren oír. SSML tiene etiquetas para esto. |
| 4 | «(con voz alegre)» → SE LEE | Gemini TTS trata el texto como transcripción literal: el estilo va en su campo; las pausas puntuales, con etiquetas como `<short pause>`. |
| 5 | Las tres notas | Cada persona subraya un número, una sigla y un nombre propio en su guion. |

W3C (2010). SSML 1.1, Recomendación W3C · Google AI Studio, Text-to-speech generation, «Control speech style with metadata and tags» (consulta 6-12-2026).

## Una voz siempre es de alguien

| Paso | Figura | Relato |
|---|---|---|
| 1 | Línea de tiempo vacía | La voz identifica a una persona; clonarla sin permiso es usar su identidad. |
| 2 | Enero 2024 | Llamadas automáticas con voz generada que imitaba al presidente Biden, dos días antes de la primaria de New Hampshire. |
| 3 | 8 feb y 26 sep 2024 | FCC 24-17: las voces de IA son «artificiales» según la TCPA y requieren consentimiento previo. FCC 24-104: multa de USD 6 millones al consultor (por falsear el identificador de llamadas). Norma de EE. UU., usada como caso. |
| 4 | Muestra + frase de consentimiento → voz replicada | Voice replication de Google pide dos grabaciones reales del mismo adulto (10–30 s y una frase de consentimiento literal) y marca cada audio con SynthID. |
| 5 | Sí / No | En el curso: voces del catálogo, de diseño o la propia; nunca imitar a otra persona sin permiso escrito; avisar que el audio es sintético. |

FCC (2024). Declaratory Ruling FCC 24-17, CG Docket 23-362 · FCC (2024). Forfeiture Order FCC 24-104 · Google AI Studio, Voice replication, «Audio and consent requirements» (consulta 6-12-2026).

## Guías prácticas (VT2)

| Lámina | Panel | Pasos | Prueba en el chat |
|---|---|---|---|
| 01 AI Studio | Maqueta de Generate speech (ilustrativa) | Elegir voz · texto aparte del estilo · Run · descargar WAV | Nombre de la voz y duración |
| 02 Piper | Terminal | `pip install piper-tts` · `download_voices es_MX-claude-high` · generar desde `guion.txt` · `--length-scale` | Duración de variante-c.wav |
| 03 Formato y niveles | Flujo | WAV maestro · revisar niveles · pausas con ruido de sala · exportar WAV + MP3 | Frecuencia de muestreo y si toca el borde |
| 04 Laboratorio | Checklist guardada | Guion · tres variantes · comparación · voz autorizada | Mejor variante compartida en Zoom |

Comandos de Piper probados el 6-12-2026 en macOS con Python 3.12 y piper-tts 1.9.0: la frase del café produce un WAV mono de 22 050 Hz y unos 6,3 s. Con Python 3.15 la instalación falla porque onnxruntime solo publica versiones hasta Python 3.14.

## Pendiente de confirmar antes de la clase

- La pantalla real de Generate speech en AI Studio: nombres de botones y del campo de estilo (la maqueta es ilustrativa).
- Que AI Studio genere voz sin costo con una cuenta personal y qué límite de uso muestra hoy.
- El nombre en español del menú de Audacity para «Loudness Normalization», si alguien lo tiene en español.
