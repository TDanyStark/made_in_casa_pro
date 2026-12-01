/** @jest-environment node */
import { db } from "@/lib/db";
import { UserRole } from "@/lib/definitions";
import {
  createCollectionAccount, getCollectionAccount, listCollectionAccounts, transitionCollectionAccount,
} from "@/lib/queries/collectionAccounts";

jest.mock("@/lib/db", () => ({ db: { execute: jest.fn(), transaction: jest.fn() } }));

const read = jest.mocked(db.execute);
const transaction = jest.mocked(db.transaction);
const tx = { execute: jest.fn(), commit: jest.fn(), rollback: jest.fn() };
const rows = (...values: Record<string, unknown>[]) => ({ rows: values });
const external = { id: 4, role: UserRole.COLABORADOR };
const finance = { id: 5, role: UserRole.FINANCIERO };
const director = { id: 2, role: UserRole.DIRECTIVO };
const owner = { id: external.id, name: "Ana" };
const recipient = { id: finance.id, name: "Finanzas" };
const sentAt = "2026-06-01T12:00:00.000Z";
const summary = {
  id: 32, concept: "Diseños", owner_id: owner.id, owner_name: owner.name,
  recipient_id: recipient.id, recipient_name: recipient.name, status: "review",
  sent_at: sentAt, total: "480.25", task_count: "2",
};
const receipt = {
  id: 32, concept: "Diseños", owner, recipient, status: "review",
  sentAt, total: 480.25, taskCount: 2,
};
const draft = { concept: "  Diseños  ", taskIds: [17, 19], recipientId: recipient.id };
const items = [
  { id: 17, title: "Portada", project: "Junio", amount: "0.00" },
  { id: 19, title: "Cartel", project: "Junio", amount: "480.25" },
];
const selectionError = { status: 409, message: "Selecciona tareas disponibles antes de enviar." };
const actionError = { status: 409, message: "Esta acción no está disponible para la cuenta." };

beforeEach(() => {
  jest.resetAllMocks();
  transaction.mockResolvedValue(tx);
});

it("S1: scopes external history and detail to the actor, including non-review statuses", async () => {
  read.mockResolvedValueOnce(rows({
    total: "2", paid_count: "1", paid_total: "480.25",
    data: [{ ...summary, status: "paid" }, { ...summary, id: 31, status: "cancelled" }],
  })).mockResolvedValueOnce(rows()).mockResolvedValueOnce(rows()).mockResolvedValueOnce(rows());
  expect(await listCollectionAccounts(external, { ownerId: 99, page: 1 })).toEqual({
    data: [{ ...receipt, status: "paid" }, { ...receipt, id: 31, status: "cancelled" }],
    total: 2, pageCount: 1, currentPage: 1, paidCount: 1, paidTotal: 480.25,
    collaborators: [], availableTasks: [], recipients: [], notices: [],
  });
  expect(read).toHaveBeenNthCalledWith(1, {
    sql: expect.stringContaining("owner_id = $1"), args: [external.id, null, 10, 0],
  });
  expect(await getCollectionAccount(external, 33)).toBeNull();
  expect(read).toHaveBeenNthCalledWith(4, {
    sql: expect.stringContaining("a.owner_id = $2"), args: [33, external.id],
  });
});

it("S2: only reviewers can approve from review or pay from approved, recording each movement", async () => {
  await expect(transitionCollectionAccount(director, 32, { action: "approve" })).rejects.toMatchObject({ status: 403 });
  expect(transaction).not.toHaveBeenCalled();

  tx.execute.mockResolvedValueOnce(rows(recipient)).mockResolvedValueOnce(rows({ status: "review" }));
  await expect(transitionCollectionAccount(finance, 32, { action: "pay" })).rejects.toMatchObject(actionError);
  expect(tx.execute).toHaveBeenCalledTimes(2);
  expect(tx.rollback).toHaveBeenCalledTimes(1);
  expect(tx.commit).not.toHaveBeenCalled();

  for (const [action, before, after] of [["approve", "review", "approved"], ["pay", "approved", "paid"]] as const) {
    tx.execute.mockClear().mockResolvedValueOnce(rows(recipient)).mockResolvedValueOnce(rows({ status: before }))
      .mockResolvedValueOnce(rows()).mockResolvedValueOnce(rows());
    await expect(transitionCollectionAccount(finance, 32, { action })).resolves.toEqual({ id: 32 });
    expect(tx.execute).toHaveBeenNthCalledWith(2, { sql: expect.stringContaining("FOR UPDATE"), args: [32] });
    expect(tx.execute).toHaveBeenNthCalledWith(3, { sql: expect.stringContaining("UPDATE collection_accounts"), args: [32, after] });
    expect(tx.execute).toHaveBeenNthCalledWith(4, {
      sql: expect.stringContaining("INSERT INTO collection_account_events"), args: [32, after, finance.id, recipient.name, null, null],
    });
  }
  expect(tx.commit).toHaveBeenCalledTimes(2);
  expect(tx.rollback).toHaveBeenCalledTimes(1);
});

