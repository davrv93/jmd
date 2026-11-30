---
id: lp-01
title: "Sesión 1 · Conceptos y stack: qué hace buena a una landing"
published: false
duration: 60
objectives:
  - {id: lp-01-o1, title: "Explicar qué es una landing (una página, una audiencia, una acción) y nombrar sus partes: promesa, prueba, cómo funciona, objeciones y llamada a la acción"}
  - {id: lp-01-o2, title: "Reconocer en una página real las diez señales de una landing genérica hecha con IA"}
  - {id: lp-01-o3, title: "Escribir el brief de una página: para quién es, qué promete, qué lo respalda y qué acción pide"}
  - {id: lp-01-o4, title: "Elegir el stack con criterio (HTML semántico, CSS moderno y JavaScript mínimo) y dejar el esqueleto publicado en una URL"}
cycle:
  - id: ver
    title: Ver la sesión en vivo
    tool: zoom
    phase: experiencia
    description: Comparamos dos landings con la misma oferta, una genérica y una con identidad, y armamos el brief y el esqueleto de una tercera en directo.
    check: "Asistencia a la sesión (Zoom)"
  - id: diagnostico
    title: Diagnóstico de una landing real
    tool: lms
    phase: reflexion
    description: Elige una landing de tu rubro, hazle la prueba de los 5 segundos y marca qué señales de lo genérico tiene.
    check: "Captura + señales encontradas en la entrega de la sesión"
  - id: brief
    title: Tu brief de una página
    tool: jmd
    phase: conceptualizacion
    description: El agente te entrevista con cuatro preguntas y tú corriges su resumen hasta que suene a ti y no a cualquier empresa.
    check: "brief.md con audiencia, promesa, prueba y acción"
  - id: esqueleto
    title: Esqueleto publicado
    tool: jmd
    phase: experimentacion
    description: Pide al agente el index.html con el contenido real de tu brief, solo estructura semántica y sin estilos, y publícalo.
    check: "URL pública con el esqueleto"
---
## Sesión 1 · Conceptos y stack

**Fecha por confirmar · 1 hora, en vivo por Zoom.**

### Idea de la sesión

Una landing no es una página bonita: es un argumento con una sola salida. Antes de elegir un color hay que
saber a quién le hablas, qué le prometes y qué quieres que haga. Y antes de pedirle nada al agente hay que
saber con qué piezas se construye, porque quien no conoce el stack acepta lo primero que le entregan.

### Bloques (60 minutos)

1. **Dos landings, la misma oferta (8 min) · Experiencia.** Una genérica y una con identidad. Prueba de los 5 segundos sobre cada una: ¿qué ofrece?, ¿para quién?, ¿qué tengo que hacer?
2. **Qué es una landing (10 min) · Conceptos.** Una página, una audiencia, una acción. La anatomía como argumento: promesa → prueba → cómo funciona → objeciones → acción. Se mide por conversión, no por visitas.
3. **Las diez señales de lo genérico (8 min) · Conceptos.** Por qué todas las landings hechas con IA se parecen y cómo se nota en dos segundos (lista abajo).
4. **El brief de una página (10 min) · Aplicación.** Cuatro preguntas (para quién, qué promete, qué lo respalda, qué acción pide), tres adjetivos de la marca y una referencia de fuera de tu rubro. El agente entrevista; tú corriges.
5. **El stack, capa por capa (17 min) · Conceptos.** Qué va en cada capa y cuándo hace falta algo más (detalle abajo).
6. **Esqueleto publicado y cierre (7 min) · Experimentación.** `index.html` con el contenido real, sin estilos, en una URL. Qué traer a la sesión 2.

### Las diez señales de una landing genérica

1. Fondo con degradado morado y azul.
2. Una sola fuente sin carácter para todo, sin contraste entre titulares y texto.
3. Héroe centrado: titular, subtítulo y dos botones.
4. Tres tarjetas iguales con un icono arriba.
5. Emojis haciendo de iconos.
6. Vidrio esmerilado y sombra suave en todas las cajas.
7. Un titular que le sirve a cualquier empresa («La solución todo en uno»).
8. Fotos de banco o ilustraciones 3D que no muestran el producto.
9. Todo centrado, todo con el mismo radio y la misma separación.
10. Cada bloque aparece con la misma animación al hacer scroll.

Ninguna está prohibida. El problema es usarlas sin haberlas decidido.

### El stack, capa por capa

| Capa | Qué usamos | Para qué |
| --- | --- | --- |
| Contenido | HTML semántico (`header`, `nav`, `main`, `section`, `footer`, un solo `h1`) | Que la página se entienda sin estilos, con lector de pantalla y en buscadores |
| Presentación | CSS moderno: variables (tokens), `grid`, `clamp()`, container queries, color en OKLCH | Lenguaje de diseño en un solo lugar y responsive sin frameworks |
| Comportamiento | JavaScript mínimo; animación con CSS y GSAP solo donde aporta | Que funcione aunque el script no cargue |
| Recursos | Fuentes variables `.woff2` alojadas en el sitio, imágenes AVIF / WebP con `width` y `height`, SVG | Carga rápida y sin saltos de diseño |
| Publicación | Hosting estático (el aula LIVE, Cloudflare Pages o GitHub Pages) | Una URL que se comparte |
| Medición | Lighthouse, axe DevTools, teclado y lector de pantalla | Comprobar, no suponer |

**Presupuesto de la página:** LCP menor a 2,5 s, CLS menor a 0,1 e INP menor a 200 ms (Core Web Vitals).

**Cuándo hace falta más:** Astro si la landing crece a varias páginas o lleva blog; Tailwind si el equipo ya
lo usa y los tokens viven en su configuración; React solo si hay una parte de verdad interactiva (un
configurador, un simulador). Para una sola página, cada capa extra es peso y es un sitio más donde lo
genérico se cuela por defecto.

### Herramientas

Aula LIVE con el agente JMD · Chrome DevTools (Lighthouse) · axe DevTools.

## Tareas

- **Tarea 1 · Brief y esqueleto.** Tu `brief.md` (audiencia, promesa, prueba, acción, tres adjetivos y una referencia) y la URL del esqueleto sin estilos. Para la sesión 2 trae además tres landings que te gusten y una que no, con una frase de por qué.
