import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { newId } from '../../common/utils/id';
import { DatabaseService } from '../../database/database.service';

export type ItemInput = { input: string; expected?: string; notes?: string };

@Injectable()
export class DatasetsService {
  constructor(private readonly db: DatabaseService) {}

  list() {
    return this.db.all(
      `SELECT d.id, d.name, d.description, d.created_at AS createdAt,
        (SELECT COUNT(*) FROM dataset_items i WHERE i.dataset_id = d.id) AS items,
        (SELECT COUNT(*) FROM runs r WHERE r.dataset_id = d.id) AS runs
       FROM datasets d ORDER BY d.created_at DESC`,
    );
  }

  count(): number {
    return this.db.one('SELECT COUNT(*) AS n FROM datasets').n;
  }

  create(name: string, description = '') {
    const clean = (name ?? '').trim();
    if (!clean) throw new BadRequestException('Give the dataset a name.');
    if (this.findByNameOrId(clean)) throw new BadRequestException('A dataset with this name already exists.');
    const d = { id: newId('ds'), name: clean, description, createdAt: Date.now() };
    this.db.run('INSERT INTO datasets (id, name, description, created_at) VALUES (?, ?, ?, ?)', d.id, d.name, d.description, d.createdAt);
    return d;
  }

  findByNameOrId(nameOrId: string) {
    return this.db.one('SELECT id, name, description, created_at AS createdAt FROM datasets WHERE name = ? OR id = ?', nameOrId, nameOrId);
  }

  get(id: string) {
    const d = this.db.one('SELECT id, name, description, created_at AS createdAt FROM datasets WHERE id = ?', id);
    if (!d) throw new NotFoundException();
    return { ...d, items: this.items(id).map((i) => ({ id: i.id, input: i.input, expected: i.expected, notes: i.notes, sourceTraceId: i.source_trace_id })) };
  }

  update(id: string, input: { name?: string; description?: string }) {
    if (input.name !== undefined) this.db.run('UPDATE datasets SET name = ? WHERE id = ?', input.name.trim(), id);
    if (input.description !== undefined) this.db.run('UPDATE datasets SET description = ? WHERE id = ?', input.description, id);
  }

  remove(id: string) {
    this.db.run('DELETE FROM datasets WHERE id = ?', id);
  }

  items(datasetId: string) {
    return this.db.all('SELECT id, input, expected, notes, source_trace_id, position FROM dataset_items WHERE dataset_id = ? ORDER BY position', datasetId);
  }

  /** Adds rows; or, with a trace id, turns that trace into a row (its answer becomes the expected answer). */
  addItems(datasetId: string, items: ItemInput[] = [], fromTraceId?: string) {
    if (!this.db.one('SELECT 1 AS x FROM datasets WHERE id = ?', datasetId)) throw new NotFoundException();
    if (fromTraceId) {
      const t = this.db.one('SELECT input, output FROM traces WHERE trace_id = ?', fromTraceId);
      if (!t) throw new NotFoundException('Trace not found.');
      items = [{ input: t.input ?? '', expected: t.output ?? '' }];
    }
    let pos = this.db.one('SELECT COALESCE(MAX(position), 0) AS p FROM dataset_items WHERE dataset_id = ?', datasetId).p;
    const created = this.db.transaction(() =>
      items
        .filter((i) => String(i.input ?? '').trim())
        .map((i) => {
          const row = { id: newId('item'), input: String(i.input), expected: String(i.expected ?? ''), notes: String(i.notes ?? '') };
          this.db.run(
            'INSERT INTO dataset_items (id, dataset_id, input, expected, notes, source_trace_id, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            row.id, datasetId, row.input, row.expected, row.notes, fromTraceId ?? null, ++pos, Date.now(),
          );
          return row;
        }),
    );
    return { added: created.length, items: created };
  }

  updateItem(id: string, input: Partial<ItemInput>) {
    for (const k of ['input', 'expected', 'notes'] as const) {
      if (input[k] !== undefined) this.db.run(`UPDATE dataset_items SET ${k} = ? WHERE id = ?`, input[k], id);
    }
  }

  removeItem(id: string) {
    this.db.run('DELETE FROM dataset_items WHERE id = ?', id);
  }
}
