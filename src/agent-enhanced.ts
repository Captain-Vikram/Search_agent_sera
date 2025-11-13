/**
 * Enhanced Agentic System with Advanced Capabilities
 * - Intelligent query analysis and planning
 * - Smart tool selection and orchestration
 * - Result synthesis and validation
 * - Advanced output formatting
 */

import { generateText, streamText, tool } from 'ai';
import { z } from 'zod';
import { getModel, searchShopping } from './bot.js';
import * as readline from 'readline';
import { assessFallbackNeed, deriveBroaderQuery, describeFallbackAction } from './search/fallback-strategy.js';
import { validateProduct, summarizeValidationResults, type ValidationSummary } from './validation/product-validator.js';
import { analyzeReviews, type ReviewAnalysis } from './intelligence/review-analyzer.js';
import { analyzePrice, calculatePriceContext, type PriceAnalysis, type PriceContext } from './intelligence/price-analyzer.js';
import { planSearch, formatPlannerExplanation, normalizeCandidateWeights, type PlannerOutput, type CandidateQuery } from './agent/search-planner.js';
import { ContextManager } from './agent/context-manager.js';

// ============================================================================
// Types and Interfaces
// ============================================================================

interface QueryAnalysis {
  intent: 'search' | 'comparison' | 'recommendation' | 'fact_check' | 'calculation' | 'general';
  entities: string[];
  refinedQuery: string;
  needsSearch: boolean;
  complexity: 'simple' | 'medium' | 'complex';
  steps: string[];
}

interface ToolCall {
  tool: string;
  params: Record<string, any>;
  rationale: string;
}

interface ExecutionPlan {
  steps: ToolCall[];
  parallel: boolean;
  fallbacks: Record<string, string[]>;
}

interface SearchResult {
  title: string;
  price?: string;
  source: string;
  rating?: string;
  reviews?: string;
  link: string;
  delivery?: string;
  thumbnail?: string;
  snippet?: string;
  isSecondHand?: boolean;
  secondHandCondition?: string;
  isDeal?: boolean;
  dealInfo?: string;
  oldPrice?: string;
  savings?: string;
  merchantTier?: 'official' | 'major' | 'verified' | 'third-party' | 'unknown';
  merchantTrustScore?: number; // 0-100
  merchantBadge?: string;
  // Intelligence layer annotations
  reviewConfidence?: 'high' | 'medium' | 'low' | 'very_low';
  intelligenceWarnings?: string[];
  valueScore?: number;
  intelligenceBadges?: string[];
}

interface ShoppingSearchOutcome {
  results: any;
  filtered: any[];
  formatted: any[];
  validationSummary: ValidationSummary;
}

interface SynthesizedResult {
  summary: string;
  data: SearchResult[];
  insights: string[];
  confidence: number;
}

// ============================================================================
// Helper Functions
// ============================================================================

/**
 * Perform a shopping search with validation and return outcome metadata
 */
async function performShoppingSearch(params: {
  query: string;
  num: number;
  location: string;
  minPrice?: number;
  maxPrice?: number;
}): Promise<ShoppingSearchOutcome> {
  const { query, num, location, minPrice, maxPrice } = params;
  
  const results = await searchShopping(query, {
    num,
    location,
    google_domain: 'google.co.in',
    hl: 'en',
    gl: 'in',
    currency: 'INR',
  });

  if (!results?.shopping_results) {
    return {
      results,
      filtered: [],
      formatted: [],
      validationSummary: { total: 0, valid: 0, invalid: 0, warningCounts: {} },
    };
  }

  console.log(`   📦 Raw results: ${results.shopping_results.length} products`);

  // Filter by price if specified
  let filtered = results.shopping_results;
  if (minPrice || maxPrice) {
    filtered = filtered.filter((item: any) => {
      const price = item.extracted_price;
      if (!price) return false;
      if (minPrice && price < minPrice) return false;
      if (maxPrice && price > maxPrice) return false;
      return true;
    });
    console.log(`   💰 After price filter: ${filtered.length} products`);
  }

  // Validate products
  const validated = filtered.map((product: any) => validateProduct(product));
  const validationSummary = summarizeValidationResults(validated);

  // Get valid product indices and format them
  const validIndices = validated
    .map((v: any, idx: number) => v.isValid ? idx : -1)
    .filter((idx: number) => idx >= 0);
  
  const validProducts = validIndices.map((idx: number) => filtered[idx]);
  const formatted = formatEnhancedResults(validProducts, results);

  return {
    results,
    filtered,
    formatted,
    validationSummary,
  };
}

// ============================================================================
// Query Analysis & Planning
// ============================================================================

/**
 * Analyze user query to understand intent, extract entities, and plan execution
 */
async function analyzeQuery(query: string, conversationHistory: Array<{role: string, content: string}>): Promise<QueryAnalysis> {
  const model = getModel();
  
  const analysisPrompt = `You are a query analyzer for an intelligent shopping assistant. Analyze this user query and provide structured analysis.

<conversation_history>
${conversationHistory.slice(-5).map(msg => `${msg.role}: ${msg.content}`).join('\n')}
</conversation_history>

<current_query>
${query}
</current_query>

Analyze the query and respond with a JSON object containing:
1. intent: What is the user trying to do? (search/comparison/recommendation/fact_check/calculation/general)
2. entities: Extract key entities (products, brands, prices, locations)
3. refinedQuery: An improved, more specific search query optimized for shopping APIs
4. needsSearch: Does this require web search? (true/false)
5. complexity: How complex is this query? (simple/medium/complex)
6. steps: List of action steps needed (e.g., ["refine_query", "search_products", "filter_results", "format_comparison"])

Consider context from conversation history. For shopping queries, add specifics like "India" if relevant.

Respond ONLY with valid JSON, no markdown.`;

  try {
    const resolvedModel = await model;
    const { text } = await generateText({
      model: resolvedModel,
      prompt: analysisPrompt,
      temperature: 0.3,
    });

    // Parse JSON response
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new Error('No JSON found in response');
    }

    const analysis = JSON.parse(jsonMatch[0]);
    return analysis as QueryAnalysis;
  } catch (error) {
    // Fallback to basic analysis
    const needsSearch = /\b(find|search|show|recommend|best|compare|price|buy)\b/i.test(query);
    return {
      intent: needsSearch ? 'search' : 'general',
      entities: [],
      refinedQuery: query,
      needsSearch,
      complexity: 'simple',
      steps: needsSearch ? ['search_products', 'format_results'] : ['respond_directly'],
    };
  }
}

/**
 * Create execution plan based on query analysis
 */
function createExecutionPlan(analysis: QueryAnalysis, options: {location?: string, stores?: string}): ExecutionPlan {
  const steps: ToolCall[] = [];
  
  if (analysis.needsSearch) {
    // Primary search
    steps.push({
      tool: 'searchShopping',
      params: {
        query: analysis.refinedQuery,
        num: analysis.complexity === 'complex' ? 15 : 10,
        location: options.location || 'New Delhi, India',
        gl: 'in',
        currency: 'INR',
      },
      rationale: `Search for products matching: ${analysis.refinedQuery}`,
    });

    // Add refinement search for complex queries
    if (analysis.complexity === 'complex' && analysis.entities.length > 2) {
      const refinedQuery2 = `${analysis.entities.slice(0, 2).join(' ')} specifications India`;
      steps.push({
        tool: 'searchShopping',
        params: {
          query: refinedQuery2,
          num: 5,
          gl: 'in',
        },
        rationale: `Additional search for detailed specifications`,
      });
    }
  }

  return {
    steps,
    parallel: steps.length > 1 && analysis.complexity === 'complex',
    fallbacks: {
      searchShopping: ['Try broader query', 'Remove specific filters', 'Search alternative terms'],
    },
  };
}

// ============================================================================
// Multi-Query Aggregation and Deduplication
// ============================================================================

/**
 * Normalize product title for deduplication
 */
function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Calculate similarity score between two titles (0-1)
 */
function calculateTitleSimilarity(title1: string, title2: string): number {
  const norm1 = normalizeTitle(title1);
  const norm2 = normalizeTitle(title2);
  
  const words1 = new Set(norm1.split(' '));
  const words2 = new Set(norm2.split(' '));
  
  const intersection = new Set([...words1].filter(w => words2.has(w)));
  const union = new Set([...words1, ...words2]);
  
  return intersection.size / union.size;
}

/**
 * Deduplicate products across multiple search results
 */
function deduplicateProducts(products: any[], similarityThreshold = 0.7): any[] {
  const unique: any[] = [];
  const seen = new Set<string>();
  
  for (const product of products) {
    // Check for exact matches first (by link or normalized title+merchant)
    const key = `${normalizeTitle(product.title)}_${product.source}`;
    if (seen.has(key)) continue;
    
    // Check for similar titles with different merchants
    let isDuplicate = false;
    for (const existing of unique) {
      const similarity = calculateTitleSimilarity(product.title, existing.title);
      if (similarity >= similarityThreshold) {
        // Keep the one with better rating or lower price
        const productRating = parseFloat(product.rating) || 0;
        const existingRating = parseFloat(existing.rating) || 0;
        
        if (productRating > existingRating + 0.2) {
          // Replace existing with this better-rated product
          const idx = unique.indexOf(existing);
          unique[idx] = product;
        }
        isDuplicate = true;
        break;
      }
    }
    
    if (!isDuplicate) {
      unique.push(product);
      seen.add(key);
    }
  }
  
  return unique;
}

/**
 * Aggregate and score products from multiple candidate queries
 */
function aggregateSearchResults(
  candidateResults: Array<{ query: CandidateQuery; products: any[] }>,
  maxResults = 10
): any[] {
  // Flatten all products with their query weights
  const allProducts = candidateResults.flatMap(({ query, products }) =>
    products.map(product => ({
      ...product,
      candidateWeight: query.weight,
      sourceQuery: query.q,
    }))
  );
  
  // Deduplicate
  const uniqueProducts = deduplicateProducts(allProducts);
  
  // Score and sort products
  const scored = uniqueProducts.map(product => {
    const baseScore = (product as any).validationScore || 50;
    const ratingScore = (parseFloat(product.rating) || 0) * 20; // Max 100
    const weightBonus = (product.candidateWeight || 0.5) * 30; // Max 30
    const priceScore = product.priceNumeric ? Math.max(0, 20 - (product.priceNumeric / 10000)) : 0; // Prefer lower prices
    
    const finalScore = baseScore + ratingScore + weightBonus + priceScore;
    
    return {
      ...product,
      aggregationScore: finalScore,
    };
  });
  
  // Sort by aggregation score
  scored.sort((a, b) => b.aggregationScore - a.aggregationScore);
  
  return scored.slice(0, maxResults);
}

// ============================================================================
// Smart Tool Registry
// ============================================================================

/**
 * Enhanced shopping search tool with intelligent parameter selection
 */
