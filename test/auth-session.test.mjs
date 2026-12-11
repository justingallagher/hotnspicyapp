import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AuthenticationRecoveryError,
  createAuthFailureTracker,
  createBearerTokenManager,
  requestWithBearerToken
} from '../scripts/lib/auth-session.mjs';

function unauthorizedError() {
  return Object.assign(new Error('Unauthorized'), { status: 401 });
}

test('token manager proactively refreshes a token after its maximum age', async () => {
  let currentTime = 1_000;
  let tokenNumber = 0;
  const manager = createBearerTokenManager(
    async () => `token-${++tokenNumber}`,
    {
      maxAgeMs: 10 * 60 * 1000,
      now: () => currentTime
    }
  );

  assert.equal(await manager.getToken(), 'token-1');
  currentTime += 9 * 60 * 1000;
  assert.equal(await manager.getToken(), 'token-1');
  currentTime += 60 * 1000;
  assert.equal(await manager.getToken(), 'token-2');
  assert.equal(tokenNumber, 2);
});

test('authenticated request refreshes and retries once after a 401', async () => {
  let tokenNumber = 0;
  const requestedTokens = [];
  const manager = createBearerTokenManager(async () => `token-${++tokenNumber}`);

  const result = await requestWithBearerToken(manager, async (token) => {
    requestedTokens.push(token);
    if (token === 'token-1') {
      throw unauthorizedError();
    }
    return 'ok';
  });

  assert.equal(result, 'ok');
  assert.deepEqual(requestedTokens, ['token-1', 'token-2']);
});

test('authenticated request reports recovery failure when the refreshed token is also rejected', async () => {
  let tokenNumber = 0;
  const manager = createBearerTokenManager(async () => `token-${++tokenNumber}`);

  await assert.rejects(
    requestWithBearerToken(manager, async () => {
      throw unauthorizedError();
    }),
    AuthenticationRecoveryError
  );
  assert.equal(tokenNumber, 2);
});

test('auth failure policy tolerates isolated failures and failures near the end', () => {
  const error = new AuthenticationRecoveryError('Unable to refresh token');
  const tracker = createAuthFailureTracker('stores');
  tracker.record(error, 100);
  tracker.reset();
  tracker.record(error, 5);
  tracker.record(new Error('Unrelated failure'), 4);
  tracker.record(error, 4);
  assert.throws(() => tracker.record(error, 3), {
    name: 'AuthenticationRecoveryError',
    message: 'Authentication recovery failed for 3 consecutive stores with 3 remaining.',
    cause: error
  });

  const nearEnd = createAuthFailureTracker('search points');
  nearEnd.record(error, 4);
  nearEnd.record(error, 3);
  assert.doesNotThrow(() => nearEnd.record(error, 2));
});
