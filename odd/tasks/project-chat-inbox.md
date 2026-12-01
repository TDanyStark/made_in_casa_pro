# Project chat inbox
Chosen board: design/chat-inbox/02-project-inbox.html. Other artboards are alternatives.
Scope: implementation, local checks and — after successful verification — migration 030 and production deployment as authorized in L6.
## Specs
S1. “Una fila por proyecto: reduce repeticiones y muestra el mensaje pendiente más reciente y el número de pendientes.” Project chat entry in sidebar with personal unread count; accessible conversations only; unread/all, most recent first, click opens /projects/{id}?tab=chat.
S2. “Implement it in the project's real stack.” Personal read state persists after opening an authorized, visible, loaded chat; own messages do not count. Reading one project must not change another user/project.
S3. “Use the artboard as the visual spec: map its parts to the project's existing components and styles, and do not copy the artboard HTML verbatim.” Responsive table, author, timestamp, unread/all counts, meaningful empty/loading/error. Use design/system.md.
S4. “Report progress with the gentle_design tool” — complete canvas handoff after checks; loopback preview only when app running.
S5. «Sí, desplegar después de verificar»: verify pending migrations, apply 030 and confirm the production deployment.
## Tasks
T1. S1–S2 Backend: migration, permission-filtered inbox, read API and scoped tests. 3b53232 + 68d1f27, corrected in f8e94c6: exact IDs, 38 focused checks and a real two-transaction PostgreSQL test on a freshly migrated schema.
T2. S1–S3 Sidebar, inbox, visible exact-ID acknowledgement, borderless filters and tests. dcdb3f8 + 3b6b2ad. 20 focused tests passed after fixing manual receipt recovery and the full-row link.
T3. S1–S4 Verify integration, docs and canvas handoff. Parent; final integration checks against 3b6b2ad.
T4. S5 Apply the verified migration, publish main without forcing and confirm Vercel Production. Parent; pending.
## Log
L1. Implement the design artboard design/chat-inbox/02-project-inbox.html

Artboard: design/chat-inbox/02-project-inbox.html
Title: Por proyecto
Tradeoff: Una fila por proyecto: reduce repeticiones y muestra el mensaje pendiente más reciente y el número de pendientes.

Implement it in the project's real stack. Use the artboard as the visual spec: map its parts to the project's existing components and styles, and do not copy the artboard HTML verbatim.
Take colors, typography, spacing, radius and shadows from design/system.md, the project's token source.

Report progress with the gentle_design tool: action "handoff", target "chat-inbox/02-project-inbox.html", status "in_progress" when you start; status "implemented" when it is done, with previewUrl set to the running app's loopback URL (localhost, 127.0.0.1 or [::1]) when one is running, so the canvas can compare it with the artboard.
This design is not linked to an ODD feature document: size it under the project's ODD rules as usual.
This handoff itself commits nothing.
L2. Integration contract: GET /api/chat-inbox?view=unread|all returns { conversations: [{ projectId:number, projectTitle:string, authorName:string, body:string, createdAt:string, unreadCount:number }] }; GET ?view=count returns {count:number} only. POST /api/projects/[id]/chat/read accepts {messageIds:number[]}, responds {ok:true} only on authorized success. The server validates all submitted messages belong to this project before recording personal receipts. React Query keys start with ['chat-inbox']; invalidate after acknowledgement. No background mark from listing, prefetch or hidden document.
L3. «Sí, usar la copia aislada»: UI runs against a linked worktree of tracked files only. Backend also uses an isolated worktree; the parent set up a disposable local PostgreSQL database (001–029 and seeds applied). No production actions.
L4. «listo implementa»: keep the chosen project-grouped inbox and use borderless Sin leer / Todos filters. T1 API/migration and tests form one 481-line review unit (separate from UI); the all-view ordering fix is isolated. No production migration.
L5. Real Postgres regression: ID 6 committed after the viewer acknowledged ID 7. Cursor returned unread count 0 rather than 1. Use idempotent per-message receipts for exact loaded IDs instead; no change to sending.

L6. «desplegaste a produccion?» — «Sí, desplegar después de verificar».
