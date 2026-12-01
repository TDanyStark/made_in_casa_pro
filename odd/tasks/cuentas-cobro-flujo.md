# Cuentas de cobro · Historial y revisión
Prototipo aprobado; implementación en Next.js y PostgreSQL. Los perfiles proceden de la sesión, no de un simulador. Registrar un pago no mueve dinero.

## Specs
S1. «Mira, es súper, pero súper importante que el colaborador externo pueda ver todo el historial de las cuentas de cobro que ha presentado y el estado de cada una. Deben tener estados, ¿no? Por ejemplo, pagada o en revisión, y el financiero debe actualizarlos cuando corresponda.»
S2. «¿Cómo funcionan este tipo de cosas en las plataformas que tienen cuentas de cobro? Si se me escapa algo, dime, porque no sé. Se me ocurre, por ejemplo, que un administrador pueda rechazar el cobro de una tarea y colocar las notas correspondientes. Si se paga, que aparezca entre las pagadas.»
S3. «Las tareas pendientes de cobro siempre deben estar disponibles para seleccionarlas en la tabla y pasarlas a una cuenta de cobro.»
S4. «Cuando el colaborador externo esté haciendo la cuenta de cobro, que pueda seleccionar a quién se la va a enviar. Por defecto, debería aparecer primero el financiero, y el sistema debería notificarle a la persona seleccionada que le llegó una cuenta de cobro. De todos modos, todos los roles de administrador podrían ver esa información.»
S5. «Como el administrador ya tiene muchas secciones, creo que sería bueno empezar a dividirlas en categorías en el sidebar. Piensa en eso.»
S6. «Haz esos ajustes que estamos hablando: el sistema de cuentas de cobro con devoluciones, aprobaciones, estados e historial. El administrador o el financiero debe tener filtros para buscar por un colaborador y ver el historial de lo que se le ha pagado, las cuentas de cobro que ha presentado y en qué estado están.»
S7. «Un sistema completo, con la mejor UX posible: fácil de usar, que no tengas que explicarlo, bien visual y ordenado, que no se vea como un desorden.»
S8. «En el prototipo interactivo de Gentle Shell»; «esto no deberia ser un popup, deberia ser una pagina pues tendra varios detalles, como el estado de la cuenta de cobro etc, si uan cuenta de cobro se devuelve esa queda anulada y se tendria que crear otra, si se anula debe aparecer en algun lado el porque se devolvio». La devolución anula toda la cuenta, conserva el motivo y libera sus tareas para crear otra con número nuevo.

S9. «si me gusta, pero los selects que sea como estan en otros lados de la app la de los filtros, me guista, implementalo ya». Implementar el tablero elegido, usando los selects de filtros propios de la app.
S10. «Conservar el valor enviado (recomendado)». Tareas e importes se guardan al presentar la cuenta.

## Tasks
T1 [S1–S8] Tablero autónomo de ambos perfiles y recorrido completo — worker — completado (`047d79f`)
T2 [S1–S8] Integrar en el canvas y probar el recorrido — inline — completado (`2518fc7`)

T3 [S1–S4,S6,S8,S10] Persistencia y consultas transaccionales de cuentas, tareas y movimientos — worker — completado (`65a8dc7`)
T4 [S1–S4,S6,S8,S10] API autorizada y aviso al destinatario — worker — completado (`737bb35`)
T5 [S1–S4,S6–S10] Páginas, tablas, selects y detalle por rol — worker — completado (`322a611`)
T6 [S5,S9] Navegación, documentación, integración y verificación — parent — completado (`68bee57`, `f340ca7`, `3440ede`)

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

L6. «si me gusta, pero los selects que sea como estan en otros lados de la app la de los filtros, me guista, implementalo ya». Handoff de diseño: elegido `design/cuentas-cobro-flujo/01-flujo.html` (único tablero de esta iteración). Sustituye la limitación anterior de solo prototipo. No se autoriza despliegue, migración sobre una base no identificada ni envío de mensajes de prueba a usuarios reales.

L7. Contrato compartido en `app/lib/collection-accounts.ts`; select de usuario `SearchableSelect`, estado `Select` como Proyectos. T3–T5 avanzan en superficies separadas. La prueba de concurrencia se ejecutará en PostgreSQL temporal sin escucha TCP, con las migraciones y semillas del proyecto; no en la BD configurada. Navegación y guard de página: RED 2 suites; GREEN 41 pruebas con regresiones.

L8. DB/API: migración 031 aplicada solo en PostgreSQL desechable. RED: 0/3 tareas completadas con valor declarado pero sin cotización (JOIN obligatorio); GREEN tras LEFT JOIN. Envío simultáneo: una creación y un 409; el destinatario recibió su aviso; anulación y nueva cuenta preservaron $420.000 originales y registro único de $421.000 pagados. 67 pruebas de persistencia, API y acceso a páginas en verde. Cortes: núcleo transaccional `65a8dc7`; API autenticada `737bb35`.

L9. Revisión independiente de código: filtros externos explícitos rechazados; clasificación NULL/0 alineada con la entrega de tareas; lock solo de tareas completadas para evitar inversión de locks; caché y borradores separados por usuario y rol. Focalizadas: 10 pruebas de interfaz en verde. Commits de revisión `fe89026`, `0fc2dbd`; páginas y pruebas `322a611`; navegación y documentación `68bee57`. El verificador revisó por inspección, no ejecutó Jest en una copia aislada sin dependencias. La suite, compilación y navegador se verifican en la sesión principal.

L10. Aceptación: Chrome con login real y datos desechables verificó la página de historial y el detalle anulado como colaborador (390 px) y financiero (1440 px). Se usaron los selectores de Proyectos también al señalar una tarea; regresión de teclado incluida. 233 suites, 2076 pruebas aprobadas; build final correcto; lint sin errores, con dos advertencias previas ajenas. Canvas: implementado. Base de prueba detenida y retirada; sin despliegue, migración en destino, correos ni pagos reales. Riesgos 1/2/3/4: migración, autorización, navegación compartida y simultaneidad. Revisión independiente por inspección; pruebas ejecutadas en la sesión principal.
