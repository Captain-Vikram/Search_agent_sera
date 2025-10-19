# Shortcuts & Troubleshooting

## Shortcut commands

- Start enhanced conversational shopping session (recommended):

```powershell
npm run chat-enhanced
```

- Start interactive conversation loop:

```powershell
npm run converse
```

- Send a single prompt (non-interactive):

```powershell
npm run chat -- "Best phones under 20000"
```

## Troubleshooting notes

- Error: `GEMINI_API_KEY is required in env`

  - Ensure your `.env` file contains `GEMINI_API_KEY` (and optionally `GOOGLE_GENERATIVE_AI_API_KEY`) and restart.

- Error: `Google Generative AI API key is missing`

  - Set `GOOGLE_GENERATIVE_AI_API_KEY` or `GEMINI_API_KEY` environment variable. The Vercel AI SDK checks both names.

- SerpApi no-results
  - Check `SERPAPI_KEY`, try broadening your query, or remove strict price filters.

## Next steps / Notes for maintainers

- Add integration tests that mock SerpApi responses for deterministic testing.
- Add a CI job to run TypeScript build and lint on PRs.
- Consider moving secret management to environment-specific config or secret manager for production.
