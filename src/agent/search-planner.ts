import { z } from 'zod';
import { getModel } from '../bot.js';
import { safeGeminiCall } from '../validation/api-validator.js';
import type { ContextState } from './context-manager.js';

// Zod schema for planner output
const CandidateQuerySchema = z.object({
  q: z.string().min(1).describe('The search query string'),
  reason: z.string().optional().describe('Why this query was chosen'),
  weight: z.number().min(0).max(1).default(1).describe('Relative priority (0-1)'),
});

const BudgetSchema = z.object({
  min: z.number().optional(),
  max: z.number().optional(),
  currency: z.string().default('INR'),
});

const BrandPreferencesSchema = z.object({
  preferred: z.array(z.string()).default([]),
  avoid: z.array(z.string()).default([]),
});

export const PlannerOutputSchema = z.object({
  queryIntent: z.string().describe('Summary of what user wants'),
  budget: BudgetSchema.optional(),
  priorities: z.array(z.string()).default([]).describe('Key features user cares about'),
  brands: BrandPreferencesSchema.optional(),
  candidateQueries: z.array(CandidateQuerySchema).min(1).max(6),
  reasoning: z.string().optional().describe('Optional chain-of-thought'),
  confidence: z.number().min(0).max(1).default(0.7),
  metadata: z.record(z.any()).optional(),
});

export type PlannerOutput = z.infer<typeof PlannerOutputSchema>;
export type CandidateQuery = z.infer<typeof CandidateQuerySchema>;

export interface PlannerOptions {
  userMessage: string;
  context?: ContextState;
  maxCandidates?: number;
  model?: string;
  temperature?: number;
  enableReasoning?: boolean;
}

/**
 * Build system prompt for the search planner LLM
 */
function buildPlannerSystemPrompt(): string {
  return `You are an intelligent product search planner for an Indian e-commerce shopping assistant.

Your job: Given a user's product request, analyze their needs and produce a structured search plan.

Guidelines:
1. Infer the user's intent, budget, and priorities from their message
2. Suggest 3-6 specific product search queries that will find the BEST matches (use actual product names/models when possible)
3. Prioritize queries by relevance (weight: 0-1, where 1 is most relevant)
4. Consider Indian market context: popular brands in India (Realme, Xiaomi, Samsung, OnePlus, etc.)
5. For electronics, include specific models/SKUs when you know them
6. For price ranges, suggest products at different price points within budget
7. Include reasoning for WHY each query will help find what the user needs

Product categories you should know:
- Smartphones: Consider RAM, storage, camera, battery, processor
- Laptops: Consider processor (Intel/AMD generations), RAM, SSD, screen size, use case
- TVs: Consider screen size, resolution (HD/4K), smart features, brand reputation
- Appliances: Consider capacity, energy rating, brand reliability
- Audio: Consider type (TWS/wired), ANC, battery, brand

Output ONLY valid JSON matching this schema - NO markdown, NO explanations outside the JSON:
{
  "queryIntent": "Brief summary of what user wants",
  "budget": { "min": number|null, "max": number|null, "currency": "INR" },
  "priorities": ["feature1", "feature2"],
  "brands": { "preferred": ["Brand1", "Brand2"], "avoid": [] },
  "candidateQueries": [
    { "q": "Specific search query", "reason": "Why this query", "weight": 0.8 }
  ],
  "reasoning": "Brief explanation of your search strategy",
  "confidence": 0.85
}`;
}

/**
 * Build user prompt with context
 */
function buildPlannerUserPrompt(options: PlannerOptions): string {
  const { userMessage, context } = options;
  
  let prompt = `User request: "${userMessage}"\n\n`;
  
  // Add context if available
  if (context) {
    if (context.preferences.budget) {
      prompt += `Known budget: ₹${context.preferences.budget.min || 0} - ₹${context.preferences.budget.max || 'unlimited'}\n`;
    }
    if (context.preferences.brands && context.preferences.brands.length > 0) {
      prompt += `Previously mentioned brands: ${context.preferences.brands.join(', ')}\n`;
    }
    if (context.preferences.features && context.preferences.features.length > 0) {
      prompt += `Important features: ${context.preferences.features.join(', ')}\n`;
    }
    if (context.preferences.location) {
      prompt += `Location: ${context.preferences.location}\n`;
    }
    prompt += '\n';
  }
  
  prompt += `Generate a search plan JSON with ${options.maxCandidates || 5} candidate queries that will find the BEST products for this user's needs.`;
  
  return prompt;
}

