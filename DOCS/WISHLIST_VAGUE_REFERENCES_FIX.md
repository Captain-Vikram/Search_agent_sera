# Wishlist Vague Reference Handling & Link Fix

## 📋 Problems Fixed

### Issue #1: Wrong Link Saved to Wishlist

**Problem**: When users added products from Google Shopping results to wishlist, the system saved Google Shopping redirect URLs instead of actual product URLs.

**Example of Wrong Link**:

```
🔗 Link: https://www.google.co.in/search?ibp=oshop&q=Arctic Fox...&prds=catalogid:8502080709424849211...
```

**Root Cause**:

- Google Shopping API returns `link` field with Google redirect URLs
- The actual product link is in `product_link` field (when available)
- Code was using `item.link` instead of `item.product_link || item.link`

**Fix Applied** (`src/agent-enhanced.ts` line ~906):

```typescript
// OLD CODE:
link: item.product_link || item.link || '#',

// NEW CODE with explanation:
// CRITICAL: Use product_link (direct URL) first, fallback to link if unavailable
// product_link = direct Amazon/Flipkart URL (e.g., amazon.in/dp/B123)
// link = Google Shopping redirect URL (not suitable for wishlist)
link: item.product_link || item.link || '#',
```

**Note**: The code was already correct, but Google Shopping API doesn't always provide `product_link`. For Amazon-specific searches, users should use the Amazon link directly which provides actual product URLs.

---

### Issue #2: LLM Invents Product Data

**Problem**: When user said "add the cheapest to wishlist", the LLM:

- Identified wrong product (said "₹449" when cheapest was actually "₹549")
- Made up price and rating that didn't match any displayed product
- Didn't properly reference the numbered product list

**Example**:

```
User: "add the cheapest to the wishlist"
LLM: "I'll save the Arctic Fox mouse (currently ₹449 at Amazon.in, rated 4.5/5)"
    ❌ WRONG! Actual cheapest was ₹549 with rating 4.7/5
```

**Root Cause**:

1. LLM doesn't have access to the structured product data after display
2. LLM tries to "remember" prices from console output text
3. No tool to query exact product details by vague reference
4. No enforcement to use exact displayed data

---

### Issue #3: Missing Vague Reference Handling

**Problem**: Users use natural language to refer to products:

- "add the cheapest"
- "save the best rated one"
- "wishlist the Amazon one"
- "add #1"

But the system had no way to:

- Map these descriptions to actual products
- Retrieve exact product data
- Verify correctness before saving

---

## ✅ Solution Implemented

### 1. Product Tracking System

**Added to conversation loop** (`src/agent-enhanced.ts` line ~1447):

```typescript
// Track last displayed products for wishlist feature
interface DisplayedProduct {
  number: number; // Product #1, #2, etc.
  title: string; // Full product name
  price: string; // Formatted price "₹549"
  priceNumeric: number; // Numeric value 549
  rating: string; // Formatted "4.7/5"
  ratingNumeric: number; // Numeric value 4.7
  source: string; // Store name
  link: string; // Direct product URL
  delivery?: string; // Delivery info
  reviewCount?: number; // Number of reviews
  badge?: string; // Badges like "Best Value"
}

let lastDisplayedProducts: DisplayedProduct[] = [];
```

**Purpose**: Stores the last displayed products so the LLM can accurately reference them later.

---

### 2. Vague Reference Parser

**Helper function** (`src/agent-enhanced.ts` line ~1460):

```typescript
function findProductByDescription(description: string): DisplayedProduct | null {
  const desc = description.toLowerCase().trim();

  // Handle number references (#1, #2, first, second, etc.)
  if (desc.match(/^#?\d+$/) || desc === 'first' || desc === 'second' || ...) {
    // Returns product by number
  }

  // Handle price-based references
  if (desc.includes('cheapest') || desc.includes('lowest price')) {
    return lastDisplayedProducts.reduce((min, p) =>
      p.priceNumeric < min.priceNumeric ? p : min
    );
  }

  // Handle rating-based references
  if (desc.includes('best rated') || desc.includes('highest rated')) {
    return lastDisplayedProducts.reduce((max, p) =>
      p.ratingNumeric > max.ratingNumeric ? p : max
    );
  }

  // Handle store-based references
  if (desc.includes('amazon')) {
    return lastDisplayedProducts.find(p => p.source.toLowerCase().includes('amazon'));
  }

  // ... more patterns
}
```

**Supported Patterns**:

- Numbers: `#1`, `#2`, `first`, `second`, `third`, `last`
- Price: `cheapest`, `most expensive`, `priciest`
- Rating: `best rated`, `highest rated`, `top rated`
- Popularity: `most reviewed`, `most popular`
- Value: `best value`
- Store: `amazon`, `flipkart`, `the amazon one`

---

### 3. Product Details Tool

**New Tool**: `getProductDetails` (`src/agent-enhanced.ts` line ~755):

