/** SQLite schema. Statements are idempotent, so they run on every start. */
export const SCHEMA = `
CREATE TABLE IF NOT EXISTS api_keys (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  key TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  last_used_at INTEGER
);

CREATE TABLE IF NOT EXISTS spans (
  span_id TEXT PRIMARY KEY,
  trace_id TEXT NOT NULL,
  parent_id TEXT,
  name TEXT NOT NULL,
  operation TEXT,
  start_ms REAL NOT NULL,
  end_ms REAL NOT NULL,
  status INTEGER NOT NULL DEFAULT 0,
  status_message TEXT,
  attributes TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS spans_trace ON spans(trace_id);

CREATE TABLE IF NOT EXISTS traces (
  trace_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  model TEXT,
  input TEXT,
  output TEXT,
  input_tokens INTEGER,
  output_tokens INTEGER,
  duration_ms REAL,
  status TEXT NOT NULL,
  error TEXT,
  tools TEXT NOT NULL DEFAULT '[]',
  context TEXT NOT NULL DEFAULT '{}',
  span_count INTEGER NOT NULL DEFAULT 0,
  complete INTEGER NOT NULL DEFAULT 0,
  run_id TEXT,
  item_id TEXT,
  started_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS traces_started ON traces(started_at DESC);
CREATE INDEX IF NOT EXISTS traces_run ON traces(run_id);

CREATE TABLE IF NOT EXISTS datasets (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  input_schema TEXT NOT NULL DEFAULT '[]',
  output_schema TEXT NOT NULL DEFAULT '[]',
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS dataset_items (
  id TEXT PRIMARY KEY,
  dataset_id TEXT NOT NULL REFERENCES datasets(id) ON DELETE CASCADE,
  input TEXT NOT NULL,
  expected TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  source_trace_id TEXT,
  position INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS items_dataset ON dataset_items(dataset_id, position);

CREATE TABLE IF NOT EXISTS evaluators (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  config TEXT NOT NULL DEFAULT '{}',
  target TEXT NOT NULL DEFAULT '',
  live INTEGER NOT NULL DEFAULT 1,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS scores (
  trace_id TEXT NOT NULL REFERENCES traces(trace_id) ON DELETE CASCADE,
  evaluator_id TEXT NOT NULL REFERENCES evaluators(id) ON DELETE CASCADE,
  passed INTEGER NOT NULL,
  value REAL NOT NULL,
  reason TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (trace_id, evaluator_id)
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS runs (
  id TEXT PRIMARY KEY,
  dataset_id TEXT NOT NULL REFERENCES datasets(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

-- One row per dataset row of a run started from Ovra: what happened to it.
CREATE TABLE IF NOT EXISTS run_rows (
  run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL,
  status TEXT NOT NULL,            -- pending | running | done | error | skipped
  error TEXT,
  started_at INTEGER,
  finished_at INTEGER,
  PRIMARY KEY (run_id, item_id)
);
`;

/** Columns added after the first release. Each runs once, if the column is missing. */
export const MIGRATIONS: { table: string; column: string; sql: string; after?: string }[] = [
  { table: 'datasets', column: 'input_schema', sql: "ALTER TABLE datasets ADD COLUMN input_schema TEXT NOT NULL DEFAULT '[]'" },
  { table: 'datasets', column: 'output_schema', sql: "ALTER TABLE datasets ADD COLUMN output_schema TEXT NOT NULL DEFAULT '[]'" },
  {
    // Which datasets' runs an evaluator scores. Before this, every evaluator scored every run, so existing ones get all datasets.
    table: 'evaluators', column: 'datasets', sql: "ALTER TABLE evaluators ADD COLUMN datasets TEXT NOT NULL DEFAULT '[]'",
    after: "UPDATE evaluators SET datasets = (SELECT COALESCE(json_group_array(id), '[]') FROM datasets)",
  },
  // done | pending (an AI judge is on it) | waiting (needs a judge key) | error
  { table: 'scores', column: 'status', sql: "ALTER TABLE scores ADD COLUMN status TEXT NOT NULL DEFAULT 'done'" },
  // How a run was started: script (runExperiment in your code), app (Ovra calls your endpoint) or prompt (Ovra calls the model).
  { table: 'runs', column: 'mode', sql: "ALTER TABLE runs ADD COLUMN mode TEXT NOT NULL DEFAULT 'script'" },
  // running | done | stopped
  { table: 'runs', column: 'status', sql: "ALTER TABLE runs ADD COLUMN status TEXT NOT NULL DEFAULT 'done'" },
  { table: 'runs', column: 'config', sql: "ALTER TABLE runs ADD COLUMN config TEXT NOT NULL DEFAULT '{}'" },
  { table: 'runs', column: 'note', sql: 'ALTER TABLE runs ADD COLUMN note TEXT' },
  { table: 'runs', column: 'finished_at', sql: 'ALTER TABLE runs ADD COLUMN finished_at INTEGER' },
  // The last settings used to run this dataset, so "Run experiment" opens ready to go.
  // Tools a row knows about (with recorded or written answers), for prompt runs that play an agent.
  { table: 'dataset_items', column: 'tools', sql: "ALTER TABLE dataset_items ADD COLUMN tools TEXT NOT NULL DEFAULT '[]'" },
  { table: 'datasets', column: 'run_defaults', sql: "ALTER TABLE datasets ADD COLUMN run_defaults TEXT NOT NULL DEFAULT '{}'" },
];