/**
 * Parse and validate LLM response
 */
function parseAndValidate(text: string): { success: true; data: PlannerOutput } | { success: false; error: string } {
  try {
    // Try to extract JSON from markdown code blocks if present
    let jsonText = text.trim();
    const codeBlockMatch = jsonText.match(/```(?:json)?\s*\n([\s\S]*?)\n```/);
    if (codeBlockMatch) {
      jsonText = codeBlockMatch[1].trim();
    }
    
    // Parse JSON
    const parsed = JSON.parse(jsonText);
    
    // Validate with zod
    const validated = PlannerOutputSchema.parse(parsed);
    
    return { success: true, data: validated };
  } catch (err) {
    return { 
      success: false, 
      error: err instanceof Error ? err.message : String(err) 
    };
  }
}

/**
 * Fallback planner when LLM fails
 */
function fallbackPlanner(userMessage: string, context?: ContextState): PlannerOutput {
  // Simple heuristic-based planner
  const words = userMessage.toLowerCase().split(/\s+/);
  
  // Extract budget from message
  let budget: z.infer<typeof BudgetSchema> | undefined;
  const budgetMatch = userMessage.match(/(\d+[,\d]*)\s*(?:rs|rupees|inr|₹)?/i);
  if (budgetMatch) {
    const amount = parseInt(budgetMatch[1].replace(/,/g, ''));
    budget = { max: amount, currency: 'INR' };
  } else if (context?.preferences.budget) {
    budget = { min: context.preferences.budget.min, max: context.preferences.budget.max, currency: 'INR' };
  }
  
  // Detect product category
  let category = 'product';
  let priorities: string[] = [];
  if (words.some(w => ['phone', 'mobile', 'smartphone'].includes(w))) {
    category = 'smartphone';
    priorities = ['battery', 'camera', 'performance'];
  } else if (words.some(w => ['laptop', 'notebook'].includes(w))) {
    category = 'laptop';
    priorities = ['processor', 'RAM', 'SSD'];
  } else if (words.some(w => ['tv', 'television'].includes(w))) {
    category = 'TV';
    priorities = ['screen size', '4K', 'smart features'];
  }
  
  // Generate simple candidate queries
  const candidateQueries: CandidateQuery[] = [];
  
  if (budget?.max) {
    candidateQueries.push({
      q: `best ${category} under ${budget.max}`,
      reason: 'Search for top-rated products in budget',
      weight: 0.8,
    });
    candidateQueries.push({
      q: `${category} ${budget.max} INR`,
      reason: 'Direct price-based search',
      weight: 0.6,
    });
  } else {
    candidateQueries.push({
      q: userMessage,
      reason: 'Use original query as fallback',
      weight: 1.0,
    });
  }
  
  // Add brand-specific queries if context has brands
  if (context?.preferences.brands && context.preferences.brands.length > 0) {
    context.preferences.brands.slice(0, 2).forEach((brand: string, i: number) => {
      candidateQueries.push({
        q: `${brand} ${category}`,
        reason: `User prefers ${brand}`,
        weight: 0.5 - i * 0.1,
      });
    });
  }
  
  return {
    queryIntent: `Find ${category}${budget ? ` under ₹${budget.max}` : ''}`,
    budget,
    priorities,
    brands: context?.preferences.brands ? { preferred: context.preferences.brands, avoid: [] } : undefined,
    candidateQueries: candidateQueries.slice(0, 5),
    reasoning: 'Fallback heuristic planner used due to LLM error',
    confidence: 0.5,
  };
}

/**
 * Main planner function - calls LLM to generate search plan
 */
