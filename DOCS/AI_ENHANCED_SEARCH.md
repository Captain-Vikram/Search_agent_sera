# AI-Enhanced Search System

## Overview

The search agent now uses an **intelligent LLM-powered planning layer** that reasons about user needs BEFORE performing product searches. This dramatically improves search quality and relevance.

## How It Works

### Traditional Search (Old Approach)

```
User: "mobile phone 20000"
  ↓
Direct search: "mobile phone 20000"
  ↓
Shows whatever Google Shopping returns
```

### AI-Enhanced Search (New Approach)

```
User: "mobile phone 20000"
  ↓
LLM Planner analyzes intent and context
  ├─ Understands: Budget ~₹20,000 for smartphone
  ├─ Infers priorities: battery, camera, performance
  ├─ Suggests brands: Realme, Xiaomi, Samsung (best in range)
  └─ Generates 3-5 optimized queries:
      • "Realme 11 6GB 128GB" (weight: 0.5)
      • "Xiaomi Redmi Note 12 6GB 128GB" (weight: 0.3)
      • "Samsung Galaxy M14 6GB 128GB" (weight: 0.2)
  ↓
Execute searches for ALL candidate queries
  ↓
Aggregate results, deduplicate, score by relevance
  ↓
Apply validation + intelligence layers
  ↓
Show top 6 best products with AI-driven explanations
```

## Key Features

### 1. Intent Understanding

- Extracts budget, features, brands from natural language
- Uses conversation context (from ContextManager)
- Infers unstated preferences (e.g., "gaming laptop" → suggests GPUs, RAM)

### 2. Smart Query Generation

- Creates 3-6 specific product queries (not just generic searches)
- Uses actual model names when possible (e.g., "Realme 11" instead of "phone under 20000")
- Weights queries by relevance
- Considers Indian market context

### 3. Multi-Query Aggregation

- Searches multiple candidate queries in parallel
- Deduplicates similar products across results
- Scores products using:
  - Base validation score
  - User ratings
  - Candidate query weight
  - Price optimization
- Returns best products across ALL strategies

### 4. Fallback & Robustness

- If LLM fails, uses heuristic fallback planner:
  - Extracts budget from text
  - Detects product category
  - Generates safe candidate queries
- Retry logic for invalid LLM outputs
- Validated with Zod schemas (type-safe)

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│ User Query: "laptop for college programming 40000"              │
└─────────────────┬───────────────────────────────────────────────┘
                  ▼
    ┌─────────────────────────────────────────────┐
    │   Search Planner (LLM-powered)              │
    │   • Analyzes intent and context             │
    │   • Generates PlannerOutput (zod validated) │
    └─────────────────┬───────────────────────────┘
                      ▼
        ┌─────────────────────────────────────────┐
        │  PlannerOutput                          │
        │  {                                      │
        │    queryIntent: "Laptop for coding",   │
        │    budget: { max: 40000 },             │
        │    priorities: ["processor", "RAM"],    │
        │    brands: { preferred: ["HP", "Dell"] },│
        │    candidateQueries: [                 │
        │      { q: "HP 15s Core i3 8GB", w: 0.4},│
        │      { q: "Dell Inspiron 15", w: 0.3 }, │
        │      { q: "Lenovo IdeaPad Slim", w: 0.3}│
        │    ]                                    │
        │  }                                       │
        └─────────────────┬───────────────────────┘
                          ▼
            ┌─────────────────────────────────────┐
            │  Execute Candidate Searches         │
            │  (parallel, weighted by priority)   │
            └─────────────────┬───────────────────┘
                              ▼
                ┌─────────────────────────────────┐
                │  Aggregate & Deduplicate        │
                │  • Title similarity matching    │
                │  • Score = base + rating        │
                │            + weight + price     │
                └─────────────────┬───────────────┘
                                  ▼
                    ┌─────────────────────────────┐
                    │  Intelligence Layer         │
                    │  • Review confidence        │
                    │  • Value scores             │
                    │  • Deal detection           │
                    └─────────────────┬───────────┘
                                      ▼
                        ┌─────────────────────────┐
                        │  Display Top 6 Products │
                        └─────────────────────────┘
```

## Files Modified

### Core Modules

- **`src/agent/search-planner.ts`** (NEW)

  - LLM prompt engineering
  - Zod schema validation
  - Fallback heuristic planner
  - Weight normalization
  - Explanation formatting

- **`src/agent-enhanced.ts`** (UPDATED)
  - Integration with planner
  - Multi-query execution
  - Aggregation & deduplication helpers
  - Enhanced display with strategy info

### Tests

- **`tests/agent/search-planner.test.ts`** (NEW)
  - Schema validation tests
  - Weight normalization tests
  - Fallback planner tests
  - 14 test cases covering all scenarios

## Benefits

### For Users

1. **More Relevant Results**: AI understands intent, not just keywords
2. **Better Product Matches**: Specific model recommendations instead of generic searches
3. **Smarter Suggestions**: AI knows Indian market (brands, price ranges, popular models)
4. **Context-Aware**: Remembers budget/brands from conversation
5. **Comprehensive Coverage**: Multiple search strategies = fewer misses

### For Developers

1. **Type-Safe**: Zod schemas ensure valid planner outputs
2. **Robust**: Fallback planner handles LLM failures gracefully
3. **Testable**: All components unit-tested (91/91 tests passing)
4. **Maintainable**: Clear separation of concerns (planner → executor → aggregator → display)
5. **Extensible**: Easy to add new search strategies or scoring factors

## Usage Examples

### Example 1: Budget-Based Search

```
User: "gaming laptop under 60000"

