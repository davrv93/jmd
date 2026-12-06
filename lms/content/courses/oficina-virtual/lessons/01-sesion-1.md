---
id: ofv-01
title: "Sesión 1 · Diseña tu oficina digital"
starts_at: 2026-12-06T09:00:00-05:00
published: true
duration: 120
objectives:
  - {id: ofv-01-o1, title: "Ordenar carpetas por proceso y nombrar archivos con una convención que se ordena sola (AAAA-MM-DD)"}
  - {id: ofv-01-o2, title: "Crear una plantilla y un formulario con campos obligatorios para recibir solicitudes"}
  - {id: ofv-01-o3, title: "Validar la hoja de seguimiento con una lista cerrada y contar las solicitudes en un tablero"}
  - {id: ofv-01-o4, title: "Aplicar permisos mínimos y un respaldo 3-2-1, y probar la oficina con datos ficticios revisados"}
---
## Sesión 1 · Diseña tu oficina digital

**Domingo 6 de diciembre, 9:00 a. m. – 11:00 a. m. (hora de Lima).** En vivo por Zoom.

Hoy armas una oficina digital de ejemplo que recibe solicitudes de clientes con un formulario, las guarda en una hoja con reglas, las cuenta en un tablero y las responde con una plantilla. Trabajamos con herramientas gratuitas de Google (Drive, Documentos, Formularios y Hojas de cálculo); si usas Microsoft 365, el recorrido es el mismo con OneDrive, Word, Forms y Excel.

### Qué traer

- Una computadora con navegador (el celular sirve para mirar, no para armar).
- Tu cuenta de Google o de Microsoft 365 con la sesión iniciada.
- Los cuatro tipos de solicitud que más recibes en tu trabajo. Si no tienes un negocio, usa el ejemplo de la clase: **Imprenta Kusi**, una imprenta ficticia de Lima (Cotización, Cambio de pedido, Reclamo y Consulta).
- Ningún dato real de clientes: hoy todo es ficticio.

### Agenda

| Hora (Lima) | Bloque | Min |
|---|---|---|
| 9:00 | Bienvenida y objetivos | 10 |
| 9:10 | Teoría 1 · Un buen nombre ordena la oficina por ti (Broman y Woo; ISO 8601) | 10 |
| 9:20 | Teoría 2 · Una hoja con reglas no deja pasar el error (Ziemann y colegas) | 10 |
| 9:30 | Teoría 3 · Permiso mínimo y tres copias (Saltzer y Schroeder; regla 3-2-1) | 10 |
| 9:40 | Demostración · Carpetas por proceso y una plantilla | 8 |
| 9:48 | Demostración · Formulario con campos obligatorios | 9 |
| 9:57 | Demostración · Validación y tablero en la hoja | 8 |
| 10:05 | Pausa | 5 |
| 10:10 | Laboratorio · Tu oficina de solicitudes | 25 |
| 10:35 | Laboratorio · Datos de prueba ficticios con IA y revisión humana | 10 |
| 10:45 | Verificación, tarea y cierre | 15 |

### Qué haces en la clase

1. **Carpetas y nombres.** Creas `Oficina-[tu negocio]` con `01_Entrada`, `02_Plantillas`, `03_En-curso` y `04_Archivo`, y nombras cada archivo como `AAAA-MM-DD_cliente_tipo_v01`.
2. **Plantilla.** En `02_Plantillas` dejas `PLANTILLA_respuesta-a-cliente` con los datos variables entre corchetes. Siempre se usa con *Archivo → Hacer una copia*, nunca editándola.
3. **Formulario.** Seis preguntas (nombre o empresa, correo, tipo de solicitud, detalle, fecha en que lo necesita y código de pedido); cinco obligatorias, el tipo como desplegable y el correo con validación. Las respuestas se vinculan a una hoja.
4. **Hoja con reglas.** Agregas las columnas Estado y Responsable al final; Estado solo acepta Pendiente, En proceso o Atendida y rechaza lo demás.
5. **Tablero.** Una pestaña que cuenta las solicitudes por estado con `=CONTAR.SI(Solicitudes!$H:$H;A2)` (en una hoja en inglés, `COUNTIF`; si marca error, cambia `;` por `,`).
6. **Datos de prueba con IA.** Pides a un asistente de IA cinco solicitudes ficticias con reglas, las revisas fila por fila, corriges a mano lo que falle y las envías por tu formulario.
7. **Permisos y respaldo.** Acceso general restringido, tu compañero o compañera como lector, el cliente solo con el enlace del formulario y una copia `.xlsx` descargada fuera de Drive.

