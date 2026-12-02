# Project notification CC
Project-specific copies of owner-addressed project mail. Branch: `feat/project-notification-cc`.
Delivery: ask-on-risk; slices: project settings/API, mail delivery, project forms. Runner: `npm test` (Jest).

## Specs
S1. «Crear un campo de notificaciones para notificar los proyectos cc a alguien de los comerciales, directivos y administrativos»
S2. «un coemrcial puede selecionar que todas las notificaciones que le llegan a ella le lleguen CC a otros usuarios que ella agregue, un directivo tambien puede hacerlo, pues lo que crean proyuectos deben poder seleccionar un usuario para que quede en CC de los correos que salen para el dueño del proyecto»
S3. «debe ir en la creacion del proyecto en el ultimo paso o en la edicion del proyecto, es algo que se hace uno a uno»

S4. «Sí, permitirlo a los administradores»; «directivos tambien tienen acceso a todos». Administrators and directors can edit CC on another owner's editable project; commercial users retain the owner-only rule.

S5. «deberia dejarme en cualquier estado da igual si no llegaran mas correos, dejalo siempre activo». This supersedes the completed-project restriction for CC only, not the role/ownership policy or other metadata restrictions.

## Tasks
- T1 (S1–S3) Project persistence, eligibility, settings API; inline after worker skill-access denial; tested (140 passed); 3375db7. Directory tests: fadeddf; ID consistency regression: e7749b9.
- T2 (S1–S3) Owner-only CC at delivery including retries; inline, tested (91 passed); 2077597.
- T3 (S1–S3) Create/edit selection, public documentation; inline, 0d68e12; 20 form tests passed; navigation correction e5353f5. Independent S1/S2/S3 verification passed.

- T4 (S4) Align project edit UI and PATCH permissions; inline. Isolated branch fix/project-cc-leadership, code commits b6f02ca and 6d14b57. Parent: 56 focused cases, 2217 suite tests, production build passed. Independent review confirmed the completed-project guard by inspection; its one authorized runtime recheck ran zero tests because the safety guard blocked dependency preparation. No retry or production push. Subsequently published and verified in production as e9d41b8 after the user's explicit deployment request.

- T5 (S5) Allow authorized CC-only edits regardless of status, UI/API/query and docs; inline after worker skill-access denial. Three regressions went from failing to passing; 131 focused tests passed. Implemented in b32b9af, corrected in c4005d3. Independent review confirmed the UI, persistence and authorization boundaries and passed the 37-test PATCH recheck for the submitted mixed-field case. Production publication authorized after final checks.

## Log
L1. necesito implementar la siguiente feature
⁠Crear un campo de notificaciones para notificar los proyectos cc a alguien de los comerciales, directivos y administrativos

es decir un coemrcial puede selecionar que todas las notificaciones que le llegan a ella le lleguen CC a otros usuarios que ella agregue, un directivo tambien puede hacerlo, pues lo que crean proyuectos deben poder seleccionar un usuario para que quede en CC de los correos que salen para el dueño del proyecto

L2. debe ir en la creacion del proyecto en el ultimo paso o en la edicion del proyecto, es algo que se hace uno a uno
L3. Baseline 4c93de42. Independent surfaces coordinated via `cc_user_ids` (positive numeric IDs), GET `/api/projects/cc-options` returning `{data: {id:number,name:string}[]}`, and `getProjectOwnerCcEmails(projectId:number, recipientUserId:number, to:string)` from `app/lib/queries/projectNotificationCc.ts` returning `Promise<string[]>`. Resolver checks actual primary recipient against created_by, current eligible users; delivery excludes To by email too. No additional project/Drive permissions. Keep existing edit restrictions. Three work units forecast >400 lines combined; delegate per context backstop and disjoint surfaces. Never migrate a configured shared database or send real email for checks.
L4. Parent completed the work inline after the worker remained unable to read its skill. Observed RED then GREEN on the CC configuration, both providers and UI. ID validation corrected following independent review: same project ID for ownership and update. Final `npm test`: 242 suites, 2208 passed. `npm run lint`: two existing unused-directive warnings in unrelated files. No live migration or emails.
L5. Independent checks confirmed the project-ID fix and found a stricter mailbox validation than the user API and a draft reset on wizard back navigation. Corrected in f43893e and e5353f5; the original non-CC PATCH parser is unchanged. The four focused suites passed (48 tests). Delivery boundary if publishing: storage + delivery up to 2077597; subsequent form integration, directory tests and review corrections through e5353f5. No publication requested.
L6. Final candidate e5353f5: npm test (242 suites, 2208 tests) and npm run build passed. Independent correction probe: 2 failed against old implementation, 48/48 passed on candidate; no remaining blockers. Deployment needs migration 032; not applied here.
L7. «soy admin bro» clarified the owner-only UI was insufficient. User selected «Sí, permitirlo a los administradores» and added «directivos tambien tienen acceso a todos». No change to recipients, delivery, Drive access, or schema. Independent inspection identified a missing completed-project API guard; verified both CC-only and combined changes reject before update.
L8. deberia dejarme en cualquier estado da igual si no llegaran mas correos, dejalo siempre activo