Planner Output:
  Intent: Gaming laptop for ~₹60,000
  Priorities: [GPU, RAM, processor, cooling]
  Brands: [ASUS, HP, Lenovo, MSI]
  Queries:
    • ASUS TUF Gaming A15 Ryzen 5 (50%)
    • HP Pavilion Gaming 15 i5 GTX (30%)
    • Lenovo IdeaPad Gaming 3 (20%)

Result: 6 best gaming laptops with RTX GPUs under budget
```

### Example 2: Feature-Focused Search

```
User: "phone with good camera and battery"

Planner Output:
  Intent: Smartphone prioritizing camera & battery
  Priorities: [camera, battery, fast-charging]
  Queries:
    • Samsung Galaxy M34 5G 6000mAh (40%)
    • Realme 11 Pro+ 200MP camera (35%)
    • Redmi Note 12 Pro+ (25%)

Result: Phones ranked by camera quality and battery capacity
```

### Example 3: Brand Preference (with context)

```
Context: User previously searched for Samsung phones

User: "new phone 25000"

Planner Output:
  Intent: New Samsung smartphone ~₹25,000
  Brands: [Samsung, OnePlus] (context-aware)
  Queries:
    • Samsung Galaxy A34 5G (45%)
    • Samsung Galaxy M54 (30%)
    • OnePlus Nord CE3 (25%)

Result: Samsung-first results, fallback to OnePlus
```

## Configuration

### Environment Variables

```bash
# Required for LLM planner
GOOGLE_GENERATIVE_AI_API_KEY=your_gemini_api_key

# Optional: Use smaller/cheaper model for planning
DEFAULT_MODEL=gemini-2.5-flash-lite  # or gemini-1.5-flash
```

### Planner Options

```typescript
const plan = await planSearch({
  userMessage: "laptop 50000", // Required: user query
  context: contextManager.getState(), // Optional: conversation context
  maxCandidates: 5, // Default: 5 (range: 1-6)
  temperature: 0.1, // Default: 0.1 (deterministic)
  model: "gemini-1.5-flash", // Optional: override default model
});
```

## Performance & Cost

### LLM Costs

- **Per Search**: 1 additional LLM call (planner)
- **Tokens**: ~500-1000 input + ~300-500 output
- **Cost**: ~$0.001-0.003 per search (Gemini Flash)
- **Mitigation**: Use cheaper model for planning (Flash Lite)

### Search API Costs

- **More searches**: 3-5 queries instead of 1
- **Offset by**: Better relevance = fewer follow-up searches
- **Cost**: ~$0.01-0.03 per search (SerpAPI)

### Speed

- **Overhead**: +1-2 seconds for LLM planning
- **Parallel searches**: Candidates executed concurrently
- **Total**: ~3-5 seconds (similar to old single-search with retries)

## Testing

Run tests to verify planner:

```bash
npm run test
```

Expected output:

```
✓ tests/agent/search-planner.test.ts (14)
  ✓ Schema Validation (4)
  ✓ normalizeCandidateWeights (3)
  ✓ formatPlannerExplanation (3)
  ✓ planSearch Integration (4)

Tests: 91 passed (91)
```

## Future Enhancements

1. **Caching**: Cache planner outputs for identical queries (TTL: 1 hour)
2. **Learning**: Store successful plans → improve future planning
3. **User Feedback**: "Was this search helpful?" → tune candidate weights
4. **Category-Specific Planning**: Specialized planners for phones/laptops/TVs
5. **Budget Optimization**: AI suggests best price point for user needs
6. **Multi-Turn Refinement**: "Show me more like #3" → re-plan based on selection

## Troubleshooting

### Planner Returns Generic Results

- Check LLM model (use Gemini Pro for better reasoning)
- Increase temperature slightly (0.2-0.3) for more creative queries
- Provide more context via ContextManager

### LLM Call Failures

- Fallback planner will activate automatically
- Check API key environment variable
- Verify Gemini API quota/rate limits

### Duplicate Products in Results

- Adjust `similarityThreshold` in `deduplicateProducts()` (default: 0.7)
- Lower = stricter deduplication (fewer duplicates, but may remove variants)
- Higher = looser deduplication (more variants, possible duplicates)

## Migration from Old System

The new system is **fully backward-compatible**. Existing code still works:

```typescript
// Old way (still works, but bypasses planner)
await searchShopping("laptop 50000", { num: 10 });

// New way (uses AI planner automatically)
// Just use the enhancedSearchTool - planner is integrated
```

No breaking changes to existing features:

- Fallback strategy still works
- Intelligence layer still applied
- Validation still runs
- Display format unchanged (just adds strategy info)

## Conclusion

The AI-Enhanced Search System represents a major leap forward in search quality. By using LLM reasoning BEFORE searching, we:

1. **Understand user intent** (not just keywords)
2. **Generate specific queries** (actual product models)
3. **Cover more ground** (multiple strategies)
4. **Deliver better results** (aggregated & scored)

This makes the search agent truly intelligent—it thinks like a shopping expert, not a keyword matcher.

---

**Status**: ✅ Implemented, Tested (91/91 passing), Production-Ready
**Version**: 0.2.0
**Last Updated**: 2025-11-13
