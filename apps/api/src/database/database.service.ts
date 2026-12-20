import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { mkdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { dirname } from 'node:path';
import { config } from '../config';
import { MIGRATIONS, SCHEMA } from './schema';

/** Thin wrapper around Node's built-in SQLite. All SQL in the app goes through here. */
@Injectable()
export class DatabaseService implements OnModuleDestroy {
  private readonly db: DatabaseSync;

  constructor() {
    mkdirSync(dirname(config.dbFile), { recursive: true });
    this.db = new DatabaseSync(config.dbFile);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
    this.db.exec(SCHEMA);
    for (const m of MIGRATIONS) {
      const cols = this.db.prepare(`PRAGMA table_info(${m.table})`).all() as { name: string }[];
      if (cols.some((c) => c.name === m.column)) continue;
      this.db.exec(m.sql);
      if (m.after) this.db.exec(m.after);
    }
    // Statistics only count finished scores: not answers an AI judge is still working on, or that failed.
    this.db.exec("CREATE VIEW IF NOT EXISTS done_scores AS SELECT * FROM scores WHERE status = 'done'");
  }

  all<T = any>(sql: string, ...params: any[]): T[] {
    return this.db.prepare(sql).all(...params) as T[];
  }

  one<T = any>(sql: string, ...params: any[]): T | undefined {
    return this.db.prepare(sql).get(...params) as T | undefined;
  }

  run(sql: string, ...params: any[]) {
    return this.db.prepare(sql).run(...params);
  }

  transaction<T>(fn: () => T): T {
    this.db.exec('BEGIN');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }

  onModuleDestroy() {
    this.db.close();
  }
}
