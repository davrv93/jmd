---
id: lp-03
title: "Sesión 3 · Aplicación: construir, auditar y publicar"
published: false
duration: 120
objectives:
  - {id: lp-03-o1, title: "Convertir el DESIGN.md en tokens CSS y construir la landing sección por sección con el agente, desde el brief y la maqueta"}
  - {id: lp-03-o2, title: "Hacerla responsiva de 320 a 1440 px sin scroll horizontal, con mobile first, clamp(), grid y container queries"}
  - {id: lp-03-o3, title: "Cumplir WCAG 2.2 AA: contraste, teclado, foco visible, estructura, textos alternativos, formularios y movimiento reducido"}
  - {id: lp-03-o4, title: "Pasar la lista anti-genérico y las auditorías (Lighthouse y axe) y publicar la landing en una URL"}
cycle:
  - id: ver
    title: Ver la sesión en vivo
    tool: zoom
    phase: experiencia
    description: Construimos una landing completa en directo, del DESIGN.md a la URL, con el agente escribiendo y el grupo decidiendo.
    check: "Asistencia a la sesión (Zoom)"
  - id: comparar
    title: Maqueta contra página
    tool: lms
    phase: reflexion
    description: Pon tu maqueta y tu página lado a lado en 360 px y 1280 px, y anota cada diferencia de orden, tamaño o espacio.
    check: "Lista de diferencias corregidas"
  - id: auditar
    title: Auditoría de accesibilidad
    tool: jmd
    phase: conceptualizacion
    description: Pasa Lighthouse y axe, recorre la página solo con teclado y pide al agente que explique y corrija cada fallo.
    check: "Lighthouse 90 o más en accesibilidad y axe sin errores"
  - id: publicar
    title: Publicar tu landing
    tool: jmd
    phase: experimentacion
    description: Publica la versión final y haz la prueba de los 5 segundos con una persona que no la haya visto.
    check: "URL pública + resultado de la prueba de los 5 segundos"
---
## Sesión 3 · Aplicación

**Fecha por confirmar · 2 horas, en vivo por Zoom.** Trae tu `brief.md`, tu `DESIGN.md` y tu maqueta.

### Idea de la sesión

El agente escribe rápido, pero escribe el promedio. Lo que lo saca del promedio son tus tres archivos: el
brief le dice qué decir, el DESIGN.md cómo se ve y la maqueta dónde va cada cosa. En esta sesión tú diriges
y verificas, y nada se da por bueno hasta que pasa una prueba.

### Bloques (120 minutos)

1. **Del DESIGN.md a los tokens (10 min) · Aplicación.** Variables CSS en `:root` para color, tipografía, espacio, radio, sombra y movimiento. Ningún valor suelto en el resto del CSS.
2. **HTML semántico con contenido real (15 min) · Aplicación.** `lang="es"`, regiones (`header`, `nav`, `main`, `footer`), un solo `h1` y encabezados en orden, enlace «Saltar al contenido», botón para acciones y enlace para navegar.
3. **Construir por secciones con el agente (30 min) · Aplicación.** Héroe, prueba, cómo funciona, objeciones y acción. Pedido de cuatro partes: contexto (brief y DESIGN.md), sección, restricciones (los «nunca») y criterio de aceptación. Comparar con la maqueta y corregir con un segundo pedido preciso.
4. **Pausa (5 min).**
5. **Responsive (15 min) · Conceptos y aplicación.** Se revisa en 320, 768, 1280 y 1440 px. Tipografía fluida con `clamp()`, `grid` con `auto-fit` y `minmax()`, container queries para las tarjetas, imágenes con `srcset`, `sizes`, `width` y `height`. Zoom al 200 % sin perder contenido.
6. **Accesibilidad WCAG 2.2 AA (20 min) · Conceptos y aplicación.** La lista de abajo, punto por punto, y dos minutos de recorrido con lector de pantalla (VoiceOver o NVDA).
7. **El detalle que da identidad (10 min) · Aplicación.** Un solo momento de movimiento con intención, estados `hover`, `focus` y `active` con el lenguaje de la marca, y repaso de las diez señales de la sesión 1.
8. **Auditar y publicar (10 min) · Experimentación.** Lighthouse, axe y Core Web Vitals. URL pública.
9. **Crítica cruzada y cierre (5 min).** Prueba de los 5 segundos sobre la landing de otra persona. Qué entregar para la insignia y el certificado.

### Lista de accesibilidad (WCAG 2.2 AA)

- **Contraste:** 4,5:1 en texto, 3:1 en texto grande, iconos y bordes de controles.
- **Teclado:** todo se alcanza y se activa con Tab, Enter y Espacio, en un orden que sigue la lectura.
- **Foco:** siempre visible y nunca tapado por una cabecera fija.
- **Estructura:** regiones, un `h1`, encabezados sin saltos de nivel.
- **Imágenes:** `alt` que describe lo que aporta la imagen; `alt=""` si es decorativa.
- **Formularios:** cada campo con su `label`, el error escrito en texto junto al campo y no solo en color.
- **Tamaño táctil:** mínimo 24 × 24 px; 44 × 44 px en la acción principal.
- **Reflow:** en 320 px de ancho no hay scroll horizontal.
- **Movimiento:** con `prefers-reduced-motion` la página se lee completa y sin animaciones.
- **Idioma y título:** `lang` correcto y un `<title>` que dice qué es la página.

Las herramientas automáticas detectan solo una parte de los fallos. El recorrido con teclado y con lector de
pantalla no se reemplaza.

### Lista anti-genérico

- ¿El titular solo le sirve a tu oferta? Cámbiale el nombre de la marca por el de un competidor: si sigue funcionando, es genérico.
- ¿Se reconoce la marca con el logo tapado?
- ¿Cada pantalla tiene un solo protagonista?
- ¿Las imágenes muestran el producto, el lugar o a las personas reales?
- ¿Cada animación explica algo?
- ¿Hay algún valor de color, tamaño o espacio que no venga de los tokens?
- ¿Queda alguna de las diez señales de la sesión 1 que no hayas decidido a propósito?

### Herramientas

Aula LIVE con el agente JMD · Chrome DevTools (Lighthouse y modo de dispositivos) · axe DevTools · VoiceOver o NVDA.

## Tareas

- **Proyecto final · Tu landing publicada.** La URL, tu `brief.md`, tu `DESIGN.md` y la captura de Lighthouse. Se evalúa con cinco criterios: claridad (prueba de los 5 segundos), identidad (lista anti-genérico), composición (principios de la sesión 2), responsive (320 a 1440 px) y accesibilidad (lista WCAG 2.2 AA).
