/**
 * Parses OTLP/HTTP JSON (what @opentelemetry/exporter-trace-otlp-http sends)
 * into flat spans.
 */
import type { FlatSpan } from '../traces/span.types';

function value(v: any): unknown {
  if (!v || typeof v !== 'object') return v;
  if ('stringValue' in v) return v.stringValue;
  if ('intValue' in v) return Number(v.intValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('boolValue' in v) return Boolean(v.boolValue);
  if ('arrayValue' in v) return (v.arrayValue?.values ?? []).map(value);
  if ('kvlistValue' in v) return attrs(v.kvlistValue?.values ?? []);
  if ('bytesValue' in v) return v.bytesValue;
  return null;
}

function attrs(list: any[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const a of list ?? []) out[a.key] = value(a.value);
  return out;
}

function hex(idValue: unknown): string {
  if (typeof idValue !== 'string') return '';
  // The JSON exporter sends hex; some senders use base64.
  if (/^[0-9a-f]+$/i.test(idValue)) return idValue.toLowerCase();
  return Buffer.from(idValue, 'base64').toString('hex');
}

const nsToMs = (ns: unknown) => Number(BigInt(String(ns ?? 0)) / 1000n) / 1000;

export function parseOtlp(body: any): FlatSpan[] {
  const spans: FlatSpan[] = [];
  for (const rs of body?.resourceSpans ?? []) {
    for (const ss of rs.scopeSpans ?? []) {
      for (const s of ss.spans ?? []) {
        const a = attrs(s.attributes);
        spans.push({
          spanId: hex(s.spanId),
          traceId: hex(s.traceId),
          parentId: s.parentSpanId ? hex(s.parentSpanId) || null : null,
          name: s.name ?? 'span',
          operation: (a['gen_ai.operation.name'] as string) ?? null,
          startMs: nsToMs(s.startTimeUnixNano),
          endMs: nsToMs(s.endTimeUnixNano),
          status: s.status?.code ?? 0,
          statusMessage: s.status?.message ?? null,
          attributes: a,
        });
      }
    }
  }
  return spans.filter((s) => s.spanId && s.traceId);
}
