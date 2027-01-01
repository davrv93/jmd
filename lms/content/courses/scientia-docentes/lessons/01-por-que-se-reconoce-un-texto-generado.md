---
id: sci-01
title: "Sesión 1 · ¿Por qué se puede reconocer un texto generado?"
starts_at: 2027-01-10T19:00:00-05:00
published: true
objectives:
  - id: sci-01-o1
    title: Explicar cómo escribe un modelo de lenguaje y por qué su texto sale previsible y de ritmo parejo
  - id: sci-01-o2
    title: Hacer la prueba a ciegas con seis párrafos y guardar las respuestas para la sesión 2
  - id: sci-01-o3
    title: Dejar SCIENTIA instalado y verificado en tu computadora
materials:
  - {id: sci-01-programa, title: "SCIENTIA · carpeta del programa (ZIP)", kind: zip, file: materials/grabaciones/scientia-ai-r1.zip, objective_ids: [sci-01-o3]}
---
## Sesión 1 · ¿Por qué se puede reconocer un texto generado?

**Domingo 10 de enero de 2027, 7:00 p. m. – 8:30 p. m. (hora de Perú).** En vivo.

- Cómo escribe un modelo de lenguaje: elige, palabra por palabra, una de las continuaciones más probables.
- Prueba a ciegas: seis párrafos, y decides cuáles escribió una persona y cuáles un modelo.
- Verificación de la instalación de SCIENTIA.

### Instala SCIENTIA antes de la sesión

1. Descarga «SCIENTIA · carpeta del programa (ZIP)» de los materiales de esta sesión y descomprímela. Te queda la carpeta `scientia-ai-r1`.
2. Abre una terminal dentro de esa carpeta.
3. Ejecuta el instalador. Pregunta antes de descargar cada cosa y puedes repetirlo las veces que quieras.
   - **Windows:** `powershell -ExecutionPolicy Bypass -File .\instalar.ps1`
   - **macOS y Linux:** `bash instalar.sh`
4. Comprueba que todo está: `uv run scientia doctor`
5. Abre el programa con `uv run scientia serve` y entra a `http://127.0.0.1:8470`.

Necesitas 8 GB de memoria y unos 6 GB libres en el disco. Los dos modelos pesan cerca de 3 GB y se descargan una sola vez. La guía completa, con la solución de los problemas más comunes, viene dentro de la carpeta: `docs/GUIA_INSTALACION.md`.

Para la sesión 2: reúne de tres a cinco trabajos reales en Word o PDF, sin nombres, y pasa uno por el Radar de IA.

El resto del material de la sesión se publica antes de la clase.
