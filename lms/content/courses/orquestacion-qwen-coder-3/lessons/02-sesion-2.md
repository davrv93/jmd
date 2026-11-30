---
id: oq3-02
title: "Sesión 2 · Un proyecto real orquestado de punta a punta: oráculo oculto, escalado sin ciclos y métricas"
starts_at: 2026-11-29T08:00:00-05:00
published: true
objectives:
  - id: oq3-02-o1
    title: Explicar por qué un modelo local tiene un techo de velocidad y cómo la decodificación especulativa lo supera sin cambiar la salida
  - id: oq3-02-o2
    title: Hacer que un modelo con otro tokenizador sirva de borrador mediante un puente de texto
  - id: oq3-02-o3
    title: Levantar un motor local de más de 100 tok/s (Mac con MLX o Windows con llama.cpp) y conectarlo a la orquesta
recording:
  url: "https://us06web.zoom.us/rec/share/_X1WwI1_-J2-u1ew0zH_fwv7IQ37LM7weHLX4Ia3SQP-b17v5Hv8S_lLP7DwXNSb.SL8gqP7Myvh_FnEY?pwd=DNOqMsqR_-Yn_27iNQAAIAAAAAOXBZbpcO9cQC2l-1Trm5EhE3MvW7m7AuhuSfylVjnfiKO2KvJ1vZFFclUQUMKJZDAwMDAwNA"
  passcode: "ZTb+t8mm"
cycle:
  - id: ver
    title: La meta de hoy
    tool: zoom
    phase: experiencia
    description: Sigue la sesión por Zoom.
    check: Estás en la clase
  - id: entender
    title: Techo, diccionarios y el puente de texto
    tool: zoom
    phase: conceptualizacion
    description: Por qué un 7b no pasa de unos 63 tok/s escribiendo de uno en uno, por qué dos modelos necesitan el mismo diccionario y cómo el texto hace de puente.
    check: Sabes explicar por qué la salida no cambia
  - id: practicar
    title: La orquesta en vivo
    tool: zoom
    phase: experimentacion
    description: La orquesta de la sesión 1 con el motor especulativo del 7b, mirando tok/s, aceptación y el oráculo.
    check: Sabes leer la línea del motor
  - id: reflexionar
    title: Caso de estudio
    tool: zoom
    phase: reflexion
    description: De 595 segundos con el 14b en Ollama al 7b especulativo, decisión por decisión.
    check: Sabes qué mejora copiarías primero
  - id: llevar
    title: Llévalo a tu máquina
    tool: zoom
    phase: reflexion
    description: El motor en Mac (MLX) o en Windows (llama.cpp) y la tarea de medir tus propios tok/s.
    check: Levantaste el motor en tu equipo
---
## Sesión 2 · Un proyecto real orquestado de punta a punta: oráculo oculto, escalado sin ciclos y métricas

**Domingo 29 de noviembre, 8:00 a. m. – 9:15 a. m. (hora de Lima).** En vivo por Zoom.

En la sesión 1 la orquesta funcionó a unos 30 tok/s con el 14b. Hoy la llevamos a **más de 100 tok/s** con Qwen-Coder 7b, sin cambiar una letra de lo que escribe: adivinar y confirmar (decodificación especulativa), un puente de texto entre modelos con distinto tokenizador y reglas de forma para que el 7b no falle por sintaxis.

La sesión se sigue en el **modo LIVE** de esta lección. Después de clase:

- **Guía para replicarlo** en Mac (MLX) y en Windows (llama.cpp): en los recursos de la lección.
- **Tarea:** levanta el motor en tu equipo y trae tres números: tok/s sin especular, tok/s con especulación y aceptación.
