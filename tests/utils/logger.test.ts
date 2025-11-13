/// <reference types="vitest" />

import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTraceId, logEvent } from '../../src/utils/logger.js';

const originalConsoleLog = console.log;
const originalConsoleError = console.error;
const originalConsoleWarn = console.warn;

describe('logger utilities', () => {
  afterEach(() => {
    console.log = originalConsoleLog;
    console.error = originalConsoleError;
    console.warn = originalConsoleWarn;
    vi.restoreAllMocks();
  });

  it('creates unique trace identifiers', () => {
    const traceA = createTraceId();
    const traceB = createTraceId();

    expect(traceA).not.toEqual(traceB);
    expect(traceA.startsWith('sera-')).toBe(true);
    expect(traceB.split('-')).toHaveLength(3);
  });

  it('logs structured info events', () => {
    const spy = vi.fn();
    console.log = spy;

    logEvent({ event: 'test:event', traceId: 'sera-test-trace' });

    expect(spy).toHaveBeenCalledTimes(1);
    const payload = JSON.parse(spy.mock.calls[0][0]);
    expect(payload.event).toBe('test:event');
    expect(payload.traceId).toBe('sera-test-trace');
  });

  it('routes errors to console.error', () => {
    const spy = vi.fn();
    console.error = spy;

    logEvent({ event: 'test:error', level: 'error', error: { message: 'boom' } });

    expect(spy).toHaveBeenCalledTimes(1);
    const payload = JSON.parse(spy.mock.calls[0][0]);
    expect(payload.level).toBe('error');
    expect(payload.error.message).toBe('boom');
  });
});
