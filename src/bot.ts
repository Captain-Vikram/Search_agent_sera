import readline from 'readline';
// Use global fetch (Node 18+) or global polyfill; undici will be used if necessary at runtime
import { safeGeminiCall } from './validation/api-validator.js';

type ChatOpts = {
  model?: string | undefined;
};

// Get Gemini model via Vercel AI SDK
export async function getModel(preferredModel?: string) {
  // @ai-sdk/google expects GOOGLE_GENERATIVE_AI_API_KEY
  const apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  if (!apiKey) throw new Error('GOOGLE_GENERATIVE_AI_API_KEY is required in env');
  
  const modelName = preferredModel ?? process.env.DEFAULT_MODEL ?? 'gemini-2.5-flash-lite';
  const { google } = await import('@ai-sdk/google');
  
  return google(modelName);
}

export async function chatOnce(prompt: string, opts?: ChatOpts) {
  const model = await getModel(opts?.model);
  const { generateText } = await import('ai');
  
  const result = await safeGeminiCall(
    () => generateText({
      model,
      prompt,
    }),
    {
      context: 'bot.chatOnce',
      minimumSuccessParts: 1,
    },
  );

  if (!result.ok || !result.data) {
    const message = result.error?.rawMessage ?? result.error?.message ?? 'Gemini call failed';
    throw new Error(message);
  }

  return result.data.text;
}

export async function startConversation(opts?: ChatOpts) {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    terminal: true
  });

  console.log('Starting conversation with context. Type "exit" to quit, "clear" to reset history.');
  const model = await getModel(opts?.model);
  const { streamText } = await import('ai');
  
  // Conversation history with context window
  const conversationHistory: Array<{ role: 'user' | 'assistant'; content: string }> = [];
  const MAX_HISTORY = 10; // Keep last 10 exchanges

  const systemPrompt = `You are a helpful shopping assistant for users in India. Maintain context across the conversation and refer to previous messages when relevant. When users ask about products, provide detailed recommendations with prices in INR (₹). Be conversational and remember what the user has asked about previously.`;

  for await (const line of rl) {
    const trimmed = (line as string).trim();
    if (!trimmed) continue;
    if (trimmed.toLowerCase() === 'exit') break;
    if (trimmed.toLowerCase() === 'clear') {
      conversationHistory.length = 0;
      console.log('\n[Context cleared]\n');
      continue;
    }

    try {
      // Add user message to history
      conversationHistory.push({ role: 'user', content: trimmed });

      // Keep only last MAX_HISTORY messages (to manage context window)
      if (conversationHistory.length > MAX_HISTORY * 2) {
        conversationHistory.splice(0, conversationHistory.length - MAX_HISTORY * 2);
      }

      // Stream response for better UX
      const streamResult = await safeGeminiCall(
        () => streamText({
          model,
          system: systemPrompt,
          messages: conversationHistory,
        }),
        {
          context: 'bot.startConversation.stream',
          validateResponse: false,
        },
      );

      if (!streamResult.ok || !streamResult.data) {
        const message = streamResult.error?.rawMessage ?? streamResult.error?.message ?? 'Gemini streaming failed';
        console.error('Error from AI:', message);
        conversationHistory.pop();
        continue;
      }

      const result = streamResult.data;

      process.stdout.write('\nAI: ');
      let fullResponse = '';
      
      for await (const chunk of result.textStream) {
        process.stdout.write(chunk);
        fullResponse += chunk;
      }
      
      console.log('\n');

      // Add assistant response to history
      conversationHistory.push({ role: 'assistant', content: fullResponse });

    } catch (err) {
      console.error('Error from AI:', err);
    }
  }

  rl.close();
}

