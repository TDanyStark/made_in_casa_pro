-- S1–S4, S6, S8, S10: receipts, permanent item and movement history, and exclusive claims.
-- IDs and display names from live records are snapshots, not foreign keys.
CREATE TABLE collection_accounts (
  id SERIAL PRIMARY KEY,
  concept TEXT NOT NULL CHECK (btrim(concept) <> ''),
  owner_id INTEGER NOT NULL,
  owner_name TEXT NOT NULL,
  recipient_id INTEGER NOT NULL,
  recipient_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'review' CHECK (status IN ('review', 'approved', 'paid', 'cancelled')),
  sent_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE collection_account_items (
  account_id INTEGER NOT NULL REFERENCES collection_accounts(id),
  task_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  project TEXT NOT NULL,
  amount NUMERIC(12, 2) NOT NULL CHECK (amount >= 0 AND amount <> 'NaN'::numeric),
  PRIMARY KEY (account_id, task_id)
);

CREATE TABLE collection_account_events (
  id SERIAL PRIMARY KEY,
  account_id INTEGER NOT NULL REFERENCES collection_accounts(id),
  status TEXT NOT NULL CHECK (status IN ('review', 'approved', 'paid', 'cancelled')),
  actor_id INTEGER NOT NULL,
  actor_name TEXT NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL,
  reason TEXT,
  task_id INTEGER,
  CONSTRAINT chk_collection_account_event_reason CHECK (
    (status = 'cancelled' AND reason IS NOT NULL AND btrim(reason) <> '') OR
    (status <> 'cancelled' AND reason IS NULL AND task_id IS NULL)
  ),
  FOREIGN KEY (account_id, task_id) REFERENCES collection_account_items(account_id, task_id)
);

-- Only annulment removes claims. The original item and its history remain intact.
CREATE TABLE collection_account_claims (
  task_id INTEGER PRIMARY KEY,
  account_id INTEGER NOT NULL,
  FOREIGN KEY (account_id, task_id) REFERENCES collection_account_items(account_id, task_id)
);
