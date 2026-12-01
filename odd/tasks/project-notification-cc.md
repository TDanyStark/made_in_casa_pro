# Project notification CC
Project-specific copies of owner-addressed project mail. Branch: `feat/project-notification-cc`.
Delivery: ask-on-risk; slices: project settings/API, mail delivery, project forms. Runner: `npm test` (Jest).

## Specs
S1. «Crear un campo de notificaciones para notificar los proyectos cc a alguien de los comerciales, directivos y administrativos»
S2. «un coemrcial puede selecionar que todas las notificaciones que le llegan a ella le lleguen CC a otros usuarios que ella agregue, un directivo tambien puede hacerlo, pues lo que crean proyuectos deben poder seleccionar un usuario para que quede en CC de los correos que salen para el dueño del proyecto»
S3. «debe ir en la creacion del proyecto en el ultimo paso o en la edicion del proyecto, es algo que se hace uno a uno»

## Tasks
- T1 (S1–S3) Project persistence, eligibility, settings API; inline after worker skill-access denial; tested (140 passed); 3375db7.
- T2 (S1–S3) Owner-only CC at delivery including retries; inline, tested (91 passed); 2077597.
- T3 (S1–S3) Create/edit selection, public documentation; inline, in progress; commit pending.

## Log
L1. necesito implementar la siguiente feature
⁠Crear un campo de notificaciones para notificar los proyectos cc a alguien de los comerciales, directivos y administrativos

es decir un coemrcial puede selecionar que todas las notificaciones que le llegan a ella le lleguen CC a otros usuarios que ella agregue, un directivo tambien puede hacerlo, pues lo que crean proyuectos deben poder seleccionar un usuario para que quede en CC de los correos que salen para el dueño del proyecto

L2. debe ir en la creacion del proyecto en el ultimo paso o en la edicion del proyecto, es algo que se hace uno a uno
L3. Baseline 4c93de42. Independent surfaces coordinated via `cc_user_ids` (positive numeric IDs), GET `/api/projects/cc-options` returning `{data: {id:number,name:string}[]}`, and `getProjectOwnerCcEmails(projectId:number, recipientUserId:number, to:string)` from `app/lib/queries/projectNotificationCc.ts` returning `Promise<string[]>`. Resolver checks actual primary recipient against created_by, current eligible users; delivery excludes To by email too. No additional project/Drive permissions. Keep existing edit restrictions. Three work units forecast >400 lines combined; delegate per context backstop and disjoint surfaces. Never migrate a configured shared database or send real email for checks.
