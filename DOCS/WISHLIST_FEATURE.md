# Wishlist Feature Documentation

## Overview

The wishlist feature allows users to save products with target prices for later reference. All wishlist data is stored locally in a `wishlist.csv` file.

## How to Use

### 1. **Add Product to Wishlist** (3-Step Interactive Process)

The wishlist feature now uses an **interactive 3-step workflow** to ensure you're saving exactly what you want:

#### **Step 1: Identify the Product**

After viewing search results, tell the assistant which product you want:

```
💬 You: add #1 to wishlist
💬 You: add the Arctic Fox one
💬 You: add to wishlist  [assistant will ask which one]
```

#### **Step 2: Confirm Details**

The assistant will show you the product details and ask for confirmation:

```
🤖 Assistant:
Let me confirm the details before adding:

📦 Product: Arctic Fox Pureview Transparent Wireless Mouse
💵 Current Price: ₹549
⭐ Rating: 4.4/5
🏪 Store: Amazon.in
🔗 Link: https://amazon.in/dp/B0CP9NSXYJ

What's your target price for this product? (Or type 'cancel' to abort)

💬 You: ₹400  [or "cancel" to stop]
```

#### **Step 3: Save to Wishlist**

Once you confirm with your target price, the assistant saves it:

```
🤖 Assistant:
========================================================
✅ ADDED TO WISHLIST
========================================================
📦 Product: Arctic Fox Pureview Transparent Wireless Mouse
💵 Current Price: ₹549
🎯 Your Target: ₹400
🏪 Store: Amazon.in
⭐ Rating: 4.4/5
========================================================
```

**Trigger Phrases:**

- "add to wishlist"
- "add #1 to wishlist" (specify product number)
- "save the second one for later"
- "wishlist that product"
- "save [product name] to wishlist"
- "add #3, target ₹450" (provide everything at once)

### 2. **View Your Wishlist**

```
💬 You: show wishlist

[Displays all saved products with current and target prices]
```

**Trigger Phrases:**

- "show wishlist"
- "view wishlist"
- "my saved products"
- "what's in my wishlist?"

## What Gets Saved

Each wishlist entry includes:

| Field             | Description          | Example                               |
| ----------------- | -------------------- | ------------------------------------- |
| **Name**          | Product name         | Arctic Fox Pureview Transparent Mouse |
| **Link**          | Direct purchase link | https://amazon.in/dp/B0CP9NSXYJ       |
| **Current Price** | Price when saved     | ₹549                                  |
| **Desired Price** | Your target price    | ₹400                                  |
| **Rating**        | Product rating       | 4.4/5                                 |
| **Source**        | Store/platform       | Amazon.in                             |
| **Date Added**    | When saved           | 20 Oct 2025                           |

## Example Conversation

### Scenario A: User Specifies Product Number

```
💬 You: https://www.amazon.in/Arctic-Fox-Transparent/dp/B0CP9NMKCR

🤖 Assistant: [Shows 6 Arctic Fox mice from Amazon.in]
Found 6 products on Amazon.in...

1. Arctic Fox Pureview Transparent Wireless Mouse - ₹549 ⭐4.4/5
2. Arctic Fox Thunder Wireless Gaming Mouse - ₹699 ⭐4.6/5
3. Arctic Fox Stealth Bluetooth Mouse - ₹479 ⭐4.2/5
...

💬 You: add #1 to wishlist

🤖 Assistant:
Let me confirm the details before adding:

📦 Product: Arctic Fox Pureview Transparent Wireless Mouse
💵 Current Price: ₹549
⭐ Rating: 4.4/5
🏪 Store: Amazon.in

What's your target price for this product?

💬 You: ₹450

🤖 Assistant:
========================================================
✅ ADDED TO WISHLIST
========================================================
📦 Product: Arctic Fox Pureview Transparent Wireless Mouse
💵 Current Price: ₹549
🎯 Your Target: ₹450
🏪 Store: Amazon.in
⭐ Rating: 4.4/5
💡 Tip: Say "show wishlist" to see all saved products
========================================================
```

### Scenario B: User Doesn't Specify Which Product

```
💬 You: show me bluetooth mice

🤖 Assistant: [Shows 6 products]
1. Logitech M331 - ₹995
2. HP X3000 - ₹549
3. Dell WM126 - ₹449
...

💬 You: add to wishlist

🤖 Assistant: Which product would you like to add? You can say:
- The product number (#1, #2, etc.)
- The product name (e.g., "Logitech M331")
- Or paste the product link

💬 You: the Logitech one

🤖 Assistant:
Let me confirm the details before adding:

📦 Product: Logitech M331 Wireless Mouse
💵 Current Price: ₹995
⭐ Rating: 4.3/5
🏪 Store: Amazon.in

What's your target price?

💬 You: 700

[Product saved to wishlist]
```

### Scenario C: User Provides Everything at Once

