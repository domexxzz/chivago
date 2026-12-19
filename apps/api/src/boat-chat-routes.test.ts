import { strict as assert } from 'node:assert';
import { test } from 'node:test';

/**
 * Boat chat over HTTP: each side acts as the account that is signed in, a
 * seller reaches only their own boat's threads, and nobody signed out reads
 * anything.
 */

delete process.env.CHIVAGO_OPEN_IDENTITY;
process.env.CHIVAGO_DB = ':memory:';
process.env.CHIVAGO_HOST_SECRET = 'test-host-secret-for-boat-chat-routes';
const { app } = await import('./server-node.ts');

const parse = async (res: Response): Promise<any> => res.json();
const register = async (suffix: string, accountType: 'operator' | 'traveller') => {
  const res = await app.request('/auth/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({
    fullName: `Chat ${suffix}`, email: `chat${suffix}@example.com`, phone: `0830000${suffix.padStart(3, '0')}`,
    password: 'password123', accountType, businessName: accountType === 'operator' ? `เรือ ${suffix}` : undefined,
  }) });
  const body = await parse(res);
  assert.equal(res.status, 200, JSON.stringify(body));
  return { 'x-chivago-device-key': body.data.deviceKey as string, id: body.data.userId as string };
};
const as = ({ id: _id, ...headers }: { id: string; [k: string]: string }) => headers;
const send = (path: string, method: string, headers: Record<string, string>, body?: unknown) =>
  app.request(path, { method, headers: { ...headers, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
const team = { 'x-host-secret': 'test-host-secret-for-boat-chat-routes' };

const FORM = {
  name: 'เรือคุยได้', fromPierId: 'pier-ko-loy', toPierId: 'pier-tha-lang',
  timesOut: '10:00', timesBack: '', seats: 20, fareThb: 50,
};

async function checkedBoat(owner: Record<string, string>): Promise<string> {
  const saved = await parse(await send('/boat-desk/boat', 'PUT', owner, FORM));
  const boatId = saved.data.boat.id as string;
  const decided = await send(`/internal/boats/${boatId}/decide`, 'POST', team, { decision: 'verify', updatedAt: saved.data.boat.updatedAt });
  assert.equal(decided.status, 200);
  return boatId;
}

test('a traveller asks, the boat answers, each as the person signed in', async () => {
  const owner = await register('801', 'operator');
  const otherOwner = await register('803', 'operator');
  const traveller = await register('802', 'traveller');
  const boatId = await checkedBoat(owner);
  await checkedBoat(otherOwner);

  // Signed out, nothing.
  assert.equal((await send(`/boats/${boatId}/chat`, 'GET', {})).status, 401);
  assert.equal((await send('/boat-desk/chats', 'GET', {})).status, 401);

  // An empty message says why.
  const empty = await parse(await send(`/boats/${boatId}/chat`, 'POST', traveller, { body: '  ' }));
  assert.equal(empty.code, 'INVALID_MESSAGE');
  assert.equal(empty.problem, 'empty');

  const sent = await parse(await send(`/boats/${boatId}/chat`, 'POST', traveller, { body: 'มีที่ 6 คนไหม' }));
  assert.equal(sent.data.message.from, 'traveller');

  // The seller sees one thread, unread; the other boat sees none.
  const list = await parse(await send('/boat-desk/chats', 'GET', owner));
  assert.equal(list.data.chats.length, 1);
  assert.equal(list.data.chats[0].unread, 1);
  const travellerId = list.data.chats[0].travellerId as string;
  assert.equal((await parse(await send('/boat-desk/chats', 'GET', otherOwner))).data.chats.length, 0);
  assert.equal((await send(`/boat-desk/chats/${travellerId}`, 'GET', otherOwner)).status, 404);
  assert.equal((await send(`/boat-desk/chats/${travellerId}`, 'POST', otherOwner, { body: 'hi' })).status, 404);

  // A traveller account has no desk.
  assert.equal((await send('/boat-desk/chats', 'GET', traveller)).status, 403);

  const thread = await parse(await send(`/boat-desk/chats/${travellerId}`, 'GET', owner));
  assert.deepEqual(thread.data.messages.map((m: { body: string }) => m.body), ['มีที่ 6 คนไหม']);
  assert.ok(Array.isArray(thread.data.bookings));

  const reply = await parse(await send(`/boat-desk/chats/${travellerId}`, 'POST', owner, { body: 'มีครับ' }));
  assert.equal(reply.data.message.from, 'boat');

  const mine = await parse(await send('/boats/chats', 'GET', traveller));
  assert.equal(mine.data.chats[0].boatId, boatId);
  assert.equal(mine.data.chats[0].unread, 1);
  const read = await parse(await send(`/boats/${boatId}/chat`, 'GET', traveller));
  assert.equal(read.data.boat.open, true);
  assert.deepEqual(read.data.messages.map((m: { mine: boolean }) => m.mine), [true, false]);
  assert.equal((await parse(await send('/boats/chats', 'GET', traveller))).data.chats[0].unread, 0);
});

test('a boat cannot open a thread with somebody who never wrote', async () => {
  const owner = await register('811', 'operator');
  const stranger = await register('812', 'traveller');
  await checkedBoat(owner);
  assert.equal((await send(`/boat-desk/chats/${stranger.id}`, 'POST', as(owner), { body: 'special offer' })).status, 404);
});
