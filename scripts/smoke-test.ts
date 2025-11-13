import { spawn } from 'node:child_process';
import { EOL } from 'node:os';
import { createTraceId, logEvent } from '../src/utils/logger.js';

const shouldRunLive = process.env.SMOKE_TEST_LIVE === '1';

if (!shouldRunLive) {
  logEvent({
    event: 'smoke.skip',
    context: {
      reason: 'SMOKE_TEST_LIVE env flag not enabled',
      hint: 'Set SMOKE_TEST_LIVE=1 to run the interactive smoke test.',
    },
  });
  process.exit(0);
}

const conversation = [
  'Hi! I want a budget phone under 15000 with good battery.',
  'Yes, go ahead and search now.',
  'Add the best rated option to my wishlist.',
  'Can you compare the top two choices?',
  'Thanks!'
];

const traceId = createTraceId();
logEvent({ event: 'smoke.start', traceId, context: { turns: conversation.length } });

const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const child = spawn(npmCommand, ['run', 'chat-enhanced'], {
  env: {
    ...process.env,
    SMOKE_TEST_TRACE: traceId,
  },
  stdio: ['pipe', 'pipe', 'pipe'],
});

child.stdout.on('data', (chunk) => {
  process.stdout.write(chunk);
});

child.stderr.on('data', (chunk) => {
  process.stderr.write(chunk);
});

child.on('error', (error) => {
  logEvent({ event: 'smoke.error', level: 'error', traceId, error: { message: error.message, stack: error.stack } });
  process.exitCode = 1;
});

child.on('close', (code) => {
  logEvent({ event: 'smoke.complete', traceId, context: { exitCode: code } });
  process.exit(code ?? 0);
});

function sendTurn(index: number): void {
  if (index >= conversation.length) {
    child.stdin.write('exit' + EOL);
    return;
  }

  const message = conversation[index];
  logEvent({ event: 'smoke.turn', traceId, context: { turn: index + 1, message } });
  child.stdin.write(message + EOL);
}

conversation.forEach((_msg, idx) => {
  const delay = 4000 * (idx + 1);
  setTimeout(() => sendTurn(idx), delay);
});

// Safety timeout in case the agent does not exit on its own
const MAX_DURATION_MS = Number(process.env.SMOKE_TEST_TIMEOUT_MS ?? 120000);
setTimeout(() => {
  logEvent({ event: 'smoke.timeout', level: 'warn', traceId, context: { maxDurationMs: MAX_DURATION_MS } });
  child.stdin.write('exit' + EOL);
  child.kill();
}, MAX_DURATION_MS);
