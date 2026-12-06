---
id: gv-01
title: "Sesión 1 · Voces realistas: elegir, dirigir y narrar"
starts_at: 2026-12-06T17:30:00-05:00
published: true
duration: 120
objectives:
  - {id: gv-01-o1, title: "Explicar cómo un sistema de texto a voz convierte un guion en audio (texto, unidades de sonido, espectrograma y vocoder)"}
  - {id: gv-01-o2, title: "Preparar un guion con segmentación, puntuación y pronunciación controladas"}
  - {id: gv-01-o3, title: "Generar narraciones con Google AI Studio y con Piper en la propia computadora"}
  - {id: gv-01-o4, title: "Revisar formato y niveles del audio sin saturación ni silencio digital en las pausas"}
  - {id: gv-01-o5, title: "Comparar tres variantes con criterios y usar solo voces autorizadas"}
---
## Sesión 1 · Voces realistas: elegir, dirigir y narrar

**Domingo 6 de diciembre, 5:30 p. m. – 7:30 p. m. (hora de Lima).** En vivo por Zoom.

Parte del taller especial Pack Creative AI.

### Qué vas a lograr

Al terminar tendrás **tres audios del mismo guion original de 30 segundos** y una comparación anotada que muestra cuál suena mejor y por qué. Es la base de la narración completa que producirás en la sesión 2.

### Lleva listo

- Audífonos (los parlantes de la laptop esconden ruidos y clics).
- Una cuenta personal de Google para entrar a [Google AI Studio](https://aistudio.google.com/generate-speech).
- Para la voz local: Python 3.11 a 3.14 (Windows, macOS o Linux). Con Python 3.15 Piper todavía no se instala.
- [Audacity](https://www.audacityteam.org/download/), gratis para Windows, macOS y Linux.

### Agenda

| Hora | Bloque | Min |
|---|---|---|
| 5:30 | Bienvenida y objetivo | 6 |
| 5:36 | Teoría 1 · Del texto a la onda (Tacotron 2) | 10 |
| 5:46 | Teoría 2 · La voz lee lo que escribes | 9 |
| 5:55 | Teoría 3 · Una voz siempre es de alguien | 8 |
| 6:03 | Guía 1 · Tu primera voz en Google AI Studio | 12 |
| 6:15 | Guía 2 · Una voz local y gratuita con Piper | 12 |
| 6:27 | Guía 3 · Formato y niveles | 8 |
| 6:35 | Pausa | 5 |
| 6:40 | Laboratorio · Tres variantes de tu narración | 35 |
| 7:15 | Compara y verifica | 10 |
| 7:25 | Tarea y cierre | 5 |

### Ideas clave

1. **Una voz sintética es una cadena de traducciones.** El texto se vuelve unidades de sonido, una red predice cómo suena (un espectrograma) y un vocoder fabrica la onda. Con esa cadena, Tacotron 2 obtuvo una calificación media de 4,53 frente a 4,58 de grabaciones profesionales (Shen et al., 2018).
2. **La voz lee lo que escribes.** Segmenta en oraciones cortas, puntúa como quieres que respire y escribe números, siglas y símbolos como se dicen. En Gemini TTS, el texto se lee al pie de la letra: el tono va en el campo de estilo, no entre paréntesis.
3. **Formato y niveles.** Guarda un WAV maestro (Gemini entrega 24 kHz mono; Piper, 22 050 Hz mono), evita que la onda toque el borde y compara las variantes a la misma sonoridad. Para alargar una pausa en una voz de la nube, usa el ruido de sala de la propia toma, nunca silencio digital.
4. **Consentimiento.** La voz identifica a una persona. En 2024, la FCC de EE. UU. declaró que las voces generadas por IA son «artificiales» y requieren consentimiento previo, tras unas llamadas que imitaban la voz del presidente. En este curso usamos voces del catálogo, voces de diseño o la propia voz.

### Laboratorio

Escribe un guion original de unos 30 segundos con un número, una sigla y un nombre propio. Genera tres variantes:

- **A**: el texto tal cual, sin estilo.
- **B**: la misma voz, con el texto segmentado, puntuado y escrito como se dice.
- **C**: un solo cambio (estilo, otra voz o Piper).

Compáralas con audífonos y a igual volumen: inteligibilidad (1–5), artefactos, duración en segundos, naturalidad (1–5) y cómo sonaron tus palabras de riesgo.

**Criterios de aceptación:** voz autorizada o sintética, guion inteligible y comparación documentada.

### Tarea

Entrega el guion, los tres audios (`variante-a`, `variante-b`, `variante-c`), la tabla comparativa con la variante elegida y una línea sobre qué voz usaste y por qué está autorizada.

### Fuentes

- Shen, J. et al. (2018). *Natural TTS Synthesis by Conditioning WaveNet on Mel Spectrogram Predictions*. ICASSP 2018. [arXiv:1712.05884](https://arxiv.org/abs/1712.05884)
- van den Oord, A. et al. (2016). *WaveNet: A Generative Model for Raw Audio*. [arXiv:1609.03499](https://arxiv.org/abs/1609.03499)
- W3C (2010). [Speech Synthesis Markup Language (SSML) Version 1.1](https://www.w3.org/TR/speech-synthesis11/).
- Google AI Studio. [Text-to-speech generation](https://ai.google.dev/gemini-api/docs/speech-generation) y [Voice replication](https://aistudio.google.com/docs/voice-replication). Consulta 6-12-2026.
- Piper: [OHF-Voice/piper1-gpl](https://github.com/OHF-Voice/piper1-gpl).
- EBU (2023). [R 128: Loudness normalisation and permitted maximum level of audio signals](https://tech.ebu.ch/publications/r128).
- FCC (2024). [Declaratory Ruling FCC 24-17](https://www.fcc.gov/document/fcc-confirms-tcpa-applies-ai-technologies-generate-human-voices) y Forfeiture Order FCC 24-104.
