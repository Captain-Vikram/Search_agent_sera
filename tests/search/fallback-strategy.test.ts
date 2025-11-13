import { describe, expect, it } from 'vitest';
import { assessFallbackNeed, deriveBroaderQuery, describeFallbackAction } from '../../src/search/fallback-strategy.js';
import type { ValidationSummary } from '../../src/validation/product-validator.js';

function createSummary(overrides: Partial<ValidationSummary> = {}): ValidationSummary {
  return {
    total: 0,
    valid: 0,
    invalid: 0,
    warningCounts: {},
    ...overrides,
  };
}

describe('assessFallbackNeed', () => {
  it('recommends query broadening when no results found', () => {
    const summary = createSummary();
    const assessment = assessFallbackNeed({
      formattedCount: 0,
      filteredCount: 0,
      validationSummary: summary,
      priceFiltersApplied: false,
    });

    expect(assessment.shouldFallback).toBe(true);
    expect(assessment.reason).toBe('no_results');
    expect(assessment.action).toBe('broaden_query');
  });

  it('advises dropping price filters when all products invalid and filters applied', () => {
    const summary = createSummary({ total: 4, valid: 0, invalid: 4 });
    const assessment = assessFallbackNeed({
      formattedCount: 0,
      filteredCount: 4,
      validationSummary: summary,
      priceFiltersApplied: true,
    });

    expect(assessment.shouldFallback).toBe(true);
    expect(assessment.reason).toBe('all_invalid');
    expect(assessment.action).toBe('drop_price_filters');
  });

  it('broaden query when too few valid products remain', () => {
    const summary = createSummary({ total: 5, valid: 2, invalid: 3 });
    const assessment = assessFallbackNeed({
      formattedCount: 2,
      filteredCount: 5,
      validationSummary: summary,
      priceFiltersApplied: false,
    });

    expect(assessment.shouldFallback).toBe(true);
    expect(assessment.action).toBe('broaden_query');
  });

  it('does not trigger fallback when quality is acceptable', () => {
    const summary = createSummary({ total: 8, valid: 6, invalid: 2 });
    const assessment = assessFallbackNeed({
      formattedCount: 5,
      filteredCount: 8,
      validationSummary: summary,
      priceFiltersApplied: true,
    });

    expect(assessment.shouldFallback).toBe(false);
  });
});

describe('deriveBroaderQuery', () => {
  it('removes specification-heavy terms to broaden search', () => {
    const result = deriveBroaderQuery('gaming laptop 16gb rtx 4060 under 80000 India');
    expect(result).not.toBeNull();
    expect(result?.query).toContain('gaming laptop');
    expect(result?.removedTerms.length).toBeGreaterThan(0);
  });

  it('returns null when query cannot be broadened meaningfully', () => {
    const result = deriveBroaderQuery('laptop');
    expect(result).toBeNull();
  });
});

describe('describeFallbackAction', () => {
  it('describes dropping price filters', () => {
    const summary = createSummary({ total: 3, valid: 0, invalid: 3 });
    const assessment = assessFallbackNeed({
      formattedCount: 0,
      filteredCount: 3,
      validationSummary: summary,
      priceFiltersApplied: true,
    });
    const message = describeFallbackAction(assessment);
    expect(message).toContain('Dropped price filters');
  });

  it('describes query broadening with removed terms', () => {
    const result = deriveBroaderQuery('smartphone 128gb under 20000');
    const message = describeFallbackAction({
      shouldFallback: true,
      action: 'broaden_query',
      reason: 'too_few_valid',
      detail: 'insufficient products',
    }, result);
    expect(message).toContain('Broadened query');
    // Verify actual removed terms (specifiers and numbers, not core specs)
    expect(result?.removedTerms).toContain('under');
    expect(result?.removedTerms).toContain('20000');
    expect(message).toContain('"under"');
    expect(message).toContain('"20000"');
  });
});
