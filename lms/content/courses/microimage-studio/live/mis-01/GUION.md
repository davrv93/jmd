# MicroImage Studio · Sesión 1

Miércoles 2 de diciembre, 10:15 p. m. Lima · 120 minutos.

## Un rostro es un punto en un espacio de 512 números

| Paso | Figura | Relato |
|---|---|---|
| 1 | Punto o vector de entrada | Un punto tiene muchas coordenadas: La entrada z contiene 512 valores en el modelo que estudiamos. Cada valor es una coordenada; no equivale a un rasgo con nombre. La semilla permite reconstruir una secuencia de valores dentro de una misma implementación. |
| 2 | Red o dirección y recorrido | El vector atraviesa una red: StyleGAN transforma z mediante una red de mapeo hacia w y usa estilos para controlar la síntesis. La figura resume esas dos redes. El rostro no se arma buscando una foto ni asignando un píxel a cada coordenada. |
| 3 | Rostro o ejes alternativos | La salida es un rostro sintético: El generador produce una imagen a partir de lo aprendido durante el entrenamiento. Este dibujo es un esquema, no una salida real del modelo. Los retratos de la actividad son sintéticos: no representan una identidad documentada. |
| 4 | Caso publicado y evidencia | StyleGAN lo mostró en CVPR: Karras, Laine y Aila publicaron en CVPR 2019 una arquitectura que separa control de estilos y variación fina. Es el caso verificable de esta lámina; MicroImage utiliza una variante móvil y no reproduce el modelo original sin cambios. |
| 5 | Punto animado y puente a la práctica | Lleva el punto al navegador: Genera un retrato y registra semilla, modelo y ajustes. Una semilla diferente permite explorar otro punto; repetir solo la semilla no garantiza reproducibilidad si cambias el modelo o el entorno. |

Karras, T., Laine, S. y Aila, T. (2019). A Style-Based Generator Architecture for Generative Adversarial Networks. IEEE/CVF CVPR, pp. 4401–4410.
https://openaccess.thecvf.com/content_CVPR_2019/html/Karras_A_Style-Based_Generator_Architecture_for_Generative_Adversarial_Networks_CVPR_2019_paper.html

## Sonreír es caminar en una dirección

| Paso | Figura | Relato |
|---|---|---|
| 1 | Punto o vector de entrada | Interpolar conecta dos puntos: Interpolar entre A y B significa recorrer puntos intermedios: w(t) = (1−t)wA + twB. Aquí dibujamos una proyección en dos dimensiones; el espacio real del ejemplo tiene muchas más coordenadas. |
| 2 | Red o dirección y recorrido | Una dirección cambia la expresión: Una dirección aprendida resume una variación: w nuevo = w base + αd. Al mover α cambiamos la intensidad. Una dirección de sonrisa intenta cambiar la expresión manteniendo otros rasgos, pero no garantiza conservarlos todos. |
| 3 | Rostro o ejes alternativos | Lentes y edad son otras direcciones: InterFaceGAN estudia expresión, lentes y edad, entre otros atributos. No son coordenadas individuales ni controles universales. Edad se presenta como ejemplo del paper: no es un control disponible en esta versión de MicroImage. |
| 4 | Caso publicado y evidencia | El caso real descubre cruces: Shen y colaboradores analizaron atributos entrelazados y propusieron proyecciones para separarlos. Su trabajo explica por qué al editar una característica también puede cambiar otra. Compara base y variante en lugar de aceptar cualquier cambio como éxito. |
| 5 | Punto animado y puente a la práctica | Estos rostros no existen: Son imágenes sintéticas generadas por una red, sin una identidad real asignada. En la práctica usaremos el personaje guardado y cambios de expresión; la app busca variantes cercanas y la semejanza debe revisarse visualmente. |

Shen, Y., Gu, J., Tang, X. y Zhou, B. (2020). Interpreting the Latent Space of GANs for Semantic Face Editing. IEEE/CVF CVPR, pp. 9243–9252. Dibujo: proyección esquemática.
https://openaccess.thecvf.com/content_CVPR_2020/html/Shen_Interpreting_the_Latent_Space_of_GANs_for_Semantic_Face_Editing_CVPR_2020_paper.html

## Controles comprobados

MicroImage v9: semilla y truncamiento son campos numéricos; intensidad de variación es un selector. No hay deslizadores semánticos ni control de edad en esta versión. La práctica usa los controles presentes y explica la diferencia.

## Agenda

8 + 6 + 6 + 40 + 45 + 15 = 120 minutos.