// Google Shopping search using SerpApi - India-specific, English language
export async function searchShopping(
  query: string, 
  params?: { 
    num?: number;
    location?: string;
    google_domain?: string;
    hl?: string;
    gl?: string;
    currency?: string;
  }
) {
  const key = process.env.SERPAPI_KEY;
  if (!key) throw new Error('SERPAPI_KEY is required in env to use searchShopping');
  
  // Request more results initially (20-30) to ensure we have enough rated products to filter
  const num = params?.num ?? 20;
  
  // India-specific parameters - ALWAYS use English (hl=en) for search
  const { 
    location = 'India', 
    google_domain = 'google.co.in', 
    hl = 'en',  // English language for search
    gl = 'in',  // India region
    currency = 'INR' 
  } = params ?? {};
  
  const url = new URL('https://serpapi.com/search.json');
  url.searchParams.set('engine', 'google_shopping');
  url.searchParams.set('q', query);
  url.searchParams.set('num', String(num));
  url.searchParams.set('location', location);
  url.searchParams.set('google_domain', google_domain);
  url.searchParams.set('hl', hl);
  url.searchParams.set('gl', gl);
  url.searchParams.set('currency', currency);
  url.searchParams.set('api_key', key);

  const res = await fetch(url.toString());
  if (!res.ok) throw new Error(`SerpApi request failed: ${res.status} ${res.statusText}`);
  const data = await res.json();
  // Return full response object (contains shopping_results, search_metadata, etc.)
  return data;
}

