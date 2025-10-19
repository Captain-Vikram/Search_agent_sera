import readline from 'readline';
import { searchShopping } from './bot.js';

// Tool registry: define all available tools with their schemas
const TOOLS = [
  {
    type: 'function' as const,
    function: {
      name: 'searchShopping',
      description: 'Search Google Shopping for products using SerpApi. Returns a list of shopping results with prices, sellers, ratings, and links. Use this when the user asks about buying products, comparing prices, or finding where to purchase items.',
      parameters: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: 'The search query for the product (e.g., "iPhone 14", "best laptop under 50000")'
          },
          num: {
            type: 'number',
            description: 'Number of results to return (default: 8)',
            default: 8
          },
          location: {
            type: 'string',
            description: 'Location for the search (e.g., "New Delhi, India", "Mumbai, India")',
            default: 'New Delhi, India'
          },
          google_domain: {
            type: 'string',
            description: 'Google domain to use (default: google.co.in)',
            default: 'google.co.in'
          },
          hl: {
            type: 'string',
            description: 'Language code (default: en)',
            default: 'en'
          },
          gl: {
            type: 'string',
            description: 'Country code (default: in)',
            default: 'in'
          },
          currency: {
            type: 'string',
            description: 'Currency code (default: INR)',
            default: 'INR'
          }
        },
        required: ['query']
      }
    }
  }
];

// Tool execution dispatcher
async function executeTool(toolName: string, args: any): Promise<any> {
  if (toolName === 'searchShopping') {
    return await searchShopping(args.query, args);
  }
  throw new Error(`Unknown tool: ${toolName}`);
}

// Format shopping results for display
function formatShoppingResults(results: any[]): string {
  if (!Array.isArray(results) || results.length === 0) {
    return 'No shopping results found.';
  }

  // Prioritize India merchants
  const indiaMerchants = ['Amazon', 'Flipkart', 'Croma', 'Reliance', 'TataCliq', 'Paytm', 'Snapdeal'];
  results.sort((a: any, b: any) => {
    const aScore = indiaMerchants.some(m => a.source?.includes(m)) ? 0 : 1;
    const bScore = indiaMerchants.some(m => b.source?.includes(m)) ? 0 : 1;
    return aScore - bScore;
  });

  const formatted = results.slice(0, 8).map((r: any, i: number) => {
    const title = r.title ?? 'No title';
    let price = r.price ?? (r.extracted_price ? `${r.extracted_price}` : 'Unknown');
    
    // Normalize price to INR format
    if (typeof price === 'number') {
      price = `₹${price.toFixed(2)}`;
    } else if (typeof price === 'string' && !price.includes('₹') && !price.includes('$')) {
      price = `₹${price}`;
    }
    
    const source = r.source ?? 'Unknown';
    const rating = r.rating ?? 'n/a';
    const link = r.product_link ?? r.serpapi_product_api ?? 'n/a';
    const snippet = r.snippet ?? '';
    
    return {
      rank: i + 1,
      title,
      price,
      source,
      rating,
      link,
      snippet
    };
  });

  return formatted
    .map(s => `${s.rank}. ${s.title}\n   Price: ${s.price} | Seller: ${s.source} | Rating: ${s.rating}\n   Link: ${s.link}\n   ${s.snippet ? `Note: ${s.snippet}` : ''}`)
    .join('\n\n');
}