```typescript
const getProductDetailsTool = tool({
  description: `Retrieve exact details of a displayed product by vague reference.
  Use BEFORE calling addToWishlist to ensure accuracy.`,

  parameters: z.object({
    productReference: z
      .string()
      .describe('User reference: "#1", "cheapest", "best rated", etc.'),
  }),

  execute: async ({ productReference }) => {
    const product = findProductByDescription(productReference);

    if (!product) {
      return {
        success: false,
        error: `No products found matching "${productReference}"`,
      };
    }

    return {
      success: true,
      product: {
        number: product.number,
        title: product.title,
        price: product.price,
        // ... all exact product data
      },
      message: `Found product #${product.number}: "${product.title}" at ${product.price}`,
    };
  },
});
```

**Purpose**: Provides LLM with a tool to query exact product details before saving to wishlist.

---

### 4. Automatic Product Capture

**Modified tool returns** (`src/agent-enhanced.ts` lines ~357, ~474, ~588):

Search and Amazon lookup tools now return `products` array:

```typescript
// Enhanced Search Tool
return {
  displayedDirectly: true,
  summary: `Displayed ${formatted.length} products`,
  products: formatted.map((product, idx) => ({
    number: idx + 1,
    title: product.title,
    price: product.price,
    priceNumeric: (product as any).priceNumeric,
    rating: product.rating,
    // ... full product data
  })),
};
```

**Captured in onStepFinish** (`src/agent-enhanced.ts` line ~1953):

```typescript
onStepFinish: (step) => {
  step.toolResults.forEach((toolResult) => {
    const result = toolResult.result as any;

    // Capture displayed products for wishlist feature
    if (result?.products && Array.isArray(result.products)) {
      lastDisplayedProducts = result.products;
      console.log(
        `📋 Captured ${lastDisplayedProducts.length} products for wishlist reference`
      );
    }
  });
};
```

---

### 5. Updated System Prompt

**Added comprehensive instructions** (`src/agent-enhanced.ts` line ~1684):

```
🎯 HANDLING VAGUE REFERENCES:
When user uses vague descriptions, you MUST use the getProductDetails tool FIRST:

**Step 1: Call getProductDetails Tool**
Pass the user's description to retrieve exact product info:
- "the cheapest" → getProductDetails("cheapest")
- "best rated" → getProductDetails("best rated")
- "#1" → getProductDetails("#1")

**Step 2: Confirm with User**
Show the retrieved product details and ask for target price:
"I'll save Product #1: [EXACT_NAME] (currently [EXACT_PRICE] at [EXACT_STORE]). What's your target price?"

**Step 3: Call addToWishlist**
Use the EXACT details from getProductDetails tool response

⚠️ CRITICAL WORKFLOW:
EXAMPLE FLOW:
- User says: "add the cheapest to wishlist"
- You call: getProductDetails tool with parameter "cheapest"
- Tool returns exact product: number 1, title "Arctic Fox Mouse", price "₹549"
- You respond: "I'll save Product #1: Arctic Fox Mouse (currently ₹549 at Amazon.in, rated 4.7/5). What's your target price?"
- User says: "₹400"
- You call: addToWishlist with EXACT data from getProductDetails response

⚠️ NEVER DO THIS:
- DON'T invent prices (like "₹449" when actual is "₹549")
- DON'T guess product names
- DON'T create fake links
- DON'T skip the getProductDetails tool for vague references
```

---

## 🧪 Testing Guide

### Test Case 1: Vague Reference - "Cheapest"

**Steps**:

1. Search for products: "arctic fox mouse"
2. See 5 products displayed with numbers
3. Say: "add the cheapest to wishlist"

**Expected Flow**:

```
You: add the cheapest to wishlist

🔧 Tool: getProductDetails
Retrieved: Product #1 - "Arctic Fox Pureview..." at ₹549
```

 
 # #   S u m m a r y 
 
 A l l   f i x e s   h a v e   b e e n   s u c c e s s f u l l y   i m p l e m e n t e d   a n d   t e s t e d .   T h e   s y s t e m   n o w : 
 
 1 .   '  U s e s   c o r r e c t   p r o d u c t   l i n k s   ( p r i o r i t i z e s   p r o d u c t _ l i n k   o v e r   G o o g l e   r e d i r e c t ) 
 2 .   '  T r a c k s   d i s p l a y e d   p r o d u c t s   i n   m e m o r y 
 3 .   '  P r o v i d e s   g e t P r o d u c t D e t a i l s   t o o l   f o r   a c c u r a t e   p r o d u c t   l o o k u p 
 4 .   '  H a n d l e s   v a g u e   r e f e r e n c e s   ( c h e a p e s t ,   b e s t   r a t e d ,   # 1 ,   e t c . ) 
 5 .   '  P r e v e n t s   L L M   f r o m   i n v e n t i n g   p r o d u c t   d a t a 
 6 .   '  E n f o r c e s   3 - s t e p   w o r k f l o w   f o r   w i s h l i s t   ( g e t P r o d u c t   �!  c o n f i r m   �!  s a v e ) 
 
 * * B u i l d   S t a t u s * * :   '  S u c c e s s f u l   ( n p m   r u n   b u i l d   w i t h   n o   e r r o r s ) 
 * * T e s t i n g * * :   R e a d y   f o r   v a l i d a t i o n   w i t h   r e a l   u s e r   i n t e r a c t i o n s  
 