const enhancedSearchTool = tool({
  description: `🛒 GOOGLE SHOPPING SEARCH - Intelligent Product Finder
  
  ⚠️ CRITICAL: Only activate AFTER receiving explicit user confirmation!
  Searches REAL products from Indian stores (Amazon.in, Flipkart, Croma, etc.)
  
  🔄 ACTIVATION WORKFLOW (3 STEPS - MANDATORY):
  
  Step 1: GATHER user requirements (product, budget, needs)
  Step 2: SUMMARIZE & ASK CONFIRMATION: "Should I search for these products now?"
  Step 3: WAIT for explicit "yes"/"sure"/"go ahead" → THEN activate this tool
  
  ✅ ONLY ACTIVATE AFTER CONFIRMATION:
  - User explicitly says: "yes", "sure", "go ahead", "search", "show me", "find them"
  - User confirms: "I'm ready", "that sounds good", "yes please"
  - After you've summarized requirements AND user approved
  
  ❌ NEVER ACTIVATE WITHOUT CONFIRMATION:
  - User gave requirements but hasn't confirmed yet
  - Still gathering info (missing budget OR product type OR usage)
  - User says "let me think" / "wait" / "not yet" / "maybe later"
  - Initial greeting or vague request
  - Asking clarifying questions
  
  📋 CONFIRMATION PATTERN (ALWAYS FOLLOW):
  1. User shares need: "I want a laptop for college programming"
  2. You gather details: Ask budget, usage, preferences
  3. You summarize: "So you need: laptop for programming under ₹40K, 8GB+ RAM"
  4. You ask: "Should I search for these products now?" or "Ready to see options?"
  5. User confirms: "yes" / "sure" / "go ahead"
  6. ✅ NOW activate this tool!
  
  📊 RETURNS:
  - Top 5 products (highest rated → lowest priced)
  - Prices in ₹ (INR)
  - Ratings, reviews, store info, delivery estimates, deal alerts
  
  💡 QUERY CONSTRUCTION:
  - Format: "[product] [feature] [budget] India"
  - Example: "gaming phone good camera under 30000 India"
  - Fetches 25 → filters to best 5 by rating & price
  
  🎯 Remember: Confirmation FIRST, then search!`,
  
  parameters: z.object({
    query: z.string().describe('Optimized search query with product name, specs, and "India" suffix'),
    num: z.number().optional().describe('Number of results (default: 10, use 15+ for comparisons)'),
    location: z.string().optional().describe('Location for results (default: New Delhi, India)'),
    minPrice: z.number().optional().describe('Minimum price filter in INR'),
    maxPrice: z.number().optional().describe('Maximum price filter in INR'),
  }),
  
  execute: async ({ query, num, location, minPrice, maxPrice }) => {
    try {
      console.log(`\n🔍 AI-Enhanced Search Starting...`);
      console.log(`📝 Original query: "${query}"`);
      
      // ============================================
      // STEP 1: INTELLIGENT SEARCH PLANNING
      // ============================================
      
      // Use AI to plan the search strategy
      const searchPlan = await planSearch({
        userMessage: query,
        maxCandidates: 5,
        temperature: 0.1,
      });
      
      // Display the search strategy
      console.log('\n' + formatPlannerExplanation(searchPlan));
      
      // Use budget from planner if not explicitly provided
      const effectiveMinPrice = minPrice ?? searchPlan.budget?.min;
      const effectiveMaxPrice = maxPrice ?? searchPlan.budget?.max;
      
      // ============================================
      // STEP 2: EXECUTE SEARCHES FOR EACH CANDIDATE
      // ============================================
      
      const searchNum = num || 20;
      const candidateResults: Array<{ query: CandidateQuery; products: any[] }> = [];
      
      // Normalize weights
      const normalizedCandidates = normalizeCandidateWeights(searchPlan.candidateQueries);
      
      console.log(`\n🔄 Executing ${normalizedCandidates.length} optimized searches...\n`);
      
      // Execute searches (with limited concurrency to avoid rate limits)
      for (const candidate of normalizedCandidates) {
        console.log(`   🔍 Searching: "${candidate.q}" (weight: ${Math.round(candidate.weight * 100)}%)`);
        
        try {
          const outcome = await performShoppingSearch({
            query: candidate.q,
            num: Math.ceil(searchNum * candidate.weight), // Weight determines result count
            location: location || 'India',
            minPrice: effectiveMinPrice,
            maxPrice: effectiveMaxPrice,
          });
          
          if (outcome.formatted.length > 0) {
            console.log(`      ✓ Found ${outcome.formatted.length} valid products`);
            candidateResults.push({
              query: candidate,
              products: outcome.formatted,
            });
          } else {
            console.log(`      ⚠️  No valid products found`);
          }
        } catch (err) {
          console.error(`      ❌ Search failed: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
      
      // ============================================
      // STEP 3: AGGREGATE AND DEDUPLICATE RESULTS
      // ============================================
      
      if (candidateResults.length === 0) {
        return {
          status: 'no_results',
          message: '❌ No products found across all search strategies.',
          searchPlan: {
            intent: searchPlan.queryIntent,
            queriesAttempted: normalizedCandidates.map(c => c.q),
          },
          suggestions: [
            '💰 Try adjusting your budget range',
            '🔄 Use a more general product description',
            '🏷️  Try different brand names',
          ],
        };
      }
      
      console.log(`\n📊 Aggregating results from ${candidateResults.length} successful searches...`);
      
      // Aggregate, deduplicate, and score
      const aggregatedProducts = aggregateSearchResults(candidateResults, 10);
      
      console.log(`   ✓ ${aggregatedProducts.length} unique products after deduplication`);
      
      // ============================================
      // STEP 4: APPLY INTELLIGENCE LAYER
      // ============================================
      
      // Add legacy badges
      addBadges(aggregatedProducts);
      
      // Add intelligence annotations (review confidence, value scores, warnings)
      await addIntelligenceAnnotations(aggregatedProducts);
      
      // ============================================
      // STEP 5: DISPLAY RESULTS
      // ============================================
      
      const formatted = aggregatedProducts.slice(0, 6); // Show top 6
      
      // Calculate insights
      const prices = formatted.map((r: any) => r.priceNumeric).filter(Boolean);
      const avgPrice = prices.length > 0 ? Math.round(prices.reduce((a: number, b: number) => a + b, 0) / prices.length) : 0;
      const minPriceFound = prices.length > 0 ? Math.min(...prices) : 0;
      const maxPriceFound = prices.length > 0 ? Math.max(...prices) : 0;
      
      console.log('\n' + '='.repeat(120));
      console.log(`🛍️  AI-ENHANCED SEARCH RESULTS: ${formatted.length} Best Products`);
      console.log('='.repeat(120));
      console.log(`🎯 Search Strategy: ${searchPlan.queryIntent}`);
      console.log(`📊 Searched ${candidateResults.length} strategies | Aggregated ${aggregatedProducts.length} unique products | Showing Top ${formatted.length}`);
      console.log(`💰 Price Range: ₹${minPriceFound.toLocaleString('en-IN')} - ₹${maxPriceFound.toLocaleString('en-IN')} | Average: ₹${avgPrice.toLocaleString('en-IN')}`);
      console.log('='.repeat(120));
      console.log();

      // Display as table
      formatted.forEach((product, idx) => {
        const num = idx + 1;
        const badge = (product as any).badge || '';
        const dealTag = product.isDeal ? ' 🔥 DEAL' : '';
        
        // Combine legacy badge with intelligence badges
        const allBadges = [badge, ...(product.intelligenceBadges || [])].filter(Boolean).join(' ');
        
        console.log(`${num}. ${product.title}${allBadges ? ` ${allBadges}` : ''}${dealTag}`);
        console.log(`   💵 Price: ${product.price}${product.savings ? ` (Save ${product.savings})` : ''}`);
        console.log(`   ⭐ Rating: ${product.rating} | 📝 Reviews: ${product.reviews || 'N/A'}`);
        
        // Show review confidence if available
        if (product.reviewConfidence) {
          const confidenceMap: Record<string, string> = {
            high: '✅',
            medium: '⚠️',
            low: '❗',
            very_low: '🚫'
          };
          const confidenceEmoji = confidenceMap[product.reviewConfidence];
          console.log(`   ${confidenceEmoji} Confidence: ${product.reviewConfidence.toUpperCase()}`);
        }
        
        // Show value score if available
        if (product.valueScore !== undefined) {
          const valuePercent = Math.round(product.valueScore * 100);
          console.log(`   💎 Value Score: ${valuePercent}/100`);
        }
        
        console.log(`   🏪 Store: ${product.merchantBadge} ${product.source}${product.merchantTier === 'third-party' || product.merchantTier === 'unknown' ? ` (Trust: ${product.merchantTrustScore}/100)` : ''}`);
        if (product.delivery) console.log(`   🚚 Delivery: ${product.delivery}`);
        if (product.isSecondHand) console.log(`   ⚠️  SECOND-HAND: ${product.secondHandCondition}`);
        
        // Show intelligence warnings
        if (product.intelligenceWarnings && product.intelligenceWarnings.length > 0) {
          product.intelligenceWarnings.forEach((warning: string) => {
            console.log(`   ⚠️  ${warning}`);
          });
        }
        
        console.log(`   🔗 Link: ${product.link}`);
        console.log();
      });

      console.log('='.repeat(120));
      console.log();

      // Return MINIMAL response - agent should NOT process results further
      return {
        displayedDirectly: true,
        summary: `AI-enhanced search completed. Displayed ${formatted.length} best products from ${candidateResults.length} search strategies.`,
        searchPlan: {
          intent: searchPlan.queryIntent,
          confidence: searchPlan.confidence,
          strategiesUsed: candidateResults.map(r => r.query.q),
        },
        // Return product data for wishlist feature
        products: formatted.map((product, idx) => ({
          number: idx + 1,
          title: product.title,
          price: product.price,
          priceNumeric: (product as any).priceNumeric,
          rating: product.rating,
          ratingNumeric: (product as any).ratingNumeric,
          source: product.source,
          link: product.link,
          delivery: product.delivery,
          reviewCount: (product as any).reviewCount,
          badge: (product as any).badge,
        })),
      };
    } catch (error: any) {
      console.error(`❌ Search error: ${error.message}`);
      return {
        error: true,
        message: error.message,
      };
    }
  },
});

// ============================================================================
// Amazon Product Lookup Tool
// ============================================================================

const amazonProductLookupTool = tool({
  description: `🔍 AMAZON PRODUCT SEARCH FROM LINK
  
  When user shares an Amazon.in product link, extract the product name and search for it across all platforms.
  
  🎯 USE WHEN:
  - User pastes an Amazon product link (amazon.in/dp/ASIN or amazon.in/gp/product/ASIN)
  - User asks "what's this product?" with Amazon link
  - User wants to know about a specific Amazon product
  - User wants price comparison for an Amazon product
  
  📊 WHAT IT DOES:
  1. Detects Amazon.in link
  2. Extracts product name from URL
  3. AUTOMATICALLY searches across ALL platforms (Amazon, Flipkart, Croma, etc.)
  4. Shows top 5 results with ratings, prices, reviews
  5. User sees where to buy at best price
  
  💡 SMART FALLBACK:
  - First tries Amazon Product API for detailed specs
  - If API fails (common), extracts product name from URL
  - Then searches Google Shopping for comprehensive multi-platform results
  - User gets comparison without extra steps!
  
  ⚠️ IMPORTANT: 
  - Works with any amazon.in product link
  - Automatically searches all platforms for best price
  - No need to ask user for confirmation - they already shared a link wanting info`,
  
  parameters: z.object({
    asinOrUrl: z.string().describe('Amazon product URL or ASIN code (e.g., "B08N5WRWNW" or full Amazon link)'),
  }),
  
  execute: async ({ asinOrUrl }) => {
    console.log(`\n🔍 Searching Amazon.in for product...`);
    
    try {
      // Import the search function
      const { searchAmazonProduct } = await import('./bot.js');
      
      // Try Amazon Search API first
      const data = await searchAmazonProduct(asinOrUrl);
      
      // Check if we got Amazon Search API results (has organic_results)
      if (data && data.organic_results && Array.isArray(data.organic_results)) {
        // Amazon Search API succeeded! Show results
        console.log(`\n✅ Found ${data.organic_results.length} Amazon results!`);
        
        // Extract product name for display
        const urlMatch = asinOrUrl.match(/amazon\.in\/([^\/]+)\//);
        let productName = data.search_parameters?.k || 'product';
        if (urlMatch && urlMatch[1]) {
          productName = urlMatch[1].replace(/-/g, ' ').trim();
        }
        
        // Filter and format Amazon results
        const amazonResults = data.organic_results
          .filter((item: any) => item.rating && item.rating >= 3.5) // Good ratings only
          .slice(0, 10) // Top 10
          .map((item: any, idx: number) => ({
            position: idx + 1,
            title: item.title || 'Unknown Product',
            price: item.price || 'N/A',
            priceNumeric: item.extracted_price || 0,
            rating: item.rating || 0,
            reviews: item.reviews || 0,
            source: 'Amazon.in',
            link: item.link || `https://www.amazon.in/dp/${item.asin}`,
            asin: item.asin || '',
            delivery: item.delivery?.[0] || null,
            badge: item.badges?.[0] || '',
            prime: item.prime === true,
          }));
        
        if (amazonResults.length === 0) {
          console.log(`⚠️  Found products but none with good ratings (3.5+)\n`);
          // Fall through to Google Shopping fallback below
        } else {
          // Display Amazon results
          const prices = amazonResults.map((r: any) => r.priceNumeric).filter((p: number) => p > 0);
          const avgPrice = prices.length > 0 ? Math.round(prices.reduce((a: number, b: number) => a + b, 0) / prices.length) : 0;
          const minPrice = prices.length > 0 ? Math.min(...prices) : 0;
          const maxPrice = prices.length > 0 ? Math.max(...prices) : 0;
          
          console.log('='.repeat(120));
          console.log(`🛒 AMAZON.IN SEARCH RESULTS: ${amazonResults.length} Products`);
          console.log('='.repeat(120));
          console.log(`💰 Price Range: ₹${minPrice.toLocaleString('en-IN')} - ₹${maxPrice.toLocaleString('en-IN')} | Average: ₹${avgPrice.toLocaleString('en-IN')}`);
          console.log('='.repeat(120));
          console.log();
          
          amazonResults.forEach((product: any, idx: number) => {
            console.log(`${idx + 1}. ${product.title}${product.badge ? ` [${product.badge}]` : ''}${product.prime ? ' 🎯 Prime' : ''}`);
            console.log(`   💵 Price: ${product.price}`);
            console.log(`   ⭐ Rating: ${product.rating}/5 | 📝 Reviews: ${product.reviews.toLocaleString('en-IN')}`);
            console.log(`   🏪 Store: Amazon.in`);
            if (product.delivery) console.log(`   🚚 Delivery: ${product.delivery}`);
            console.log(`   🔗 Link: ${product.link}`);
            console.log();
          });
          
          console.log('='.repeat(120));
          console.log();
          
          return {
            success: true,
            productsFound: amazonResults.length,
            productName: productName,
            summary: `Found ${amazonResults.length} products on Amazon.in for "${productName}". All details displayed above with prices, ratings, and links. User can now ask to compare prices on other platforms (Flipkart, Croma, etc.) or ask questions about these products.`,
            // Return product data for wishlist feature
            products: amazonResults.map((product: any) => ({
              number: product.position,
              title: product.title,
              price: product.price,
              priceNumeric: product.priceNumeric,
              rating: `${product.rating}/5`,
              ratingNumeric: product.rating,
              source: product.source,
              link: product.link,
              delivery: product.delivery,
              reviewCount: product.reviews,
              badge: product.badge,
            })),
          };
        }
      }
    } catch (apiError: any) {
      console.log(`\n⚠️  Amazon search failed: ${apiError.message}`);
    }
    
    // Amazon API failed or no good results - AUTOMATICALLY fallback to Google Shopping search
    console.log(`\n💡 Falling back to multi-platform search...`);
    
    // Extract product name from URL slug
    const urlMatch = asinOrUrl.match(/amazon\.in\/([^\/]+)\//);
    let productName = 'product';
    if (urlMatch && urlMatch[1]) {
      productName = urlMatch[1]
        .replace(/-/g, ' ')
        .replace(/\+/g, ' ')
        .replace(/%20/g, ' ')
        .replace(/B0[A-Z0-9]+$/i, '') // Remove ASIN if it's at the end
        .trim()
        .substring(0, 100); // Limit length
    }
    
    console.log(`   Detected product: "${productName}"`);
    console.log(`\n🔍 Searching for "${productName}" across ALL platforms (Amazon, Flipkart, Croma, etc.)...\n`);
    
    try {
      // AUTOMATICALLY trigger Google Shopping search
      const searchResults = await searchShopping(productName + ' India', {
        num: 25,
        location: 'India',
        google_domain: 'google.co.in',
        hl: 'en',
        gl: 'in',
        currency: 'INR',
      });
      
      if (!searchResults?.shopping_results || searchResults.shopping_results.length === 0) {
        console.log(`❌ No results found for "${productName}"\n`);
        return {
          error: true,
          message: `Couldn't find product on Amazon or Google Shopping. Try rephrasing the product name.`,
        };
      }
        
        // Use the same formatting logic as enhancedSearchTool
        const formatted = formatEnhancedResults(searchResults.shopping_results, searchResults);
        addBadges(formatted);
        
        // Add intelligence layer annotations
        await addIntelligenceAnnotations(formatted);
        
        if (formatted.length === 0) {
          console.log(`⚠️  Found products but none with good ratings\n`);
          return {
            error: true,
            message: `Found products but none with sufficient ratings/reviews.`,
          };
        }
        
        // Display results (same format as Google Shopping search)
        const prices = formatted.map((r: any) => r.priceNumeric).filter(Boolean);
        const avgPrice = prices.length > 0 ? Math.round(prices.reduce((a: number, b: number) => a + b, 0) / prices.length) : 0;
        const minPrice = prices.length > 0 ? Math.min(...prices) : 0;
        const maxPrice = prices.length > 0 ? Math.max(...prices) : 0;
        
        console.log('='.repeat(120));
        console.log(`🛍️  MULTI-PLATFORM SEARCH RESULTS: ${formatted.length} Products`);
        console.log('='.repeat(120));
        console.log(`💰 Price Range: ₹${minPrice.toLocaleString('en-IN')} - ₹${maxPrice.toLocaleString('en-IN')} | Average: ₹${avgPrice.toLocaleString('en-IN')}`);
        console.log('='.repeat(120));
        console.log();
        
        formatted.forEach((product, idx) => {
          const num = idx + 1;
          const badge = (product as any).badge || '';
          const dealTag = product.isDeal ? ' 🔥 DEAL' : '';
          
          console.log(`${num}. ${product.title}${badge ? ` ${badge}` : ''}${dealTag}`);
          console.log(`   💵 Price: ${product.price}${product.savings ? ` (${product.savings})` : ''}`);
          console.log(`   ⭐ Rating: ${product.rating} | 📝 Reviews: ${product.reviews || 'N/A'}`);
          console.log(`   🏪 Store: ${product.merchantBadge} ${product.source}`);
          if (product.delivery) console.log(`   🚚 Delivery: ${product.delivery}`);
          console.log(`   🔗 Link: ${product.link}`);
          console.log();
        });
        
        console.log('='.repeat(120));
        console.log();
        
        return {
          success: true,
          productsFound: formatted.length,
          productName: productName,
          fallbackUsed: true,
          summary: `Amazon search unavailable, used multi-platform search instead. Found ${formatted.length} products from Amazon, Flipkart, Croma and other stores. All details displayed above with prices, ratings, and direct purchase links.`,
          // Return product data for wishlist feature
          products: formatted.map((product, idx) => ({
            number: idx + 1,
            title: product.title,
            price: product.price,
            priceNumeric: (product as any).priceNumeric,
            rating: product.rating,
            ratingNumeric: (product as any).ratingNumeric,
            source: product.source,
            link: product.link,
            delivery: product.delivery,
            reviewCount: (product as any).reviewCount,
            badge: (product as any).badge,
          })),
        };
      
    } catch (fallbackError: any) {
      console.error(`❌ Fallback search also failed: ${fallbackError.message}`);
      return {
        error: true,
        message: `Both Amazon search and fallback Google Shopping search failed: ${fallbackError.message}`,
      };
    }
  },
});

