# Cuentas de cobro · Historial y revisión
Prototipo interactivo, sin API, permisos reales ni pagos. Conservar el importe de cada envío. Un solo tablero con cambio de persona para recorrer todo el flujo sin salir del sandbox aislado del canvas.

## Specs
S1. «Mira, es súper, pero súper importante que el colaborador externo pueda ver todo el historial de las cuentas de cobro que ha presentado y el estado de cada una. Deben tener estados, ¿no? Por ejemplo, pagada o en revisión, y el financiero debe actualizarlos cuando corresponda.»
S2. «¿Cómo funcionan este tipo de cosas en las plataformas que tienen cuentas de cobro? Si se me escapa algo, dime, porque no sé. Se me ocurre, por ejemplo, que un administrador pueda rechazar el cobro de una tarea y colocar las notas correspondientes. Si se paga, que aparezca entre las pagadas.»
S3. «Las tareas pendientes de cobro siempre deben estar disponibles para seleccionarlas en la tabla y pasarlas a una cuenta de cobro.»
S4. «Cuando el colaborador externo esté haciendo la cuenta de cobro, que pueda seleccionar a quién se la va a enviar. Por defecto, debería aparecer primero el financiero, y el sistema debería notificarle a la persona seleccionada que le llegó una cuenta de cobro. De todos modos, todos los roles de administrador podrían ver esa información.»
S5. «Como el administrador ya tiene muchas secciones, creo que sería bueno empezar a dividirlas en categorías en el sidebar. Piensa en eso.»
S6. «Haz esos ajustes que estamos hablando: el sistema de cuentas de cobro con devoluciones, aprobaciones, estados e historial. El administrador o el financiero debe tener filtros para buscar por un colaborador y ver el historial de lo que se le ha pagado, las cuentas de cobro que ha presentado y en qué estado están.»
S7. «Un sistema completo, con la mejor UX posible: fácil de usar, que no tengas que explicarlo, bien visual y ordenado, que no se vea como un desorden.»
S8. «En el prototipo interactivo de Gentle Shell»; «esto no deberia ser un popup, deberia ser una pagina pues tendra varios detalles, como el estado de la cuenta de cobro etc, si uan cuenta de cobro se devuelve esa queda anulada y se tendria que crear otra, si se anula debe aparecer en algun lado el porque se devolvio». La devolución anula toda la cuenta, conserva el motivo y libera sus tareas para crear otra con número nuevo.

## Tasks
T1 [S1–S8] Tablero autónomo de ambos perfiles y recorrido completo — worker — completado (`047d79f`)
T2 [S1–S8] Integrar en el canvas y probar el recorrido — inline — completado (`2518fc7`)

## Log
L1. Mira, es súper, pero súper importante que el colaborador externo pueda ver todo el historial de las cuentas de cobro que ha presentado y el estado de cada una. Deben tener estados, ¿no? Por ejemplo, pagada o en revisión, y el financiero debe actualizarlos cuando corresponda.

¿Cómo funcionan este tipo de cosas en las plataformas que tienen cuentas de cobro? Si se me escapa algo, dime, porque no sé. Se me ocurre, por ejemplo, que un administrador pueda rechazar el cobro de una tarea y colocar las notas correspondientes. Si se paga, que aparezca entre las pagadas.

Las tareas pendientes de cobro siempre deben estar disponibles para seleccionarlas en la tabla y pasarlas a una cuenta de cobro.

Cuando el colaborador externo esté haciendo la cuenta de cobro, que pueda seleccionar a quién se la va a enviar. Por defecto, debería aparecer primero el financiero, y el sistema debería notificarle a la persona seleccionada que le llegó una cuenta de cobro. De todos modos, todos los roles de administrador podrían ver esa información.

Como el administrador ya tiene muchas secciones, creo que sería bueno empezar a dividirlas en categorías en el sidebar. Piensa en eso.

Haz esos ajustes que estamos hablando: el sistema de cuentas de cobro con devoluciones, aprobaciones, estados e historial. El administrador o el financiero debe tener filtros para buscar por un colaborador y ver el historial de lo que se le ha pagado, las cuentas de cobro que ha presentado y en qué estado están.

Un sistema completo, con la mejor UX posible: fácil de usar, que no tengas que explicarlo, bien visual y ordenado, que no se vea como un desorden.

L2. «En el prototipo interactivo de Gentle Shell»; «Yo creo que debe devolverse todo con las notas, y ya que el colaborador lo edite».

L3. «esto no deberia ser un popup, deberia ser una pagina pues tendra varios detalles, como el estado de la cuenta de cobro etc, si uan cuenta de cobro se devuelve esa queda anulada y se tendria que crear otra, si se anula debe aparecer en algun lado el porque se devolvio» (captura de Mis cuentas de cobro). Sustituye la edición y el reenvío de la misma cuenta indicados en L2.

L4. `design/cuentas-cobro-flujo/01-flujo.html` y su manifiesto: tablero único, autocontenido para compartir la cuenta entre perfiles simulados. Corte `047d79f`: 788 líneas con documentación; un único recorrido indivisible. 6/6 escenarios DOM pasaron, con 1/6 antes del ajuste de anulación.

L5. Comprobación en el canvas a 1440 y 390 px: el primer intento no confirmó la anulación porque el canvas no permite envíos de formulario. Se corrigieron las dos acciones locales sin modificar el sandbox. En ambos tamaños se verificaron motivo obligatorio, página de detalle, filtros, cuenta nueva CC-0019 pagada y CC-0018 anulada e intacta. Impeccable: cero hallazgos tras ajustar la etiqueta de demo y el espacio de las tablas. No se modificó la aplicación.
