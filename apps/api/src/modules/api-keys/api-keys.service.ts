import { Injectable, OnModuleInit } from '@nestjs/common';
import { newId } from '../../common/utils/id';
import { config } from '../../config';
import { DatabaseService } from '../../database/database.service';

@Injectable()
export class ApiKeysService implements OnModuleInit {
  constructor(private readonly db: DatabaseService) {}

  /**
   * OVRA_API_KEY on the server registers that exact key (handy with Docker).
   * Otherwise a first key is generated, so the welcome screen can show a working setup.
   */
  onModuleInit() {
    if (config.apiKey) {
      if (!this.db.one('SELECT id FROM api_keys WHERE key = ?', config.apiKey)) this.create('From OVRA_API_KEY', config.apiKey);
    } else if (!this.db.one('SELECT id FROM api_keys LIMIT 1')) {
      this.create('Default key');
    }
  }

  list() {
    return this.db.all('SELECT id, name, key, created_at AS createdAt, last_used_at AS lastUsedAt FROM api_keys ORDER BY created_at');
  }

  create(name: string, key = `ov_${crypto.randomUUID().replace(/-/g, '')}`) {
    const row = { id: newId('key'), name: name || 'Default key', key, createdAt: Date.now() };
    this.db.run('INSERT INTO api_keys (id, name, key, created_at) VALUES (?, ?, ?, ?)', row.id, row.name, row.key, row.createdAt);
    return row;
  }

  remove(id: string) {
    this.db.run('DELETE FROM api_keys WHERE id = ?', id);
  }

  /** The key shown in setup instructions: the one from OVRA_API_KEY, else the oldest. */
  firstKey(): string | null {
    if (config.apiKey) return config.apiKey;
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