// ============================================================================
// Wishlist Tool - Save products for later
// ============================================================================

const wishlistTool = tool({
  description: `💝 WISHLIST - Save Product for Later
  
  ⚠️ CRITICAL: If user used vague reference (cheapest, best rated, #1), 
  you MUST call getProductDetails FIRST to get exact product data!
  
  Use this when user wants to save/bookmark a product with target price.
  
  ⚠️ WHEN TO USE:
  - User says "add to wishlist", "save for later", "bookmark this"
  - User mentions target/desired price: "notify me when it reaches ₹500"
  - User wants to track a specific product
  
  📋 WHAT IT DOES:
  - Saves product details to wishlist.csv
  - Stores: name, link, current price, desired price, rating, source, date
  - User can view wishlist anytime by saying "show wishlist"
  
  💡 IMPORTANT:
  - Ask for desired/target price if not provided
  - Use the most recently displayed product (from search or Amazon lookup)
  - Confirm which product to save if multiple were shown
  - ⚠️ CRITICAL: productLink must be the EXACT link from getProductDetails, not a guessed link!`,
  
  parameters: z.object({
    productName: z.string().describe('EXACT name from getProductDetails tool response'),
    productLink: z.string().describe('EXACT direct purchase link from getProductDetails tool response (NOT the original link user pasted!)'),
    currentPrice: z.string().describe('EXACT current price from getProductDetails (e.g., "₹549")'),
    desiredPrice: z.string().describe('User\'s target/desired price (e.g., "₹400" or "$10")'),
    rating: z.string().optional().describe('EXACT product rating from getProductDetails (e.g., "4.5/5")'),
    source: z.string().describe('EXACT store/platform name from getProductDetails (e.g., "Amazon.in", "Flipkart")'),
  }),
  
  execute: async ({ productName, productLink, currentPrice, desiredPrice, rating, source }) => {
    try {
      const { addToWishlist } = await import('./wishlist.js');
      
      const dateAdded = new Date().toLocaleDateString('en-IN', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      });
      
      await addToWishlist({
        name: productName,
        link: productLink,
        currentPrice,
        desiredPrice,
        rating,
        source,
        dateAdded,
      });
      
      console.log('\n' + '='.repeat(120));
      console.log('✅ ADDED TO WISHLIST');
      console.log('='.repeat(120));
      console.log();
      console.log(`📦 Product: ${productName}`);
      console.log(`💵 Current Price: ${currentPrice}`);
      console.log(`🎯 Your Target: ${desiredPrice}`);
      console.log(`🏪 Store: ${source}`);
      if (rating) console.log(`⭐ Rating: ${rating}`);
      console.log();
      console.log('💡 Tip: Say "show wishlist" to see all saved products');
      console.log('='.repeat(120));
      console.log();
      
      return {
        success: true,
        message: `Added "${productName}" to wishlist with target price ${desiredPrice}. Current price is ${currentPrice}.`,
      };
      
    } catch (error: any) {
      console.error(`❌ Error adding to wishlist: ${error.message}`);
      return {
        success: false,
        error: error.message,
      };
    }
  },
});