// Amazon Product Search - Search Amazon using product name from URL or direct query
export async function searchAmazonProduct(asinOrUrl: string) {
  const key = process.env.SERPAPI_KEY;
  if (!key) throw new Error('SERPAPI_KEY is required in env to use Amazon product search');
  
  // Extract product name from URL if it's an Amazon URL
  let searchQuery = asinOrUrl;
  
  // If it's an Amazon URL, extract the product name from the slug
  if (asinOrUrl.includes('amazon.in') || asinOrUrl.includes('amazon.com')) {
    // Example: https://www.amazon.in/Arctic-Fox-Transparent-Bluetooth-Rechargeable/dp/B0CP9NMKCR
    // Extract: Arctic-Fox-Transparent-Bluetooth-Rechargeable
    const urlMatch = asinOrUrl.match(/amazon\.[a-z.]+\/([^/]+)\/dp\//i);
    if (urlMatch && urlMatch[1]) {
      // Convert URL slug to search query: "Arctic Fox Transparent Bluetooth"
      searchQuery = urlMatch[1]
        .replace(/-/g, ' ')           // Replace dashes with spaces
        .replace(/%20/g, ' ')         // Replace URL encoding
        .replace(/\+/g, ' ')          // Replace plus signs
        .trim();
      
      console.log(`   📋 Extracted product name from URL: "${searchQuery}"`);
    } else {
      // Fallback: try to extract from other URL patterns
      const fallbackMatch = asinOrUrl.match(/amazon\.[a-z.]+\/(.+?)(?:\/dp\/|\/gp\/|$)/i);
      if (fallbackMatch && fallbackMatch[1]) {
        searchQuery = fallbackMatch[1]
          .replace(/-/g, ' ')
          .replace(/%20/g, ' ')
          .replace(/\+/g, ' ')
          .trim();
        console.log(`   📋 Extracted (fallback) product name: "${searchQuery}"`);
      }
    }
  }
  
  console.log(`   🔍 Searching Amazon.in for: "${searchQuery}"`);
  
  const url = new URL('https://serpapi.com/search.json');
  url.searchParams.set('engine', 'amazon');           // Use 'amazon' engine for search
  url.searchParams.set('k', searchQuery);             // 'k' parameter for query
  url.searchParams.set('amazon_domain', 'amazon.in');
  url.searchParams.set('language', 'en_IN');          // English language, India region
  url.searchParams.set('api_key', key);

  console.log(`   🔗 API URL: ${url.toString().replace(key, 'HIDDEN')}`);

  const res = await fetch(url.toString());
  if (!res.ok) {
    const errorText = await res.text();
    console.error(`   ❌ API Error Response: ${errorText}`);
    throw new Error(`Amazon search failed: ${res.status} ${res.statusText}`);
  }
  
  const data = await res.json();
  
  // Check if API returned error
  if (data.error) {
    throw new Error(`SerpApi error: ${data.error}`);
  }
  
  return data;
}

// Basic tool-enabled question answering: if the prompt looks like a product search, call SerpApi
export async function askWithTools(prompt: string, opts?: ChatOpts & { interactive?: boolean }) {
  // If interactive, ask the user for clarifying requirements before searching
  const interactive = opts?.interactive ?? true;
  const rl = interactive
    ? readline.createInterface({ input: process.stdin, output: process.stdout })
    : null;

  const ask = (q: string) =>
    new Promise<string>((resolve) => {
      if (!rl) return resolve('');
      rl.question(q, (ans) => resolve(ans.trim()));
    });

  let budget = '';
  let preferredStores = '';
  let location = 'New Delhi, India';

  if (interactive) {
    budget = await ask('Budget (e.g. max 30000 INR) or press Enter to skip: ');
    preferredStores = await ask('Preferred stores (comma-separated, e.g. Amazon,Flipkart,Croma) or press Enter: ');
    const loc = await ask('Location (city, country) [default: New Delhi, India]: ');
    if (loc) location = loc;
    rl?.close();
  }

  // Build SerpApi params tuned for India by default
  const num = 8;
  const serpParams: any = { num, location, google_domain: 'google.co.in', hl: 'en', gl: 'in', currency: 'INR' };
  if (preferredStores) serpParams.preferred_stores = preferredStores;

  // Use the model to decide if a shopping search should be run.
  // We'll ask the model (in a short system prompt) whether the user's query requires a shopping search.
  const decisionPrompt = `User asked: "${prompt}". Reply with YES if this is a product search where shopping results would help (price, buy link, comparisons), otherwise reply NO.`;
  const decision = (await chatOnce(decisionPrompt, opts)).trim().toLowerCase();

  let toolOutput = '';
  if (decision.startsWith('y')) {
    try {
      const data = await searchShopping(prompt, serpParams);
      const results = data.shopping_results || [];
      if (Array.isArray(results) && results.length > 0) {
        // Map and prioritize India-specific sources
        const indiaMerchants = ['Amazon', 'Flipkart', 'Croma', 'Reliance', 'TataCliq', 'Paytm', 'Snapdeal'];
        // Sort so India merchants first
        results.sort((a: any, b: any) => {
          const aScore = indiaMerchants.includes(a.source) ? 0 : 1;
          const bScore = indiaMerchants.includes(b.source) ? 0 : 1;
          return aScore - bScore;
        });

        // Format prices: SerpApi returns `price` or `extracted_price` (currency may vary).
        const summaries = results.slice(0, num).map((r: any, i: number) => {
          const title = r.title ?? r.product_title ?? r.snippet ?? 'No title';
          let price = r.price ?? (r.extracted_price ? `${r.extracted_price}` : 'Unknown');
          // Normalize price string to INR if it already contains currency symbols; otherwise assume INR from currency param
          if (typeof price === 'number') price = `₹${price.toFixed(2)}`;
          else if (typeof price === 'string') {
            // Basic conversion: if price contains $ or USD, keep and also show INR placeholder (we don't have live FX here)
            if (price.includes('$')) {
              price = `${price} (approx in INR)`;
            } else if (price.match(/[A-Za-z]/) && !price.includes('₹')) {
              // leave as-is
            } else if (!price.includes('₹')) {
              price = `₹${price}`;
            }
          }
          const source = r.source ?? r.merchant ?? 'Unknown source';
          const productLink = r.product_link ?? r.serpapi_product_api ?? 'n/a';
          const rating = r.rating ?? 'n/a';
          return {
            rank: i + 1,
            title,
            price,
            source,
            productLink,
            rating,
            snippet: r.snippet ?? ''
          };
        });

        // Build CLI-friendly output
        const formatted = summaries
          .map((s: any) => `${s.rank}. ${s.title}\n   Price: ${s.price} — Seller: ${s.source} — Rating: ${s.rating}\n   Link: ${s.productLink}\n   Note: ${s.snippet}`)
          .join('\n\n');

        toolOutput = `Search metadata: location=${serpParams.location}, domain=${serpParams.google_domain}, currency=${serpParams.currency}\n\nResults:\n${formatted}`;
      } else {
        toolOutput = 'No shopping results found.';
      }
    } catch (err) {
      toolOutput = `Search tool error: ${String(err)}`;
    }
  } else {
    toolOutput = 'Decision: model indicated shopping search not required.';
  }

  const combinedPrompt = toolOutput ? `${prompt}\n\nTool output:\n${toolOutput}\n\nAnswer using the tool output when helpful.` : prompt;

  const answer = await chatOnce(combinedPrompt, opts);
  return { answer, toolOutput };
}
