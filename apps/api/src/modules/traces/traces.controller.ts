import { Controller, Delete, Get, Param, Query } from '@nestjs/common';
import { TraceQuery, TracesService } from './traces.service';

@Controller('api')
export class TracesController {
  constructor(private readonly traces: TracesService) {}

  @Get('traces')
  list(@Query() query: TraceQuery) {
    return this.traces.list(query);
  }

  @Get('trace-names')
  names() {
    return this.traces.names();
  }

  @Get('traces/:id')
  detail(@Param('id') id: string) {
    return this.traces.detail(id);
  }

  @Delete('traces/:id')
  remove(@Param('id') id: string) {
    this.traces.remove([id]);
    return { ok: true };
  }
}
