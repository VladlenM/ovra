import { BadRequestException, Body, Controller, HttpCode, Post, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { ApiKeyGuard } from '../../common/guards/api-key.guard';
import { IngestService } from './ingest.service';

/** OTLP/HTTP endpoint. Point any `OTLPTraceExporter` at `POST /v1/traces`. */
@Controller('v1')
@UseGuards(ApiKeyGuard)
export class IngestController {
  constructor(private readonly ingest: IngestService) {}

  @Post('traces')
  @HttpCode(200)
  traces(@Req() req: Request, @Body() body: unknown) {
    if (String(req.headers['content-type'] ?? '').includes('protobuf')) {
      throw new BadRequestException('Ovra accepts OTLP over HTTP/JSON. Use @opentelemetry/exporter-trace-otlp-http.');
    }
    return { partialSuccess: {}, traces: this.ingest.ingest(body) };
  }
}
