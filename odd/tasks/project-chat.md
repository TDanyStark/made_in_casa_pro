# Chat por proyecto
Rama: `feat/project-chat`. Entrega local por unidades (acceso e historial; correo; interfaz); publicación ask-on-risk. Previsión: 600–900 líneas. Pruebas: `npm test`.

## Specs
- S1. «cada proyecto debe de tener un chat»; «que quede la trazabilidad en el proyecto como en un chat, y sirva como chat interno, por el momento sera solo por proyecto». Mantener las notas existentes.
- S2. «habra una pestaña chat, donde todos los que tengan acceso al proyecto podran escribir, aparece el nombre». Decisión: «Quienes pueden abrir el proyecto (recomendado)»; incluye colaboradores externos asignados, no una mera invitación para cotizar.
- S3. «con @ puedo invocar persoans para que les notifique al email que se le menciono en el chat de x proyecto»; «si alguien coloca @nombre del colaborador o correo».
- S4. «cuando alguien que envio un mensaje alguien le da al mensaje el boton de responder que aparece al hacer hover o clic en el mensaje entonces notifica al dueño del mensaje al cual se esta respondiendo para que sepa que su mensaje alguien le escribio».

## Tasks
- T1 | S1–S4 | Historial, autor, acceso, menciones y referencia de respuesta dentro del proyecto (persistencia y API) | sesión principal, guía ya cargada | en curso | commit: pendiente | Risk: item 2 (acceso al proyecto).
- T2 | S3–S4 | Notificación por email de menciones y respuestas mediante el flujo existente | worker: context backstop | pendiente | commit: pendiente | Risk: item 2 (destinatarios del correo).
- T3 | S1–S4 | Pestaña Chat, selección por nombre/correo, respuesta contextual, documentación y pruebas | worker: context backstop | pendiente | commit: pendiente.

## Log
L1. 1.⁠ ⁠cada proyecto debe de tener un chat, donde se notifique al email menciones, esto
  para actualizaciones que actualmente se colocan en notas, seria bueno que quede la
  trazabilidad en el proyecto como en un chat, y sirva como chat interno, por el
  momento sera solo por proyecto, habra una pestaña chat, donde todos los que tengan
  acceso al proyecto podran escribir, aparece el nombre y con @ puedo invocar persoans
  para que les notifique al email que se le menciono en el chat de x proyecto y
  tambien respuestas de mensajes

L2. Participantes: «Quienes pueden abrir el proyecto (recomendado)». Notificaciones: «hay 2 tipos de notificacion si alguien coloca @nombre del colaborador o correo, y cuando alguien que envio un mensaje alguien le da al mensaje el boton de responder que aparece al hacer hover o clic en el mensaje entonces notifica al dueño del mensaje al cual se esta respondiendo para que sepa que su mensaje alguien le escribio».