it("S3: lists only unclaimed eligible tasks and rolls back an overlapping claim without recording a receipt", async () => {
  read.mockResolvedValueOnce(rows({ total: "0", paid_count: "0", paid_total: "0", data: [] }))
    .mockResolvedValueOnce(rows(...items)).mockResolvedValueOnce(rows(recipient));
  const inbox = await listCollectionAccounts(external, { page: 1 });
  expect(inbox.availableTasks).toEqual(items.map((item) => ({ ...item, amount: Number(item.amount) })));
  const query = read.mock.calls[1][0];
  expect(query).toMatchObject({ args: [external.id, null] });
  const sql = typeof query === "string" ? query : query.sql;
  for (const rule of [
    "pt.assigned_user_id = $1", "pt.status = 'completed'", "pt.completion_hourly_rate IS NULL",
    "LEFT JOIN task_quotes", "q.task_id = pt.id", "q.user_id = pt.assigned_user_id", "q.status = 'accepted'",
    "u.rol_id", "u.is_active = 1", "COALESCE(u.is_internal, 0) = 0", "FROM collection_account_claims",
  ]) expect(sql).toContain(rule);

  // A concurrent winner can leave fewer RETURNING rows than requested.
  tx.execute.mockResolvedValueOnce(rows(owner)).mockResolvedValueOnce(rows(recipient))
    .mockResolvedValueOnce(rows({ id: 17 }, { id: 19 })).mockResolvedValueOnce(rows(...items))
    .mockResolvedValueOnce(rows({ id: 32 })).mockResolvedValueOnce(rows()).mockResolvedValueOnce(rows({ task_id: 17 }));
  await expect(createCollectionAccount(external, draft)).rejects.toMatchObject(selectionError);
  expect(tx.execute).toHaveBeenNthCalledWith(3, {
    sql: expect.stringMatching(/status = 'completed'[\s\S]*ORDER BY id\s+FOR UPDATE/), args: [external.id, draft.taskIds],
  });
  expect(tx.execute).toHaveBeenNthCalledWith(4, { sql, args: [external.id, draft.taskIds] });
  expect(tx.execute).toHaveBeenNthCalledWith(7, {
    sql: expect.stringContaining("ON CONFLICT (task_id) DO NOTHING"), args: [32, draft.taskIds],
  });
  expect(tx.execute).toHaveBeenCalledTimes(7);
  expect(tx.commit).not.toHaveBeenCalled();
  expect(tx.rollback).toHaveBeenCalledTimes(1);
});

