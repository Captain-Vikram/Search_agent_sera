import { beforeAll } from 'vitest';

beforeAll(() => {
  process.env.TZ = process.env.TZ ?? 'UTC';
});
