---
id: mis-02
title: "Sesión 2 · Tu app de rostros en el navegador"
starts_at: 2026-12-09T21:00:00-05:00
published: true
duration: 120
objectives:
  - {id: mis-02-o1, title: "Aligerar el modelo para una PC de 4 GB sin tarjeta de video"}
  - {id: mis-02-o2, title: "Agregar moderación local y comprobación de lo que se pidió"}
  - {id: mis-02-o3, title: "Publicar tu propia app web de rostros"}
recording:
  url: ""
  passcode: ""
---

**Miércoles 9 de diciembre, 9:00 p. m. – 11:00 p. m. (hora de Lima).** En vivo por Zoom. Última sesión del curso.

Armamos tu propia app web de rostros: modelo ligero, moderación local y publicación, sin API de IA.

**Qué hacemos**

- **Teoría (15 min):** por qué un modelo pesa menos al cuantizarlo (Jacob et al., 2018) y qué es destilar (Hinton et al., 2015), con las mediciones reales de MicroImage v10: de 93,4 MB a 8,3 MB, y por qué menos megas no siempre es menos memoria. Después, cómo se modera un pedido y cómo se comprueba un retrato, todo dentro del navegador.
- **Práctica 1 · Aligera y mide (30 min):** comparas los perfiles Ultra Light y Balanced de la v10 y armas tu app con los dos archivos del perfil Ultra Light (12,5 MB). Mides tamaño, tiempo por retrato y memoria de la pestaña.
- **Práctica 2 · Modera y comprueba (30 min):** tu agente le agrega a tu app `moderar()` antes de generar y `comprobar()` después, con MediaPipe, para mostrar solo los retratos que cumplen lo pedido y decir lo que no puede comprobar.
- **Práctica 3 · Publica (25 min):** subes tu app a GitHub Pages y la abres desde otra computadora.

**Qué llevar**

- Tu laptop o PC con Windows, macOS o Linux (desde 4 GB de RAM) y Chrome o Edge actualizado.
- Tu entrega de la sesión 1: la base, las tres expresiones y la bitácora con semilla, modelo y ajustes.
- Una cuenta de GitHub (gratuita) creada antes de la clase.
- Tu agente de código instalado (Claude Code, DeepSeek, Codex u otro) y, de preferencia, Python 3 para servir la carpeta en tu equipo. Git es opcional: también se puede subir desde la web de GitHub.
- Unos 20 MB libres para los modelos y conexión estable para descargarlos.