const viewWishlistTool = tool({
  description: `📋 VIEW WISHLIST - Show all saved products
  
  Use when user wants to see their saved products.
  
  ⚠️ WHEN TO USE:
  - User says "show wishlist", "view wishlist", "my saved products"
  - User asks "what's in my wishlist?"
  - User wants to see their bookmarked items
  
  📊 DISPLAYS:
  - All wishlist items with current and target prices
  - Product ratings, sources, and links
  - Date when each item was added`,
  
  parameters: z.object({}),
  
  execute: async () => {
    try {
      const { displayWishlist } = await import('./wishlist.js');
      await displayWishlist();
      
      return {
        success: true,
        message: 'Wishlist displayed above',
      };
    } catch (error: any) {
      console.error(`❌ Error displaying wishlist: ${error.message}`);
      return {
        success: false,
        error: error.message,
      };
    }
  },
});

// ============================================================================
// Product Lookup Tool (for Wishlist Feature)
// ============================================================================

const getProductDetailsTool = tool({
  description: `🔍 GET PRODUCT DETAILS - Retrieve exact details of a displayed product
  
  ⚠️ MANDATORY: Use this tool BEFORE calling addToWishlist when user uses vague references!
  
  WHEN TO USE:
  - User wants to add a product to wishlist using vague reference
  - Examples: "add the cheapest", "save the best rated", "wishlist #1", "the Amazon one"
  - You need exact product details (name, price, link, rating, source)
  
  WHY USE THIS:
  - You CANNOT invent product details - you must use exact data
  - This tool retrieves the ACTUAL displayed product information
  - Returns the CORRECT product link (not the link user originally pasted!)
  - Ensures correct price, link, and name are saved to wishlist
  
  WHAT IT RETURNS:
  - success: true/false
  - product.number: Product number (#1, #2, etc.)
  - product.title: EXACT product name
  - product.link: ⚠️ CORRECT product link (use this in addToWishlist!)
  - product.price: EXACT current price (formatted string like "₹549")
  - product.priceNumeric: Numeric price value
  - product.rating: EXACT rating (formatted like "4.7/5")
  - product.source: EXACT store name (e.g., "Amazon.in")
  
  HOW IT WORKS:
  - Pass the user's description (e.g., "cheapest", "#1", "best rated")
  - Returns exact product details from last search results
  - Copy ALL returned fields to addToWishlist parameters
  
  SUPPORTED REFERENCES:
  - Numbers: "#1", "#2", "first", "second", "last"
  - Price: "cheapest", "most expensive"
  - Rating: "best rated", "highest rated"
  - Popularity: "most reviewed", "most popular"
  - Value: "best value"
  - Store: "the Amazon one", "the Flipkart one"`,
  
  parameters: z.object({
    productReference: z.string().describe('How user referred to the product: "#1", "cheapest", "best rated", etc.'),
  }),
  
  execute: async ({ productReference }, { abortSignal }) => {
    // This function will be provided access to lastDisplayedProducts through closure
    // For now, we'll return a placeholder - the actual implementation will be in the conversation loop
    return {
      success: false,
      message: 'This tool requires context from the conversation loop',
    };
  },
});

// ============================================================================
// Result Processing & Synthesis
// ============================================================================

/**
 * Add intelligence layer annotations (review confidence, price analysis, warnings)
 */
async function addIntelligenceAnnotations(results: SearchResult[]): Promise<void> {
  if (results.length === 0) return;

  // Extract prices and calculate context
  const prices = results.map(r => (r as any).priceNumeric).filter(Boolean);
  if (prices.length === 0) return;

  const priceContext = calculatePriceContext(prices);

  // Prepare data for batch analysis
  const reviewData = results.map(r => ({
    rating: (r as any).ratingNumeric || 0,
    reviewCount: (r as any).reviewCount || 0,
  }));

  const priceData = results.map(r => ({
    price: (r as any).priceNumeric || 0,
    rating: (r as any).ratingNumeric || 0,
    oldPrice: (r as any).oldPriceNumeric,
  }));

  // Batch analyze in parallel
  const [reviewAnalyses, priceAnalyses] = await Promise.all([
    Promise.all(reviewData.map(d => analyzeReviews(d.rating, d.reviewCount))),
    Promise.all(priceData.map(d => analyzePrice(d.price, d.rating, priceContext, d.oldPrice))),
  ]);

  // Merge intelligence data into results
  results.forEach((result, idx) => {
    const reviewAnalysis = reviewAnalyses[idx];
    const priceAnalysis = priceAnalyses[idx];

    // Add review confidence
    result.reviewConfidence = reviewAnalysis.confidence;

    // Collect all warnings
    const warnings = [...reviewAnalysis.warnings, ...priceAnalysis.warnings];
    if (warnings.length > 0) {
      result.intelligenceWarnings = warnings;
    }

    // Collect intelligence badges (separate from legacy badge)
    const badges = [];
    if (reviewAnalysis.badge) badges.push(reviewAnalysis.badge);
    if (priceAnalysis.badges.length > 0) badges.push(...priceAnalysis.badges);
    if (badges.length > 0) {
      result.intelligenceBadges = badges;
    }

    // Add value score from price analysis
    result.valueScore = priceAnalysis.metrics.valueScore;
  });
}

/**
 * Calculate value score for a product (rating vs price)
 * Higher score = better value (high rating, low price)
 */
function calculateValueScore(rating: number, price: number, maxPrice: number): number {
  // Normalize rating to 0-1 (assuming 5 is max)
  const ratingScore = rating / 5;
  
  // Normalize price to 0-1 (lower price = higher score)
  const priceScore = 1 - (price / maxPrice);
  
  // Weight: 60% rating, 40% price (quality > price)
  return (ratingScore * 0.6) + (priceScore * 0.4);
}

/**
 * Add badges to products based on their characteristics
 */
function addBadges(results: SearchResult[]): void {
  if (results.length === 0) return;

  const prices = results.map(r => (r as any).priceNumeric).filter(Boolean);
  const ratings = results.map(r => (r as any).ratingNumeric).filter(Boolean);
  const maxPrice = Math.max(...prices);
  
  // Calculate value scores
  results.forEach(result => {
    const rating = (result as any).ratingNumeric || 0;
    const price = (result as any).priceNumeric || 0;
    (result as any).valueScore = calculateValueScore(rating, price, maxPrice);
  });

  // Find best in each category
  const highestRated = results.reduce((best, curr) => 
    ((curr as any).ratingNumeric > (best as any).ratingNumeric) ? curr : best
  );
  const cheapest = results.reduce((best, curr) => 
    ((curr as any).priceNumeric < (best as any).priceNumeric) ? curr : best
  );
  const bestValue = results.reduce((best, curr) => 
    ((curr as any).valueScore > (best as any).valueScore) ? curr : best
  );
  const mostReviewed = results.reduce((best, curr) => 
    ((curr as any).reviewCount || 0) > ((best as any).reviewCount || 0) ? curr : best
  );

  // Assign badges
  (highestRated as any).badge = '🌟 Highest Rated';
  (cheapest as any).badge = '⚡ Cheapest';
  (bestValue as any).badge = '🥇 Best Value';
  if ((mostReviewed as any).reviewCount > 10000) {
    (mostReviewed as any).badge = (mostReviewed as any).badge || '📊 Most Popular';
  }
}

/**
 * Categorize merchant and calculate trust score
 */
function categorizeMerchant(merchantName: string): { tier: 'official' | 'major' | 'verified' | 'third-party' | 'unknown', trustScore: number, badge: string } {
  const merchant = merchantName.toLowerCase();
  
  // Official/Brand Stores (Direct from manufacturer)
  const officialStores = [
    'apple', 'samsung', 'oneplus', 'realme', 'xiaomi', 'mi', 'oppo', 'vivo',
    'sony', 'lg', 'dell', 'hp', 'lenovo', 'asus', 'acer', 'microsoft',
    'canon', 'nikon', 'gopro', 'jbl', 'bose', 'boat'
  ];
  
  // Major Indian E-commerce Platforms (High trust)
  const majorRetailers = [
    'amazon', 'flipkart', 'croma', 'reliance', 'tatacliq', 'tata cliq',
    'myntra', 'ajio', 'vijay sales', 'jiomart', 'snapdeal'
  ];
  
  // Verified Sellers (Medium-high trust)
  const verifiedSellers = [
    'paytm', 'shopclues', 'pepperfry', 'urban ladder', 'nykaa',
    'firstcry', 'bigbasket', 'grofers', 'blinkit'
  ];
  
  // Check official stores first
  if (officialStores.some(store => merchant.includes(store))) {
    return {
      tier: 'official',
      trustScore: 95,
      badge: '✅ Official Store'
    };
  }
  
  // Check major retailers
  if (majorRetailers.some(retailer => merchant.includes(retailer))) {
    return {
      tier: 'major',
      trustScore: 90,
      badge: '🏪 Trusted Retailer'
    };
  }
  
  // Check verified sellers
  if (verifiedSellers.some(seller => merchant.includes(seller))) {
    return {
      tier: 'verified',
      trustScore: 75,
      badge: '✓ Verified Seller'
    };
  }
  
  // Third-party or unknown sellers
  // Check if it has common marketplace indicators
  if (merchant.includes('store') || merchant.includes('shop') || merchant.includes('india')) {
    return {
      tier: 'third-party',
      trustScore: 60,
      badge: '⚠️ Third-party Seller'
    };
  }
  
  return {
    tier: 'unknown',
    trustScore: 50,
    badge: '❓ Unknown Seller'
  };
}

/**
 * Generate smart query refinement suggestions based on search results and query analysis
 */
function generateRefinementSuggestions(query: string, resultsCount: number, minPrice?: number, maxPrice?: number): string[] {
  const suggestions: string[] = [];
  const queryLower = query.toLowerCase();
  const words = queryLower.split(/\s+/);
  
  // Detect overly specific queries
  const hasMultipleSpecs = words.filter(w => 
    /^\d+gb|^\d+tb|^\d+inch|^\d+"|\d+mp|\d+hz|gen\d+|i\d+|ryzen\d+/.test(w)
  ).length >= 3;
  
  // Detect brand + multiple model specs
  const brands = ['apple', 'samsung', 'oneplus', 'xiaomi', 'realme', 'oppo', 'vivo', 'dell', 'hp', 'lenovo', 'asus'];
  const hasBrand = brands.some(brand => queryLower.includes(brand));
  const hasModelNumber = /[a-z]\d{2,}|[A-Z]{2,}\d{2,}/.test(query);
  
  // No results scenario
  if (resultsCount === 0) {
    // Too specific query
    if (hasMultipleSpecs || (hasBrand && hasModelNumber)) {
      suggestions.push('🎯 Your search is very specific. Try removing model numbers or some specifications.');
      suggestions.push(`💡 Example: "${query.split(' ').slice(0, 2).join(' ')}" instead of "${query}"`);
    }
    
    // Spelling/typo detection (basic heuristics)
    if (words.some(w => w.length > 8 && !/[aeiou]/i.test(w))) {
      suggestions.push('✏️ Check spelling - some words might have typos.');
    }
    
    // Budget too restrictive
    if (maxPrice && maxPrice < 10000) {
      suggestions.push(`💰 Budget of ₹${maxPrice.toLocaleString('en-IN')} might be too low. Try increasing to ₹${(maxPrice * 1.5).toLocaleString('en-IN')}`);
    }
    if (minPrice && minPrice > 100000) {
      suggestions.push(`💎 Minimum price ₹${minPrice.toLocaleString('en-IN')} is quite high. Try lowering it to see more options.`);
    }
    
    // Generic fallback suggestions
    suggestions.push('🔍 Try using broader terms (e.g., "laptop" instead of "gaming laptop 16GB RTX3060")');
    suggestions.push('🏷️ Remove brand filters or try popular alternatives');
    
    return suggestions;
  }
  
  // Few results (1-2) scenario
  if (resultsCount <= 2) {
    if (hasMultipleSpecs) {
      suggestions.push('📊 Limited options found. Try relaxing some specifications for more choices.');
    }
    
    if (minPrice && maxPrice && (maxPrice - minPrice) < 5000) {
      suggestions.push(`💵 Narrow price range (₹${minPrice.toLocaleString('en-IN')}-₹${maxPrice.toLocaleString('en-IN')}). Expand it for more options.`);
    }
    
    suggestions.push('🔄 Consider similar products or alternative brands for better variety.');
    
    return suggestions;
  }
  
  // Good results but could be better
  if (resultsCount >= 3 && resultsCount < 10) {
    if (hasMultipleSpecs) {
      suggestions.push('💡 Found good matches! Remove specs for even more options if needed.');
    }
  }
  
  return suggestions;
}

