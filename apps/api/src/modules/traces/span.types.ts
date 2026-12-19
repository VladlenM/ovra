export type FlatSpan = {
  spanId: string;
  traceId: string;
  parentId: string | null;
  name: string;
  operation: string | null;
  startMs: number;
  endMs: number;
  status: number;
  statusMessage: string | null;
  attributes: Record<string, unknown>;
};
