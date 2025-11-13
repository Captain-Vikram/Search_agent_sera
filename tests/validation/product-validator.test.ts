/// <reference types="vitest" />

import { describe, expect, it } from 'vitest';
import { validateProduct, summarizeValidationResults } from '../../src/validation/product-validator.js';

describe('product validator', () => {
  it('marks well-formed products as valid', () => {
    const product = {
      title: 'Sample Laptop',
      extracted_price: 54999,
      rating: 4.5,
      reviews: '1,234 reviews',
      source: 'Amazon.in',
      product_link: 'https://www.amazon.in/sample-product',
    };

    const validated = validateProduct(product);

    expect(validated.isValid).toBe(true);
    expect(validated.price).toBe(54999);
    expect(validated.rating).toBeCloseTo(4.5);
    expect(validated.reviews).toBe(1234);
    expect(validated.warnings).toHaveLength(0);
  });

  it('collects warnings for missing critical fields', () => {
    const product = {
      title: '',
      price: '₹0',
      rating: 'N/A',
      reviews: '-1',
      source: '',
      link: 'notaurl',
    };

    const validated = validateProduct(product);

    expect(validated.isValid).toBe(false);
    expect(validated.warnings).toContain('Missing product title');
    expect(validated.warnings).toContain('Invalid or missing price');
    expect(validated.warnings).toContain('Invalid or missing rating');
    expect(validated.warnings).toContain('Invalid review count');
    expect(validated.warnings).toContain('Invalid product link URL');
    expect(validated.warnings).toContain('Missing seller/source information');
  });

  it('summarizes validation results with warning counts', () => {
    const results = [
      validateProduct({
        title: 'Good Phone',
        extracted_price: 19999,
        rating: 4.3,
        reviews: '543',
        source: 'Flipkart',
        product_link: 'https://www.flipkart.com/good-phone',
      }),
      validateProduct({
        title: 'Broken Product',
        rating: '0',
        source: '',
        link: 'http://example.com'
      }),
      validateProduct({
        title: 'No Link',
        extracted_price: 999,
        rating: 4.1,
        source: 'Unknown Store',
      }),
    ];

    const summary = summarizeValidationResults(results);

    expect(summary.total).toBe(3);
    expect(summary.valid).toBe(1);
    expect(summary.invalid).toBe(2);
    expect(summary.warningCounts['Missing product link']).toBe(1);
    expect(summary.warningCounts['Missing seller/source information']).toBeGreaterThanOrEqual(1);
  });
});
