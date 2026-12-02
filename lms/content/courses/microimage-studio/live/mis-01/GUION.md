# Rostros que no existen: del vector al retrato

Miércoles 2 de diciembre · 21:00–23:00 · Lima · 120 min. Sesión preparada para el docente a cargo.

## La red convierte números en rasgos visuales

| Paso | Figura | Relato |
|---|---|---|
| 1 | Nota 1 | El punto de partida es numérico: Una semilla permite obtener una secuencia reproducible. En este prototipo se construye un vector de 512 valores: no son 512 rasgos etiquetados ni píxeles de una fotografía escondida. |
| 2 | Nota 2 | El mapeo cambia la representación: Una red transforma el vector inicial en un espacio de estilos. Ese espacio organiza variaciones que la red aprendió durante el entrenamiento; la síntesis usa esas señales para producir una imagen. |
| 3 | Nota 3 | La síntesis construye la imagen: El generador produce estructuras y detalles a partir de los estilos y otras señales internas. Este esquema omite capas y ruido para que podamos seguir el recorrido; no representa una búsqueda de fotos. |
| 4 | Nota 4 | El caso publicado de StyleGAN: Karras, Laine y Aila mostraron en CVPR 2019 una arquitectura con control de estilos a distintas escalas. Su trabajo separa atributos generales de variación fina; MicroImage utiliza una variante móvil, no ese modelo original sin cambios. |
| 5 | Cierra el ciclo y viaja el punto | Ahora sigue tu propio retrato: Abre MicroImage y genera un rostro adulto sintético. Registra modelo y semilla: repetir un experimento requiere conservar también ajustes, implementación y versión, no solo describir el rostro. |

Karras, Laine y Aila (2019). A Style-Based Generator Architecture for Generative Adversarial Networks. CVPR. Prototipo MicroImage: vector de entrada verificado en el código público. · https://arxiv.org/abs/1812.04948

## Mover una dirección puede cambiar más de un atributo

| Paso | Figura | Relato |
|---|---|---|
| 1 | Nota 1 | Conserva un punto de referencia: Para evaluar una edición necesitas el retrato base. Si empiezas otra vez con una semilla aleatoria, podrías obtener otra persona y confundir reemplazo con edición. |
| 2 | Nota 2 | Una dirección resume una variación: En un modelo conceptual escribimos w nuevo = w base + intensidad × dirección. Es una aproximación: no garantiza que cada atributo esté aislado ni que todos los modelos ofrezcan el mismo control. |
| 3 | Nota 3 | Una intensidad cambia el resultado: Un desplazamiento pequeño puede ser sutil; uno grande puede alterar otros rasgos o degradar la imagen. Busca un cambio reconocible y revisa ojos, boca y contorno, además del atributo solicitado. |
| 4 | Nota 4 | InterFaceGAN lo puso a prueba: Shen y colaboradores estudiaron direcciones semánticas para editar, entre otros atributos, expresión y presencia de lentes. Mostraron que atributos pueden estar entrelazados y propusieron separarlos mediante proyección. |
| 5 | Cierra el ciclo y viaja el punto | MicroImage aproxima la intención: El navegador acepta pedidos y busca candidatos, con controles de evaluación. La fórmula explica el concepto de dirección; no afirma que este prototipo aplique InterFaceGAN literalmente ni que preserve la identidad sin error. |

Shen, Gu, Tang y Zhou (2020). Interpreting the Latent Space of GANs for Semantic Face Editing. CVPR. MicroImage: búsquedas y edición aproximada verificadas en su código público. · https://arxiv.org/abs/1907.10786

