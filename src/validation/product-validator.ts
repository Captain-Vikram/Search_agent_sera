import { URL } from 'node:url';

export interface ValidatedProduct {
  title: string;
  price: number | null;
  currency: string;
  rating: number | null;
  reviews: number | null;
  source: string;
  link: string;
  warnings: string[];
  isValid: boolean;
}

export interface ValidationSummary {
  total: number;
  valid: number;
  invalid: number;
  warningCounts: Record<string, number>;
}

const MIN_ALLOWED_PRICE = 1;
const MAX_RATING = 5;

export function validateProduct(rawProduct: any): ValidatedProduct {
  const warnings: string[] = [];

  const title = typeof rawProduct?.title === 'string' && rawProduct.title.trim().length > 0
    ? rawProduct.title.trim()
    : typeof rawProduct?.product_title === 'string' && rawProduct.product_title.trim().length > 0
      ? rawProduct.product_title.trim()
      : '';

  if (!title) {
    warnings.push('Missing product title');
  }

  const price = extractPrice(rawProduct);
  if (price === null || price < MIN_ALLOWED_PRICE) {
    warnings.push('Invalid or missing price');
  }

  const rating = extractRating(rawProduct);
  if (rating === null || rating <= 0 || rating > MAX_RATING) {
    warnings.push('Invalid or missing rating');
  }

  const reviews = extractReviewCount(rawProduct);
  if (reviews !== null && reviews < 0) {
    warnings.push('Invalid review count');
  }

  const link = extractProductLink(rawProduct);
  if (!link) {
    warnings.push('Missing product link');
  } else if (!isValidHttpUrl(link)) {
    warnings.push('Invalid product link URL');
  }

  const source = typeof rawProduct?.source === 'string' && rawProduct.source.trim().length > 0
    ? rawProduct.source.trim()
    : typeof rawProduct?.merchant === 'string' && rawProduct.merchant.trim().length > 0
      ? rawProduct.merchant.trim()
      : '';

  if (!source) {
    warnings.push('Missing seller/source information');
  }

  const currency = normalizeCurrency(rawProduct?.currency, rawProduct?.currency_symbol);

  return {
    title: title || 'Unknown Product',
    price: price !== null && price >= MIN_ALLOWED_PRICE ? price : null,
    currency,
    rating: rating !== null && rating > 0 && rating <= MAX_RATING ? rating : null,
    reviews,
    source: source || 'Unknown',
    link: link ?? '',
    warnings,
    isValid: warnings.length === 0,
  };
}

export function summarizeValidationResults(results: ValidatedProduct[]): ValidationSummary {
  const summary: ValidationSummary = {
    total: results.length,
    valid: 0,
    invalid: 0,
    warningCounts: {},
  };

  for (const result of results) {
    if (result.isValid) {
      summary.valid += 1;
      continue;
    }

    summary.invalid += 1;
    for (const warning of result.warnings) {
      summary.warningCounts[warning] = (summary.warningCounts[warning] ?? 0) + 1;
    }
  }

  return summary;
}

function extractPrice(product: any): number | null {
  if (typeof product?.extracted_price === 'number') {
    return Number.isFinite(product.extracted_price) ? product.extracted_price : null;
  }

  if (typeof product?.price === 'number') {
    return Number.isFinite(product.price) ? product.price : null;
  }

  if (typeof product?.price === 'string') {
    const match = product.price.replace(/[^\d.,]/g, '').replace(/,/g, '');
    if (match) {
      const parsed = Number.parseFloat(match);
      return Number.isFinite(parsed) ? parsed : null;
    }
  }

  return null;
}

function extractRating(product: any): number | null {
  if (typeof product?.rating === 'number') {
    return Number.isFinite(product.rating) ? product.rating : null;
  }

  if (typeof product?.rating === 'string') {
    const normalized = product.rating.replace(/[^\d.]/g, '');
    if (normalized) {
      const parsed = Number.parseFloat(normalized);
      return Number.isFinite(parsed) ? parsed : null;
    }
  }

  return null;
}

function extractReviewCount(product: any): number | null {
  if (typeof product?.reviews === 'number') {
    return Number.isFinite(product.reviews) ? product.reviews : null;
  }

  if (typeof product?.reviews === 'string') {
    const match = product.reviews.match(/-?\d[\d,]*/);
    if (match) {
      const normalized = match[0].replace(/,/g, '');
      const parsed = Number.parseInt(normalized, 10);
      return Number.isFinite(parsed) ? parsed : null;
    }
  }

  return null;
}

function extractProductLink(product: any): string | null {
  if (typeof product?.product_link === 'string' && product.product_link.trim().length > 0) {
    return product.product_link.trim();
  }

  if (typeof product?.link === 'string' && product.link.trim().length > 0) {
    return product.link.trim();
  }

  return null;
}

function isValidHttpUrl(link: string): boolean {
  try {
    const url = new URL(link);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

function normalizeCurrency(currency?: string, symbol?: string): string {
  if (typeof currency === 'string' && currency.trim().length > 0) {
    return currency.trim().toUpperCase();
  }

  if (typeof symbol === 'string') {
    switch (symbol.trim()) {
      case '₹':
        return 'INR';
      case '$':
        return 'USD';
      case '€':
        return 'EUR';
      default:
        break;
    }
  }

  return 'INR';
}