Pedido para los datos de prueba (cámbialo a tu rubro):

```text
Genera 5 solicitudes de clientes FICTICIAS para una imprenta pequeña de Lima, en una tabla con estas columnas: Nombre o empresa | Correo de contacto | Tipo de solicitud | Detalle | Fecha en que lo necesita | Código de pedido. Reglas: el tipo solo puede ser Cotización, Cambio de pedido, Reclamo o Consulta, y usa al menos tres tipos distintos. Los correos usan solo el dominio example.com. Las fechas van entre el 7 y el 20 de diciembre de 2026, en formato AAAA-MM-DD. El código tiene el formato KUS-0000 y queda vacío en las cotizaciones. Usa nombres de negocios inventados: ninguna persona real, sin DNI ni teléfonos. El detalle tiene una o dos oraciones coherentes con el tipo. No agregues filas ni columnas extra.
```

La IA puede equivocarse aunque suene segura: nada entra a tu oficina sin que tú lo revises.

### Entregable y criterios de aceptación

**Plantilla operativa y formulario**, funcionando juntos con la hoja y el tablero.

- **Campos obligatorios:** el formulario no se puede enviar vacío y el tipo de solicitud sale de una lista fija.
- **Permisos mínimos:** carpeta y hoja con acceso restringido; nadie más que tú tiene permiso de edición.
- **Datos de prueba coherentes:** cinco solicitudes ficticias revisadas, enviadas por el formulario, con estados válidos y un tablero que suma lo mismo que la hoja.

### Tarea (antes de la sesión 2)

1. Completa la verificación de la última escena (11 puntos).
2. Sube al LMS cuatro capturas: el árbol de carpetas con una copia nombrada `AAAA-MM-DD_…`, el formulario en vista previa, la hoja con el tablero y el cuadro *Compartir* mostrando el acceso restringido.
3. Trae tres textos que escribes con frecuencia (un correo, un informe y una respuesta a un cliente), sin datos personales. Los usaremos en la sesión 2, *Asistente de productividad y automatización*: **domingo 13 de diciembre, 9:00 a. m. – 11:00 a. m. (hora de Lima)**.

No borres tu oficina: la sesión 2 trabaja sobre ella.

### Fuentes de la teoría

- Broman, K. W. y Woo, K. H. (2018). Data Organization in Spreadsheets. *The American Statistician*, 72(1), 2–10. https://doi.org/10.1080/00031305.2017.1375989
- ISO 8601-1:2019. Date and time — Representations for information interchange — Part 1: Basic rules.
- Ziemann, M., Eren, Y. y El-Osta, A. (2016). Gene name errors are widespread in the scientific literature. *Genome Biology*, 17, 177. https://doi.org/10.1186/s13059-016-1044-7
- Saltzer, J. H. y Schroeder, M. D. (1975). The Protection of Information in Computer Systems. *Proceedings of the IEEE*, 63(9), 1278–1308.
- Ruggiero, P. y Heckathorn, M. A. (2012). *Data Backup Options*. US-CERT (CISA). https://www.cisa.gov/sites/default/files/publications/data_backup_options.pdf
- Catmull, E. (2014). *Creativity, Inc.* Random House.