// Agent execution loop with OpenAI function calling
export async function agentAsk(
  prompt: string,
  opts?: {
    model?: string;
    interactive?: boolean;
    location?: string;
    preferredStores?: string;
    maxIterations?: number;
  }
): Promise<{
  answer: string;
  toolCalls: Array<{ tool: string; args: any; result: any }>;
  trace: string[];
}> {
  const model = opts?.model ?? process.env.DEFAULT_MODEL ?? 'gpt-4o-mini';
  const interactive = opts?.interactive ?? false;
  const maxIterations = opts?.maxIterations ?? 5;
  
  const trace: string[] = [];
  const toolCalls: Array<{ tool: string; args: any; result: any }> = [];

  // Get Gemini via Vercel AI SDK
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error('GEMINI_API_KEY is required in env for agent mode');
  
  const { google } = await import('@ai-sdk/google');
  const { generateText, tool } = await import('ai');
  const { z } = await import('zod');
  
  const aiModel = google(model);

  // Interactive requirement gathering
  let userPrefs = '';
  if (interactive) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const ask = (q: string) => new Promise<string>((resolve) => {
      rl.question(q, (ans) => resolve(ans.trim()));
    });

    const budget = await ask('Budget (e.g., max 30000 INR) or press Enter to skip: ');
    const stores = await ask('Preferred stores (e.g., Amazon,Flipkart) or press Enter: ');
    const loc = await ask('Location (e.g., Mumbai, India) [default: New Delhi, India]: ');
    rl.close();

    if (budget || stores || loc) {
      userPrefs = `\nUser preferences: ${budget ? `Budget: ${budget}. ` : ''}${stores ? `Preferred stores: ${stores}. ` : ''}${loc ? `Location: ${loc}.` : ''}`;
    }
  } else if (opts?.location || opts?.preferredStores) {
    userPrefs = `\nUser preferences: ${opts.location ? `Location: ${opts.location}. ` : ''}${opts.preferredStores ? `Preferred stores: ${opts.preferredStores}.` : ''}`;
  }

  const systemPrompt = `<goal>
You are a helpful shopping assistant for users in India. Your goal is to write accurate, detailed, and comprehensive answers drawing from search results. When users ask about products, use the searchShopping tool to find options. Your answer must be correct, high-quality, well-formatted, and written by an expert using an unbiased and journalistic tone.
</goal>

<format_rules>
- Begin your answer with a few sentences that provide a summary
- NEVER start with a header
- Use Level 2 headers (##) for sections if the answer is complex
- Use bolding (**) for emphasis within paragraphs
- Use unordered lists for presenting options or features
- Use tables for comparisons when comparing products
- Include prices in INR (₹) format
- Cite search results using brackets after relevant sentences, e.g., "This product costs ₹25,0001."
- Prioritize Indian e-commerce sites: Amazon India, Flipkart, Croma, Reliance Digital, TataCliq
- Include ratings and seller information
- End with a brief summary
</format_rules>

<restrictions>
- NEVER use hedging language like "It is important to..."
- NEVER start answer with a header
- NEVER use emojis
- NEVER end with a question
${userPrefs ? `\n<user_preferences>\n${userPrefs}\n</user_preferences>` : ''}
</restrictions>`;

  trace.push(`[Agent] User: ${prompt}`);
  if (userPrefs) trace.push(`[Agent] ${userPrefs.trim()}`);

  // Define tools for Vercel AI SDK
  const tools = {
    searchShopping: tool({
      description: 'Search Google Shopping for products using SerpApi. Returns a list of shopping results with prices, sellers, ratings, and links. Use this when the user asks about buying products, comparing prices, or finding where to purchase items.',
      parameters: z.object({
        query: z.string().describe('The search query for the product (e.g., "iPhone 14", "best laptop under 50000")'),
        num: z.number().optional().default(8).describe('Number of results to return'),
        location: z.string().optional().default('New Delhi, India').describe('Location for the search'),
        google_domain: z.string().optional().default('google.co.in'),
        hl: z.string().optional().default('en'),
        gl: z.string().optional().default('in'),
        currency: z.string().optional().default('INR')
      }),
      execute: async (args: any) => {
        trace.push(`[Agent] Calling searchShopping: ${JSON.stringify(args)}`);
        toolCalls.push({ tool: 'searchShopping', args, result: null });
        
        try {
          const result = await searchShopping(args.query, args);
          toolCalls[toolCalls.length - 1].result = result;
          
          const formatted = formatShoppingResults(result);
          trace.push(`[Agent] Tool result: ${Array.isArray(result) ? result.length : 'N/A'} items`);
          
          return formatted;
        } catch (error) {
          const errorMsg = `Error: ${String(error)}`;
          trace.push(`[Agent] ${errorMsg}`);
          return errorMsg;
        }
      }
    })
  };

  trace.push(`[Agent] Calling Gemini with tools...`);

  // Call Vercel AI SDK generateText with tools
  const result = await generateText({
    model: aiModel,
    system: systemPrompt,
    prompt,
    tools,
    maxSteps: maxIterations
  });

  trace.push(`[Agent] Response received after ${result.steps?.length ?? 1} step(s)`);
  trace.push(`[Agent] Finish reason: ${result.finishReason}`);

  return { 
    answer: result.text, 
    toolCalls, 
    trace 
  };
}

