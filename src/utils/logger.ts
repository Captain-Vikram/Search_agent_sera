import crypto from 'node:crypto';

export interface LogPayload {
  event: string;
  level?: 'debug' | 'info' | 'warn' | 'error';
  traceId?: string;
  context?: Record<string, unknown>;
  error?: { message: string; stack?: string };
  elapsedMs?: number;
}

const TRACE_PREFIX = 'sera';

export function createTraceId(): string {
  const random = crypto.randomBytes(6).toString('hex');
  return `${TRACE_PREFIX}-${Date.now().toString(36)}-${random}`;
}

export function logEvent(payload: LogPayload): void {
  const entry: LogPayload = {
    level: payload.level ?? 'info',
    event: payload.event,
    traceId: payload.traceId,
    context: payload.context,
    elapsedMs: payload.elapsedMs,
  };

  if (payload.error) {
    entry.error = payload.error;
  }

  const serialized = JSON.stringify({
    ts: new Date().toISOString(),
    ...entry,
  });

  if (payload.level === 'error' || payload.error) {
    console.error(serialized);
    return;
  }

  if (payload.level === 'warn') {
    console.warn(serialized);
    return;
  }

  console.log(serialized);
}

export function logError(event: string, error: unknown, traceId?: string, context?: Record<string, unknown>): void {
  const err = error instanceof Error
    ? { message: error.message, stack: error.stack }
    : { message: String(error) };

  logEvent({
    event,
    level: 'error',
    traceId,
    context,
    error: err,
  });
}
