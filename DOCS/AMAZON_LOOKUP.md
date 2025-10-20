# Amazon Product Lookup Feature

## Overview

The agent can now extract detailed information from Amazon product links and help users compare prices across platforms.

## How It Works

### 1. **Paste Amazon Link**

When a user shares an Amazon.in product link, the agent automatically detects it and fetches product details.

**Supported URL formats:**

- `https://www.amazon.in/dp/B08N5WRWNW`
- `https://www.amazon.in/gp/product/B08N5WRWNW`
- `https://amazon.in/Product-Name/dp/B08N5WRWNW`
- Direct ASIN: `B08N5WRWNW`

### 2. **Product Details Displayed**

The agent shows:

- 🏷️ Product name and title
- 💵 Current price on Amazon.in
- ⭐ Star rating (out of 5)
- 📝 Number of customer reviews
- 📋 Key specifications
- 💬 Top customer reviews (3 snippets)
- 🆔 ASIN code
- 🔗 Direct purchase link

### 3. **Price Comparison Offer**

After showing details, the agent **ALWAYS asks**:

> "Would you like me to search for this product on other platforms (Flipkart, Croma, etc.) to compare prices?"

### 4. **Multi-Platform Search**

If user says "yes":

- Agent extracts product name
- Uses Google Shopping search across all Indian retailers
- Shows price comparison table
- Highlights best deals

## Example Conversation

```
User: hey https://www.amazon.in/dp/B08N5WRWNW give me details about this product

Agent: [Calls amazonProductLookup tool]

📦 AMAZON PRODUCT DETAILS
════════════════════════════════════════
🏷️  Product: OnePlus Nord CE 5G (Blue Void, 8GB RAM, 128GB Storage)
💵 Price: ₹24,999
⭐ Rating: 4.3/5 (15,234 reviews)
🆔 ASIN: B08N5WRWNW
🔗 Link: https://www.amazon.in/dp/B08N5WRWNW

📝 Description:
   64MP+8MP+2MP triple rear camera | 16MP front camera
   16.25 centimeters (6.4 inch) Fluid AMOLED display
   33W Warp Charge with 4500 mAh battery...

📋 Specifications:
   • Brand: OnePlus
   • Operating System: OxygenOS based on Android 11
   • RAM: 8 GB
   • Memory: 128 GB
   • Display: 6.4" AMOLED
   • Camera: 64MP Triple
   • Battery: 4500 mAh
   • Connectivity: 5G

💬 Top Customer Reviews:
   ⭐ 5/5 - "Great value for money" by Rahul
   ⭐ 4/5 - "Good camera quality" by Priya
   ⭐ 5/5 - "Fast charging is amazing" by Vikram

════════════════════════════════════════
💡 TIP: Want to compare prices on other platforms? Just say "yes" or "compare prices"
════════════════════════════════════════

Agent: I found the OnePlus Nord CE 5G on Amazon for ₹24,999 with excellent ratings (4.3/5 from 15K+ reviews).
       Would you like me to check if it's available at better prices on Flipkart, Croma, or other stores?

User: yes compare prices

Agent: [Calls searchShopping tool with "OnePlus Nord CE 8GB 128GB"]

🛍️  SEARCH RESULTS: 5 Products Found
════════════════════════════════════════
1. OnePlus Nord CE 5G (Blue Void, 8GB, 128GB) 🥇 Best Value
   💵 Price: ₹23,999 (Save ₹1,000)
   ⭐ Rating: 4.3 | 📝 Reviews: 1,234
   🏪 Store: ✅ Official Store Flipkart (Trust: 90/100)
   🚚 Delivery: Free delivery by tomorrow
   🔗 Link: https://www.flipkart.com/...

2. OnePlus Nord CE 5G (8GB RAM + 128GB) ⚡ Cheapest
   💵 Price: ₹23,499
   ⭐ Rating: 4.2 | 📝 Reviews: 876
   🏪 Store: 🏪 Trusted Retailer Croma
   🚚 Delivery: Pickup available
   🔗 Link: https://www.croma.com/...
```

## User Commands

### Direct Paste

```
User: https://www.amazon.in/dp/B08N5WRWNW what is this
User: give me details about https://www.amazon.in/dp/B08N5WRWNW
User: hey check this product https://amazon.in/dp/B08N5WRWNW
```

### Follow-up

```
User: yes (after details shown)
User: compare prices
User: show me other platforms
User: check Flipkart price
User: where else can I buy this
```

## Integration with Existing Features

✅ **Works alongside conversational search**

- User can switch between browsing and direct lookups
- Agent maintains conversation context

✅ **Preserves confirmation workflow**

- Amazon lookup is instant (no confirmation needed - user explicitly shared link)
- Google Shopping comparison still requires confirmation

✅ **Smart price comparison**

- Automatically extracts product name for accurate cross-platform search
- Filters results to show same/similar models only

## Technical Details

### Tool: `amazonProductLookup`

- **Input**: Amazon URL or ASIN
- **API**: SerpApi Amazon Product API (amazon.in domain)
- **Output**: Comprehensive product data + comparison prompt
- **Display**: Direct console output (formatted table)
- **Return to LLM**: Minimal summary + next action suggestion

### Tool: `searchShopping` (cross-platform)

- **Triggered**: After user confirms price comparison
- **Query**: Product name extracted from Amazon title
- **Results**: Top 5 products from all Indian retailers

## Benefits

1. **Instant Product Info** - No manual searching needed
2. **Price Transparency** - Compare Amazon vs other platforms
3. **Informed Decisions** - Reviews + specs + ratings at a glance
4. **Deal Discovery** - Find better prices automatically
5. **Seamless Flow** - Natural conversation → details → comparison

## Configuration

Requires in `.env`:

```bash
SERPAPI_KEY=your_serpapi_key_here
GEMINI_API_KEY=your_gemini_key_here
```

## Usage

Start the enhanced agent:

```bash
npm run build
node ./dist/index.js chat-enhanced
```

Then paste any Amazon.in product link!
