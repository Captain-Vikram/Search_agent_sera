/**
 * Review Analysis for Product Intelligence
 * Analyzes review counts and ratings to assess product confidence
 */

export interface ReviewAnalysis {
  confidence: 'high' | 'medium' | 'low' | 'very_low';
  badge?: string;
  warnings: string[];
  metrics: {
    reviewCount: number;
    rating: number;
    reviewDensity: 'excellent' | 'good' | 'moderate' | 'sparse' | 'minimal';
  };
}

// Thresholds for review-based confidence
const REVIEW_THRESHOLDS = {
  EXCELLENT: 10000,   // Very popular, highly trusted
  GOOD: 1000,         // Good sample size
  MODERATE: 100,      // Decent sample
  SPARSE: 10,         // Small sample, less reliable
  MINIMAL: 1,         // Very few reviews
};

const RATING_THRESHOLDS = {
  EXCELLENT: 4.5,
  GOOD: 4.0,
  FAIR: 3.5,
  POOR: 3.0,
};

/**
 * Analyze review count and rating to determine product confidence
 */
export function analyzeReviews(rating: number, reviewCount: number): ReviewAnalysis {
  const warnings: string[] = [];
  let confidence: 'high' | 'medium' | 'low' | 'very_low';
  let badge: string | undefined;
  let reviewDensity: 'excellent' | 'good' | 'moderate' | 'sparse' | 'minimal';

  // Determine review density
  if (reviewCount >= REVIEW_THRESHOLDS.EXCELLENT) {
    reviewDensity = 'excellent';
  } else if (reviewCount >= REVIEW_THRESHOLDS.GOOD) {
    reviewDensity = 'good';
  } else if (reviewCount >= REVIEW_THRESHOLDS.MODERATE) {
    reviewDensity = 'moderate';
  } else if (reviewCount >= REVIEW_THRESHOLDS.SPARSE) {
    reviewDensity = 'sparse';
  } else {
    reviewDensity = 'minimal';
  }

  // Assess confidence based on rating + review count combination
  if (rating >= RATING_THRESHOLDS.EXCELLENT && reviewCount >= REVIEW_THRESHOLDS.GOOD) {
    confidence = 'high';
    badge = '🌟 Highly Rated';
  } else if (rating >= RATING_THRESHOLDS.GOOD && reviewCount >= REVIEW_THRESHOLDS.MODERATE) {
    confidence = 'high';
  } else if (rating >= RATING_THRESHOLDS.EXCELLENT && reviewCount >= REVIEW_THRESHOLDS.SPARSE) {
    confidence = 'medium';
  } else if (rating >= RATING_THRESHOLDS.GOOD && reviewCount >= REVIEW_THRESHOLDS.SPARSE) {
    confidence = 'medium';
  } else if (rating >= RATING_THRESHOLDS.FAIR && reviewCount >= REVIEW_THRESHOLDS.MODERATE) {
    confidence = 'medium';
  } else if (rating >= RATING_THRESHOLDS.FAIR) {
    confidence = 'low';
  } else {
    confidence = 'very_low';
  }

  // Generate warnings for edge cases
  if (reviewCount < REVIEW_THRESHOLDS.SPARSE) {
    warnings.push('Very few reviews - rating may not be reliable');
  }

  if (rating >= RATING_THRESHOLDS.EXCELLENT && reviewCount < REVIEW_THRESHOLDS.MODERATE) {
    warnings.push('High rating but limited reviews - verify independently');
  }

  if (rating < RATING_THRESHOLDS.POOR) {
    warnings.push('Low rating - check reviews carefully before purchasing');
  }

  // Detect potential fake/suspicious patterns
  if (rating >= 4.8 && reviewCount >= REVIEW_THRESHOLDS.MODERATE && reviewCount < REVIEW_THRESHOLDS.EXCELLENT) {
    warnings.push('Unusually high rating - verify review authenticity');
  }

  // Popular product badge
  if (reviewCount >= REVIEW_THRESHOLDS.EXCELLENT) {
    badge = badge || '📊 Most Popular';
  }

  return {
    confidence,
    badge,
    warnings,
    metrics: {
      reviewCount,
      rating,
      reviewDensity,
    },
  };
}

/**
 * Compare two products' review profiles to determine which is more trustworthy
 */
export function compareReviewProfiles(
  productA: { rating: number; reviewCount: number },
  productB: { rating: number; reviewCount: number }
): -1 | 0 | 1 {
  const analysisA = analyzeReviews(productA.rating, productA.reviewCount);
  const analysisB = analyzeReviews(productB.rating, productB.reviewCount);

  const confidenceOrder = { high: 3, medium: 2, low: 1, very_low: 0 };
  const scoreA = confidenceOrder[analysisA.confidence];
  const scoreB = confidenceOrder[analysisB.confidence];

  if (scoreA > scoreB) return -1;  // A is better
  if (scoreA < scoreB) return 1;   // B is better
  return 0;  // Equal confidence
}

/**
 * Batch analyze multiple products' reviews
 */
export async function batchAnalyzeReviews(
  products: Array<{ rating: number; reviewCount: number }>
): Promise<ReviewAnalysis[]> {
  // Parallel processing using Promise.all
  return Promise.all(
    products.map(async (product) => analyzeReviews(product.rating, product.reviewCount))
  );
}
