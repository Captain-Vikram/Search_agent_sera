import { describe, it, expect } from 'vitest';
import { analyzeReviews, compareReviewProfiles, batchAnalyzeReviews } from '../../src/intelligence/review-analyzer.js';

describe('analyzeReviews', () => {
  it('assigns high confidence to products with excellent rating and many reviews', () => {
    const analysis = analyzeReviews(4.6, 5000);
    
    expect(analysis.confidence).toBe('high');
    expect(analysis.metrics.reviewDensity).toBe('good');
    expect(analysis.warnings).toHaveLength(0);
  });

  it('assigns high confidence to good rating with moderate reviews', () => {
    const analysis = analyzeReviews(4.2, 150);
    
    expect(analysis.confidence).toBe('high');
    expect(analysis.metrics.reviewDensity).toBe('moderate');
  });

  it('warns about very few reviews', () => {
    const analysis = analyzeReviews(4.5, 5);
    
    expect(analysis.confidence).toBe('low');  // Very few reviews = low confidence despite good rating
    expect(analysis.metrics.reviewDensity).toBe('minimal');  // 5 reviews is minimal
    expect(analysis.warnings).toContain('Very few reviews - rating may not be reliable');
  });

  it('warns about suspiciously high ratings with moderate review count', () => {
    const analysis = analyzeReviews(4.9, 500);
    
    expect(analysis.warnings.some(w => w.includes('Unusually high rating'))).toBe(true);
  });

  it('assigns low confidence to fair ratings', () => {
    const analysis = analyzeReviews(3.6, 200);
    
    expect(analysis.confidence).toBe('medium');
  });

  it('warns about low ratings', () => {
    const analysis = analyzeReviews(2.8, 100);
    
    expect(analysis.confidence).toBe('very_low');
    expect(analysis.warnings.some(w => w.includes('Low rating'))).toBe(true);
  });

  it('adds popular badge for products with many reviews', () => {
    const analysis = analyzeReviews(4.3, 15000);
    
    expect(analysis.badge).toBe('📊 Most Popular');
    expect(analysis.metrics.reviewDensity).toBe('excellent');
  });

  it('adds highly rated badge for excellent rating with good review count', () => {
    const analysis = analyzeReviews(4.7, 2000);
    
    expect(analysis.badge).toBe('🌟 Highly Rated');
  });
});

describe('compareReviewProfiles', () => {
  it('prefers product with higher confidence', () => {
    const productA = { rating: 4.6, reviewCount: 5000 };
    const productB = { rating: 4.2, reviewCount: 50 };
    
    const result = compareReviewProfiles(productA, productB);
    
    expect(result).toBe(-1);  // A is better
  });

  it('returns 0 for equal confidence profiles', () => {
    const productA = { rating: 4.5, reviewCount: 1500 };
    const productB = { rating: 4.6, reviewCount: 1200 };
    
    const result = compareReviewProfiles(productA, productB);
    
    expect(result).toBe(0);  // Equal confidence
  });

  it('prefers product B when it has higher confidence', () => {
    const productA = { rating: 3.8, reviewCount: 30 };
    const productB = { rating: 4.5, reviewCount: 2000 };
    
    const result = compareReviewProfiles(productA, productB);
    
    expect(result).toBe(1);  // B is better
  });
});

describe('batchAnalyzeReviews', () => {
  it('analyzes multiple products in parallel', async () => {
    const products = [
      { rating: 4.6, reviewCount: 5000 },
      { rating: 4.2, reviewCount: 150 },
      { rating: 3.8, reviewCount: 30 },
    ];
    
    const analyses = await batchAnalyzeReviews(products);
    
    expect(analyses).toHaveLength(3);
    expect(analyses[0].confidence).toBe('high');
    expect(analyses[1].confidence).toBe('high');  // 4.2 with 150 reviews = high confidence
    expect(analyses[2].confidence).toBe('low');
  });
});