// Conversational agent with context window and tool access
export async function startAgentConversation(opts?: {
  model?: string;
  location?: string;
  preferredStores?: string;
}) {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    terminal: true
  });

  const model = opts?.model ?? process.env.DEFAULT_MODEL ?? 'gemini-1.5-flash';
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error('GEMINI_API_KEY is required in env for agent mode');

  const { google } = await import('@ai-sdk/google');
  const { streamText, tool } = await import('ai');
  const { z } = await import('zod');

  const aiModel = google(model);

  // Conversation history
  const conversationHistory: Array<{ role: 'user' | 'assistant'; content: string }> = [];
  const MAX_HISTORY = 20; // Keep last 20 messages

  const userPrefs = opts?.location || opts?.preferredStores 
    ? `\n<user_preferences>\nLocation: ${opts.location ?? 'New Delhi, India'}. Preferred stores: ${opts.preferredStores ?? 'Amazon, Flipkart, Croma'}.\n</user_preferences>` 
    : '';

  const systemPrompt = `<goal>
You are a helpful shopping assistant for users in India. Your goal is to write accurate, detailed, and comprehensive answers drawing from search results. When users ask about products, use the searchShopping tool to find options. Maintain context across the conversation and refer to previous messages when relevant. Your answer must be correct, high-quality, well-formatted, and written by an expert using an unbiased and journalistic tone.
</goal>

<format_rules>
- Begin your answer with a few sentences that provide a summary
- NEVER start with a header
- Use Level 2 headers (##) for sections if the answer is complex
- Use bolding (**) for emphasis within paragraphs
- Use unordered lists for presenting options or features
- Use tables for comparisons when comparing products
- Include prices in INR (₹) format
- Cite search results using brackets after relevant sentences, e.g., "This product costs ₹25,0001."
- Prioritize Indian e-commerce sites: Amazon India, Flipkart, Croma, Reliance Digital, TataCliq
- Include ratings and seller information
- Be conversational and remember context from previous messages
</format_rules>

<restrictions>
- NEVER use hedging language like "It is important to..."
- NEVER start answer with a header
- NEVER use emojis
- NEVER end with a question
${userPrefs}
</restrictions>`;

  // Define tools
  const tools = {
    searchShopping: tool({
      description: 'Search Google Shopping for products using SerpApi. Returns shopping results with prices, sellers, ratings, and links.',
      parameters: z.object({
        query: z.string().describe('The search query for the product'),
        num: z.number().optional().default(8).describe('Number of results'),
        location: z.string().optional().default(opts?.location ?? 'New Delhi, India'),
        google_domain: z.string().optional().default('google.co.in'),
        hl: z.string().optional().default('en'),
        gl: z.string().optional().default('in'),
        currency: z.string().optional().default('INR')
      }),
      execute: async (args: any) => {
        console.log(`\n[Searching: ${args.query}...]\n`);
        const result = await searchShopping(args.query, args);
        return formatShoppingResults(result);
      }
    })
  };

  console.log('Starting conversational agent with context and tool access.');
  console.log('Type "exit" to quit, "clear" to reset history.\n');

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

      // Keep only last MAX_HISTORY messages
      if (conversationHistory.length > MAX_HISTORY) {
        conversationHistory.splice(0, conversationHistory.length - MAX_HISTORY);
      }

      // Stream response with tools
      const result = await streamText({
        model: aiModel,
        system: systemPrompt,
        messages: conversationHistory,
        tools,
        maxSteps: 5
      });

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
