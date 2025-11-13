/// <reference types="vitest" />

import { afterEach, describe, expect, it } from 'vitest';
import { processQuery, clearQueryProcessorCache } from '../../src/query/query-processor.js';

describe('query processor', () => {
  afterEach(() => {
    clearQueryProcessorCache();
  });

  it('sanitizes and refines valid queries', () => {
    const result = processQuery('   Need a Gaming Laptop under 60000   ');

    expect(result.sanitized).toBe('need a gaming laptop under 60000');
    expect(result.refined.includes('India')).toBe(true);
    expect(result.isValid).toBe(true);
    expect(result.issues).toHaveLength(0);
  });

  it('detects unrealistic budgets', () => {
    const result = processQuery('laptop under 5000');

    expect(result.isValid).toBe(false);
    expect(result.issues.some((issue) => issue.includes('Unrealistic budget'))).toBe(true);
  });

  it('caches repeated queries', () => {
    const first = processQuery('phone under 20000');
    const second = processQuery('phone under 20000');

    expect(second.refined).toBe(first.refined);
    expect(second.issues).toEqual(first.issues);
  });

  it('flags contradictions between specs and budget', () => {
    const result = processQuery('rtx 4090 laptop under 30000');

    expect(result.isValid).toBe(false);
    expect(result.issues.some((issue) => issue.includes('High-end specs'))).toBe(true);
  });
});
