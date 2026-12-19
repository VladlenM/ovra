import { Injectable, OnModuleInit } from '@nestjs/common';
import { newId } from '../../common/utils/id';
import { DatabaseService } from '../../database/database.service';

@Injectable()
export class ApiKeysService implements OnModuleInit {
  constructor(private readonly db: DatabaseService) {}

  /** A first key exists from the start, so the welcome screen can show a working snippet. */
  onModuleInit() {
    if (!this.db.one('SELECT id FROM api_keys LIMIT 1')) this.create('Default key');
  }

  list() {
    return this.db.all('SELECT id, name, key, created_at AS createdAt, last_used_at AS lastUsedAt FROM api_keys ORDER BY created_at');
  }

  create(name: string) {
    const row = { id: newId('key'), name: name || 'Default key', key: `ov_${crypto.randomUUID().replace(/-/g, '')}`, createdAt: Date.now() };
    this.db.run('INSERT INTO api_keys (id, name, key, created_at) VALUES (?, ?, ?, ?)', row.id, row.name, row.key, row.createdAt);
    return row;
  }

  remove(id: string) {
    this.db.run('DELETE FROM api_keys WHERE id = ?', id);
  }

  firstKey(): string | null {
    return this.db.one('SELECT key FROM api_keys ORDER BY created_at LIMIT 1')?.key ?? null;
  }

  /** True if the key exists; also records when it was last used. */
  verify(key: string | undefined): boolean {
    if (!key) return false;
    const row = this.db.one('SELECT id FROM api_keys WHERE key = ?', key);
    if (row) this.db.run('UPDATE api_keys SET last_used_at = ? WHERE id = ?', Date.now(), row.id);
    return !!row;
  }
}