```
💬 You: wireless earbuds under 2000

🤖 Assistant: [Shows 6 products including Realme Buds Air 3]

💬 You: add #2 to wishlist, target 1500

🤖 Assistant:
Let me confirm before saving:

📦 Product: Realme Buds Air 3 Neo
💵 Current Price: ₹1,799
🎯 Your Target: ₹1,500
⭐ Rating: 4.1/5
🏪 Store: Flipkart

Should I save this to your wishlist? (yes/no)

💬 You: yes

[Product saved successfully]
```

## Wishlist Display Format

```
========================================================
💝 YOUR WISHLIST (3 items)
========================================================

1. Arctic Fox Pureview Transparent Mouse
   💵 Current: ₹549 | 🎯 Target: ₹450
   ⭐ Rating: 4.4/5
   🏪 Source: Amazon.in
   📅 Added: 20 Oct 2025
   🔗 Link: https://amazon.in/...

2. Samsung Galaxy Buds2 Pro
   💵 Current: ₹12,999 | 🎯 Target: ₹10,000
   ⭐ Rating: 4.6/5
   🏪 Source: Flipkart
   📅 Added: 19 Oct 2025
   🔗 Link: https://flipkart.com/...

========================================================
📁 Saved to: C:\Users\...\Search Agent\wishlist.csv
========================================================
```

## CSV File Location

The wishlist is saved as **`wishlist.csv`** in your project root directory:

```
Search Agent/
├── src/
├── dist/
├── wishlist.csv  ← Your wishlist data
└── ...
```

## CSV Format

The file uses standard CSV format with these columns:

```csv
Name,Link,Current Price,Desired Price,Rating,Source,Date Added
"Arctic Fox Pureview Mouse","https://amazon.in/...","₹549","₹450","4.4/5","Amazon.in","20 Oct 2025"
```

- **Commas in names** are properly escaped
- **Quotes** are handled correctly
- Can be opened in Excel, Google Sheets, or any CSV viewer

## Features

### ✅ What It Does

- **Interactive Workflow** - Asks which product, confirms details before saving
- **Smart Product Identification** - Understands product numbers (#1, #2), names, or links
- **Confirmation Step** - Shows all details (name, price, store, rating) before saving
- **Target Price Tracking** - Saves your desired price for each product
- **Saves product details** with your target price
- **Stores locally** in CSV (no cloud, no tracking)
- **Tracks multiple products** across different stores
- **Easy viewing** - just say "show wishlist"
- **Portable data** - CSV can be opened anywhere
- **Prevents mistakes** - Always confirms before saving to avoid wrong products

### ⚠️ What It Doesn't Do (Yet)

- **No automatic price tracking** - Prices are saved at the moment you add them
- **No notifications** - You need to manually check if prices dropped
- **No price history** - Only stores current price when added
- **No updates** - Saved prices don't auto-update

## Use Cases

### 1. **Black Friday / Sale Tracking**

```
- Add products you want during normal days
- Set your maximum budget as target price
- During sales, check your wishlist and buy items under target
```

### 2. **Budget Shopping**

```
- Find products you like but are over budget
- Save with target price you can afford
- Check back later when you have more funds
```

### 3. **Comparison Across Time**

```
- Save products from Amazon, Flipkart, etc.
- Compare which store had better price over time
- Make informed decisions
```

### 4. **Gift Planning**

```
- Save items for birthdays/occasions
- Set budget limits
- Buy when prices hit your target
```

## Technical Details

### File: `src/wishlist.ts`

**Functions:**

- `addToWishlist(item)` - Add product to CSV
- `getWishlist()` - Read all wishlist items
- `displayWishlist()` - Show formatted wishlist in console

### Integration

The wishlist uses two tools in the AI agent:

1. **`addToWishlist`** - Saves product with target price
2. **`viewWishlist`** - Displays all saved products

Both tools are integrated into the conversational flow - the AI knows when to use them based on user intent.

## Future Enhancements (Ideas)

- 🔔 Price drop notifications (would require API polling)
- 📊 Price history tracking over time
- 📈 Price trends and predictions
- 🗑️ Remove items from wishlist
- ✅ Mark items as "purchased"
- 📧 Email alerts when target price reached
- 🔄 Auto-refresh prices from stores

## Troubleshooting

### Wishlist not saving?

- Check file permissions in project directory
- Ensure `wishlist.csv` is not open in another program

### Can't see wishlist?

- Say "show wishlist" or "view wishlist"
- Check if `wishlist.csv` exists in project root

### Wrong product added?

- Open `wishlist.csv` in a text editor
- Manually delete the incorrect line
- Or delete entire file to start fresh

## Example Workflow

```bash
# Start the agent
node ./dist/index.js chat-enhanced

# Search for products
💬 You: show me bluetooth mice under 600

# View results, then save one
💬 You: add the Arctic Fox one to wishlist
💬 Assistant: What's your target price?
💬 You: 400

# Later, check your wishlist
💬 You: show wishlist

# See all saved items with target prices
```

---

**Happy Shopping! 🛍️💝**
