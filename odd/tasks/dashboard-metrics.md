# Dashboard · Métricas por rol
Página de inicio (`/dashboard`) con cajas de métricas por rol. Cada caja pide su propio endpoint
`GET /api/dashboard/<metrica>` y se pinta cuando ese endpoint responde. Solo datos existentes, sin migraciones.

## Specs
S1. «Necesito en la pagina de inicio muestre metricas que puedan ser de valor a cada uno de los roles de mi app, que me sugieres?»
S2. «con l;os datos actuales debe cargar por api cada caja para que vaya cargando segun responda el servidor»
S3. Alcance elegido por el usuario: «Todo lo propuesto» — «Las ~20 métricas, incluidos rankings y listas (carga por colaborador, peores márgenes, ranking de clientes). Cambio grande, en varios commits.» Lista propuesta:
- Colaborador: Mis tareas activas · Vencen hoy o esta semana · Atrasadas · Completadas este mes · Cotizaciones pendientes por responder · Mis cuentas de cobro (borrador, enviada, pagada)
- Comercial: Mis proyectos activos · Ventas del mes (precio de venta de mis proyectos) · Tareas atrasadas en mis proyectos · Tareas en espera por activar · Mensajes de chat sin leer · Mis proyectos con entrega próxima
- Directivo: Proyectos activos totales · Ventas del mes y margen (venta − costos − horas) · Proyectos en riesgo (con tareas atrasadas) · Carga por colaborador (top 5) · Ranking de clientes o marcas por venta · Proyectos por comercial
- Financiero: Cuentas de cobro pendientes de aprobar o pagar (cantidad y monto) · Costos asociados del mes · Costo interno de horas del mes · Margen por proyecto (peores 5) · Entregas de notificación fallidas
- Admin: Todo lo de Directivo, más: usuarios activos por rol · Notificaciones fallidas o en reintento · Fallos de acceso a Drive · Conexiones de correo caídas
S4. «Ven se ven datos pero se ve aburrido debes agregar una libreria de metricas moderna, para que esa seccion se vea bonito con colores llamativos»

## Tasks
T1 [S2,S3] Registro de métricas, consultas y endpoint `GET /api/dashboard/[metric]` con tests — inline — completado (`ed069f9`)
T2 [S1,S2,S3] Cajas con carga independiente (React Query) y página por rol, con tests — inline — completado (`77d604d`)
T3 [S1] README-RESUME, suite completa, lint y tipos — inline — completado (`77d604d`)
T4 [S4] Gráficas con recharts (ya instalada, vía `app/components/ui/chart.tsx`) y cajas con color — worker + ajustes inline — completado

## Log
L1. Necesito en la pagina de inicio muestre metricas que puedan ser de valor a cada uno de los roles de mi app, que me sugieres? con l;os datos actuales debe cargar por api cada caja para que vaya cargando segun responda el servidor
L2. Usuario eligió «Todo lo propuesto» (value: all).
L3. Decisiones del agente por «con los datos actuales» (sin migraciones):
- Las tareas no tienen fecha de vencimiento: «vence» y «atrasada» usan `projects.ideal_delivery_at` del proyecto de la tarea.
- `sale_price` no tiene fecha de venta: «ventas del mes» usa `projects.created_at` (zona America/Bogota).
- «Proyecto en riesgo»: activo, con tareas sin completar y entrega vencida o en los próximos 3 días.
- Cuentas de cobro: los estados reales son en revisión, aprobada, pagada (no existe borrador).
- No existe estado `retrying`: «en reintento» = `failed` con `retry_count < MAX_RETRY_COUNT`.
- Notificaciones fallidas solo para admin: el API existente de entregas es solo admin; financiero no la recibe.
- Cotizaciones y cuentas de cobro propias: solo colaborador externo.
- Costo interno de horas del mes: tareas completadas en el mes, `progress_minutes/60 × completion_hourly_rate`.
L4. Evidencia: `npx jest` 246 suites / 2278 tests en verde; `next lint` sin errores (2 avisos previos ajenos); `tsc` con 1 error previo ajeno (`__tests__/components/ProjectLifecycleActions.test.tsx`). SQL de las 27 métricas ejecutado contra un Postgres temporal con las 32 migraciones, seed y un fixture de 2 proyectos y 4 tareas: valores esperados. El SQL de tareas de `getProjectFinancials` es idéntico (normalizado) antes y después de extraer `FINANCIAL_TASK_COLUMNS`.
L5. Tamaño: la rama supera ~400 líneas en una sola porción (API `ed069f9` + UI/docs); la forma de entrega se decide al publicar.
L6. Ven se ven datos pero se ve aburrido debes agregar una libreria de metricas moderna, para que esa seccion se vea bonito con colores llamativos
L7. Decisión del agente: la librería es recharts 3 con el componente `chart` de shadcn, que ya están en el proyecto (CLAUDE.md pide no agregar dependencias si ya existe una para lo mismo).
L8. Evidencia T4: `npx jest` 246 suites / 2308 tests; lint 0 errores; `tsc` solo el error previo ajeno. Capturas en Chromium headless (admin claro/oscuro 1440, móvil 390, financiero) contra Postgres temporal: todas las gráficas dibujan, sin errores de consola. Corregidos después de las capturas, sin nueva captura: etiqueta de barra negativa sobre los nombres, nombres del eje partidos en dos líneas y con bajo contraste en oscuro, y monto de 4xl que desbordaba la caja.
L9. Usuario, con capturas de «Fallos de acceso a Drive», «Correos desconectados» y «Notificaciones fallidas»: «quita esto tecnico». Se eliminan esas tres métricas de admin (registro, consultas, visuales, tests y README).