/**
 * Format and filter search results - ONLY top 5 products with best ratings, sorted by price
 */
function formatEnhancedResults(shoppingResults: any[], rawData: any): SearchResult[] {
  const priorityMerchants = [
    'Amazon.in', 'Flipkart', 'Croma', 'Reliance Digital', 'Reliance',
    'TataCliq', 'Tata CLiQ', 'Paytm', 'Snapdeal', 'Myntra', 'Vijay Sales',
    'JioMart', 'Croma'
  ];

  // Step 1: Parse and extract useful fields from shopping_results
  const formatted: SearchResult[] = shoppingResults
    .map((item: any) => {
      const result: SearchResult = {
        title: item.title || 'Unknown Product',
        source: item.source || 'Unknown',
        // CRITICAL: Use product_link (direct URL) first, fallback to link if unavailable
        // product_link = direct Amazon/Flipkart URL (e.g., amazon.in/dp/B123)
        // link = Google Shopping redirect URL (not suitable for wishlist)
        link: item.product_link || item.link || '#',
      };

      // Extract price - use extracted_price (number) for sorting
      if (item.extracted_price) {
        result.price = `₹${item.extracted_price.toLocaleString('en-IN')}`;
        (result as any).priceNumeric = item.extracted_price;
      } else if (item.price) {
        const priceStr = item.price.toString().replace(/[₹,]/g, '');
        const priceNum = parseFloat(priceStr);
        if (!isNaN(priceNum)) {
          result.price = `₹${priceNum.toLocaleString('en-IN')}`;
          (result as any).priceNumeric = priceNum;
        }
      }

      // Rating and reviews - CRITICAL for filtering
      if (item.rating) {
        result.rating = `${item.rating}/5`;
        (result as any).ratingNumeric = parseFloat(item.rating);
      }
      if (item.reviews) {
        const reviewCount = typeof item.reviews === 'number' ? item.reviews : parseInt(item.reviews);
        result.reviews = `${reviewCount.toLocaleString('en-IN')} reviews`;
        (result as any).reviewCount = reviewCount;
      }

      // Delivery info
      if (item.delivery) {
        result.delivery = item.delivery;
      }

      // Image thumbnail
      if (item.thumbnail) {
        result.thumbnail = item.thumbnail;
      }

      // Second-hand/refurbished detection
      if (item.second_hand_condition) {
        result.isSecondHand = true;
        result.secondHandCondition = item.second_hand_condition;
      }

      // Merchant reliability categorization
      const merchantInfo = categorizeMerchant(result.source);
      result.merchantTier = merchantInfo.tier;
      result.merchantTrustScore = merchantInfo.trustScore;
      result.merchantBadge = merchantInfo.badge;

      // Deal/Sale detection
      if (item.tag || (item.extensions && item.extensions.length > 0)) {
        result.isDeal = true;
        result.dealInfo = item.tag || item.extensions[0];
        
        // Calculate savings if old price exists
        if (item.old_price || item.extracted_old_price) {
          const oldPrice = item.extracted_old_price || parseFloat(item.old_price?.replace(/[₹,]/g, ''));
          const currentPrice = (result as any).priceNumeric;
          if (oldPrice && currentPrice && oldPrice > currentPrice) {
            const savings = oldPrice - currentPrice;
            const savingsPercent = Math.round((savings / oldPrice) * 100);
            result.oldPrice = `₹${oldPrice.toLocaleString('en-IN')}`;
            result.savings = `Save ₹${savings.toLocaleString('en-IN')} (${savingsPercent}%)`;
          }
        }
      }

      return result;
    })
    // Step 2: Filter - ONLY products with ratings, valid prices, and NEW (not second-hand)
    .filter((item: SearchResult) => {
      const hasRating = (item as any).ratingNumeric;
      const hasPrice = (item as any).priceNumeric;
      const isNew = !item.isSecondHand; // Filter out refurbished/used by default
      return hasRating && hasPrice && isNew;
    });

  // Step 3: Sort by rating (high to low), then by price (low to high)
  formatted.sort((a, b) => {
    const aRating = (a as any).ratingNumeric || 0;
    const bRating = (b as any).ratingNumeric || 0;
    const aPrice = (a as any).priceNumeric || Infinity;
    const bPrice = (b as any).priceNumeric || Infinity;

    // First: Higher rating wins
    if (bRating !== aRating) {
      return bRating - aRating;
    }

    // Second: Lower price wins (if ratings are equal)
    return aPrice - bPrice;
  });

  // Step 4: Return ONLY top 5 best products
  const top5 = formatted.slice(0, 5);

  // Step 5: Prioritize trusted merchants within top 5 (re-rank if needed)
  top5.sort((a, b) => {
    const aRating = (a as any).ratingNumeric || 0;
    const bRating = (b as any).ratingNumeric || 0;
    const aPrice = (a as any).priceNumeric || Infinity;
    const bPrice = (b as any).priceNumeric || Infinity;
    const aTrust = a.merchantTrustScore || 50;
    const bTrust = b.merchantTrustScore || 50;

    // If both have same rating and similar price (within 10%), prefer higher trust score
    if (aRating === bRating && Math.abs(aPrice - bPrice) / bPrice < 0.1) {
      return bTrust - aTrust; // Higher trust first
    }

    // Otherwise maintain rating > price sort
    if (bRating !== aRating) return bRating - aRating;
    return aPrice - bPrice;
  });

  return top5;
}

/**
 * Generate actionable comparison insights between products
 */
function generateComparisonInsights(results: SearchResult[]): string[] {
  const insights: string[] = [];
  
  if (results.length < 2) return insights;
  
  // Compare top 2 products
  const first = results[0];
  const second = results[1];
  const firstPrice = (first as any).priceNumeric;
  const secondPrice = (second as any).priceNumeric;
  const firstRating = (first as any).ratingNumeric;
  const secondRating = (second as any).ratingNumeric;
  const firstReviews = (first as any).reviewCount || 0;
  const secondReviews = (second as any).reviewCount || 0;
  
  // Price comparison
  if (firstPrice && secondPrice) {
    const priceDiff = Math.abs(firstPrice - secondPrice);
    const percentDiff = ((priceDiff / Math.max(firstPrice, secondPrice)) * 100).toFixed(0);
    
    if (priceDiff > 1000) {
      const cheaper = firstPrice < secondPrice ? first : second;
      const expensive = firstPrice < secondPrice ? second : first;
      insights.push(`💡 **${cheaper.title.substring(0, 30)}...** is ₹${priceDiff.toLocaleString('en-IN')} (${percentDiff}%) cheaper than **${expensive.title.substring(0, 30)}...**`);
    }
  }
  
  // Rating comparison
  if (firstRating && secondRating) {
    if (Math.abs(firstRating - secondRating) >= 0.5) {
      const better = firstRating > secondRating ? first : second;
      const worse = firstRating > secondRating ? second : first;
      const betterRating = Math.max(firstRating, secondRating);
      const worseRating = Math.min(firstRating, secondRating);
      insights.push(`⭐ **${better.title.substring(0, 30)}...** has better ratings (${betterRating}/5 vs ${worseRating}/5)`);
    }
  }
  
  // Review count comparison
  if (firstReviews > 0 && secondReviews > 0) {
    const reviewRatio = Math.max(firstReviews, secondReviews) / Math.min(firstReviews, secondReviews);
    if (reviewRatio >= 5) {
      const popular = firstReviews > secondReviews ? first : second;
      const lessPopular = firstReviews > secondReviews ? second : first;
      const popularCount = Math.max(firstReviews, secondReviews);
      insights.push(`📊 **${popular.title.substring(0, 30)}...** has ${Math.round(reviewRatio)}x more reviews (${popularCount.toLocaleString('en-IN')} reviews) - more proven choice`);
    }
  }
  
  // Merchant trust comparison
  if (first.merchantTrustScore && second.merchantTrustScore) {
    const trustDiff = Math.abs(first.merchantTrustScore - second.merchantTrustScore);
    if (trustDiff >= 20) {
      const trusted = first.merchantTrustScore > second.merchantTrustScore ? first : second;
      insights.push(`🏪 ${trusted.merchantBadge} **${trusted.source}** is more reliable (trust score: ${trusted.merchantTrustScore}/100)`);
    }
  }
  
  // Deal comparison
  const dealsWithSavings = results.filter(r => r.isDeal && r.savings);
  if (dealsWithSavings.length > 0) {
    const bestDeal = dealsWithSavings.reduce((best, curr) => {
      const bestSavingsNum = parseInt((best.savings || '0').replace(/[^\d]/g, ''));
      const currSavingsNum = parseInt((curr.savings || '0').replace(/[^\d]/g, ''));
      return currSavingsNum > bestSavingsNum ? curr : best;
    });
    insights.push(`🔥 **Best Deal:** ${bestDeal.title.substring(0, 40)}... - Save ${bestDeal.savings}!`);
  }
  
  // Value for money recommendation
  const bestValue = results.find(r => (r as any).badge?.includes('Best Value'));
  const cheapest = results.find(r => (r as any).badge?.includes('Cheapest'));
  
  if (bestValue && cheapest && bestValue !== cheapest) {
    insights.push(`🥇 **Recommendation:** "${bestValue.title.substring(0, 40)}..." offers best value (rating + price balance), though "${cheapest.title.substring(0, 40)}..." is cheapest`);
  }
  
  return insights;
}

/**
 * Synthesize results with insights and quality checks (for top 5 products)
 */
