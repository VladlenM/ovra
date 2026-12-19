import { Body, Controller, Delete, Get, Param, Post } from '@nestjs/common';
import { ApiKeysService } from './api-keys.service';

@Controller('api/keys')
export class ApiKeysController {
  constructor(private readonly keys: ApiKeysService) {}

  @Get()
  list() {
    return this.keys.list();
  }

  @Post()
  create(@Body() body: { name?: string }) {
    return this.keys.create(body.name ?? '');
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    this.keys.remove(id);
    return { ok: true };
  }
}
