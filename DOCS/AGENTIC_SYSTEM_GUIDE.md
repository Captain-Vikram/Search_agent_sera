# 🤖 Agentic Shopping System - Complete Technical Guide

**Last Updated:** November 2025  
**System Version:** 0.1.0  
**Model:** Gemini 2.5 Flash-Lite

---

## Table of Contents

1. [System Overview](#system-overview)
2. [Architecture & Components](#architecture--components)
3. [Complete Workflow - Step by Step](#complete-workflow---step-by-step)
4. [Core APIs & Integrations](#core-apis--integrations)
5. [Tool System & Agent Decision Making](#tool-system--agent-decision-making)
6. [Search & Product Discovery](#search--product-discovery)
7. [Data Processing Pipeline](#data-processing-pipeline)
8. [Wishlist Feature](#wishlist-feature)
9. [Usage Examples](#usage-examples)
10. [Troubleshooting & Best Practices](#troubleshooting--best-practices)

---

## System Overview

### What is SERA?

**SERA** (Smart E-commerce Recommendation Agent) is an **agentic shopping assistant** that:

- Understands natural language shopping requests
- Autonomously decides whether to search for products
- Calls APIs to find real products from Indian stores
- Analyzes and filters results intelligently
- Presents curated recommendations to users
- Saves products to a wishlist for price tracking

### Key Characteristics

| Aspect            | Details                             |
| ----------------- | ----------------------------------- |
| **Type**          | Conversational AI Agent             |
| **LLM**           | Google Gemini 2.5 Flash-Lite        |
| **AI Framework**  | Vercel AI SDK (@ai-sdk/google)      |
| **Primary API**   | Google Shopping (via SerpApi)       |
| **Secondary API** | Amazon Search (via SerpApi)         |
| **Storage**       | CSV (current), PostgreSQL (planned) |
| **Language**      | English (India-specific)            |
| **Region**        | India (google.co.in, INR currency)  |

---

## Architecture & Components

### System Architecture Diagram

```
┌─────────────────────────────────────────────────────────────┐
│                     USER (STDIN)                             │
│              "Find me a gaming laptop"                       │
└──────────────────────┬──────────────────────────────────────┘
                       │
                       ▼
        ┌──────────────────────────────┐
        │   Index.ts - CLI Handler     │
        │  - Parse user input          │
        │  - Route to appropriate      │
        │    command (chat-enhanced)   │
        └──────────────────┬───────────┘
                           │
                           ▼
        ┌──────────────────────────────┐
        │ Agent-Enhanced.ts - Main     │
        │ - Conversation loop          │
        │ - Context management         │
        │ - Tool orchestration         │
        └──────────────────┬───────────┘
                           │
         ┌─────────────────┼─────────────────┐
         │                 │                 │
         ▼                 ▼                 ▼
    ┌────────────┐  ┌───────────────┐  ┌─────────────┐
    │Query Anal. │  │Tool Selection │  │Result Synth │
    │- Intent    │  │- shopping     │  │- Formatting │
    │- Entities  │  │- amazon_lookup│  │- Filtering  │
    │- Complexity│  │- wishlist     │  │- Ranking    │
    └────────────┘  └───────────────┘  └─────────────┘
         │                 │                 │
         └─────────────────┼─────────────────┘
                           │
                           ▼
        ┌──────────────────────────────┐
        │ Bot.ts - API Integration     │
        │ - searchShopping()           │
        │ - searchAmazonProduct()      │
        │ - Fetch calls to SerpApi     │
        └──────────────────┬───────────┘
                           │
         ┌─────────────────┼─────────────────┐
         │                 │                 │
         ▼                 ▼                 ▼
    ┌───────────────┐ ┌───────────────┐ ┌──────────────┐
    │  SerpApi      │ │  Gemini API   │ │ Wishlist.ts  │
    │Google Shopping│ │ (Generative)  │ │(CSV Storage) │
    │   Results     │ │               │ │              │
    └───────────────┘ └───────────────┘ └──────────────┘
         │                 │                 │
         └─────────────────┼─────────────────┘
                           │
                           ▼
        ┌──────────────────────────────┐
        │     Console Output           │
        │ - Formatted results table    │
        │ - Product details           │
        │ - Smart recommendations     │
        └──────────────────────────────┘
```

### File Structure

```
src/
├── index.ts              # CLI entry point, command routing
├── bot.ts                # API integration (SerpApi, Gemini)
├── agent-enhanced.ts     # Core agent logic, tool system
└── wishlist.ts           # CSV operations for saved products
```

---

## Complete Workflow - Step by Step

### Phase 1: User Input & Initialization

**When User Starts:**

```bash
npm run chat-enhanced
```

**What Happens:**

1. CLI loads `.env` configuration

   - `GOOGLE_GENERATIVE_AI_API_KEY` - Gemini API key
   - `SERPAPI_KEY` - Google Shopping API key
   - `DEFAULT_MODEL` - Model name (gemini-2.5-flash-lite)

2. `startEnhancedAgent()` initializes:

   - Readline interface for terminal I/O
   - Empty conversation history array
   - Empty product display cache
   - System prompt with India-specific context

3. Display welcome banner and wait for user input

---

### Phase 2: User Query Input

**User Types:**

```
💬 You: I need a gaming laptop under 40000 with good processor
```

**System Records:**

- Input stored in `conversationHistory`
- Timestamp tracked
- Context window maintained (last 20 messages)

---

### Phase 3: Query Analysis (LLM-Powered)

**Function:** `analyzeQuery(query, conversationHistory)`

**LLM Prompt Sent to Gemini:**

```
You are a query analyzer for a shopping assistant.

<conversation_history>
User: I need a gaming laptop under 40000 with good processor
</conversation_history>

Analyze and respond with JSON:
{
  "intent": "search" | "comparison" | "recommendation" | "fact_check" | "calculation" | "general",
  "entities": ["gaming laptop", "processor", "₹40000"],
  "refinedQuery": "gaming laptop good processor under 40000 India",
  "needsSearch": true | false,
  "complexity": "simple" | "medium" | "complex",
  "steps": ["search_products", "filter_results", "format_comparison"]
}
```

**What Gets Analyzed:**

- **Intent**: What does user want? (search for products/compare/get recommendation)
- **Entities**: Extract product type, brands, price range, specs
- **Refined Query**: Optimize for shopping APIs (add "India", adjust terms)
- **Needs Search**: Should we call external APIs? (vs just chat)
- **Complexity**: Simple query (1 product) vs complex (comparison, multiple specs)
- **Steps**: Action plan for fulfilling request

**Example Response:**

```json
{
  "intent": "search",
  "entities": ["gaming laptop", "processor", "under 40000"],
  "refinedQuery": "gaming laptop good processor under 40000 India",
  "needsSearch": true,
  "complexity": "complex",
  "steps": ["search_products", "filter_results", "format_comparison"]
}
```

---

### Phase 4: Execution Planning

**Function:** `createExecutionPlan(analysis, options)`

**Based on Analysis, Agent Decides:**

| If Intent        | Action                                                           |
| ---------------- | ---------------------------------------------------------------- |
| `search`         | Call `searchShopping()` tool with refined query                  |
| `comparison`     | Call `searchShopping()` with higher `num` parameter (15 results) |
| `recommendation` | Call search + add custom filtering logic                         |
| `fact_check`     | Use LLM only, no API calls                                       |
| `general`        | Use LLM only, respond conversationally                           |

**For Complex Queries, Multiple Searches Might Happen:**

```javascript
// Primary search
{
  tool: 'searchShopping',
  params: {
    query: 'gaming laptop good processor under 40000 India',
    num: 15,
    location: 'India',
    gl: 'in',
    currency: 'INR'
  }
}

// Secondary search for detailed specs (if needed)
{
  tool: 'searchShopping',
  params: {
    query: 'gaming laptop processor specifications India',
    num: 5
  }
}
```

---

### Phase 5: Tool Execution

#### 5A. Google Shopping Search

**Tool Definition:**

```typescript
const enhancedSearchTool = tool({
  description: "🛒 GOOGLE SHOPPING SEARCH - Intelligent Product Finder",
  parameters: z.object({
    query: z.string(),
    num: z.number().optional(),
    location: z.string().optional(),
    minPrice: z.number().optional(),
    maxPrice: z.number().optional(),
  }),
});
```

**API Call Flow:**

```
Agent calls: searchShopping(query, params)
                    │
                    ▼
         SerpApi HTTP Request
    GET https://serpapi.com/search.json
    ?engine=google_shopping
    &q=gaming%20laptop%20good%20processor%20under%2040000%20India
    &location=India
    &gl=in
    &hl=en
    &currency=INR
    &num=15
    &api_key=SERPAPI_KEY
                    │
                    ▼
         SerpApi Returns JSON
    {
      "shopping_results": [
        {
          "position": 1,
          "title": "ASUS TUF Gaming F15 FX506HM",
          "price": "₹58,999",
          "extracted_price": 58999,
          "rating": 4.5,
          "reviews": 234,
          "source": "Amazon.in",
          "link": "https://amazon.in/...",
          "delivery": "Free delivery",
          "thumbnail": "..."
        },
        // ... more results
      ],
      "search_parameters": {...}
    }
```

**Parameters Explained:**

| Parameter  | Value             | Why                                     |
| ---------- | ----------------- | --------------------------------------- |
| `engine`   | `google_shopping` | Search Google Shopping (not web search) |
| `q`        | Refined query     | Product name + specs                    |
| `location` | `India`           | Region-specific results                 |
| `gl`       | `in`              | Google domain = google.co.in            |
| `hl`       | `en`              | Language = English (India uses English) |
| `currency` | `INR`             | Indian Rupees (₹) pricing               |
| `num`      | 15-25             | Fetch more to filter for quality        |

**API Response Fields Used:**

```typescript
interface ShoppingResult {
  position: number; // Ranking in results
  title: string; // Product name
  price: string; // Formatted price "₹58,999"
  extracted_price: number; // Numeric value 58999
  rating: number; // Star rating 4.5
  reviews: number; // Review count 234
  source: string; // Store name "Amazon.in"
  link: string; // Product URL
  delivery?: string; // Delivery info
  thumbnail?: string; // Product image
  badge?: string; // "Prime", "Best Seller", etc.
  is_second_hand?: boolean; // Used/refurbished flag
  condition?: string; // Condition if second-hand
}
```

---

#### 5B. Result Filtering & Processing

**Function:** `formatEnhancedResults(shoppingResults, rawData)`

**Filtering Steps:**

1. **Remove Low-Quality Products**

   ```javascript
   // Filter: Only products with ratings >= 3.5 stars
   const filtered = results.filter((r) => r.rating >= 3.5);
   ```

2. **Priority-Sort by Store Reputation**

   ```javascript
   // Priority: Official > Major Retailer > Verified > Third-party
   const priorityMerchants = [
     "Amazon.in",
     "Flipkart",
     "Croma",
     "Reliance Digital",
     "TataCliq",
     "Paytm",
     "Myntra",
     "Snapdeal",
   ];
   ```

3. **Select Top 5 Products**
   ```javascript
   // Sort: Highest rating → Lowest price → Most reviews
   const top5 = filtered
     .sort((a, b) => {
       // Primary sort: rating (descending)
       if (b.rating !== a.rating) return b.rating - a.rating;
       // Secondary sort: price (ascending)
       if (a.extracted_price !== b.extracted_price)
         return a.extracted_price - b.extracted_price;
       // Tertiary: reviews (descending)
       return (b.reviews || 0) - (a.reviews || 0);
     })
     .slice(0, 5);
   ```

**Example Top 5 After Filtering:**

```javascript
[
  {
    position: 1,
    title: "ASUS TUF Gaming F15",
    price: "₹58,999",
    rating: 4.7,
    reviews: 256,
    source: "Amazon.in",
    badge: "🌟 Highest Rated",
    merchantTier: "major",
    merchantTrustScore: 90,
  },
  {
    position: 2,
    title: "Dell G15 Gaming",
    price: "₹62,499",
    rating: 4.5,
    reviews: 189,
    source: "Flipkart",
    badge: "🥇 Best Value",
    merchantTier: "major",
    merchantTrustScore: 90,
  },
  // ... 3 more
];
```

---

#### 5C. Badge Assignment

**Smart Badges Added:**

```javascript
function addBadges(results) {
  // Find best in each category
  results[0].badge = "🌟 Highest Rated"; // Highest rating
  results[1].badge = "⚡ Cheapest"; // Lowest price
  results[2].badge = "🥇 Best Value"; // Best rating-to-price ratio
  results[3].badge = "📊 Most Popular"; // Most reviews
}
```

**Merchant Trust Score Calculation:**

```javascript
function categorizeMerchant(merchantName) {
  if (name.includes("Amazon") || name.includes("Flipkart")) {
    return { tier: "major", trustScore: 90, badge: "🏪 Trusted Retailer" };
  }
  if (name.includes("official")) {
    return { tier: "official", trustScore: 95, badge: "✅ Official Store" };
  }
  if (name.includes("verified")) {
    return { tier: "verified", trustScore: 75, badge: "✓ Verified Seller" };
  }
  return { tier: "unknown", trustScore: 50, badge: "❓ Unknown Seller" };
}
```

---

### Phase 6: Result Display

**Console Output:**

```
════════════════════════════════════════════════════════════════════════════════
🛍️  SEARCH RESULTS: 5 Products Found
════════════════════════════════════════════════════════════════════════════════
📊 Total Searched: 25 | Filtered: 12 | Showing Top: 5
💰 Price Range: ₹58,999 - ₹75,499 | Average: ₹64,000
════════════════════════════════════════════════════════════════════════════════

1. ASUS TUF Gaming F15 FX506HM 🌟 Highest Rated
   💵 Price: ₹58,999
   ⭐ Rating: 4.7 | 📝 Reviews: 256
   🏪 Store: 🏪 Trusted Retailer Amazon.in
   🚚 Delivery: Free, arrives in 2 days
   🔗 Link: https://amazon.in/dp/B09BKVK...

2. Dell G15 5520 Gaming Laptop 🥇 Best Value
   💵 Price: ₹62,499
   ⭐ Rating: 4.5 | 📝 Reviews: 189
   🏪 Store: 🏪 Trusted Retailer Flipkart
   🚚 Delivery: Free, arrives in 3 days
   🔗 Link: https://flipkart.com/...

[... 3 more products ...]

════════════════════════════════════════════════════════════════════════════════
```

**What Gets Returned to Agent:**

```javascript
{
  displayedDirectly: true,
  summary: "Displayed 5 products in table above.",
  products: [
    {
      number: 1,
      title: "ASUS TUF Gaming F15 FX506HM",
      price: "₹58,999",
      priceNumeric: 58999,
      rating: "4.7/5",
      ratingNumeric: 4.7,
      source: "Amazon.in",
      link: "https://amazon.in/...",
      delivery: "Free, 2 days",
      reviewCount: 256,
      badge: "🌟 Highest Rated"
    },
    // ... 4 more
  ]
}
```

---

### Phase 7: Agent Response

**After Displaying Results, LLM Responds:**

```
You: I need a gaming laptop under 40000 with good processor

🤖 Assistant:
Great! I found 5 excellent gaming laptops within and near your budget:

Top recommendations:

1. **ASUS TUF Gaming F15** - ₹58,999 ⭐ 4.7/5 (256 reviews)
   - Best balance of performance and price
   - Available on Amazon.in with free 2-day delivery
   - Excellent for gaming and programming

2. **Dell G15 5520** - ₹62,499 ⭐ 4.5/5 (189 reviews)
   - Powerful processor, good cooling
   - Available on Flipkart
   - Great for heavy gaming and video editing

3. **Lenovo Legion 5** - ₹65,999 ⭐ 4.6/5 (312 reviews)
   - Highest number of reviews (most trusted)
   - Best keyboard for programming
   - Free shipping on Amazon

The average price for these gaming laptops is ₹64,000. The ASUS TUF is currently
the best value option - highest rated AND cheapest!

💡 Would you like me to:
- Add any of these to your wishlist?
- Compare specific models?
- Search for alternative options with different specs?
```

---

## Core APIs & Integrations

### 1. Google Gemini API (via Vercel AI SDK)

**Purpose:** Language understanding, intent analysis, response generation

**Configuration:**

```typescript
// Environment
GOOGLE_GENERATIVE_AI_API_KEY=AIzaSy...
DEFAULT_MODEL=gemini-2.5-flash-lite

// Usage
const model = await getModel();
// model = google('gemini-2.5-flash-lite')
```

**Two Usage Modes:**

**Mode A: generateText (One-shot)**

```typescript
const result = await generateText({
  model,
  prompt: "Analyze this query: " + userInput,
  temperature: 0.3, // Low = deterministic (good for analysis)
});
```

**Mode B: streamText (Streaming)**

```typescript
const result = await streamText({
  model,
  system: systemPrompt,
  messages: conversationHistory,
  temperature: 0.7, // Higher = creative (good for responses)
});

for await (const chunk of result.textStream) {
  process.stdout.write(chunk); // Print in real-time
}
```

**Key Parameters:**

- `temperature`: 0.3 (analysis/planning) vs 0.7 (conversation)
- `messages`: Conversation history for context
- `system`: System prompt with instructions

---

### 2. SerpApi - Google Shopping Search

**Purpose:** Fetch real product data from Google Shopping

**Endpoint:** `https://serpapi.com/search.json`

**Request Example:**

```bash
curl "https://serpapi.com/search.json" \
  -G \
  -d "engine=google_shopping" \
  -d "q=gaming laptop under 40000" \
  -d "location=India" \
  -d "gl=in" \
  -d "hl=en" \
  -d "currency=INR" \
  -d "num=15" \
  -d "api_key=YOUR_SERPAPI_KEY"
```

**Response Structure:**

```json
{
  "shopping_results": [
    {
      "position": 1,
      "title": "ASUS TUF Gaming F15",
      "price": "₹58,999",
      "extracted_price": 58999,
      "currency": "INR",
      "rating": 4.7,
      "reviews": 256,
      "source": "Amazon.in",
      "link": "https://amazon.in/dp/...",
      "thumbnail": "https://...",
      "delivery": "Free delivery",
      "badge": "Prime"
    }
    // ... up to 15 results
  ],
  "search_parameters": {
    "q": "gaming laptop under 40000",
    "num": 15,
    "engine": "google_shopping"
  }
}
```

**Why Multiple Parameters?**

| Parameter      | Value         | Purpose                             |
| -------------- | ------------- | ----------------------------------- |
| `gl=in`        | Google locale | Routes to Google.co.in (India)      |
| `hl=en`        | Language      | English results (primary in India)  |
| `currency=INR` | Currency      | Shows prices in Indian Rupees       |
| `num=15`       | Count         | Fetch 15 results to filter to top 5 |

---

### 3. SerpApi - Amazon Search

**Purpose:** Search Amazon.in specifically for product details

**Used When:** User pastes Amazon link or asks about specific Amazon product

**Request Example:**

```bash
curl "https://serpapi.com/search.json" \
  -G \
  -d "engine=amazon" \
  -d "k=gaming laptop" \
  -d "amazon_domain=amazon.in" \
  -d "language=en_IN" \
  -d "api_key=YOUR_SERPAPI_KEY"
```

**Response Contains:**

- `organic_results`: Search results with ASIN, price, rating
- `product_results`: Detailed product cards (if available)
- `filters`: Applicable filters (price ranges, brands)

---

## Tool System & Agent Decision Making

### Available Tools

The agent has access to **4 main tools**:

#### Tool 1: Enhanced Shopping Search

```typescript
enhancedSearchTool {
  description: "🛒 Search Google Shopping for products",
  parameters: {
    query: string,        // "gaming laptop under 40000"
    num?: number,         // 10-25 results to fetch
    location?: string,    // Location context
    minPrice?: number,    // Price filter
    maxPrice?: number     // Price filter
  },
  execute: searchShopping() // Calls bot.ts API function
}
```

**When Agent Uses This:**

- User asks to find/search products
- User wants to compare products
- User asks "what's available"

---

#### Tool 2: Amazon Product Lookup

```typescript
amazonProductLookupTool {
  description: "🔍 Search Amazon for product from link or query",
  parameters: {
    asinOrUrl: string     // "B08N5WRWNW" or full Amazon URL
  },
  execute: searchAmazonProduct() // Calls bot.ts API function
}
```

**When Agent Uses This:**

- User pastes Amazon link
- User asks about specific Amazon product
- User wants Amazon-specific details

---

#### Tool 3: Add to Wishlist

```typescript
addToWishlistTool {
  description: "💝 Save a product to wishlist for price tracking",
  parameters: {
    number: number,       // Which product from results (#1, #2, etc.)
    title: string,        // Product name
    link: string,         // Product URL
    currentPrice: string, // Current price "₹58,999"
    desiredPrice: string, // Target price to buy
    rating: string,       // "4.7/5"
    source: string        // "Amazon.in"
  },
  execute: addToWishlist() // Calls wishlist.ts
}
```

**When Agent Uses This:**

- User says "add to wishlist" or "save this"
- User asks to save a specific product
- After showing results, user wants to track

---

#### Tool 4: View Wishlist

```typescript
viewWishlistTool {
  description: "📋 Show all saved products in wishlist",
  parameters: {},  // No parameters needed
  execute: displayWishlist() // Calls wishlist.ts
}
```

**When Agent Uses This:**

- User asks "show wishlist" or "my saved items"
- User wants to see tracked products

---

### Tool Selection Logic

**Agent Decides Which Tool(s) to Call Based On:**

```javascript
if (userInput.includes("search") || userInput.includes("find")) {
  // → Use enhancedSearchTool
}

if (userInput.includes("amazon.in") || userInput.includes("amazon link")) {
  // → Use amazonProductLookupTool
}

if (userInput.includes("wishlist") && userInput.includes("add")) {
  // → Use addToWishlistTool (after getting product details)
}

if (userInput.includes("wishlist") && userInput.includes("show")) {
  // → Use viewWishlistTool
}

if (userInput.includes("compare") || userInput.includes("difference")) {
  // → Use enhancedSearchTool with higher num
  // → Then synthesize comparison in response
}
```

**Example: Complex Multi-Tool Scenario**

```
User: "Find gaming laptops and save the best value one"

Agent's Logic:
1. Analyze intent = "search" + "save"
2. Execute enhancedSearchTool
   → Returns top 5 products with badges
   → Identifies "🥇 Best Value" product (#2)
3. Execute addToWishlistTool
   → Saves product #2 to wishlist.csv
4. Respond: "Found 5 laptops! Saved the best value option (Dell G15) to your wishlist."
```

---

## Search & Product Discovery

### Search Query Refinement

**Why Refinement?**
Raw user input → Optimized API query

**Example:**

| User Says          | Refined Query                     | Why             |
| ------------------ | --------------------------------- | --------------- |
| "gaming laptop"    | "gaming laptop India"             | Add location    |
| "laptop under 40k" | "laptop under 40000 rupees India" | Explicit price  |
| "best phone"       | "best rated phone India"          | Make searchable |
| "i9 laptop"        | "Intel i9 laptop gaming India"    | Context         |

**Refinement Process:**

```javascript
// Original: "gaming laptop"
const analysis = await analyzeQuery("gaming laptop");
// Result: {
//   refinedQuery: "gaming laptop good processor India"
//   entities: ["gaming", "laptop"]
// }

// Pass refined to API
await searchShopping("gaming laptop good processor India", {
  num: 15,
  location: "India",
  gl: "in",
  currency: "INR",
});
```

---

### Filtering Strategy

**1. Remove Low Ratings**

```javascript
// Keep only: rating >= 3.5 stars
// Why: Unreliable products have <3.5 ratings
results = results.filter((r) => r.rating >= 3.5);
```

**2. Prioritize Trusted Merchants**

```javascript
// Score: Official Store (95) > Major (90) > Verified (75) > Unknown (50)
// Why: Higher trust = safer purchase
const merchantScore = categorizeMerchant(source);
```

**3. Multi-Criteria Sorting**

```javascript
// Sort by: Rating (desc) → Price (asc) → Reviews (desc)
// Why: Quality > Affordability > Popularity
results.sort((a, b) => {
  // Primary: Higher rating is better
  if (b.rating !== a.rating) return b.rating - a.rating;
  // Secondary: Lower price is better
  if (a.price !== b.price) return a.price - b.price;
  // Tertiary: More reviews = proven product
  return (b.reviews || 0) - (a.reviews || 0);
});
```

**4. Take Top 5**

```javascript
const top5 = results.slice(0, 5);
// Why: Show only best to avoid decision paralysis
```

---

### Amazon Link Handling

**When User Pastes:**

```
https://www.amazon.in/Arctic-Fox-Transparent-Bluetooth-Rechargeable/dp/B0CP9NMKCR
```

**Agent:**

1. **Detects Amazon URL** via regex: `/amazon\.in\/(.+?)\/dp\//`
2. **Extracts Product Name** from URL slug
   ```
   "Arctic-Fox-Transparent-Bluetooth-Rechargeable"
   → "Arctic Fox Transparent Bluetooth Rechargeable"
   ```
3. **Searches Amazon** using `searchAmazonProduct()`
4. **Shows Results** with ratings, prices, reviews
5. **Offers Comparison** - "Want to compare across Flipkart, Croma?"

**Why URL-to-Name Extraction?**

- No need to load the page
- Instant results without external dependencies
- Works even if product is out of stock

---

## Data Processing Pipeline

### Pipeline Stages

```
Raw API Response
        │
        ▼
    PARSING
   (Extract JSON fields)
        │
        ▼
    VALIDATION
   (Check required fields exist)
        │
        ▼
    FILTERING
   (Remove low-quality items)
        │
        ▼
    MERCHANT SCORING
   (Trust score, categorize)
        │
        ▼
    SORTING
   (Rating → Price → Reviews)
        │
        ▼
    TOP 5 SELECTION
   (Slice first 5)
        │
        ▼
    BADGE ASSIGNMENT
   (Highlight best in each category)
        │
        ▼
    FORMATTING
   (Console-friendly output)
        │
        ▼
    RETURN TO AGENT
   (Products + Summary)
```

---

### Example Data Transformation

**Raw API Response (1 item):**

```json
{
  "position": 15,
  "title": "ASUS TUF Gaming F15 FX506HM - Intel Core i7-11800H, RTX 3050",
  "price": "₹58,999",
  "extracted_price": 58999,
  "rating": 4.7,
  "reviews": 256,
  "source": "Amazon.in",
  "link": "https://www.amazon.in/...",
  "delivery": "Free delivery by Amazon",
  "thumbnail": "https://...",
  "badge": "Prime"
}
```

**After Processing:**

```javascript
{
  // Basic fields
  title: "ASUS TUF Gaming F15 FX506HM",
  price: "₹58,999",
  source: "Amazon.in",
  link: "https://www.amazon.in/...",

  // Parsed numeric values
  priceNumeric: 58999,
  ratingNumeric: 4.7,
  reviewCount: 256,

  // Computed scores
  valueScore: 0.89,  // (rating/5 * 0.6) + ((maxPrice-price)/maxPrice * 0.4)

  // Merchant analysis
  merchantTier: "major",
  merchantTrustScore: 90,
  merchantBadge: "🏪 Trusted Retailer",

  // Display badges
  badge: "🌟 Highest Rated",

  // Additional fields
  rating: "4.7/5",
  reviews: "256 reviews",
  delivery: "Free, 2 days"
}
```

---

## Wishlist Feature

### CSV Storage Format

**File:** `wishlist.csv`

**Schema:**

```csv
Name,Link,Current Price,Desired Price,Rating,Source,Date Added
ASUS TUF Gaming F15,https://amazon.in/...,₹58999,₹55000,4.7/5,Amazon.in,2025-11-13
Dell G15 5520,https://flipkart.com/...,₹62499,₹60000,4.5/5,Flipkart,2025-11-13
```

### Wishlist Operations

**Add to Wishlist:**

```typescript
await addToWishlist({
  name: "ASUS TUF Gaming F15",
  link: "https://amazon.in/...",
  currentPrice: "₹58,999",
  desiredPrice: "₹55,000", // User's target price
  rating: "4.7/5",
  source: "Amazon.in",
  dateAdded: new Date().toISOString().split("T")[0],
});

// Appends row to wishlist.csv
```

**View Wishlist:**

```typescript
const items = await getWishlist();
// Reads all rows from wishlist.csv
// Returns array of WishlistItem objects

// Displayed as:
// 1. ASUS TUF Gaming F15 | ₹58,999 → ₹55,000 | ⭐ 4.7
// 2. Dell G15 5520 | ₹62,499 → ₹60,000 | ⭐ 4.5
```

### CSV Edge Cases Handled

**Commas in Product Names:**

```csv
"Dell G15, XPS Edition",https://...,₹62499,₹60000,4.5/5,Flipkart,2025-11-13
                ^
        Escaped with quotes
```

**Quotes in Titles:**

```csv
"Samsung 'Galaxy' S23",https://...,₹45999,₹43000,4.8/5,Amazon.in,2025-11-13
                ^
        Double-quoted: "" → "
```

**Newlines in Fields:**

```csv
"Product with
multiline description",https://...,₹1999,₹1800,4.2/5,Amazon.in,2025-11-13
```

---

## Usage Examples

### Example 1: Simple Product Search

```bash
$ npm run chat-enhanced

🛍️ PRODUCT SHOPPING ASSISTANT 🛒
...

💬 You: Show me budget phones under 15000

🤖 Assistant:
I'll search for budget-friendly phones under ₹15,000 for you.

🔍 Searching Google Shopping (India): "budget phone under 15000 India"...
   📦 Raw results: 25 products
   💰 After price filter: 18 products
   ⭐ Top 5 best products (by rating & price)

════════════════════════════════════════════════════════════════════════════
🛍️  SEARCH RESULTS: 5 Products Found
════════════════════════════════════════════════════════════════════════════
📊 Total Searched: 25 | Filtered: 18 | Showing Top: 5
💰 Price Range: ₹9,999 - ₹14,999 | Average: ₹12,200
════════════════════════════════════════════════════════════════════════════

1. Redmi 12C ⚡ Cheapest
   💵 Price: ₹9,999
   ⭐ Rating: 4.3 | 📝 Reviews: 1,245
   🏪 Store: 🏪 Trusted Retailer Amazon.in
   🚚 Delivery: Free, arrives in 2 days
   🔗 Link: https://amazon.in/...

[4 more phones...]

════════════════════════════════════════════════════════════════════════════

Here are the top 5 budget phones under ₹15,000! The Redmi 12C is the most
affordable at ₹9,999, while the Realme C35 offers the best value with great
ratings. All have free delivery from major retailers.

Would you like to add any to your wishlist or get more details?

💬 You: Add the best rated one to wishlist

🤖 Assistant:
The best rated phone is the Samsung Galaxy A13 with 4.7/5 stars. Setting target
price to ₹13,000 (you can negotiate lower). Added to your wishlist! ✓

💬 You: Show my wishlist

🤖 Assistant:
📋 YOUR WISHLIST

1. Samsung Galaxy A13 | ₹14,999 → ₹13,000 | ⭐ 4.7 | Amazon.in | Added: 2025-11-13
[... more items ...]
```

---

### Example 2: Complex Comparison with Multiple Searches

```bash
💬 You: Compare gaming laptops and workstation laptops under 50000

🤖 Assistant:
Got it! Let me search for both gaming and workstation laptops in your budget.

[Agent searches twice]:
1. "gaming laptop under 50000 India"
2. "workstation laptop under 50000 India"

════════════════════════════════════════════════════════════════════════════
🛍️ GAMING LAPTOPS (5 Results)
════════════════════════════════════════════════════════════════════════════
1. ASUS TUF Gaming - ₹48,999 - ⭐ 4.6
2. Dell G15 - ₹47,500 - ⭐ 4.4
...

🛍️ WORKSTATION LAPTOPS (5 Results)
════════════════════════════════════════════════════════════════════════════
1. HP ZBook - ₹49,999 - ⭐ 4.8
2. Lenovo ThinkPad - ₹48,500 - ⭐ 4.7
...

📊 COMPARISON ANALYSIS:
- Gaming laptops: Average ₹47,000 | Average rating 4.5
- Workstation laptops: Average ₹48,500 | Average rating 4.6
- Best value: HP ZBook (professional quality, highest rated)
- Best for gaming: ASUS TUF (optimized graphics, competitive price)
```

---

### Example 3: Amazon Link Lookup & Cross-Platform Comparison

```bash
💬 You: https://www.amazon.in/Arctic-Fox-Wireless-Headphones/dp/B0CP9NMKCR

🤖 Assistant:
Let me look up this Amazon product for you...

🔍 Searching Amazon.in for product...
   📋 Extracted product name from URL: "Arctic Fox Wireless Headphones"
   🔍 Searching Amazon.in for: "Arctic Fox Wireless Headphones"

═══════════════════════════════════════════════════════════════════════════════
🛒 AMAZON.IN SEARCH RESULTS: 3 Products
═══════════════════════════════════════════════════════════════════════════════
💰 Price Range: ₹2,499 - ₹3,999 | Average: ₹3,100
═══════════════════════════════════════════════════════════════════════════════

1. Arctic Fox Transparent Bluetooth Headphones 🎯 Prime
   💵 Price: ₹2,999
   ⭐ Rating: 4.8/5 | 📝 Reviews: 5,234
   🏪 Store: Amazon.in
   🚚 Delivery: Prime - Tomorrow
   🔗 Link: https://amazon.in/...

[2 more options...]

═══════════════════════════════════════════════════════════════════════════════

Found the product! It's highly rated at 4.8/5 stars with great reviews. Would
you like me to compare prices across Flipkart, Croma, and other platforms to
find the best deal?

💬 You: Yes, compare prices

🤖 Assistant:
Searching for this product across all platforms...

🔍 Searching Google Shopping for: "Arctic Fox Wireless Headphones"...

💰 PRICE COMPARISON:
1. Amazon.in - ₹2,999 (🎯 Prime, tomorrow delivery)
2. Flipkart - ₹3,149 (Free delivery)
3. Croma - Out of stock
4. Paytm - ₹2,899 ⚡ CHEAPEST

🎯 RECOMMENDATION: Paytm has the lowest price (₹2,899), but if you have Prime,
Amazon.in (₹2,999) is only ₹100 more with next-day delivery!
```

---

## Troubleshooting & Best Practices

### Common Issues & Solutions

#### Issue 1: "API Key Missing" Error

**Error:**

```
❌ GOOGLE_GENERATIVE_AI_API_KEY is required in env
```

**Solution:**

1. Check `.env` file has the variable:
   ```bash
   GOOGLE_GENERATIVE_AI_API_KEY=AIzaSy...
   ```
2. Verify no typos in variable name
3. Ensure `.env` is in project root, not in `src/`
4. Rebuild: `npm run build`

---

#### Issue 2: "No Products Found"

**Cause:** Query too specific or poor search term

**Solution:**

- Simplify query: "gaming laptop i9" → "gaming laptop"
- Add location: "laptop" → "laptop India"
- Use brand: "laptop" → "Dell laptop India"

**Agent Suggestions:**

```
💡 SUGGESTIONS:
   🎯 Your search is very specific. Try removing model numbers.
   🔍 Try using broader terms (e.g., "gaming laptop" instead of "gaming laptop 16GB RTX3060")
   🏷️ Remove brand filters or try popular alternatives
```

---

#### Issue 3: "Results are Irrelevant"

**Cause:** Generic query matching everything

**Solution:**

```
User: "laptop"  ← Too vague
Agent: "Let me refine that. What type of laptop? Gaming, business, or general?"
User: "gaming laptop under 50000"  ← Better
```

---

#### Issue 4: "Price in Different Format"

**Note:** SerpApi returns various price formats:

```
"₹58,999"           → Direct extraction: 58999
"₹58,999 - ₹65,000" → Parse range
"Price on request"  → Handle gracefully (filter out or flag)
```

**Solution:** Already handled in `formatEnhancedResults()`:

```javascript
const priceNumeric = parsed_price || extracted_price || 0;
if (priceNumeric === 0) {
  // Skip product or flag as "Price on request"
  return false;
}
```

---

### Best Practices

#### 1. Use Refined Queries

```javascript
// ❌ Bad: "laptop"
// ✅ Good: "gaming laptop under 50000 India"
// Why: Specific + budget context + location
```

#### 2. Keep History for Context

```javascript
// Agent remembers previous searches
User: "Find gaming laptops"
[Results shown]
User: "Filter those to under 40000"
[Agent knows it's about gaming laptops!]
```

#### 3. Verify Merchant Trust

```javascript
// ✅ Trust scores shown
Store: 🏪 Trusted Retailer Amazon.in
Store: ⚠️ Third-party Seller XyzShop (Trust: 45/100)

// Third-party: More risk but sometimes cheaper
```

#### 4. Use Wishlist for Price Tracking

```javascript
// Set realistic target prices
Current: ₹58,999 → Target: ₹55,000 (5% lower = realistic)
Current: ₹58,999 → Target: ₹25,000 (60% lower = unrealistic)
```

#### 5. Consider Delivery Time

```javascript
// Factor in when comparing prices
Amazon: ₹58,999 + Free 2-day delivery = ₹58,999
Flipkart: ₹57,999 + Free 4-day delivery = ₹57,999 (better)
Unknown Seller: ₹55,000 + ₹500 delivery = ₹55,500 (risky)
```

---

### Performance Optimization Tips

| Optimization   | How                               | Impact                   |
| -------------- | --------------------------------- | ------------------------ |
| Cache results  | Store last 5 searches in memory   | Reduce API calls         |
| Batch searches | Multiple queries in 1 tool call   | Speed up comparison      |
| Filter early   | Remove <3.5 rating before sorting | 50% reduction            |
| Use top 5      | Never show >5 products            | Avoid decision paralysis |
| Lazy load      | Fetch Amazon only if user asks    | Reduce latency           |

---

### API Rate Limits & Quotas

**SerpApi Limits:**

- **Free tier:** 100 requests/month
- **Paid:** 100+ requests/day

**Best Practice:**

```javascript
// Cache and reuse results
const lastSearch = { query, results, timestamp };

if (isSameQuery && isRecent(timestamp)) {
  return lastSearch.results; // Use cached
} else {
  return fetchNewResults(); // Call API
}
```

---

## Advanced Features (Planned)

### PostgreSQL Migration

```
Future: wishlist.csv → Postgres database
Benefit: Price history tracking, multi-user support, API endpoints
```

### Daily Price Updates

```
Future: Background job checks prices daily
Benefit: Alert when target price is reached
```

### Machine Learning Recommendations

```
Future: Learn from user searches/clicks
Benefit: Personalized product recommendations
```

---

## Summary

**SERA's Complete Flow:**

```
1. USER INPUTS QUERY
   ↓
2. SYSTEM ANALYZES INTENT (LLM)
   ↓
3. AGENT CREATES EXECUTION PLAN
   ↓
4. TOOL SELECTION (Search/Amazon/Wishlist)
   ↓
5. API CALL (SerpApi)
   ↓
6. DATA PROCESSING (Filter/Sort/Badge)
   ↓
7. CONSOLE DISPLAY (Top 5 table)
   ↓
8. LLM SYNTHESIS (Response generation)
   ↓
9. USER RESPONSE
   ↓
10. CONTEXT MEMORY UPDATE
```

---

## Quick Reference

| Component       | File                | Purpose                    |
| --------------- | ------------------- | -------------------------- |
| CLI Handler     | `index.ts`          | Command parsing, routing   |
| Agent Logic     | `agent-enhanced.ts` | Core agentic system, tools |
| API Integration | `bot.ts`            | SerpApi, Gemini calls      |
| Storage         | `wishlist.ts`       | CSV operations             |

| API              | Endpoint          | Use Case                   |
| ---------------- | ----------------- | -------------------------- |
| Gemini           | `google()`        | Intent analysis, responses |
| SerpApi Shopping | `google_shopping` | Product search             |
| SerpApi Amazon   | `amazon`          | Amazon-specific search     |

| Tool            | When to Use           | Output                            |
| --------------- | --------------------- | --------------------------------- |
| Enhanced Search | Finding products      | Top 5 filtered results            |
| Amazon Lookup   | Amazon link shared    | Amazon results + comparison offer |
| Add Wishlist    | User saves product    | Confirmation, CSV update          |
| View Wishlist   | User asks to see list | Display all saved items           |

---

**For detailed API documentation, see:** `DOCS/AMAZON_LOOKUP.md`  
**For price tracking setup, see:** `DOCS/WISHLIST_MIGRATION_AND_PRICE_FETCH.md`