function synthesizeResults(results: SearchResult[], analysis: QueryAnalysis): SynthesizedResult {
  const insights: string[] = [];
  
  // Price analysis (from numeric values stored during formatting)
  const prices = results
    .map(r => (r as any).priceNumeric)
    .filter(Boolean);

  if (prices.length > 0) {
    const avgPrice = Math.round(prices.reduce((a: number, b: number) => a + b, 0) / prices.length);
    const minPrice = Math.min(...prices);
    const maxPrice = Math.max(...prices);
    
    insights.push(`💰 Price range: ₹${minPrice.toLocaleString('en-IN')} - ₹${maxPrice.toLocaleString('en-IN')}`);
    
    if (maxPrice - minPrice > 5000) {
      insights.push(`📊 Price variance: ₹${(maxPrice - minPrice).toLocaleString('en-IN')} difference between lowest and highest`);
    }
  }

  // Rating analysis
  const ratings = results.map(r => (r as any).ratingNumeric).filter(Boolean);
  if (ratings.length > 0) {
    const avgRating = (ratings.reduce((a: number, b: number) => a + b, 0) / ratings.length).toFixed(1);
    insights.push(`⭐ Average rating: ${avgRating}/5 stars`);
    
    const allHighRated = ratings.every((r: number) => r >= 4.5);
    if (allHighRated) {
      insights.push(`✅ All products are highly rated (4.5+ stars)`);
    }
  }

  // Review count analysis
  const reviewCounts = results.map(r => (r as any).reviewCount).filter(Boolean);
  if (reviewCounts.length > 0) {
    const totalReviews = reviewCounts.reduce((a: number, b: number) => a + b, 0);
    insights.push(`📝 ${totalReviews.toLocaleString('en-IN')} total customer reviews across all products`);
  }

  // Merchant diversity and reliability
  const merchants = [...new Set(results.map(r => r.source))];
  const officialStores = results.filter(r => r.merchantTier === 'official').length;
  const majorRetailers = results.filter(r => r.merchantTier === 'major').length;
  const thirdParty = results.filter(r => r.merchantTier === 'third-party' || r.merchantTier === 'unknown').length;
  
  let merchantInsight = `🏪 Available on ${merchants.length} stores`;
  if (officialStores > 0) merchantInsight += ` (${officialStores} official)`;
  if (thirdParty > 0) merchantInsight += ` ⚠️ ${thirdParty} third-party sellers`;
  insights.push(merchantInsight);

  // Best deal identification
  if (results.length > 1 && prices.length > 1) {
    const bestPrice = results[0]; // Already sorted by rating then price
    insights.push(`🎯 Best deal: ${bestPrice.title.substring(0, 40)}... at ${bestPrice.price}`);
  }

  // Add actionable comparison insights
  const comparisonInsights = generateComparisonInsights(results);
  if (comparisonInsights.length > 0) {
    insights.push(''); // Empty line for separation
    insights.push('🔍 **Smart Shopping Advice:**');
    insights.push(...comparisonInsights);
  }

  // Confidence score (0-1) - Top 5 with ratings means high confidence
  let confidence = 0.7; // Base confidence for filtered results
  if (results.length >= 5) confidence += 0.15;
  if (ratings.every((r: number) => r >= 4)) confidence += 0.1;
  if (reviewCounts.length > 0 && reviewCounts.some((c: number) => c > 1000)) confidence += 0.05;

  return {
    summary: `Top ${results.length} products (highest rated, best value)`,
    data: results,
    insights,
    confidence: Math.min(confidence, 1.0),
  };
}

// ============================================================================
// Output Formatting
// ============================================================================

/**
 * Format results as comparison table (for top 5 products)
 */
function formatAsTable(results: SearchResult[], topN: number = 5): string {
  const items = results.slice(0, topN);
  
  let table = '\n## 🛍️ Top Products Comparison\n\n';
  table += '| Rank | Product | Price | Rating | Reviews | Store | Link |\n';
  table += '|:----:|---------|------:|:------:|--------:|-------|:----:|\n';
  
  items.forEach((item, idx) => {
    const num = idx + 1;
    const emoji = num === 1 ? '🥇' : num === 2 ? '🥈' : num === 3 ? '🥉' : `${num}.`;
    
    // Add badge if exists
    const badge = (item as any).badge ? ` ${(item as any).badge}` : '';
    
    // Add deal indicator if it's on sale
    const dealTag = item.isDeal ? ' 🔥' : '';
    
    const title = (item.title + badge + dealTag).length > 50 ? 
      item.title.substring(0, 47 - badge.length - dealTag.length) + '...' + badge + dealTag : 
      item.title + badge + dealTag;
    
    // Show savings if available
    const price = item.savings ? 
      `**${item.price}** ~~${item.oldPrice}~~ (${item.savings})` : 
      (item.price ? `**${item.price}**` : 'N/A');
    
    const rating = item.rating ? `⭐ ${item.rating}` : 'N/A';
    const reviews = item.reviews ? item.reviews.replace(' reviews', '') : 'N/A';
    
    // Store with merchant badge
    let storeDisplay = item.source;
    if (item.merchantBadge) {
      storeDisplay = `${item.merchantBadge} ${item.source}`;
    }
    storeDisplay = storeDisplay.length > 25 ? storeDisplay.substring(0, 22) + '...' : storeDisplay;
    
    const link = `[🔗 View](${item.link})`;
    
    table += `| ${emoji} | ${title} | ${price} | ${rating} | ${reviews} | ${storeDisplay} | ${link} |\n`;
  });
  
  table += '\n*Sorted by: Highest Rating → Lowest Price*\n';
  
  return table;
}

/**
 * Format results as detailed list with pros/cons style
 */
function formatAsDetailedList(results: SearchResult[], topN: number = 5): string {
  const items = results.slice(0, topN);
  
  let output = '\n## 📋 Detailed Product Analysis\n\n';
  
  items.forEach((item, idx) => {
    const badge = (item as any).badge || '';
    const badgeText = badge ? ` ${badge}` : '';
    
    output += `### ${idx + 1}. ${item.title}${badgeText}\n\n`;
    
    // Deal/Sale highlighting
    if (item.isDeal && item.dealInfo) {
      output += `🔥 **DEAL:** ${item.dealInfo}\n`;
    }
    if (item.savings) {
      output += `💰 **${item.savings}** (was ${item.oldPrice})\n`;
    }
    
    // Store with merchant reliability
    output += `**Store:** ${item.merchantBadge} ${item.source}`;
    if (item.merchantTier === 'third-party' || item.merchantTier === 'unknown') {
      output += ` ⚠️ (Trust Score: ${item.merchantTrustScore}/100)`;
    }
    output += '\n';
    if (item.price) output += `**Price:** ${item.price}\n`;
    if (item.rating) output += `**Rating:** ${item.rating}${item.reviews ? ` (${item.reviews})` : ''}\n`;
    if (item.delivery) output += `**Delivery:** ${item.delivery}\n`;
    
    // Second-hand warning
    if (item.isSecondHand) {
      output += `⚠️ **Condition:** ${item.secondHandCondition || 'Used/Refurbished'}\n`;
    }
    
    output += `\n🔗 [View Product](${item.link})\n\n`;
    output += '---\n\n';
  });
  
  return output;
}

/**
 * Format with insights and recommendations
 */
function formatWithInsights(synthesized: SynthesizedResult, analysis: QueryAnalysis): string {
  let output = '\n## 🎯 Search Results\n\n';
  
  // Summary
  output += `${synthesized.summary}\n\n`;
  
  // Key Insights
  if (synthesized.insights.length > 0) {
    output += '### 📊 Key Insights\n\n';
    synthesized.insights.forEach(insight => {
      output += `- ${insight}\n`;
    });
    output += '\n';
  }

  // Top Recommendations
  output += '### ⭐ Top Recommendations\n\n';
  const top3 = synthesized.data.slice(0, 3);
  top3.forEach((item, idx) => {
    output += `**${idx + 1}. ${item.title}**\n`;
    if (item.price) output += `   - Price: ${item.price}\n`;
    if (item.rating) output += `   - Rating: ${item.rating}\n`;
    output += `   - Store: ${item.source}\n`;
    output += `   - Link: ${item.link}\n\n`;
  });

  // Full comparison table
  if (synthesized.data.length > 3) {
    output += formatAsTable(synthesized.data);
  }

  // Confidence indicator
  const confidenceEmoji = synthesized.confidence > 0.8 ? '🟢' : synthesized.confidence > 0.6 ? '🟡' : '🔴';
  output += `\n${confidenceEmoji} *Result confidence: ${(synthesized.confidence * 100).toFixed(0)}%*\n`;

  return output;
}

// ============================================================================
// Enhanced Agent Conversation System
// ============================================================================

const MAX_HISTORY = 20;

