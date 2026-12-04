---
name: plan-de-cambios
description: Redacta PLAN.md con alcance explícito, archivos a tocar, permisos mínimos y pruebas de aceptación antes de modificar código. Úsala para planificar la corrección de un issue.
argument-hint: "[archivo del issue]"
disable-model-invocation: true
allowed-tools: Read Grep Glob Edit(./PLAN.md)
---

# Plan de cambios para $ARGUMENTS

1. Lee $ARGUMENTS y `docs/REGLAS.md`. Para el módulo afectado, usa el subagente
   `lector-dependencias`; no abras archivos que no necesites.
2. Escribe `PLAN.md` con la estructura de [plantilla.md](plantilla.md). Todas
   las secciones son obligatorias.
3. Reglas del plan:
   - **Alcance cerrado.** En «3. Archivos que se tocan» va un archivo por línea,
     entre comillas invertidas. El hook `guardia.js` solo dejará editar esos.
   - **Fuera de alcance.** Lo que viste y no vas a tocar, con el motivo.
   - **Pruebas de aceptación** en Dado / Cuando / Entonces, cada una con el
     nombre de la prueba que la automatiza. Al menos una debe fallar hoy.
   - **Permisos.** Las reglas allow, ask y deny mínimas para ejecutar el plan.
4. No edites ningún archivo salvo `PLAN.md`.
5. Al final, resume en tres líneas: archivos que se tocan, pruebas nuevas y el
   riesgo principal.
