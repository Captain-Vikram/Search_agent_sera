import { Command } from 'commander';
import dotenv from 'dotenv';
import { startConversation, chatOnce } from './bot.js';

dotenv.config();

const program = new Command();

program
  .name('search-agent')
  .description('CLI for a conversation bot backed by Vercel AI SDK')
  .version('0.1.0');

program
  .command('chat')
  .description('Send a single prompt to the AI and print the response')
  .argument('<prompt>', 'Prompt to send')
  .option('-m, --model <model>', 'Model to use')
  .action(async (prompt: string, opts: { model?: string }) => {
    const model = opts.model ?? process.env.DEFAULT_MODEL ?? undefined;
    const res = await chatOnce(prompt, { model });
    console.log(res);
  });

program
  .command('converse')
  .description('Start an interactive conversation loop')
  .option('-m, --model <model>', 'Model to use')
  .action(async (opts: { model?: string }) => {
    const model = opts.model ?? process.env.DEFAULT_MODEL ?? undefined;
    await startConversation({ model });
  });

program
  .command('search')
  .description('Search Google Shopping via SerpApi')
  .argument('<query>', 'Search query')
  .option('-n, --num <num>', 'Number of results', '5')
  .action(async (query: string, opts: { num: string }) => {
    const { searchShopping } = await import('./bot.js');
    const results = await searchShopping(query, { num: Number(opts.num) });
    console.log(JSON.stringify(results, null, 2));
  });

program
  .command('ask')
  .description('Ask the model; if prompt looks like a product query a Shopping search will run as a tool')
  .argument('<prompt>', 'Prompt to send')
  .option('-m, --model <model>', 'Model to use')
  .option('--no-interactive', 'Do not prompt for extra requirements')
  .option('--location <location>', 'Location for search (e.g. Mumbai, India)')
  .option('--stores <stores>', 'Preferred stores comma-separated (e.g. Amazon,Flipkart)')
  .action(async (prompt: string, opts: { model?: string; interactive?: boolean; location?: string; stores?: string }) => {
    const { askWithTools } = await import('./bot.js');
    const callOpts: any = { model: opts.model, interactive: opts.interactive };
    if (opts.location) callOpts.location = opts.location;
    if (opts.stores) callOpts.preferredStores = opts.stores;
    const res = await askWithTools(prompt, callOpts);
    console.log('Tool output:\n', res.toolOutput || 'none');
    console.log('\nAI answer:\n', res.answer);
  });

program
  .command('chat-enhanced')
  .description('🌟 Start an ENHANCED conversational-first agent with intelligent tool usage')
  .option('-m, --model <model>', 'Model to use (default: gemini-1.5-flash)')
  .option('--location <location>', 'Default location for searches (default: India)')
  .option('--stores <stores>', 'Preferred stores comma-separated')
  .action(async (opts: { model?: string; location?: string; stores?: string }) => {
    const { startEnhancedAgent } = await import('./agent-enhanced.js');
    await startEnhancedAgent({
      location: opts.location,
      stores: opts.stores
    });
  });

program
  .command('ask-enhanced')
  .description('🎯 Ask the enhanced agent a single question (with intelligent analysis)')
  .argument('<prompt>', 'Your question or request')
  .option('--location <location>', 'Location context')
  .option('--stores <stores>', 'Preferred stores')
  .action(async (prompt: string, opts: { location?: string; stores?: string }) => {
    const { enhancedAgentQuery } = await import('./agent-enhanced.js');
    await enhancedAgentQuery(prompt, {
      location: opts.location,
      stores: opts.stores
    });
  });

if (process.argv.length <= 2) {
  program.help();
}

program.parseAsync();
