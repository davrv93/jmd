# Sorteo Cosmos · JMD Learning

Ruta integrada en el servidor Go del LMS: `/sorteo-cosmos/`.
Preview aislado: `/sorteo-cosmos/?preview=1`; sus nombres, inscripciones, respuestas y resultados son de muestra y no escriben en la API. La clave del panel de demostración es `constelacion`, válida exclusivamente en ese modo. «Ensayar la experiencia» nunca ejecuta el sorteo real.

## Experiencia

Registro público con nombre, teléfono, opinión, sugerencia y consentimiento. No exige una cuenta del LMS. La pizarra pública muestra nombres; el teléfono y las respuestas se entregan solamente al organizador autenticado. Una participación por teléfono normalizado (móvil peruano de nueve dígitos equivale al mismo número con +51). La identidad del titular del teléfono no se verifica por SMS.

El panel usa una clave independiente `LMS_COSMOS_ADMIN_KEY`, de al menos 16 caracteres, configurada en el entorno del servidor. Compose transmite esa variable. Sin configurarla, el acceso real permanece deshabilitado. La clave introducida vive en memoria de la pestaña; se borra al cerrar el panel. Nunca se incluye una clave real en los archivos públicos.

El organizador revisa las respuestas, descarga CSV y confirma el cierre. Los nueve premios de `api/internal/httpapi/cosmosweb/premios.json` se asignan a nueve participantes distintos usando `crypto/rand`, sin reemplazo y dentro de una transacción SQLite. Hace falta un mínimo de nueve participantes. Se conservan nombre, ID y premio de cada ganador; teléfono y respuestas no se copian al resultado. No existen exclusiones ocultas ni listas de personas predeterminadas.

El resultado se guarda una sola vez y sobrevive al reinicio. No hay endpoint para repetir o reiniciar el sorteo. La espera inicial es de 1,2 segundos; después se forma cada nombre con estrellas durante 360 ms y se muestra su premio, uno por uno (1,2 segundos por ganador). Al final aparece la lista completa. «Ver la lista completa» permite omitir la secuencia. Los visitantes consultan el mismo estado cada 3,5 segundos mientras las inscripciones están abiertas y cada 1,2 segundos durante la espera inicial; se deja de consultar después del resultado. Quienes llegan después ven el resultado persistido y pueden reproducir la revelación. Se puede compartir el enlace con `#result`.

## Premios autorizados

- Creative Pack: un acceso 100% gratis, uno con 50% de descuento y uno con 30% de descuento.
- Dev Pack: un acceso 100% gratis, uno con 50% de descuento, uno con 30% de descuento y uno con 70% de descuento.
- Una suscripción web a Creative Pack por S/ 10.
- Una suscripción web a Dev Pack por S/ 10.

No se infieren el precio original, contenido de los packs ni duración de las suscripciones: el usuario no los ha definido.

## Catálogo maestro de diciembre de 2026

`content/catalogs/diciembre-2026.json` conserva los cursos, horarios, precios originales, cupos y proyecciones proporcionados por el usuario. Es la fuente para este catálogo; no altera ni inventa cursos matriculables en el sistema anterior.

Desde la raíz de `jmd-sorteo`:

```sh
python3 lms/scripts/catalogo-diciembre.py
```

Ejecutar desde la raíz de `jmd-sorteo`. El script valida fechas, días de la semana, duración de cada sesión y totales. Genera `api/internal/httpapi/cosmosweb/catalogo.json` con **solo nombres, fechas, precios, modalidad, zona horaria y contacto**. Los datos económicos internos quedan fuera de los recursos públicos.

Los enlaces de inscripción y el QR apuntan al WhatsApp `+51 986 149 476`; cada curso incluye su nombre y precio original en el mensaje. No se usa ningún generador QR externo durante la visita.

## Desarrollo y verificación

Recursos incrustados mediante `go:embed`: no hace falta reconstruir Qwik para esta ruta. Después de cambiar recursos, reconstruir/reiniciar el binario Go del LMS mediante el procedimiento que corresponda al entorno.

```sh
# Desde lms/api, con las dependencias instaladas:
go test ./internal/store ./internal/httpapi
node --check internal/httpapi/cosmosweb/cosmos.js
```

Hay pruebas de duplicados, transacciones concurrentes, persistencia tras reabrir la base, cierre de inscripciones, asignación de nueve premios, autorización, privacidad y recursos públicos. Se verificaron además en Chrome el registro real contra una base temporal, el panel, dos visitantes sincronizados, la recarga, la simulación, y escritorio/móvil a 390 px.

La nebulosa usa una imagen WebP de 12,4 KB precalculada y una transformación CSS solo durante la presentación; no se crea ningún contexto WebGL. El cielo y la arena se dibujan una vez en canvas y al redimensionar. Solo se animan hasta 180 partículas (120 en móvil) durante 360 ms para formar cada nombre; el formulario no mantiene bucles de renderizado. No hay música ni vídeo externo. `prefers-reduced-motion` desactiva los movimientos continuos. Las animaciones se pueden cerrar sin cambiar el resultado del servidor.

## Publicación

Publicado el 3 de diciembre de 2026 en https://jmd-learn.online/sorteo-cosmos/, con autorización explícita. Se siguió `DEPLOY.md` §12: fuente de producción `d02a93401e77ab1484331df73dba079c6f04668b`, módulo nuevo añadido sin copiar los WIP locales, respaldo SQLite consistente e imagen anterior conservada. Imagen publicada: `sha256:411a54650986cc81c98bd1251a99f22a0da1f3803c4f92acce5a70fbd9038891`. La clave real está en el entorno del servidor y en `.cosmos-organizador.txt`, archivo local privado ignorado por git. No se publicaron claves ni se ejecutaron inscripciones o sorteos reales durante QA. La base SQLite del LMS contiene las tablas `cosmos_entries` y `cosmos_draw`; el preview usa datos ficticios en memoria. Verificados siete hashes públicos, salud del LMS, acceso autorizado y 401 sin clave, nueve revelaciones en secuencia, lista final, cancelación y móvil.
