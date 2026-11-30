# Sala de Orquesta

Juego de la clase «DeepSeek, el orquestador». Toda la clase entra a **una sola sala** por WebSocket y cada
alumno es un orquestador: toma encargos, levanta agentes, reparte partes entre subagentes y lanza procesos
en primer o segundo plano. Servicio Go de un archivo con la web embebida; la sala vive en memoria.

| | Local | Producción |
|---|---|---|
| Juego | http://127.0.0.1:18797/ | https://jmd-learn.online/sala-orquesta/ |
| Escena LIVE | — | `deepseek-orquestador/live/dso-01/04b-sala-de-orquesta` (marco al juego) |

## Qué enseña cada regla

| Regla del juego | Idea de la clase |
|---|---|
| El encargo solo avanza si levantas un agente | Un orquestador no programa |
| Encargo grande: un agente tarda 15 s; tres subagentes en paralelo, 5 s | Subagentes con contexto limpio |
| Un subagente con el rol equivocado devuelve algo inútil | Roles claros al delegar |
| Proceso en primer plano: no te mueves ni actúas hasta que termina | El costo de esperar |
| `run_in_background: true` devuelve un `job_id` y sigues jugando | Tareas en segundo plano |
| Entregar sin `job_output` se rechaza (−50 si seguía corriendo o falló) | Terminar el turno no es terminar el job |
| Un job puede fallar o colgarse: `job_kill` y relanzar | Consultar, esperar o detener |

Serie de jobs de cada jugador: el primero termina bien, el segundo falla, el tercero se cuelga; después es
al azar (60 % bien, 28 % falla, 12 % colgado). Un job relanzado siempre termina bien.

Puntos: simple 100, grande 250, con pruebas 300, completo 450. La nota dorada duplica la próxima entrega.
Hasta tres encargos a la vez por jugador.

## Identidad

Con sesión del LMS (cookie `lms_session`, mismo origen) el servidor pregunta a `SALA_LMS` + `/api/v1/me`:
el nombre sale de ahí y el rol `instructor`/`admin` ve los botones de ronda. Sin sesión, el alumno escribe
su nombre (filtro de lisuras) y queda como invitado. El instructor no sale en la tabla.

Instructor: «Ronda de 3 min» o «de 5 min» pone a todos en cero y cuenta hacia atrás; al terminar hay
45 s de podio y vuelve la práctica libre. «Reiniciar sala» limpia todo.

## Correr y probar

```bash
SALA_LOCAL=1 go run .     # todos son instructor; sin LMS
go vet ./... && go test ./...
```

## Desplegar

```bash
LLAVE=~/Downloads/curdilmer.pem ./desplegar.sh
```

Contenedor `sala-orquesta` en `127.0.0.1:18797` (64 MB, solo lectura), snippet de nginx
`/etc/nginx/snippets/sala-orquesta.conf` con la ruta del WebSocket. **Redesplegar vacía la sala.**

## Protocolo (WebSocket `api/ws?t=<token>&n=<nombre>`)

Cliente → servidor: `{t:"p",x,y}` posición · `{t:"x",a,e,i,p,r}` acción (`tomar`, `agente`, `solo`, `sub`,
`fg`, `bg`, `consultar`, `matar`, `entregar`) · `{t:"admin",a,min}`.
Servidor → cliente: `y` (quién soy) · `s` (foto de la sala, 5 por segundo) · `m` (mis encargos) · `a` (aviso del guía).