export async function planSearch(options: PlannerOptions): Promise<PlannerOutput> {
  const {
    model: modelName,
    temperature = 0.1, // Low temperature for deterministic planning
    maxCandidates = 5,
  } = options;
  
  const systemPrompt = buildPlannerSystemPrompt();
  const userPrompt = buildPlannerUserPrompt({ ...options, maxCandidates });
  
  try {
    // Get model
    const model = await getModel(modelName);
    const { generateText } = await import('ai');
    
    // Call LLM with structured prompt
    const result = await safeGeminiCall(
      () => generateText({
        model,
        system: systemPrompt,
        prompt: userPrompt,
        temperature,
        maxTokens: 1000, // Keep planner responses concise
      }),
      {
        context: 'search-planner.planSearch',
        minimumSuccessParts: 1,
      }
    );
    
    if (!result.ok || !result.data) {
      console.warn('⚠️  Planner LLM call failed, using fallback planner');
      return fallbackPlanner(options.userMessage, options.context);
    }
    
    // Parse and validate response
    const parseResult = parseAndValidate(result.data.text);
    
    if (!parseResult.success) {
      console.warn(`⚠️  Planner output validation failed: ${parseResult.error}`);
      console.warn('Raw LLM output:', result.data.text.substring(0, 200));
      
      // Retry once with a clarification prompt
      const retryPrompt = `${userPrompt}\n\nPrevious attempt had validation error: ${parseResult.error}\nPlease output ONLY valid JSON, no markdown formatting.`;
      
      const retryResult = await safeGeminiCall(
        () => generateText({
          model,
          system: systemPrompt,
          prompt: retryPrompt,
          temperature: 0,
          maxTokens: 1000,
        }),
        {
          context: 'search-planner.planSearch.retry',
          minimumSuccessParts: 1,
        }
      );
      
      if (retryResult.ok && retryResult.data) {
        const retryParseResult = parseAndValidate(retryResult.data.text);
        if (retryParseResult.success) {
          console.log('✓ Retry successful');
          return retryParseResult.data;
        }
      }
      
      console.warn('⚠️  Retry failed, using fallback planner');
      return fallbackPlanner(options.userMessage, options.context);
    }
    
    console.log(`✓ Search planner generated ${parseResult.data.candidateQueries.length} candidate queries`);
    return parseResult.data;
    
  } catch (err) {
    console.error('❌ Planner error:', err);
    return fallbackPlanner(options.userMessage, options.context);
  }
}

/**
 * Normalize candidate weights to sum to 1
 */
export function normalizeCandidateWeights(candidates: CandidateQuery[]): CandidateQuery[] {
  const totalWeight = candidates.reduce((sum, c) => sum + c.weight, 0);
  if (totalWeight === 0) return candidates;
  
  return candidates.map(c => ({
    ...c,
    weight: c.weight / totalWeight,
  }));
}

/**
 * Format planner output for display to user
 */
export function formatPlannerExplanation(plan: PlannerOutput): string {
  let explanation = `🎯 **Search Strategy**: ${plan.queryIntent}\n\n`;
  
  if (plan.budget) {
    const budgetStr = plan.budget.max 
      ? `₹${plan.budget.min || 0} - ₹${plan.budget.max}`
      : `₹${plan.budget.min || 0}+`;
    explanation += `💰 Budget: ${budgetStr}\n`;
  }
  
  if (plan.priorities.length > 0) {
    explanation += `🔍 Key priorities: ${plan.priorities.join(', ')}\n`;
  }
  
  if (plan.brands?.preferred && plan.brands.preferred.length > 0) {
    explanation += `🏷️  Preferred brands: ${plan.brands.preferred.join(', ')}\n`;
  }
  
  explanation += `\n📋 Searching with ${plan.candidateQueries.length} optimized queries:\n`;
  plan.candidateQueries.forEach((cq, i) => {
    const weightPct = Math.round(cq.weight * 100);
    explanation += `  ${i + 1}. "${cq.q}" (priority: ${weightPct}%)\n`;
    if (cq.reason) {
      explanation += `     → ${cq.reason}\n`;
    }
  });
  
  if (plan.confidence < 0.6) {
    explanation += `\n⚠️  Low confidence (${Math.round(plan.confidence * 100)}%) - results may need refinement\n`;
  }
  
  return explanation;
}