it("S4: offers active internal leaders with finance first, validates selection and scopes notices to the chosen ID", async () => {
  const admin = { id: 1, name: "Administración" };
  const empty = rows({ total: "0", paid_count: "0", paid_total: "0", data: [] });
  read.mockResolvedValueOnce(empty).mockResolvedValueOnce(rows()).mockResolvedValueOnce(rows(recipient, admin));
  expect(await listCollectionAccounts(external, { page: 1 })).toMatchObject({ recipients: [recipient, admin], notices: [] });
  const recipientsQuery = read.mock.calls[2][0];
  expect(recipientsQuery).toMatchObject({ args: [[1, 2, 5], finance.role, null] });
  expect(recipientsQuery).toMatchObject({ sql: expect.stringMatching(/is_active = 1 AND rol_id = ANY[\s\S]*ORDER BY CASE WHEN rol_id = \$2 THEN 0 ELSE 1 END/) });

  tx.execute.mockResolvedValueOnce(rows(owner)).mockResolvedValueOnce(rows());
  await expect(createCollectionAccount(external, { ...draft, recipientId: 99 })).rejects.toMatchObject({
    status: 400, message: "Selecciona a quién enviarle la cuenta.",
  });
  expect(tx.execute).toHaveBeenCalledTimes(2);
  expect(tx.execute).toHaveBeenNthCalledWith(2, {
    sql: expect.stringContaining("FOR SHARE"), args: [[1, 2, 5], finance.role, 99],
  });
  expect(tx.commit).not.toHaveBeenCalled();
  expect(tx.rollback).toHaveBeenCalledTimes(1);

  for (const [actor, notices] of [[finance, rows({ account_id: 32, sender: "Ana", sent_at: sentAt })], [director, rows()]] as const) {
    read.mockClear().mockResolvedValueOnce(empty).mockResolvedValueOnce(rows(owner)).mockResolvedValueOnce(notices);
    expect((await listCollectionAccounts(actor, { ownerId: 99, status: "paid", page: 2 })).notices)
      .toEqual(actor === finance ? [{ accountId: 32, sender: "Ana", sentAt }] : []);
    expect(read).toHaveBeenNthCalledWith(3, { sql: expect.stringContaining("WHERE recipient_id = $1"), args: [actor.id] });
  }
});

it("S6: paginates filtered history without applying the status or page to paid aggregates", async () => {
  read.mockResolvedValueOnce(rows({ total: "11", paid_count: "4", paid_total: "1921.00", data: [{ ...summary, status: "cancelled" }] }))
    .mockResolvedValueOnce(rows(owner)).mockResolvedValueOnce(rows());
  expect(await listCollectionAccounts(finance, { ownerId: owner.id, status: "cancelled", page: 2 })).toEqual({
    data: [{ ...receipt, status: "cancelled" }], total: 11, pageCount: 2, currentPage: 2,
    paidCount: 4, paidTotal: 1921, collaborators: [owner], availableTasks: [], recipients: [], notices: [],
  });
  expect(read).toHaveBeenNthCalledWith(1, {
    args: [owner.id, "cancelled", 10, 10],
    sql: expect.stringMatching(/FROM scoped WHERE \(\$2::text IS NULL OR status = \$2\)[\s\S]*ORDER BY sent_at DESC, id DESC LIMIT \$3 OFFSET \$4[\s\S]*FROM scoped WHERE status = 'paid'[\s\S]*WHERE a.status = 'paid'/),
  });
});

it("S8: annuls once with a required reason and a snapshot task, releasing only that account's claims", async () => {
  await expect(transitionCollectionAccount(finance, 32, { action: "cancel", reason: "  " })).rejects.toMatchObject({
    status: 400, message: "Escribe el motivo de la anulación.",
  });
  expect(transaction).not.toHaveBeenCalled();

  tx.execute.mockResolvedValueOnce(rows(recipient)).mockResolvedValueOnce(rows({ status: "review" })).mockResolvedValueOnce(rows());
  await expect(transitionCollectionAccount(finance, 32, { action: "cancel", reason: "Corregir", taskId: 99 })).rejects.toMatchObject({
    status: 400, message: "Selecciona una tarea de esta cuenta.",
  });
  expect(tx.execute).toHaveBeenCalledTimes(3);
  expect(tx.commit).not.toHaveBeenCalled();
  expect(tx.rollback).toHaveBeenCalledTimes(1);

  tx.execute.mockClear().mockResolvedValueOnce(rows(recipient)).mockResolvedValueOnce(rows({ status: "review" }))
    .mockResolvedValueOnce(rows({ task_id: 17 })).mockResolvedValueOnce(rows())
    .mockResolvedValueOnce(rows()).mockResolvedValueOnce(rows());
  await expect(transitionCollectionAccount(finance, 32, { action: "cancel", reason: "  Corregir  ", taskId: 17 }))
    .resolves.toEqual({ id: 32 });
  expect(tx.execute).toHaveBeenNthCalledWith(3, { sql: expect.stringContaining("FROM collection_account_items"), args: [32, 17] });
  expect(tx.execute).toHaveBeenNthCalledWith(4, { sql: expect.stringContaining("UPDATE collection_accounts"), args: [32, "cancelled"] });
  expect(tx.execute).toHaveBeenNthCalledWith(5, {
    sql: expect.stringContaining("INSERT INTO collection_account_events"), args: [32, "cancelled", finance.id, recipient.name, "Corregir", 17],
  });
  expect(tx.execute).toHaveBeenNthCalledWith(6, {
    sql: expect.stringContaining("DELETE FROM collection_account_claims WHERE account_id = $1"), args: [32],
  });
  expect(tx.commit).toHaveBeenCalledTimes(1);

  tx.execute.mockClear().mockResolvedValueOnce(rows(recipient)).mockResolvedValueOnce(rows({ status: "cancelled" }));
  await expect(transitionCollectionAccount(finance, 32, { action: "approve" })).rejects.toMatchObject(actionError);
  expect(tx.execute).toHaveBeenCalledTimes(2);
  expect(tx.commit).toHaveBeenCalledTimes(1);
  expect(tx.rollback).toHaveBeenCalledTimes(2);
});

