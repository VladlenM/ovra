import { Injectable } from '@nestjs/common';
import { TracesService } from '../traces/traces.service';
import { parseOtlp } from './otlp.parser';

@Injectable()
export class IngestService {
  constructor(private readonly traces: TracesService) {}

  /** Stores an OTLP/JSON batch and refreshes every trace it touched. Returns how many traces changed. */
  ingest(body: unknown): number {
    const traceIds = this.traces.saveSpans(parseOtlp(body));
    for (const id of traceIds) this.traces.refresh(id);
    return traceIds.size;
  }
}
