import { logError, logEvent, createTraceId } from '../utils/logger.js';

export interface GeminiErrorInfo {
  code: 'RATE_LIMIT' | 'CONTENT_FILTERED' | 'NETWORK_ERROR' | 'INVALID_RESPONSE' | 'UNKNOWN_ERROR';
  message: string;
  retryable: boolean;
  rawMessage?: string;
}

export interface SafeGeminiOptions<T> {
  maxRetries?: number;
  context?: string;
  validateResponse?: boolean;
  fallbackValue?: T | (() => T);
  minimumSuccessParts?: number;
  retryBackoffMs?: number;
}

export interface SafeGeminiResult<T> {
  ok: boolean;
  data?: T;
  error?: GeminiErrorInfo;
  attempts: number;
  fallbackUsed: boolean;
  traceId: string;
}

export async function safeGeminiCall<T>(
  call: () => Promise<T>,
  options: SafeGeminiOptions<T> = {},
): Promise<SafeGeminiResult<T>> {
  const {
    maxRetries = 2,
    context = 'GeminiCall',
    validateResponse = true,
    fallbackValue,
    minimumSuccessParts = 1,
    retryBackoffMs = 400,
  } = options;

  const traceId = createTraceId();

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const startedAt = Date.now();

    try {
      logEvent({
        event: 'gemini.call.start',
        traceId,
        context: { context, attempt },
      });

      const result = await call();
      const elapsedMs = Date.now() - startedAt;

      if (validateResponse && !hasValidParts(result, minimumSuccessParts)) {
        throw new GeminiResponseError('Invalid API response structure', 'INVALID_RESPONSE');
      }

      logEvent({
        event: 'gemini.call.success',
        traceId,
        elapsedMs,
        context: { context, attempt },
      });

      return {
        ok: true,
        data: result,
        attempts: attempt + 1,
        fallbackUsed: false,
        traceId,
      };
    } catch (error) {
      const elapsedMs = Date.now() - startedAt;
      const parsed = parseGeminiError(error);

      logEvent({
        event: 'gemini.call.failure',
        level: parsed.retryable ? 'warn' : 'error',
        traceId,
        elapsedMs,
        context: { context, attempt, errorCode: parsed.code },
        error: { message: parsed.message },
      });

      const finalAttempt = attempt >= maxRetries || !parsed.retryable;

      if (finalAttempt) {
        let data: T | undefined;
        let fallbackUsed = false;

        if (typeof fallbackValue !== 'undefined') {
          fallbackUsed = true;
          try {
            data = resolveFallback(fallbackValue);
            logEvent({
              event: 'gemini.call.fallback',
              traceId,
              context: { context, attempt, fallbackType: typeof fallbackValue },
            });
          } catch (fallbackError) {
            logError('gemini.call.fallback_error', fallbackError, traceId, { context, attempt });
          }
        } else {
          logError('gemini.call.exhausted', error, traceId, { context, attempt, errorCode: parsed.code });
        }

        return {
          ok: typeof data !== 'undefined',
          data,
          error: parsed,
          attempts: attempt + 1,
          fallbackUsed,
          traceId,
        };
      }

      const backoff = retryBackoffMs * Math.pow(2, attempt);
      await delay(backoff);
    }
  }

  return {
    ok: false,
    attempts: maxRetries + 1,
    fallbackUsed: false,
    traceId,
    error: {
      code: 'UNKNOWN_ERROR',
      message: 'Gemini call failed with unknown reason',
      retryable: false,
      rawMessage: undefined,
    },
  };
}

class GeminiResponseError extends Error {
  public readonly code: GeminiErrorInfo['code'];

  constructor(message: string, code: GeminiErrorInfo['code']) {
    super(message);
    this.code = code;
    this.name = 'GeminiResponseError';
  }
}

function resolveFallback<T>(value: T | (() => T)): T {
  return typeof value === 'function' ? (value as () => T)() : value;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function hasValidParts(result: unknown, minimumParts: number): boolean {
  const candidates = extractCandidates(result);
  if (!candidates || candidates.length === 0) {
    return false;
  }

  const parts = candidates[0]?.content?.parts;
  return Array.isArray(parts) && parts.length >= minimumParts;
}

function extractCandidates(result: unknown): Array<any> | undefined {
  if (typeof result !== 'object' || result === null) {
    return undefined;
  }

  if (Array.isArray((result as any)?.response?.candidates)) {
    return (result as any).response.candidates;
  }

  if (Array.isArray((result as any)?.candidates)) {
    return (result as any).candidates;
  }

  return undefined;
}

function parseGeminiError(error: unknown): GeminiErrorInfo {
  const message = error instanceof Error ? error.message : String(error);

  if (/429|quota|rate limit/i.test(message)) {
    return {
      code: 'RATE_LIMIT',
      message: 'API rate limit exceeded. Please retry after a short delay.',
      retryable: true,
      rawMessage: message,
    };
  }

  if (/safety|blocked|content policy/i.test(message)) {
    return {
      code: 'CONTENT_FILTERED',
      message: 'Content blocked by safety filters. Adjust the prompt and try again.',
      retryable: false,
      rawMessage: message,
    };
  }

  if (/ECONNRESET|ECONNREFUSED|timeout|network/i.test(message)) {
    return {
      code: 'NETWORK_ERROR',
      message: 'Network error communicating with Gemini. Retrying may succeed.',
      retryable: true,
      rawMessage: message,
    };
  }

  if (error instanceof GeminiResponseError || /validation/i.test(message) || /content\.parts/i.test(message)) {
    return {
      code: 'INVALID_RESPONSE',
      message: 'Gemini returned an unexpected response format.',
      retryable: true,
      rawMessage: message,
    };
  }

  return {
    code: 'UNKNOWN_ERROR',
    message: message || 'Unknown error occurred while calling Gemini.',
    retryable: false,
    rawMessage: message,
  };
}
