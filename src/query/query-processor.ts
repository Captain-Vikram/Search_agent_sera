import crypto from 'node:crypto';

export interface ProcessedQuery {
  id: string;
  original: string;
  sanitized: string;
  refined: string;
  issues: string[];
  suggestions: string[];
  isValid: boolean;
}

export interface QueryProcessorOptions {
  location?: string;
  cacheTtlMs?: number;
}

interface CacheEntry {
  refined: string;
  issues: string[];
  suggestions: string[];
  expiresAt: number;
}

const DEFAULT_LOCATION_SUFFIX = 'India';
const DEFAULT_TTL_MS = 60 * 60 * 1000; // 1 hour

const cache = new Map<string, CacheEntry>();

export function processQuery(userInput: string, options: QueryProcessorOptions = {}): ProcessedQuery {
  const { location = DEFAULT_LOCATION_SUFFIX, cacheTtlMs = DEFAULT_TTL_MS } = options;

  const id = crypto.randomBytes(8).toString('hex');
  const sanitized = sanitize(userInput);
  const cacheKey = `${sanitized}::${location.toLowerCase()}`;

  const now = Date.now();
  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return {
      id,
      original: userInput,
      sanitized,
      refined: cached.refined,
      issues: cached.issues,
      suggestions: cached.suggestions,
      isValid: cached.issues.length === 0,
    };
  }

  const issues: string[] = [];
  const suggestions: string[] = [];

  if (!sanitized) {
    issues.push('Query is empty after sanitization.');
    suggestions.push('Please describe the product you are looking for.');
  }

  const absurdBudgetIssue = detectAbsurdBudget(sanitized);
  if (absurdBudgetIssue) {
    issues.push(absurdBudgetIssue.issue);
    suggestions.push(absurdBudgetIssue.suggestion);
  }

  const vaguenessIssue = detectVagueness(sanitized);
  if (vaguenessIssue) {
    issues.push(vaguenessIssue.issue);
    suggestions.push(vaguenessIssue.suggestion);
  }

  const contradictionIssues = detectContradictions(sanitized);
  if (contradictionIssues.length > 0) {
    contradictionIssues.forEach(({ issue, suggestion }) => {
      issues.push(issue);
      suggestions.push(suggestion);
    });
  }

  const refined = refineForApi(sanitized, location);

  const entry: CacheEntry = {
    refined,
    issues: [...issues],
    suggestions: [...suggestions],
    expiresAt: now + cacheTtlMs,
  };
  cache.set(cacheKey, entry);

  return {
    id,
    original: userInput,
    sanitized,
    refined,
    issues,
    suggestions,
    isValid: issues.length === 0,
  };
}

export function clearQueryProcessorCache(): void {
  cache.clear();
}

function sanitize(input: string): string {
  return input
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .toLowerCase();
}

function detectAbsurdBudget(query: string): { issue: string; suggestion: string } | null {
  const budgetPattern = /(under|below|less than|<)\s*₹?\s*(\d{1,9})/i;
  const match = query.match(budgetPattern);
  if (!match) {
    return null;
  }

  const [, , amountStr] = match;
  const amount = Number.parseInt(amountStr, 10);
  if (!Number.isFinite(amount) || amount <= 0) {
    return null;
  }

  const constraints = [
    { keyword: 'laptop', threshold: 15000 },
    { keyword: 'phone', threshold: 3000 },
    { keyword: 'smartphone', threshold: 3000 },
    { keyword: 'iphone', threshold: 15000 },
    { keyword: 'tv', threshold: 8000 },
    { keyword: 'television', threshold: 8000 },
    { keyword: 'tablet', threshold: 5000 },
    { keyword: 'camera', threshold: 8000 },
    { keyword: 'console', threshold: 15000 },
  ];

  const hit = constraints.find((constraint) => query.includes(constraint.keyword));
  if (!hit && amount >= 100) {
    return null;
  }

  if (hit && amount >= hit.threshold) {
    return null;
  }

  const suggested = hit ? Math.round(hit.threshold * 1.2) : 1000;
  return {
    issue: `Unrealistic budget detected for ${hit ? hit.keyword : 'product'} (₹${amount}).`,
    suggestion: `Try setting a more realistic budget (e.g., ₹${suggested}).`,
  };
}

function detectVagueness(query: string): { issue: string; suggestion: string } | null {
  const vagueTerms = ['product', 'item', 'thing', 'stuff', 'good', 'best'];
  const tokens = query.split(' ');

  if (tokens.length <= 2 && vagueTerms.some((term) => query.includes(term))) {
    return {
      issue: 'Query is too broad to run a meaningful search.',
      suggestion: 'Add a product type, budget, or important features to narrow it down.',
    };
  }

  if (query.length < 4) {
    return {
      issue: 'Query is too short.',
      suggestion: 'Describe the product, budget, or use case.',
    };
  }

  return null;
}

function detectContradictions(query: string): Array<{ issue: string; suggestion: string }> {
  const contradictions: Array<{ issue: string; suggestion: string }> = [];

  if ((query.includes('budget') || query.includes('cheap')) && (query.includes('premium') || query.includes('flagship'))) {
    contradictions.push({
      issue: "Budget and premium requirements conflict.",
      suggestion: 'Decide between budget-friendly or premium features.',
    });
  }

  const highEndPattern = /(i9|rtx|oled|4k|flagship|m3|m4|ryzen\s*9|snapdragon\s*8)/i;
  const lowBudgetPattern = /(under|below|less than|<)\s*₹?\s*(\d{3,5})/i;
  if (highEndPattern.test(query) && lowBudgetPattern.test(query)) {
    const budgetMatch = query.match(lowBudgetPattern);
    const amount = budgetMatch ? Number.parseInt(budgetMatch[2], 10) : null;
    if (amount !== null && amount < 70000) {
      contradictions.push({
        issue: 'High-end specs requested with extremely low budget.',
        suggestion: 'Increase the budget or lower the performance requirements.',
      });
    }
  }

  return contradictions;
}

function refineForApi(query: string, location: string): string {
  let refined = query;

  if (!refined.includes('india') && !refined.includes('indian')) {
    refined = `${refined} ${location}`.trim();
  }

  refined = refined
    .replace(/\blap\b/g, 'laptop')
    .replace(/\bmob\b/g, 'mobile')
    .replace(/\bpls\b/g, 'please')
    .replace(/\bunder budget\b/g, 'under')
    .replace(/\bbudget\b/g, 'good value')
    .replace(/\bgaming\b/g, 'gaming high performance');

  refined = refined.replace(/\b(just|please|want|need|looking for|show me|find)\b/g, '').trim();

  return refined;
}
