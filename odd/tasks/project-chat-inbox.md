# Project chat inbox
Chosen board: design/chat-inbox/02-project-inbox.html. Other artboards are alternatives.
Scope: implementation and local checks only; no deployment or DB operations against production.
## Specs
S1. “Una fila por proyecto: reduce repeticiones y muestra el mensaje pendiente más reciente y el número de pendientes.” Project chat entry in sidebar with personal unread count; accessible conversations only; unread/all, most recent first, click opens /projects/{id}?tab=chat.
S2. “Implement it in the project's real stack.” Personal read state persists after opening an authorized, visible, loaded chat; own messages do not count. Reading one project must not change another user/project.
S3. “Use the artboard as the visual spec: map its parts to the project's existing components and styles, and do not copy the artboard HTML verbatim.” Responsive table, author, timestamp, unread/all counts, meaningful empty/loading/error. Use design/system.md.
S4. “Report progress with the gentle_design tool” — complete canvas handoff after checks; loopback preview only when app running.
## Tasks
T1. S1–S2 Backend: migration, permission-filtered inbox, read API and scoped tests. Worker; commit pending.
T2. S1–S3 Sidebar, inbox page, visible chat read acknowledgement and tests. Worker; commit pending.
T3. S1–S4 Verify integration, docs and canvas handoff. Parent; commit pending.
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
L2. Integration contract: GET /api/chat-inbox?view=unread|all returns { conversations: [{ projectId:number, projectTitle:string, authorName:string, body:string, createdAt:string, unreadCount:number }] }; GET ?view=count returns {count:number} only. POST /api/projects/[id]/chat/read accepts {throughMessageId:number}, responds {ok:true} only on authorized success. The server uses authenticated viewer and validates the message belongs to this project before advancing. React Query keys start with ['chat-inbox']; invalidate after acknowledgement. No background mark from listing, prefetch or hidden document.
