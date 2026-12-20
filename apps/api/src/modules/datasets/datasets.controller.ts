import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { DatasetsService, ItemInput } from './datasets.service';

@Controller('api')
export class DatasetsController {
  constructor(private readonly datasets: DatasetsService) {}

  @Get('datasets')
  list() {
    return this.datasets.list();
  }

  @Post('datasets')
  create(@Body() body: { name: string; description?: string }) {
    return this.datasets.create(body.name, body.description);
  }

  @Get('datasets/:id')
  get(@Param('id') id: string) {
    return this.datasets.get(id);
  }

  @Get('schema-field-types')
  fieldTypes() {
    return this.datasets.fieldTypes();
  }

  @Post('schema-preview')
  preview(@Body() body: { fields: unknown }) {
    return this.datasets.preview(body.fields);
  }

  @Patch('datasets/:id')
  update(@Param('id') id: string, @Body() body: { name?: string; description?: string; inputSchema?: unknown; outputSchema?: unknown }) {
    this.datasets.update(id, body);
    return { ok: true };
  }

  @Delete('datasets/:id')
  remove(@Param('id') id: string) {
    this.datasets.remove(id);
    return { ok: true };
  }

  /** `{ items: [{ input, expected, notes }] }` or `{ traceId }`. */
  @Post('datasets/:id/items')
  addItems(@Param('id') id: string, @Body() body: { items?: ItemInput[]; traceId?: string }) {
    return this.datasets.addItems(id, body.items, body.traceId);
  }

  @Patch('items/:id')
  updateItem(@Param('id') id: string, @Body() body: Partial<ItemInput>) {
    this.datasets.updateItem(id, body);
    return { ok: true };
  }

  @Delete('items/:id')
  removeItem(@Param('id') id: string) {
    this.datasets.removeItem(id);
    return { ok: true };
  }
}
