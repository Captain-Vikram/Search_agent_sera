/**
 * Price Analysis for Product Intelligence
 * Detects price anomalies, deals, and value propositions
 */

export interface PriceAnalysis {
  isGoodValue: boolean;
  isDeal: boolean;
  warnings: string[];
  badges: string[];
  metrics: {
    pricePosition: 'lowest' | 'below_average' | 'average' | 'above_average' | 'highest';
    percentileRank: number;  // 0-100, where 100 = most expensive
    valueScore: number;      // 0-1, higher = better value
  };
}

export interface PriceContext {
  minPrice: number;
  maxPrice: number;
  avgPrice: number;
  medianPrice: number;
}

/**
 * Calculate statistical price context from a set of prices
 */
export function calculatePriceContext(prices: number[]): PriceContext {
  if (prices.length === 0) {
    return { minPrice: 0, maxPrice: 0, avgPrice: 0, medianPrice: 0 };
  }

  const sorted = [...prices].sort((a, b) => a - b);
  const minPrice = sorted[0];
  const maxPrice = sorted[sorted.length - 1];
  const avgPrice = sorted.reduce((sum, p) => sum + p, 0) / sorted.length;
  const medianPrice = sorted[Math.floor(sorted.length / 2)];

  return { minPrice, maxPrice, avgPrice, medianPrice };
}

/**
 * Analyze a product's price within market context
 */
export function analyzePrice(
  price: number,
  rating: number,
  context: PriceContext,
  oldPrice?: number
): PriceAnalysis {
  const warnings: string[] = [];
  const badges: string[] = [];
  let isGoodValue = false;
  let isDeal = false;

  // Calculate price position
  const priceRange = context.maxPrice - context.minPrice;
  const priceOffset = price - context.minPrice;
  const percentileRank = priceRange > 0 ? (priceOffset / priceRange) * 100 : 50;

  let pricePosition: 'lowest' | 'below_average' | 'average' | 'above_average' | 'highest';
  if (price === context.minPrice) {
    pricePosition = 'lowest';
    badges.push('⚡ Cheapest');
  } else if (price === context.maxPrice) {
    pricePosition = 'highest';
  } else if (percentileRank < 25) {
    pricePosition = 'below_average';
  } else if (percentileRank <= 50) {
    pricePosition = 'average';
  } else if (percentileRank < 75) {
    pricePosition = 'above_average';
  } else {
    pricePosition = 'highest';
  }

  // Calculate value score (rating quality vs price)
  const ratingScore = rating / 5;  // Normalize to 0-1
  const priceScore = context.maxPrice > 0 ? 1 - (price / context.maxPrice) : 0;
  const valueScore = (ratingScore * 0.6) + (priceScore * 0.4);  // Weight quality over price

  // Determine if it's good value
  if (rating >= 4.0 && pricePosition === 'lowest') {
    isGoodValue = true;
    badges.push('🥇 Best Value');
  } else if (rating >= 4.5 && percentileRank < 40) {
    isGoodValue = true;
    badges.push('💎 Great Value');
  } else if (valueScore > 0.7) {
    isGoodValue = true;
  }

  // Detect deals based on old price
  if (oldPrice && oldPrice > price) {
    const discount = ((oldPrice - price) / oldPrice) * 100;
    isDeal = true;
    
    if (discount >= 30) {
      badges.push('🔥 Hot Deal');
      warnings.push(`${discount.toFixed(0)}% off - verify deal authenticity`);
    } else if (discount >= 15) {
      badges.push('💰 Good Deal');
    } else {
      badges.push('📉 On Sale');
    }
  }

  // Price anomaly warnings
  if (price < context.avgPrice * 0.5 && rating >= 4.0) {
    warnings.push('Price significantly below average - verify seller authenticity');
  }

  if (price > context.avgPrice * 1.5) {
    warnings.push('Price significantly above average - check for premium features or seller markup');
  }

  // Suspiciously low price with high rating
  if (price === context.minPrice && rating >= 4.8 && priceRange > context.avgPrice * 0.3) {
    warnings.push('Lowest price with very high rating - too good to be true? Verify carefully');
  }

  return {
    isGoodValue,
    isDeal,
    warnings,
    badges,
    metrics: {
      pricePosition,
      percentileRank,
      valueScore,
    },
  };
}

/**
 * Detect if prices show suspicious patterns (potential fake listings)
 */
export function detectPriceAnomalies(prices: number[]): {
  hasAnomalies: boolean;
  anomalyType?: 'extreme_outliers' | 'identical_prices' | 'suspicious_clustering';
  details?: string;
} {
  if (prices.length < 3) {
    return { hasAnomalies: false };
  }

  const sorted = [...prices].sort((a, b) => a - b);
  const context = calculatePriceContext(prices);
  
  // Check for extreme outliers (more than 2.5x median or less than 0.4x median)
  const extremeOutliers = prices.filter(p => 
    p > context.medianPrice * 2.5 || p < context.medianPrice * 0.4
  );
  
  if (extremeOutliers.length > 0 && extremeOutliers.length < prices.length) {
    return {
      hasAnomalies: true,
      anomalyType: 'extreme_outliers',
      details: `${extremeOutliers.length} price(s) significantly different from median`,
    };
  }

  // Check for suspiciously identical prices (>50% same)
  const priceGroups = new Map<number, number>();
  prices.forEach(p => {
    priceGroups.set(p, (priceGroups.get(p) || 0) + 1);
  });
  
  const maxSamePrice = Math.max(...Array.from(priceGroups.values()));
  if (maxSamePrice / prices.length > 0.5 && prices.length > 4) {
    return {
      hasAnomalies: true,
      anomalyType: 'identical_prices',
      details: `${maxSamePrice} products with identical price - possible price fixing`,
    };
  }

  return { hasAnomalies: false };
}

/**
 * Batch analyze prices for multiple products
 */
export async function batchAnalyzePrices(
  products: Array<{ price: number; rating: number; oldPrice?: number }>,
  context: PriceContext
): Promise<PriceAnalysis[]> {
  // Parallel processing
  return Promise.all(
    products.map(async (product) => 
      analyzePrice(product.price, product.rating, context, product.oldPrice)
    )
  );
}
