# Brotli: encuentra, corrige y vuelve a escanear

Miércoles 2 de diciembre · 19:45–21:00 · Lima · 75 min. Laboratorio con datos ficticios.

## Una biblioteca vulnerable hereda el alcance del proceso

| Paso | Figura | Relato |
|---|---|---|
| 1 | Nota 1 | Lo comprimido también es entrada: Un cliente HTTP puede recibir una respuesta comprimida y decodificarla dentro del proceso. No basta con mirar el lenguaje de tu aplicación: una biblioteca nativa también interpreta datos externos. |
| 2 | Nota 2 | El caso Brotli es real: El registro de Debian para CVE-2026-111497 describe corrupción de memoria en el decodificador y posible ejecución de código con un flujo manipulado. No toda instalación del paquete implica que esa ruta sea alcanzable. |
| 3 | Nota 3 | Los permisos determinan el daño: Si el proceso vulnerable accede a archivos o servicios compartidos, el impacto puede extenderse. Llegar a todo el servidor depende de privilegios, montajes y aislamiento; no es un efecto automático. |
| 4 | Nota 4 | Un parche puede conservar versión: Debian registra 1.0.9-2 como vulnerable y 1.0.9-2+deb12u1 como corregido. Comparar solo el número upstream 1.0.9 llevaría a una conclusión equivocada: también importa la revisión del paquete. |
| 5 | Cierra el ciclo y viaja el punto | Tu inventario busca el camino: Dibuja entrada → cliente → biblioteca → permisos. En la práctica separaremos componentes de build y ejecución, biblioteca instalada y cargada, y evidencia del parche; no publicaremos datos de infraestructura real. |

Debian Security Tracker (consulta 2-12-2026). CVE-2026-111497, Brotli: paquetes afectados y corregidos. · https://security-tracker.debian.org/tracker/CVE-2026-111497

## El hallazgo se cierra con el segundo escaneo

| Paso | Figura | Relato |
|---|---|---|
| 1 | Nota 1 | El alcance debe ser visible: Guarda el comando, versión del escáner y carpeta analizada. Sin un inventario detectado, una salida vacía no demuestra que las dependencias hayan sido revisadas. |
| 2 | Nota 2 | OSV conecta inventario y avisos: OSV-Scanner compara dependencias identificadas con su base de avisos. Conserva el ID del hallazgo y el paquete: son la clave para buscar exactamente lo mismo después de corregir. |
| 3 | Nota 3 | La IA propone un cambio: Pide el cambio mínimo sustentado en el aviso oficial. Revisa el manifiesto y el archivo de bloqueo antes de aplicarlo en el laboratorio; borrar la alerta o excluir el paquete no elimina el fallo. |
| 4 | Nota 4 | Un caso documentado por Google: La guía oficial muestra el escaneo recursivo de código y el de archivos de bloqueo. También advierte que los archivos ignorados por Git se omiten por defecto: el alcance puede explicar un hallazgo ausente. |
| 5 | Cierra el ciclo y viaja el punto | Repite sobre el artefacto corregido: Vuelve a escanear el mismo alcance y comprueba paquete, versión y ausencia del mismo ID. Ejecuta además una prueba funcional; el escáner no demuestra por sí solo que el sistema funciona o está libre de vulnerabilidades. |

Google, OSV-Scanner. Project Source Scanning (documentación oficial, consulta 2-12-2026). · https://google.github.io/osv-scanner/usage/scan-source

