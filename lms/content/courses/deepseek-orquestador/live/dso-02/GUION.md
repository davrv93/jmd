# Mide, encadena y entrega con pruebas

Miércoles 2 de diciembre · 18:30–19:45 · Lima · 75 min.

## Un agente útil deja una medición

| Paso | Figura | Relato |
|---|---|---|
| 1 | Nota 1 | Compara la misma tarea: Dos agentes se comparan con el mismo encargo y los mismos casos. Define primero qué salida aceptarás; una respuesta rápida que incumple el encargo no cuenta como éxito. |
| 2 | Nota 2 | Registra antes de opinar: Guarda duración, tokens de entrada y salida, modelo e intento. Si la herramienta no informa tokens, escribe no disponible: el contador de palabras no sustituye el consumo real. |
| 3 | Nota 3 | Cuenta resultados comprobados: Aciertos significa casos aprobados sobre casos ejecutados. Separa el primer intento del resultado tras reparar y suma el costo de todos los intentos. |
| 4 | Nota 4 | Un caso real de Anthropic: El equipo de Research usó trazas para diagnosticar por qué sus agentes elegían fuentes o búsquedas deficientes. Ese caso muestra qué revela observar el proceso, además de leer la respuesta final. |
| 5 | Cierra el ciclo y viaja el punto | Decide con tu propia evidencia: Calcula costo por tarea aprobada con tus registros. Usa la tarifa consultada y su fecha; no extrapoles resultados de Research a tu proyecto ni supongas que más agentes siempre ayudan. |

Hadfield y equipo, Anthropic (2025). How we built our multi-agent research system. · https://www.anthropic.com/engineering/multi-agent-research-system

## El flujo avanza cuando la prueba pasa

| Paso | Figura | Relato |
|---|---|---|
| 1 | Nota 1 | Acuerda una compuerta: El programador entrega el cambio y explica cómo probarlo. La salida de una IA no es una prueba ejecutada: el flujo necesita un comando, su resultado y el estado del código evaluado. |
| 2 | Nota 2 | Prueba lo que puede fallar: El probador ejecuta casos válidos, inválidos y de borde. Distingue un defecto del programa de un fallo de entorno; no cambies la expectativa para hacer pasar el código. |
| 3 | Nota 3 | Revisa con una pregunta concreta: El revisor comprueba reglas, alcance y evidencia. Si el test está mal, vuelve al probador; si el programa incumple, vuelve al programador; si el requisito es ambiguo, vuelve al orquestador. |
| 4 | Nota 4 | Research necesitó puntos de control: Anthropic describe que reiniciar un agente tras cada error resulta costoso y que necesita reanudar desde estados guardados. Es un caso de investigación; aquí adaptamos esa idea a un flujo de software con pruebas. |
| 5 | Cierra el ciclo y viaja el punto | Repara y vuelve a comprobar: Fija un máximo de reintentos. Si se agota, entrega un bloqueo con evidencia; si se repara, repite las pruebas y la revisión. Solo el estado aprobado permite cerrar. |

Hadfield y equipo, Anthropic (2025). How we built our multi-agent research system. · https://www.anthropic.com/engineering/multi-agent-research-system

