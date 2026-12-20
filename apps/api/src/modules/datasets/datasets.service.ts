import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { newId } from '../../common/utils/id';
import { DatabaseService } from '../../database/database.service';
import { assertValidFields, normalize, toZodCode, validateValue } from './schema/dataset-schema';
import { assertValidTools, toolsFromTrace } from './tools/item-tools';
import { FIELD_TYPES, SchemaField } from './schema/field-types';

export type ItemInput = { input: unknown; expected?: unknown; notes?: string; tools?: unknown };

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
    const { input, output } = this.schemas(id);
    const items = this.items(id).map((i) => {
      const errors = [
        ...validateValue(input, i.input).map((e) => `Input ${e}`),
        ...(i.expected ? validateValue(output, i.expected).map((e) => `Expected ${e}`) : []),
      ];
      return { id: i.id, input: i.input, expected: i.expected, notes: i.notes, sourceTraceId: i.source_trace_id, tools: JSON.parse(i.tools ?? '[]'), errors };
    });
    return {
      ...d,
      inputSchema: input,
      outputSchema: output,
      code: { input: toZodCode(input), output: toZodCode(output) },
      invalidItems: items.filter((i) => i.errors.length).length,
      items,
    };
  }

  update(id: string, input: { name?: string; description?: string; inputSchema?: unknown; outputSchema?: unknown }) {
    if (input.name !== undefined) this.db.run('UPDATE datasets SET name = ? WHERE id = ?', input.name.trim(), id);
    if (input.description !== undefined) this.db.run('UPDATE datasets SET description = ? WHERE id = ?', input.description, id);
    if (input.inputSchema !== undefined) {
      this.db.run('UPDATE datasets SET input_schema = ? WHERE id = ?', JSON.stringify(assertValidFields(input.inputSchema, 'Input schema')), id);
    }
    if (input.outputSchema !== undefined) {
      this.db.run('UPDATE datasets SET output_schema = ? WHERE id = ?', JSON.stringify(assertValidFields(input.outputSchema, 'Output schema')), id);
    }
  }

  /** The field types the schema editor offers, with their zod code. */
  fieldTypes() {
    return FIELD_TYPES.map((t) => ({ type: t.type, label: t.label, hint: t.hint, input: t.input, zod: t.code({ type: t.type, options: ['a', 'b'] }) }));
  }

  /** Preview the zod code for a field list without saving it. */
  preview(fields: unknown) {
    return { code: toZodCode(assertValidFields(fields, 'Schema')) };
  }

  schemas(datasetId: string): { input: SchemaField[]; output: SchemaField[] } {
    const r = this.db.one('SELECT input_schema, output_schema FROM datasets WHERE id = ?', datasetId);
    return { input: normalize(JSON.parse(r?.input_schema ?? '[]')), output: normalize(JSON.parse(r?.output_schema ?? '[]')) };
  }

  remove(id: string) {
    this.db.run('DELETE FROM datasets WHERE id = ?', id);
    // Evaluators that scored this dataset's runs forget it.
    this.db.run("UPDATE evaluators SET datasets = (SELECT COALESCE(json_group_array(value), '[]') FROM json_each(evaluators.datasets) WHERE value != ?) WHERE datasets LIKE ?", id, `%${id}%`);
  }

  runDefaults(datasetId: string) {
    const r = this.db.one('SELECT run_defaults FROM datasets WHERE id = ?', datasetId);
    if (!r) throw new NotFoundException();
    return JSON.parse(r.run_defaults ?? '{}');
  }

  items(datasetId: string) {
    return this.db.all('SELECT id, input, expected, notes, source_trace_id, position, tools FROM dataset_items WHERE dataset_id = ? ORDER BY position', datasetId);
  }

  /** Adds rows; or, with a trace id, turns that trace into a row (its answer becomes the expected answer). */
  addItems(datasetId: string, items: ItemInput[] = [], fromTraceId?: string) {
    if (!this.db.one('SELECT 1 AS x FROM datasets WHERE id = ?', datasetId)) throw new NotFoundException();
    if (fromTraceId) {
      const t = this.db.one('SELECT input, output FROM traces WHERE trace_id = ?', fromTraceId);
      if (!t) throw new NotFoundException('Trace not found.');
      // The row keeps the agent's tools and its real tool answers, so a prompt run can replay them.
      const spans = this.db.all('SELECT span_id, parent_id, operation, start_ms, attributes FROM spans WHERE trace_id = ?', fromTraceId);
      items = [{ input: t.input ?? '', expected: t.output ?? '', tools: toolsFromTrace(spans) }];
    }
    let pos = this.db.one('SELECT COALESCE(MAX(position), 0) AS p FROM dataset_items WHERE dataset_id = ?', datasetId).p;
    const created = this.db.transaction(() =>
      items
        .filter((i) => (typeof i.input === 'string' ? i.input.trim() : i.input != null))
        .map((i) => {
          const text = (v: unknown) => (v == null ? '' : typeof v === 'string' ? v : JSON.stringify(v));
          const row = { id: newId('item'), input: text(i.input), expected: text(i.expected), notes: text(i.notes) };
          const tools = i.tools ? JSON.stringify(assertValidTools(i.tools)) : '[]';
          this.db.run(
            'INSERT INTO dataset_items (id, dataset_id, input, expected, notes, source_trace_id, position, created_at, tools) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
            row.id, datasetId, row.input, row.expected, row.notes, fromTraceId ?? null, ++pos, Date.now(), tools,
          );
          return row;
        }),
    );
    return { added: created.length, items: created };
  }

  updateItem(id: string, input: Partial<ItemInput>) {
    for (const k of ['input', 'expected', 'notes'] as const) {
      if (input[k] !== undefined) this.db.run(`UPDATE dataset_items SET ${k} = ? WHERE id = ?`, typeof input[k] === 'string' ? input[k] : JSON.stringify(input[k]), id);
    }
    if (input.tools !== undefined) this.db.run('UPDATE dataset_items SET tools = ? WHERE id = ?', JSON.stringify(assertValidTools(input.tools)), id);
  }

  removeItem(id: string) {
    this.db.run('DELETE FROM dataset_items WHERE id = ?', id);
  }
}