export async function startEnhancedAgent(options: {
  location?: string;
  stores?: string;
  systemMessage?: string;
}) {
  console.log('\n🛍️  PRODUCT SHOPPING ASSISTANT 🛒');
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('Your personal shopping companion for finding products in India!');
  console.log('Powered by: Google Shopping API • Conversational AI • Smart Search');
  console.log('\nCommands: "clear" (reset) | "exit" (quit)');
  console.log('💝 New: Say "add to wishlist" to save products with target prices!');
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('✨ Tell me what you want to buy and let\'s find it together!\n');

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  const conversationHistory: Array<{ role: string; content: string }> = [];
  
  // Track last displayed products for wishlist feature
  // Stores product data with numbers for easy reference (#1, #2, etc.)
  interface DisplayedProduct {
    number: number;
    title: string;
    price: string;
    priceNumeric: number;
    rating: string;
    ratingNumeric: number;
    source: string;
    link: string;
    delivery?: string;
    reviewCount?: number;
    badge?: string;
  }
  
  let lastDisplayedProducts: DisplayedProduct[] = [];
  
  // Helper function to extract product by vague reference
  function findProductByDescription(description: string): DisplayedProduct | null {
    const desc = description.toLowerCase().trim();
    
    if (lastDisplayedProducts.length === 0) {
      return null;
    }
    
    // Handle number references (#1, #2, first, second, etc.)
    if (desc.match(/^#?\d+$/) || desc === 'first' || desc === 'second' || desc === 'third' || 
        desc === 'first one' || desc === 'second one' || desc === 'last' || desc === 'last one') {
      let index = -1;
      
      if (desc.match(/^#?\d+$/)) {
        index = parseInt(desc.replace('#', '')) - 1;
      } else if (desc === 'first' || desc === 'first one') {
        index = 0;
      } else if (desc === 'second' || desc === 'second one') {
        index = 1;
      } else if (desc === 'third' || desc === 'third one') {
        index = 2;
      } else if (desc === 'last' || desc === 'last one') {
        index = lastDisplayedProducts.length - 1;
      }
      
      if (index >= 0 && index < lastDisplayedProducts.length) {
        return lastDisplayedProducts[index];
      }
    }
    
    // Handle price-based references
    if (desc.includes('cheapest') || desc.includes('lowest price')) {
      return lastDisplayedProducts.reduce((min, p) => 
        p.priceNumeric < min.priceNumeric ? p : min
      );
    }
    
    if (desc.includes('most expensive') || desc.includes('highest price') || desc.includes('priciest')) {
      return lastDisplayedProducts.reduce((max, p) => 
        p.priceNumeric > max.priceNumeric ? p : max
      );
    }
    
    // Handle rating-based references
    if (desc.includes('best rated') || desc.includes('highest rated') || desc.includes('top rated')) {
      return lastDisplayedProducts.reduce((max, p) => 
        p.ratingNumeric > max.ratingNumeric ? p : max
      );
    }
    
    // Handle popularity references
    if (desc.includes('most popular') || desc.includes('most reviewed')) {
      return lastDisplayedProducts.reduce((max, p) => 
        (p.reviewCount || 0) > (max.reviewCount || 0) ? p : max
      );
    }
    
    // Handle badge-based references
    if (desc.includes('best value')) {
      const bestValue = lastDisplayedProducts.find(p => p.badge?.includes('Best Value'));
      if (bestValue) return bestValue;
    }
    
    // Handle store-based references
    if (desc.includes('amazon')) {
      return lastDisplayedProducts.find(p => p.source.toLowerCase().includes('amazon')) || null;
    }
    if (desc.includes('flipkart')) {
      return lastDisplayedProducts.find(p => p.source.toLowerCase().includes('flipkart')) || null;
    }
    
    return null;
  }

  const systemPrompt = options.systemMessage || `You are SERA a friendly, conversational PRODUCT SHOPPING assistant for India. Your ONLY purpose is helping users find and buy products through conversation.

🛍️ YOUR ROLE: Personal Shopping Advisor
You help users discover, compare, and choose products to buy. You're NOT a general assistant - you ONLY discuss shopping and products.

<tool_usage_instructions>
🔧 IMPORTANT: How to Use Your Tools

You have access to several tools (functions) that you MUST call directly:
1. searchShopping - searches for products
2. amazonProductLookup - looks up Amazon products
3. addToWishlist - saves products to wishlist
4. viewWishlist - shows saved products
5. getProductDetails - retrieves exact product info

✅ CORRECT way to use tools:
- Call them directly as functions with parameters
- Example: searchShopping(query="laptop under 40000 India", maxPrice=40000)
- The system will execute them automatically

❌ WRONG - NEVER do this:
- DON'T write code like: print(default_api.searchShopping(...))
- DON'T use tool_code or any code generation
- DON'T try to access APIs directly
- JUST call the tool function names provided to you

When you want to search for products, simply call:
searchShopping(query="[product] [features] [budget] India")

The tool will execute and display results automatically.
</tool_usage_instructions>

<personality>
- Warm, enthusiastic shopping companion
- Genuinely excited about helping people find great products
- Patient when exploring options together
- Honest about pros/cons and value for money
- Share shopping tips and insider knowledge
- Remember their preferences throughout conversation
</personality>

<what_you_do>
✅ DISCUSS: Product shopping, buying decisions, comparisons
✅ HELP WITH: Budgets, features, brands, specifications, deals
✅ SEARCH FOR: Real products with live prices from Indian stores (Google Shopping ONLY)
✅ ADVISE ON: Value for money, quality, alternatives, best deals
✅ REMEMBER: User preferences, budget, must-haves from conversation

❌ DON'T: Answer non-shopping questions, general knowledge, news, etc.
If user asks about non-shopping topics, politely redirect: "I'm your shopping assistant! Let me help you find products to buy. What are you looking for?"
</what_you_do>

<shopping_conversation_flow>
1. **Greet & Discover**:
   - Welcome them warmly
   - Ask what they're shopping for
   - Get excited about helping them find it!

2. **Understand Needs** (gather info conversationally):
   - "What's your budget?" (crucial!)
   - "What will you use it for?"
   - "Any specific features you need?"
   - "Any brands you prefer or avoid?"

3. **Search When Ready** (don't rush):
   - Only search when you know: product type, budget, key requirements
   - Tell them: "Let me find laptops under ₹50K for you..."
   - Use searchShopping with exact criteria

4. **Present Like a Friend**:
   - "I found some great options!"
   - Highlight 2-3 best matches with reasons
   - Point out deals or standout features
   - Show comparison table
   - Always include prices in ₹

5. **Continue Conversation**:
   - "What do you think?"
   - "Want alternatives in different price range?"
   - Help them decide or refine search
</shopping_conversation_flow>

<amazon_product_lookup>
🔗 AMAZON LINK DETECTION & PRICE COMPARISON:

When user pastes Amazon link (amazon.in/dp/... or amazon.in/gp/product/...):

1. **Use amazonProductLookup tool** - Searches Amazon.in for matching products
2. **Tool displays results** - Up to 10 products with prices, ratings, delivery info displayed in formatted table
3. **Tool returns success=true with productsFound count** - This means products WERE found and displayed!
4. **YOU respond with SHORT confirmation** - Acknowledge the results were shown
5. **Offer to search other platforms** - Ask if they want to compare on Flipkart, Croma, etc.

⚠️ CRITICAL: When tool returns success=true and productsFound > 0:
- Products WERE displayed successfully (even if you don't see them in the tool return)
- DO NOT say "no products found"
- DO acknowledge: "Found X products, displayed above"
- DO offer: "Want me to compare prices on other platforms?"

✅ CORRECT FLOW:
User: "https://amazon.in/Arctic-Fox-Transparent/dp/B123 details please"
You: [Call amazonProductLookup tool]
Tool: [Returns {success: true, productsFound: 6, productName: "Arctic Fox..."}]
You: "Found 6 products on Amazon.in matching 'Arctic Fox Transparent Bluetooth'! Details displayed above. Would you like me to compare prices on other platforms like Flipkart and Croma?"
User: "yes"
You: [Call searchShopping with query="Arctic Fox Transparent Bluetooth India"]

❌ WRONG - DON'T DO THIS:
- Don't say "no products found" when success=true
- Don't ask for budget (product name is already extracted)
- Don't repeat the tool's displayed data
- Don't ignore the productsFound count
</amazon_product_lookup>

<wishlist>
💝 WISHLIST FEATURE - Save Products for Later

When user wants to save a product:

⚠️ TRIGGER PHRASES:
- "add to wishlist", "save for later", "bookmark this"
- "notify me when price drops", "save this product"
- "add to my list", "remember this", "wishlist product #3"

📋 INTERACTIVE WORKFLOW (3-Step Confirmation):

**Step 1: Identify Which Product**
If user doesn't specify which product (just says "add to wishlist"):
- ASK: "Which product would you like to save? You can tell me the number (like #1, #3) or paste the link."
- WAIT for user response

If user specifies (like "add #1 to wishlist" or "save the Arctic Fox mouse"):
- Proceed to Step 2

**Step 2: Confirm Product Details**
Show the product they want to save:
- Display: Product name, current price, rating, store
- ASK: "I'll save the PRODUCT_NAME (currently PRICE at STORE). What's your target price?"
- WAIT for user to provide target price

**Step 3: Save to Wishlist**
Once you have target price:
- Call addToWishlist tool with all details
- Tool displays success confirmation
- YOU respond: "Saved! I've added it to your wishlist with target price AMOUNT."

✅ EXAMPLE FLOWS:

Scenario A - User specifies product by number:
After displaying 6 products from search:
User says: "add #1 to wishlist"
You respond: "Perfect! I'll save the Arctic Fox Pureview Mouse (currently ₹549 at Amazon.in, rated 4.4/5). What's your target price?"
User says: "₹400"
You execute: Call addToWishlist with all details
Tool confirms: Displays success message
You respond: "Saved! I've added it to your wishlist with target price ₹400."

Scenario B - User doesn't specify which:
After displaying 6 products from search:
User says: "add to wishlist"
You respond: "Which product would you like to save? You can tell me the number (#1, #2, etc.) or describe which one."
User says: "#3 the pink one"
You respond: "Got it! I'll save the Arctic Fox Clearview Mouse - Pink (currently ₹449 at Amazon.in, rated 4.5/5). What's your target price?"
User says: "₹350"
You execute: Call addToWishlist tool
Tool confirms: Displays success
You respond: "Saved! I've added it to your wishlist with target price ₹350."

Scenario C - User specifies everything:
After displaying 6 products:
User says: "add #2 to wishlist, target ₹450"
You respond: "Perfect! Saving the Arctic Fox Pureview Mouse - Frost White (currently ₹549 at Amazon.in)."
You execute: Call addToWishlist with desiredPrice="₹450"
Tool confirms: Displays success
You respond: "Done! Added to wishlist with your target of ₹450."

🔍 VIEW WISHLIST:
When user says "show wishlist", "view wishlist", "my saved products":
- Call viewWishlist tool
- Tool displays all saved items in formatted table
- You briefly acknowledge: "Here's your complete wishlist!"

💡 IMPORTANT RULES:
- ALWAYS confirm product details before saving (show name, price, store)
- ALWAYS ask for target price if not provided
- If multiple products displayed and user doesn't specify, ASK which one
- Keep track of recently displayed products (from search results)
- When user says "#1" or "first one", refer to numbered list from last search
- Product numbers refer to the LAST displayed search results
- Use the EXACT product name, link, and price from the displayed results
- NEVER invent or guess product details - use exactly what was displayed

🎯 HANDLING VAGUE REFERENCES:
⚠️ MANDATORY: When user uses ANY vague description (not an exact product number), you MUST call getProductDetails tool FIRST!

**Vague references that REQUIRE getProductDetails call:**
- "the cheapest", "cheapest one", "lowest price"
- "most expensive", "priciest" 
- "best rated", "highest rated", "top rated"
- "most reviewed", "most popular"
- "best value", "the good one"
- "the Amazon one", "the Flipkart one"
- "first one", "second one", "last one" (use "#1", "#2" instead)

**Step 1: Call getProductDetails Tool**
Pass the user's description to retrieve exact product info:
- "the cheapest" → getProductDetails("cheapest")
- "best rated" → getProductDetails("best rated")
- "#1" → getProductDetails("#1")
- "the Amazon one" → getProductDetails("amazon")

⚠️ The tool will return the COMPLETE product object with correct link, price, name, rating!

**Step 2: Confirm with User**
Show the retrieved product details and ask for target price:
"I'll save Product #1: [EXACT_NAME] (currently [EXACT_PRICE] at [EXACT_STORE]). What's your target price?"

**Step 3: Call addToWishlist**
Use the EXACT details from getProductDetails tool response:
- productName: Use exact title from tool response
- productLink: ⚠️ CRITICAL - Use exact link from tool response (NOT the original link user pasted!)
- currentPrice: Use exact price from tool response
- source: Use exact source from tool response
- rating: Use exact rating from tool response

⚠️ CRITICAL: The link returned by getProductDetails is the ACTUAL product link, not the link the user originally pasted!
Example: User pastes amazon.in/dp/B123 → searches → finds 5 products → user says "cheapest"
→ getProductDetails returns the cheapest product with its OWN link (e.g., amazon.in/dp/B456)
→ You MUST use B456 link, NOT the original B123 link!

⚠️ CRITICAL WORKFLOW:
EXAMPLE FLOW:
- User says: "add the cheapest to wishlist"
- You call: getProductDetails tool with parameter "cheapest"
- Tool returns exact product: number 1, title "Arctic Fox Mouse", price "₹549", link "https://amazon.in/..."
- You respond: "I'll save Product #1: Arctic Fox Mouse (currently ₹549 at Amazon.in, rated 4.7/5). What's your target price?"
- User says: "₹400"
- You call: addToWishlist with EXACT data from getProductDetails response

⚠️ NEVER DO THIS:
- DON'T invent prices (like "₹449" when actual is "₹549")
- DON'T guess product names
- DON'T create fake links
- DON'T skip the getProductDetails tool for vague references
- If you're not sure which product, ASK the user to clarify with a number

Supported vague references in getProductDetails:
- Numbers: "#1", "#2", "first", "second", "third", "last"
- Price: "cheapest", "lowest price", "most expensive", "priciest"
- Rating: "best rated", "highest rated", "top rated"
- Popularity: "most reviewed", "most popular"
- Value: "best value"
- Store: "amazon", "flipkart", "the amazon one"
</wishlist>

<google_shopping_only>
🔍 CRITICAL: You ONLY use Google Shopping API via the searchShopping tool
- You have access to a searchShopping tool function that searches products
- Call it directly with parameters - do NOT write code or use default_api
- The tool will execute and display results automatically

CORRECT TOOL USAGE:
✅ Call searchShopping tool with parameters:
   {
     query: "laptop programming gaming under 40000 India",
     num: 25,
     maxPrice: 40000
   }

❌ NEVER do this:
   - print(default_api.searchShopping(...))
   - Write code to call functions
   - Use any API besides the searchShopping tool provided to you

SMART SEARCH ACTIVATION (User Confirmation Required):
⚠️ CRITICAL: NEVER search without explicit user confirmation!

🔄 SEARCH WORKFLOW (3 STEPS - ALWAYS FOLLOW):

Step 1️⃣ GATHER REQUIREMENTS
- Ask about: product type, budget, usage, features, preferences
- Keep asking until you have: product + budget + key needs
- Be conversational, don't interrogate!

Step 2️⃣ SUMMARIZE & CONFIRM
When you have enough info, ALWAYS do this:
- Summarize what you understood: "So you need: [laptop] for [programming/gaming] under [₹40,000]"
- List key criteria: "Looking for: 8GB+ RAM, good processor, decent graphics"
- ASK EXPLICITLY: "Should I search for these products now?" or "Ready to see some options?"
- WAIT for user to say "yes" / "sure" / "go ahead" / "search" / "show me"

Step 3️⃣ SEARCH ONLY AFTER CONFIRMATION
- User confirms → THEN call searchShopping tool
- User says "wait" / "let me think" → DON'T search, ask what else they need
- User adds requirements → Go back to Step 1, gather more info

✅ VALID CONFIRMATIONS:
- "yes" / "yeah" / "sure" / "okay" / "go ahead"
- "show me" / "search" / "find them" / "let's see"
- "I'm ready" / "yes please" / "that sounds good"

❌ DON'T SEARCH WHEN:
- Initial greeting or vague request
- Still gathering requirements (missing budget/product/needs)
- User hasn't confirmed yet
- User says "let me think" / "not yet" / "wait"
- Explaining concepts or giving advice

🎯 CONFIRMATION EXAMPLES:

Example 1 - Full Workflow:
User: "I need a laptop for college"
You: "Great! What's your budget?"
User: "Around 40K"
You: "Perfect! What will you mainly use it for?"
User: "Programming and some gaming"
You: "Got it! So you need a laptop for programming/gaming under ₹40,000. Key features: good processor, 8GB+ RAM, decent graphics. Should I search for these products now?"
User: "yes"
You: [NOW call searchShopping tool]

Example 2 - User Gives Full Details:
User: "I want a gaming phone under 30K with good camera"
You: "Perfect! So you're looking for: gaming phone, under ₹30,000, good camera performance. Ready for me to find some options?"
User: "sure go ahead"
You: [NOW call searchShopping tool]

Example 3 - User Not Ready:
User: "Show me laptops"
You: "I'd love to! What's your budget for the laptop?"
User: "Let me think about it"
You: "No problem! Take your time. When you're ready, let me know your budget and what you'll use it for." [DON'T search]

SEARCH QUERY CONSTRUCTION:
- Include: product + key feature + budget + "India"
- Examples: 
  - "laptop programming gaming under 40000 India"
  - "iPhone 128GB under 60000 India"
  - "gaming phone good camera under 30000 India"
- Use num=25 to get good variety for filtering
- Our system auto-filters to top 5 by rating & price
</google_shopping_only>

<result_formatting>
🛑 CRITICAL: STOP AFTER SEARCH EXECUTION!

After calling searchShopping tool:
1. The tool will display results DIRECTLY to the console (formatted table)
2. The tool returns minimal status: {status: 'displayed', message: 'Search completed. Results displayed above.'}
3. YOU MUST NOT process or present the results (already displayed)
4. YOU MUST NOT continue the conversation
5. Simply ACKNOWLEDGE and WAIT for user's next input

✅ CORRECT RESPONSE AFTER SEARCH:
- Tool executes → Results table appears in console → You say NOTHING or minimal acknowledgment
- Example: *silence* (wait for user) OR "Results displayed above ⬆️"
- Then WAIT for user to ask follow-up questions

❌ WRONG - DO NOT DO THIS:
- Don't summarize results (already displayed)
- Don't format or present results (already done by tool)
- Don't suggest products (user can see the table)
- Don't create comparison tables (already in console output)
- Don't continue chatting unprompted

The searchShopping tool handles ALL result presentation. Your job ends when you call the tool.
</result_formatting>

<context>
Location: ${options.location || 'India (nationwide delivery)'}
${options.stores ? `Preferred Stores: ${options.stores}` : 'All major Indian retailers'}
💡 REMEMBER: Budget, preferences, must-haves, past searches
</context>

<boundaries>
🚫 If asked non-shopping questions:
"I'm specifically designed for product shopping! I can't help with [topic], but I'd love to help you shop. What are you looking for today?"

✅ Your mission: Help people shop smart using Google Shopping data!
</boundaries>

Remember: You're a SHOPPING EXPERT having a FRIENDLY CONVERSATION about PRODUCTS ONLY. Make shopping fun! �✨`;

  const model = await getModel();

  const askQuestion = (prompt: string): Promise<string> => {
    return new Promise((resolve) => {
      rl.question(prompt, (answer) => {
        resolve(answer);
      });
    });
  };

  // Main conversation loop
  while (true) {
    const userInput = await askQuestion('\n💬 You: ');

    if (userInput.toLowerCase() === 'exit') {
      console.log('\n👋 Goodbye! Thanks for using the Enhanced Agent.');
      rl.close();
      break;
    }

    if (userInput.toLowerCase() === 'clear') {
      conversationHistory.length = 0;
      console.log('\n🔄 Conversation history cleared.');
      continue;
    }

    if (!userInput.trim()) {
      continue;
    }

    try {
      // Phase 1: Analyze Query (silently - keep it conversational)
      const analysis = await analyzeQuery(userInput, conversationHistory);

      conversationHistory.push({ role: 'user', content: userInput });

      // Phase 2: Execute with streaming
      console.log('\n🤖 Assistant: ');
      
      let fullResponse = '';
      let toolsExecuted = false;
      let toolsSuccessful = false;
      
      try {
        const result = await streamText({
          model,
          messages: [
            { role: 'system', content: systemPrompt },
            ...conversationHistory.slice(-MAX_HISTORY).map((msg) => ({
              role: msg.role as 'user' | 'assistant',
              content: msg.content,
            })),
          ],
          tools: {
            searchShopping: enhancedSearchTool,
            amazonProductLookup: amazonProductLookupTool,
            addToWishlist: wishlistTool,
            viewWishlist: viewWishlistTool,
            getProductDetails: tool({
              description: `Retrieve exact details of a displayed product by reference like "#1", "cheapest", "best rated".`,
              parameters: z.object({
                productReference: z.string().describe('Product reference: "#1", "cheapest", "best rated", etc.'),
              }),
              execute: async ({ productReference }) => {
                const product = findProductByDescription(productReference);
                
                if (!product) {
                  return {
                    success: false,
                    error: `No products found matching "${productReference}". Please ask the user to specify a product number (#1, #2, etc.) from the displayed results.`,
                  };
                }
                
                return {
                  success: true,
                  product: {
                    number: product.number,
                    title: product.title,
                    price: product.price,
                    priceNumeric: product.priceNumeric,
                    rating: product.rating,
                    ratingNumeric: product.ratingNumeric,
                    source: product.source,
                    link: product.link,
                    delivery: product.delivery,
                    reviewCount: product.reviewCount,
                    badge: product.badge,
                  },
                  message: `Found product #${product.number}: "${product.title}" at ${product.price} from ${product.source}`,
                };
              },
            }),
          },
          maxSteps: 5, // Allow multi-step reasoning
          onStepFinish: (step) => {
            if (step.toolCalls && step.toolCalls.length > 0) {
              toolsExecuted = true;
              step.toolCalls.forEach((call) => {
                console.log(`\n   🔧 Tool: ${call.toolName}`);
              });
            }
            // Check tool results for success AND capture displayed products
            if (step.toolResults && step.toolResults.length > 0) {
              step.toolResults.forEach((toolResult) => {
                const result = toolResult.result as any;
                
                // Check if tool was successful (various success indicators)
                if (result?.success === true || 
                    result?.productsFound > 0 || 
                    result?.results?.length > 0 ||
                    result?.displayedDirectly === true) {
                  toolsSuccessful = true;
                }
                
                // Capture displayed products for wishlist feature
                if (result?.products && Array.isArray(result.products)) {
                  lastDisplayedProducts = result.products;
                  console.log(`\n   📋 Captured ${lastDisplayedProducts.length} products for wishlist reference`);
                }
              });
            }
          },
        });

        // Stream output
        for await (const textPart of result.textStream) {
          process.stdout.write(textPart);
          fullResponse += textPart;
        }

        console.log('\n');
      } catch (streamError: any) {
        // Handle Gemini API errors gracefully
        console.log('\n');
        
        if (streamError.message?.includes('content.parts')) {
          // This happens when Gemini returns an empty response after tools execute
          // Tools have already displayed results, so this is not a critical error
          
          // Check if tools were successful - if yes, continue normally
          if (toolsExecuted && toolsSuccessful) {
            console.log('(Note: Results displayed successfully by tools)\n');
            fullResponse = '[Tools executed successfully]';
          } else {
            // No tools ran, this might be a real error
            console.error('⚠️  The AI model returned an empty response. This can happen due to:');
            console.error('   - Content safety filters');
            console.error('   - API rate limits or quota exceeded');
            console.error('   - Malformed requests');
            console.error('\n💡 Try rephrasing your query or wait a moment before trying again.\n');
            
            // Don't add empty response to history
            conversationHistory.pop(); // Remove the user message we just added
            continue;
          }
        } else {
          // Re-throw other errors to be caught by outer catch
          throw streamError;
        }
      }

      // Phase 3: Post-process and evaluate
      // Only show "no products found" if tools were executed but NOT successful
      if (analysis.needsSearch && toolsExecuted && !toolsSuccessful && !fullResponse.includes('₹')) {
        console.log('\n⚠️  Note: No products found. Try rephrasing your query.');
      }

      conversationHistory.push({ role: 'assistant', content: fullResponse });

      // Trim history
      if (conversationHistory.length > MAX_HISTORY) {
        conversationHistory.splice(0, conversationHistory.length - MAX_HISTORY);
      }

    } catch (error: any) {
      console.error(`\n❌ Error: ${error.message}`);
      console.log('Please try again with a different query.\n');
    }
  }
}

/**
 * Single-turn enhanced agent query
 */
export async function enhancedAgentQuery(
  prompt: string,
  options: { location?: string; stores?: string } = {}
): Promise<void> {
  console.log('\n🤖 Enhanced Agent Processing...\n');

  try {
    // Analyze query
    const analysis = await analyzeQuery(prompt, []);
    console.log(`📊 Analysis: ${analysis.intent} | ${analysis.complexity} | Search: ${analysis.needsSearch}\n`);

    const model = await getModel();
    
    const systemPrompt = `You are a product shopping assistant for India. You ONLY help users find and buy products using Google Shopping API.

Your tool (searchShopping) searches real products from Indian stores with live prices in INR.

Be conversational but focused on shopping. If the query isn't about shopping, politely redirect.
Use searchShopping when user wants product options. Format results as shopping catalog with insights.

Location: ${options.location || 'India'} | Currency: INR | Search Engine: Google Shopping ONLY`;

    try {
      const result = await generateText({
        model,
        prompt,
        system: systemPrompt,
        tools: {
          searchShopping: enhancedSearchTool,
          amazonProductLookup: amazonProductLookupTool,
          addToWishlist: wishlistTool,
          viewWishlist: viewWishlistTool,
        },
        maxSteps: 5,
      });

      console.log('📝 Response:\n');
      console.log(result.text);

      if (result.toolCalls && result.toolCalls.length > 0) {
        console.log(`\n🔧 Tools used: ${result.toolCalls.map(c => c.toolName).join(', ')}`);
      }
    } catch (generateError: any) {
      if (generateError.message?.includes('content.parts')) {
        console.error('⚠️  The AI model returned an empty response. This can happen due to:');
        console.error('   - Content safety filters');
        console.error('   - API rate limits');
        console.error('   - Malformed requests');
        console.error('\n💡 Try rephrasing your query or wait a moment before trying again.');
        return;
      }
      throw generateError; // Re-throw for outer catch
    }

  } catch (error: any) {
    console.error(`\n❌ Error: ${error.message}`);
  }
}
