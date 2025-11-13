import { describe, it, expect } from 'vitest';
import {
  calculatePriceContext,
  analyzePrice,
  detectPriceAnomalies,
  batchAnalyzePrices,
} from '../../src/intelligence/price-analyzer.js';

describe('calculatePriceContext', () => {
  it('calculates correct price statistics', () => {
    const prices = [10000, 15000, 20000, 25000, 30000];
    const context = calculatePriceContext(prices);
    
    expect(context.minPrice).toBe(10000);
    expect(context.maxPrice).toBe(30000);
    expect(context.avgPrice).toBe(20000);
    expect(context.medianPrice).toBe(20000);
  });

  it('handles single price', () => {
    const prices = [50000];
    const context = calculatePriceContext(prices);
    
    expect(context.minPrice).toBe(50000);
    expect(context.maxPrice).toBe(50000);
    expect(context.avgPrice).toBe(50000);
  });

  it('handles empty array', () => {
    const context = calculatePriceContext([]);
    
    expect(context.minPrice).toBe(0);
    expect(context.maxPrice).toBe(0);
    expect(context.avgPrice).toBe(0);
  });
});

describe('analyzePrice', () => {
  const context = {
    minPrice: 10000,
    maxPrice: 30000,
    avgPrice: 20000,
    medianPrice: 20000,
  };

  it('identifies cheapest product', () => {
    const analysis = analyzePrice(10000, 4.5, context);
    
    expect(analysis.metrics.pricePosition).toBe('lowest');
    expect(analysis.badges).toContain('⚡ Cheapest');
  });

  it('identifies best value for high rating at low price', () => {
    const analysis = analyzePrice(10000, 4.5, context);
    
    expect(analysis.isGoodValue).toBe(true);
    expect(analysis.badges).toContain('🥇 Best Value');
  });

  it('detects deals with old price', () => {
    const analysis = analyzePrice(15000, 4.3, context, 25000);
    
    expect(analysis.isDeal).toBe(true);
    expect(analysis.badges.some(b => b.includes('Deal'))).toBe(true);
  });

  it('flags hot deals with high discount', () => {
    const analysis = analyzePrice(15000, 4.4, context, 30000);
    
    expect(analysis.isDeal).toBe(true);
    expect(analysis.badges).toContain('🔥 Hot Deal');
    expect(analysis.warnings.some(w => w.includes('50% off'))).toBe(true);
  });

  it('warns about suspiciously low prices', () => {
    const analysis = analyzePrice(8000, 4.6, context);
    
    expect(analysis.warnings.some(w => w.includes('below average'))).toBe(true);
  });

  it('warns about significantly above average prices', () => {
    const analysis = analyzePrice(35000, 4.2, context);
    
    expect(analysis.warnings.some(w => w.includes('above average'))).toBe(true);
  });

  it('calculates correct price position', () => {
    const belowAvg = analyzePrice(12000, 4.0, context);
    const average = analyzePrice(20000, 4.0, context);
    const aboveAvg = analyzePrice(24000, 4.0, context);  // 70th percentile
    
    expect(belowAvg.metrics.pricePosition).toBe('below_average');
    expect(average.metrics.pricePosition).toBe('average');
    expect(aboveAvg.metrics.pricePosition).toBe('above_average');
  });

  it('calculates value score correctly', () => {
    const highValue = analyzePrice(12000, 4.8, context);
    const lowValue = analyzePrice(28000, 3.5, context);
    
    expect(highValue.metrics.valueScore).toBeGreaterThan(lowValue.metrics.valueScore);
  });
});

describe('detectPriceAnomalies', () => {
  it('detects extreme outliers', () => {
    const prices = [10000, 11000, 12000, 50000]; // 50000 is outlier
    const result = detectPriceAnomalies(prices);
    
    expect(result.hasAnomalies).toBe(true);
    expect(result.anomalyType).toBe('extreme_outliers');
  });

  it('detects identical prices (price fixing)', () => {
    const prices = [15000, 15000, 15000, 15000, 16000];
    const result = detectPriceAnomalies(prices);
    
    expect(result.hasAnomalies).toBe(true);
    expect(result.anomalyType).toBe('identical_prices');
  });

  it('returns no anomalies for normal price distribution', () => {
    const prices = [10000, 12000, 15000, 18000, 20000];
    const result = detectPriceAnomalies(prices);
    
    expect(result.hasAnomalies).toBe(false);
  });

  it('handles small datasets without false positives', () => {
    const prices = [10000, 15000];
    const result = detectPriceAnomalies(prices);
    
    expect(result.hasAnomalies).toBe(false);
  });
});

describe('batchAnalyzePrices', () => {
  it('analyzes multiple products in parallel', async () => {
    const context = {
      minPrice: 10000,
      maxPrice: 30000,
      avgPrice: 20000,
      medianPrice: 20000,
    };
    
    const products = [
      { price: 10000, rating: 4.5 },
      { price: 20000, rating: 4.2 },
      { price: 30000, rating: 4.0 },
    ];
    
    const analyses = await batchAnalyzePrices(products, context);
    
    expect(analyses).toHaveLength(3);
    expect(analyses[0].metrics.pricePosition).toBe('lowest');
    expect(analyses[1].metrics.pricePosition).toBe('average');
    expect(analyses[2].metrics.pricePosition).toBe('highest');
  });
});