it("S10: freezes current labels and exact effective amounts, rejecting a missing amount rather than turning it into zero", async () => {
  tx.execute.mockResolvedValueOnce(rows(owner)).mockResolvedValueOnce(rows(recipient))
    .mockResolvedValueOnce(rows({ id: 17 }, { id: 19 })).mockResolvedValueOnce(rows(items[0]));
  await expect(createCollectionAccount(external, draft)).rejects.toMatchObject(selectionError);
  expect(tx.execute).toHaveBeenCalledTimes(4);
  expect(tx.rollback).toHaveBeenCalledTimes(1);
  expect(tx.commit).not.toHaveBeenCalled();

  tx.execute.mockClear().mockResolvedValueOnce(rows(owner)).mockResolvedValueOnce(rows(recipient))
    .mockResolvedValueOnce(rows({ id: 17 }, { id: 19 })).mockResolvedValueOnce(rows(...items))
    .mockResolvedValueOnce(rows({ id: 33 })).mockResolvedValueOnce(rows())
    .mockResolvedValueOnce(rows({ task_id: 17 }, { task_id: 19 })).mockResolvedValueOnce(rows());
  expect(await createCollectionAccount(external, draft)).toEqual({ id: 33 });
  expect(tx.execute).toHaveBeenNthCalledWith(4, {
    sql: expect.stringMatching(/COALESCE\(pt.completion_cost, q.price\)[\s\S]*COALESCE\(pt.completion_cost, q.price\) >= 0/),
    args: [external.id, draft.taskIds],
  });
  expect(tx.execute).toHaveBeenNthCalledWith(5, {
    sql: expect.stringContaining("INSERT INTO collection_accounts"), args: ["Diseños", owner.id, owner.name, recipient.id, recipient.name],
  });
  expect(tx.execute).toHaveBeenNthCalledWith(6, {
    sql: expect.stringContaining("INSERT INTO collection_account_items"), args: [33, JSON.stringify(items)],
  });
  expect(tx.execute).toHaveBeenNthCalledWith(8, {
    sql: expect.stringContaining("INSERT INTO collection_account_events"), args: [33, "review", owner.id, owner.name, null, null],
  });
  expect(tx.commit).toHaveBeenCalledTimes(1);

  read.mockResolvedValueOnce(rows({
    ...summary, id: 33, tasks: items,
    events: [{ status: "review", actor_id: owner.id, actor_name: owner.name, occurred_at: sentAt, reason: null, task_id: null }],
  }));
  expect(await getCollectionAccount(external, 33)).toEqual({
    ...receipt, id: 33, tasks: items.map((item) => ({ ...item, amount: Number(item.amount) })),
    events: [{ status: "review", actor: owner, at: sentAt, reason: null, taskId: null }],
  });
  expect(read).toHaveBeenCalledTimes(1);
  expect(read.mock.calls[0][0]).toMatchObject({ sql: expect.not.stringMatching(/(?:FROM|JOIN) (?:users|projects|project_tasks|task_quotes)\b/) });
});
