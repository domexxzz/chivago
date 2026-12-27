import { strict as assert } from 'node:assert';
import { afterEach, describe, mock, test } from 'node:test';
import { MAX_PARTY_SIZE } from '@chivago/core';

/**
 * Wrong party codes, over HTTP.
 *
 * A party shows its members where each other are, so a code that matches no
 * party is counted. The other half matters as much: somebody who mistypes
 * still gets in, and so does a hall of phones behind one address.
 */

delete process.env.CHIVAGO_OPEN_IDENTITY;
process.env.CHIVAGO_DB = ':memory:';
process.env.CHIVAGO_REGISTRATIONS_PER_HOUR = '0';

const { app, db } = await import('./server-node.ts');
const { WRONG_CODES_PER_ACCOUNT, WRONG_CODES_PER_ADDRESS, noteWrongCode } = await import('./party-code-limit.ts');

const NO_SUCH_PARTY = 'ZZZZZZ';
const [HOME, HALL, CROWDED] = ['203.0.113.1', '203.0.113.2', '203.0.113.3'];

type Answer = { status: number; ok: boolean; data?: any; code?: string; error?: string };

const ask = async (method: string, path: string, key?: string, body?: unknown, address = HOME): Promise<Answer> => {
  const res = await app.request(path, {
    method,
    headers: {
      'content-type': 'application/json', 'cf-connecting-ip': address,
      ...(key ? { 'x-chivago-device-key': key } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: res.status, ...(await res.json() as Omit<Answer, 'status'>) };
};

const phone = async (name: string): Promise<string> =>
  (await ask('POST', '/devices', undefined, { displayName: name, label: name })).data.deviceKey;
const join = (code: string, key: string, address?: string) => ask('POST', '/party/join', key, { code }, address);
const partyOf = async (key: string) => (await ask('GET', '/party', key)).data.party;
const codeOfAParty = async (owner?: string): Promise<string> =>
  (await ask('POST', '/party', owner ?? await phone('Ana'), { name: 'Songkran trip' })).data.code;

const mistype = async (times: number, key: string, address?: string) => {
  for (let i = 0; i < times; i += 1) {
    assert.equal((await join(NO_SUCH_PARTY, key, address)).code, 'PARTY_UNKNOWN', `wrong code number ${i + 1}`);
  }
};

afterEach(() => { mock.timers.reset(); });

describe('wrong party codes have a ceiling', () => {
  test('somebody who mistypes nine times still gets in with the tenth', async () => {
    const [code, bo] = [await codeOfAParty(), await phone('Bo')];
    await mistype(WRONG_CODES_PER_ACCOUNT - 1, bo);
    assert.equal((await join(code, bo)).ok, true);
  });

  test('after ten every code waits, the right one too, and ten minutes later it gets in', async () => {
    const [code, bo] = [await codeOfAParty(), await phone('Bo')];
    mock.timers.enable({ apis: ['Date'], now: Date.now() });
    await mistype(WRONG_CODES_PER_ACCOUNT, bo);

    for (const tried of [NO_SUCH_PARTY, code]) {
      const refused = await join(tried, bo);
      assert.equal(refused.status, 429);
      assert.equal(refused.code, 'PARTY_TOO_MANY_TRIES');
      assert.match(refused.error!, /ten minutes/, 'the refusal does not say how long to wait');
    }
    assert.equal(await partyOf(bo), null, 'the right code let them in while they were waiting');

    mock.timers.tick(10 * 60_000);
    assert.equal((await join(code, bo)).ok, true, 'the wait never ended');
  });

  test('the wait is theirs alone: the phone beside them still joins', async () => {
    const [code, bo, cy] = [await codeOfAParty(), await phone('Bo'), await phone('Cy')];
    await mistype(WRONG_CODES_PER_ACCOUNT, bo);
    assert.equal((await join(NO_SUCH_PARTY, bo)).status, 429);
    assert.equal((await join(code, cy)).ok, true);
  });

  test('a code that does match a party never counts, whatever the answer was', async () => {
    const [ana, bo] = [await phone('Ana'), await phone('Bo')];
    const code = await codeOfAParty(ana);
    const askAgainAndAgain = async (key: string, answer: string) => {
      for (let i = 0; i < WRONG_CODES_PER_ACCOUNT + 2; i += 1) assert.equal((await join(code, key)).code, answer);
      await mistype(1, key);
    };

    assert.equal((await join(code, bo)).ok, true);
    await askAgainAndAgain(bo, 'PARTY_ALREADY_IN');

    for (let i = 2; i < MAX_PARTY_SIZE; i += 1) assert.equal((await join(code, await phone(`Friend ${i}`))).ok, true);
    await askAgainAndAgain(await phone('Cy'), 'PARTY_FULL');

    assert.equal((await ask('POST', '/party/disband', ana, {})).ok, true);
    await askAgainAndAgain(await phone('Dao'), 'PARTY_DISBANDED');
  });
});

describe('a hall is one address', () => {
  test('two hundred phones that each used all ten do not shut out the next one', async () => {
    for (let i = 0; i < 200 * WRONG_CODES_PER_ACCOUNT; i += 1) noteWrongCode(db, `phone-${i % 200}`, HALL);
    assert.equal((await join(await codeOfAParty(), await phone('Bo'), HALL)).ok, true);
  });

  test('one address has a ceiling of its own, and it is that address that waits', async () => {
    const [code, bo, cy] = [await codeOfAParty(), await phone('Bo'), await phone('Cy')];
    for (let i = 1; i < WRONG_CODES_PER_ADDRESS; i += 1) noteWrongCode(db, `somebody-${i}`, CROWDED);
    await mistype(1, bo, CROWDED);
    const refused = await join(code, cy, CROWDED);
    assert.equal(refused.status, 429);
    assert.equal(refused.code, 'PARTY_TOO_MANY_TRIES');
    assert.equal((await join(code, cy, HOME)).ok, true);
  });
});
