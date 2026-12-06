---
id: ccp2-04
title: "Sesión 4 · Login seguro con Claude desde claude.ai"
published: true
starts_at: 2026-12-06T14:00:00-05:00
duration: 60
objectives:
  - id: ccp2-04-o1
    title: "Construir con Claude en claude.ai un login con servidor que cumpla 10 reglas de seguridad, y comprobar cada regla en el código"
  - id: ccp2-04-o2
    title: "Correr el login en tu computadora, probarlo como usuario y atacarlo: mensaje único, 429 al sexto intento y 403 sin Origin"
  - id: ccp2-04-o3
    title: "Pulir el estilo con la skill impeccable sin romper la seguridad, y auditar el código en un chat nuevo contra OWASP ASVS 5.0"
recording:
  url: ""
  passcode: ""
materials:
  - id: ccp2-04-guia
    title: "Guía paso a paso (PDF, 3 páginas): los 8 pasos, los comandos y los dos prompts"
    kind: file
    file: materials/web/login-seguro/login-seguro-paso-a-paso.pdf
    objective_ids: [ccp2-04-o1, ccp2-04-o2, ccp2-04-o3]
  - id: ccp2-04-video
    title: "Video paso a paso (10 min) con pausas «Ahora ustedes»"
    kind: file
    file: materials/web/login-seguro/login-seguro-10min.mp4
    objective_ids: [ccp2-04-o1, ccp2-04-o2, ccp2-04-o3]
  - id: ccp2-04-prompt
    title: "PROMPT.txt · el prompt de 10 reglas para construir el login"
    kind: file
    file: materials/web/login-seguro/PROMPT.txt
    objective_ids: [ccp2-04-o1]
  - id: ccp2-04-auditoria
    title: "PROMPT-AUDITORIA.txt · el prompt de auditoría (chat nuevo)"
    kind: file
    file: materials/web/login-seguro/PROMPT-AUDITORIA.txt
    objective_ids: [ccp2-04-o3]
  - id: ccp2-04-impeccable
    title: "impeccable.zip · la skill de diseño para subir en claude.ai (Configuración › Capacidades › Skills)"
    kind: file
    file: materials/web/login-seguro/impeccable.zip
    objective_ids: [ccp2-04-o3]
  - id: ccp2-04-referencia
    title: "server-referencia.js · login de referencia que cumple las 10 reglas (para comparar si el tuyo falla)"
    kind: file
    file: materials/web/login-seguro/server-referencia.js
    objective_ids: [ccp2-04-o1, ccp2-04-o2]
  - id: ccp2-04-referencia-estilo
    title: "server-referencia-estilo.js · el mismo login con el estilo pulido (solo cambia el CSS)"
    kind: file
    file: materials/web/login-seguro/server-referencia-estilo.js
    objective_ids: [ccp2-04-o3]
  - id: ccp2-04-node
    title: "Node.js 24 LTS (Windows, Mac y Linux)"
    kind: doc
    url: https://nodejs.org
    objective_ids: [ccp2-04-o2]
  - id: ccp2-04-asvs
    title: "OWASP ASVS 5.0 · el estándar contra el que se audita"
    kind: doc
    url: https://owasp.org/www-project-application-security-verification-standard/
    objective_ids: [ccp2-04-o3]
cycle:
  - id: ver
    title: Ver la clase
    tool: zoom
    phase: experiencia
    description: Asiste en vivo el domingo de 2:00 a 3:00 p.m. (hora de Lima) o mira la grabación.
    check: Has visto la clase completa (o la grabación)
  - id: preguntar
    title: Preguntar o responder
    tool: lms
    phase: reflexion
    description: Publica una pregunta sobre la sesión en el hilo o responde la de un compañero.
    check: Tu pregunta aparece en el hilo de la sesión
  - id: entregar
    title: Entregar el entregable 4
    tool: lms
    phase: experimentacion
    description: "Tu server.js final, la captura de la cookie __Host-sid (HttpOnly, Secure, SameSite Strict), la captura del 429 al sexto intento y la lista de hallazgos de la auditoría con lo que corregiste."
    check: La entrega aparece en «Mis notas»
---

## Objetivo

Construir un **login seguro** sin salir de claude.ai: Claude escribe el servidor; tú lo corres, lo pruebas, lo atacas, lo pules con impeccable y lo auditas.

La idea clave: un artefacto corre en el navegador, y lo que corre en el navegador lo controla quien lo usa. **La contraseña siempre se verifica en un servidor.**

## Qué vas a necesitar

- Tu cuenta de **claude.ai** (con «Ejecución de código y creación de archivos» activa, para subir la skill).
- **Node.js 24 LTS** (sirve 22.13 o superior) en Windows, Mac o Linux.
- Una terminal: PowerShell en Windows, Terminal en Mac y Linux.

## Cómo va la clase

| Escena | Qué hacemos | Min |
|---|---|---|
| 1 | Bienvenida: por qué un servidor y los 8 pasos | 4 |
| 2 | El paso a paso en video (opcional) | 10 |
| 3 | Pasos 1 y 2 · Pega el prompt de 10 reglas | 8 |
| 4 | Paso 3 · Revisa: busca 8 palabras | 6 |
| 5 | Pasos 4 y 5 · Córrelo y pruébalo como usuario | 8 |
| 6 | Paso 6 · Atácalo tú mismo | 6 |
| 7 | Paso 7 · Mejora el estilo con impeccable | 7 |
| 8 | Paso 8 · Auditoría en un chat nuevo | 6 |
| 9 | Antes de publicarlo de verdad | 5 |

## Las 10 reglas

1. Contraseñas con scrypt y sal por usuario.
2. Comparación en tiempo constante (`timingSafeEqual`).
3. Un solo mensaje: «Correo o contraseña incorrectos».
4. 5 fallos en 15 minutos → 429.
5. Cookie `__Host-sid` con HttpOnly, Secure y SameSite=Strict; expira a los 30 minutos sin actividad.
6. Token CSRF y verificación de `Origin` en todo POST → 403.
7. Cabeceras: CSP estricta, `frame-ancestors 'none'`, `nosniff`, `no-referrer`.
8. Contraseña de 12 caracteres o más.
9. Cerrar sesión borra la sesión y la cookie.
10. SQL con parámetros.

## Entregable 4

Súbelo aquí, en la sesión 4. Aparece en «Mis notas».

1. Tu **server.js** final.
2. La **captura de la cookie** `__Host-sid` en F12 › Application › Cookies.
3. La **captura del 429** al sexto intento fallido.
4. La **lista de hallazgos** de la auditoría y qué corregiste.
