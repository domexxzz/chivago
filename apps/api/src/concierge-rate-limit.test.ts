import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createConciergeRateLimiter } from './concierge-rate-limit.ts';

test('concierge rate limit refuses the excess call, resets by time and bounds identities', () => {
  const limiter = createConciergeRateLimiter(2, 1_000, 3);
  assert.equal(limiter.take('u1', 0), true);
  assert.equal(limiter.take('u1', 1), true);
  assert.equal(limiter.take('u1', 2), false);
  assert.equal(limiter.take('u1', 1_000), true);

  // Asking uses nothing: the one call left after the reset is still there.
  assert.equal(limiter.spent('u1', 1_001), false);
  assert.equal(limiter.spent('u1', 1_001), false);
  assert.equal(limiter.take('u1', 1_001), true);
  assert.equal(limiter.spent('u1', 1_001), true);
  assert.equal(limiter.spent('u1', 2_000), false);
  assert.equal(limiter.spent('nobody yet', 1_001), false);

  limiter.take('u2', 1_001);
  limiter.take('u3', 1_001);
  limiter.take('u4', 1_001);
  assert.equal(limiter.size(), 3);
  limiter.reset();
  assert.equal(limiter.size(), 0);
});
