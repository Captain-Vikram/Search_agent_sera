import { ValidationSummary } from '../validation/product-validator.js';

type FallbackReason = 'no_results' | 'all_invalid' | 'too_few_valid';
type FallbackAction = 'drop_price_filters' | 'broaden_query';

export interface FallbackAssessment {
  shouldFallback: boolean;
  reason?: FallbackReason;
  action?: FallbackAction;
  detail?: string;
}

export interface FallbackAssessmentParams {
  formattedCount: number;
  filteredCount: number;
  validationSummary: ValidationSummary;
  priceFiltersApplied: boolean;
}

const QUALITY_THRESHOLD = 0.7;

export function assessFallbackNeed(params: FallbackAssessmentParams): FallbackAssessment {
  const { formattedCount, filteredCount, validationSummary, priceFiltersApplied } = params;

  const totalValidated = validationSummary.total;
  const invalidCount = validationSummary.invalid;
  const invalidRatio = totalValidated > 0 ? invalidCount / totalValidated : 0;

  if (formattedCount === 0 && filteredCount === 0) {
    return {
      shouldFallback: true,
      reason: 'no_results',
      action: 'broaden_query',
      detail: 'Primary search returned zero results.',
    };
  }

  if (formattedCount === 0 && invalidCount > 0) {
    return {
      shouldFallback: true,
      reason: 'all_invalid',
      action: priceFiltersApplied ? 'drop_price_filters' : 'broaden_query',
      detail: `Validation rejected ${invalidCount}/${totalValidated || filteredCount} products.`,
    };
  }

  if (formattedCount <= 2 && (invalidCount >= validationSummary.valid || invalidRatio >= QUALITY_THRESHOLD)) {
    return {
      shouldFallback: true,
      reason: 'too_few_valid',
      action: 'broaden_query',
      detail: `Only ${formattedCount} valid product(s) after filtering (${invalidCount} invalid).`,
    };
  }

  if (formattedCount === 0 && filteredCount > 0) {
    return {
      shouldFallback: true,
      reason: 'too_few_valid',
      action: 'broaden_query',
      detail: 'All filtered products failed validation.',
    };
  }

  return { shouldFallback: false };
}

const SPECIFIERS = [
  'under',
  'upto',
  'with',
  'best',
  'cheap',
  'cheapest',
  'top',
  'latest',
  'deal',
  'deals',
  'offer',
  'offers',
  'new',
];

export interface BroadenQueryResult {
  query: string;
  removedTerms: string[];
}

export function deriveBroaderQuery(query: string): BroadenQueryResult | null {
  const tokens = query.split(/\s+/).filter(Boolean);
  if (tokens.length <= 2) {
    return null;
  }

  const kept: string[] = [];
  const removed: string[] = [];

  tokens.forEach((token) => {
    const lower = token.toLowerCase();
    const hasSpecSuffix = /(gb|tb|hz|inch|inches|mp|mah|w|kg)$/i.test(lower);
    const isNumericSpec = /^\d+(gb|tb|hz|inch|mp|mah|w|kg)$/i.test(lower);
    const isPureNumber = /^\d+$/.test(lower);
    const isSpecifier = SPECIFIERS.includes(lower);
    
    const shouldRemove = isNumericSpec || hasSpecSuffix || isPureNumber || isSpecifier;
    
    if (shouldRemove) {
      removed.push(token);
    } else {
      kept.push(token);
    }
  });

  const uniqueKept = kept.filter((token, index) => kept.indexOf(token) === index);

  if (uniqueKept.length >= 2 && removed.length > 0) {
    return {
      query: uniqueKept.join(' '),
      removedTerms: removed,
    };
  }

  // As a secondary approach, drop trailing tokens to broaden
  if (tokens.length > 3) {
    const trimmed = tokens.slice(0, Math.floor(tokens.length * 0.6));
    if (trimmed.length >= 2 && trimmed.join(' ') !== query) {
      return {
        query: trimmed.join(' '),
        removedTerms: tokens.slice(trimmed.length),
      };
    }
  }

  return null;
}

export function describeFallbackAction(assessment: FallbackAssessment, broadenResult?: BroadenQueryResult | null): string {
  if (!assessment.shouldFallback || !assessment.action) {
    return 'Fallback not required.';
  }

  if (assessment.action === 'drop_price_filters') {
    return `Dropped price filters to widen results (${assessment.detail ?? 'insufficient valid products'}).`;
  }

  if (assessment.action === 'broaden_query') {
    if (broadenResult && broadenResult.removedTerms.length > 0) {
      return `Broadened query by removing ${broadenResult.removedTerms.map((term) => `"${term}"`).join(', ')}.`;
    }
    return `Broadened search query (${assessment.detail ?? 'insufficient valid products'}).`;
  }

  return 'Applied fallback strategy.';
}
