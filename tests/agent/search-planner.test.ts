import { describe, it, expect, vi, beforeEach } from 'vitest';
import { 
  planSearch, 
  normalizeCandidateWeights, 
  formatPlannerExplanation,
  PlannerOutputSchema,
  type PlannerOutput,
  type CandidateQuery
} from '../../src/agent/search-planner.js';

describe('Search Planner', () => {
  describe('Schema Validation', () => {
    it('should validate a complete planner output', () => {
      const validOutput: PlannerOutput = {
        queryIntent: 'Find gaming laptop under ₹60,000',
        budget: { max: 60000, currency: 'INR' },
        priorities: ['performance', 'GPU', 'RAM'],
        brands: { preferred: ['ASUS', 'HP'], avoid: [] },
        candidateQueries: [
          { q: 'ASUS TUF Gaming A15', reason: 'Popular gaming laptop in budget', weight: 0.5 },
          { q: 'HP Pavilion Gaming 15', reason: 'Good specs for price', weight: 0.3 },
        ],
        confidence: 0.85,
      };

      const result = PlannerOutputSchema.safeParse(validOutput);
      expect(result.success).toBe(true);
    });

    it('should reject output with empty candidateQueries', () => {
      const invalidOutput = {
        queryIntent: 'Find phone',
        candidateQueries: [],
        confidence: 0.5,
      };

      const result = PlannerOutputSchema.safeParse(invalidOutput);
      expect(result.success).toBe(false);
    });

    it('should reject output with too many candidateQueries', () => {
      const invalidOutput = {
        queryIntent: 'Find phone',
        candidateQueries: Array(10).fill({ q: 'test', weight: 0.5 }),
        confidence: 0.5,
      };

      const result = PlannerOutputSchema.safeParse(invalidOutput);
      expect(result.success).toBe(false);
    });

    it('should apply defaults for optional fields', () => {
      const minimalOutput = {
        queryIntent: 'Find phone',
        candidateQueries: [{ q: 'best phone under 20000' }],
      };

      const result = PlannerOutputSchema.parse(minimalOutput);
      expect(result.priorities).toEqual([]);
      expect(result.confidence).toBe(0.7);
      expect(result.candidateQueries[0].weight).toBe(1);
    });
  });

  describe('normalizeCandidateWeights', () => {
    it('should normalize weights to sum to 1', () => {
      const candidates = [
        { q: 'query1', weight: 2 },
        { q: 'query2', weight: 3 },
        { q: 'query3', weight: 5 },
      ];

      const normalized = normalizeCandidateWeights(candidates);
      const sum = normalized.reduce((acc: number, c: CandidateQuery) => acc + c.weight, 0);

      expect(sum).toBeCloseTo(1, 5);
      expect(normalized[0].weight).toBeCloseTo(0.2, 5);
      expect(normalized[1].weight).toBeCloseTo(0.3, 5);
      expect(normalized[2].weight).toBeCloseTo(0.5, 5);
    });

    it('should handle zero weights gracefully', () => {
      const candidates = [
        { q: 'query1', weight: 0 },
        { q: 'query2', weight: 0 },
      ];

      const normalized = normalizeCandidateWeights(candidates);
      expect(normalized).toEqual(candidates);
    });

    it('should preserve order', () => {
      const candidates = [
        { q: 'query1', weight: 1 },
        { q: 'query2', weight: 2 },
        { q: 'query3', weight: 3 },
      ];

      const normalized = normalizeCandidateWeights(candidates);
      expect(normalized[0].q).toBe('query1');
      expect(normalized[1].q).toBe('query2');
      expect(normalized[2].q).toBe('query3');
    });
  });

  describe('formatPlannerExplanation', () => {
    it('should format a complete plan with all details', () => {
      const plan: PlannerOutput = {
        queryIntent: 'Find gaming laptop under ₹60,000',
        budget: { min: 50000, max: 60000, currency: 'INR' },
        priorities: ['performance', 'GPU', '16GB RAM'],
        brands: { preferred: ['ASUS', 'HP'], avoid: ['BrandX'] },
        candidateQueries: [
          { q: 'ASUS TUF Gaming A15', reason: 'Popular choice', weight: 0.5 },
          { q: 'HP Pavilion Gaming', reason: 'Good value', weight: 0.3 },
        ],
        confidence: 0.85,
      };

      const formatted = formatPlannerExplanation(plan);

      expect(formatted).toContain('Search Strategy');
      expect(formatted).toContain('gaming laptop');
      expect(formatted).toContain('₹50000 - ₹60000');
      expect(formatted).toContain('performance, GPU, 16GB RAM');
      expect(formatted).toContain('ASUS, HP');
      expect(formatted).toContain('ASUS TUF Gaming A15');
      expect(formatted).toContain('50%');
    });

    it('should format minimal plan without optional fields', () => {
      const plan: PlannerOutput = {
        queryIntent: 'Find phone',
        candidateQueries: [
          { q: 'best phone', weight: 1 },
        ],
        priorities: [],
        confidence: 0.7,
      };

      const formatted = formatPlannerExplanation(plan);

      expect(formatted).toContain('Search Strategy');
      expect(formatted).toContain('Find phone');
      expect(formatted).toContain('best phone');
      expect(formatted).not.toContain('Budget:');
      expect(formatted).not.toContain('Preferred brands:');
    });

    it('should show low confidence warning', () => {
      const plan: PlannerOutput = {
        queryIntent: 'Find something',
        candidateQueries: [{ q: 'query', weight: 1 }],
        priorities: [],
        confidence: 0.4,
      };

      const formatted = formatPlannerExplanation(plan);

      expect(formatted).toContain('Low confidence');
      expect(formatted).toContain('40%');
    });
  });

  describe('planSearch Integration', () => {
    it('should return fallback plan when LLM fails', async () => {
      // Mock the getModel to simulate LLM failure
      vi.mock('../../../src/bot.js', () => ({
        getModel: vi.fn().mockRejectedValue(new Error('API Error')),
      }));

      const plan = await planSearch({
        userMessage: 'mobile phone 20000',
        maxCandidates: 3,
      });

      // Should use fallback planner
      expect(plan.candidateQueries.length).toBeGreaterThan(0);
      expect(plan.candidateQueries.length).toBeLessThanOrEqual(5);
      expect(plan.reasoning).toContain('Fallback heuristic');
      expect(plan.confidence).toBe(0.5);
    });

    it('should extract budget from user message in fallback', async () => {
      vi.mock('../../../src/bot.js', () => ({
        getModel: vi.fn().mockRejectedValue(new Error('API Error')),
      }));

      const plan = await planSearch({
        userMessage: 'laptop under 50000',
        maxCandidates: 3,
      });

      expect(plan.budget?.max).toBe(50000);
      expect(plan.budget?.currency).toBe('INR');
    });

    it('should detect product category in fallback', async () => {
      vi.mock('../../../src/bot.js', () => ({
        getModel: vi.fn().mockRejectedValue(new Error('API Error')),
      }));

      const plan = await planSearch({
        userMessage: 'smartphone with good camera',
        maxCandidates: 3,
      });

      expect(plan.queryIntent).toContain('smartphone');
      expect(plan.priorities).toContain('camera');
    });

    it('should use context when provided in fallback', async () => {
      vi.mock('../../../src/bot.js', () => ({
        getModel: vi.fn().mockRejectedValue(new Error('API Error')),
      }));

      const plan = await planSearch({
        userMessage: 'phone',
        context: {
          preferences: {
            budget: { min: 15000, max: 25000, lastUpdated: new Date() },
            brands: ['Samsung', 'OnePlus'],
          },
          searchHistory: [],
          lastInteraction: new Date(),
        },
        maxCandidates: 5,
      });

      expect(plan.budget?.max).toBe(25000);
      expect(plan.brands?.preferred).toContain('Samsung');
      expect(plan.brands?.preferred).toContain('OnePlus');
    });
  });
});
