/// <reference types="vitest" />

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { safeGeminiCall } from '../../src/validation/api-validator.js';

describe('safeGeminiCall', () => {
  const originalConsoleLog = console.log;
  const originalConsoleWarn = console.warn;
  const originalConsoleError = console.error;

  beforeEach(() => {
    console.log = vi.fn();
    console.warn = vi.fn();
    console.error = vi.fn();
  });

  afterEach(() => {
    console.log = originalConsoleLog;
    console.warn = originalConsoleWarn;
    console.error = originalConsoleError;
    vi.restoreAllMocks();
  });

  const validResponse = {
    text: 'Hello world',
    response: {
      candidates: [
        {
          content: {
            parts: [{ text: 'Hello world' }],
          },
        },
      ],
    },
  };

  it('returns data on successful call', async () => {
    const call = vi.fn().mockResolvedValue(validResponse);

    const result = await safeGeminiCall(call);

    expect(result.ok).toBe(true);
    expect(result.data).toEqual(validResponse);
    expect(result.attempts).toBe(1);
    expect(result.fallbackUsed).toBe(false);
  });

  it('retries retryable errors and eventually succeeds', async () => {
    const call = vi
      .fn()
      .mockRejectedValueOnce(new Error('Temporary network issue'))
      .mockResolvedValue(validResponse);

    const result = await safeGeminiCall(call, { retryBackoffMs: 0 });

    expect(call).toHaveBeenCalledTimes(2);
    expect(result.ok).toBe(true);
    expect(result.data).toEqual(validResponse);
  });

  it('uses fallback when provided for non-retryable errors', async () => {
    const call = vi.fn().mockRejectedValue(new Error('Content blocked by safety filters'));
    const fallbackResponse = { text: 'Fallback response' } as any;

    const result = await safeGeminiCall(call, {
      fallbackValue: fallbackResponse,
      validateResponse: false,
    });

    expect(result.ok).toBe(true);
    expect(result.fallbackUsed).toBe(true);
    expect(result.data).toBe(fallbackResponse);
    expect(call).toHaveBeenCalledTimes(1);
  });

  it('reports invalid responses when validation fails', async () => {
    const call = vi.fn().mockResolvedValue({ text: 'No candidates present' });

    const result = await safeGeminiCall(call, { retryBackoffMs: 0 });

    expect(call).toHaveBeenCalledTimes(3);
    expect(result.ok).toBe(false);
    expect(result.error?.code).toBe('INVALID_RESPONSE');
  });
});
