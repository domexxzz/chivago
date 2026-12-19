import { strict as assert } from 'node:assert';
import { test } from 'node:test';

/**
 * The boat desk over HTTP: the things only the real middleware chain shows.
 * A booking must be confirmed as the seller who is signed in, never as a
 * fallback account; the team's check must need the host secret; and a
 * traveller must be told when their seats were confirmed.
 */

delete process.env.CHIVAGO_OPEN_IDENTITY;
process.env.CHIVAGO_DB = ':memory:';
process.env.CHIVAGO_HOST_SECRET = 'test-host-secret-for-boat-desk-routes';
const { app } = await import('./server-node.ts');

const parse = async (res: Response): Promise<any> => res.json();
const register = async (suffix: string, accountType: 'operator' | 'traveller') => {
  const res = await app.request('/auth/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({
    fullName: `Boat ${suffix}`, email: `boat${suffix}@example.com`, phone: `0820000${suffix.padStart(3, '0')}`,
    password: 'password123', accountType, businessName: accountType === 'operator' ? `เรือ ${suffix}` : undefined,
  }) });
  const body = await parse(res);
  assert.equal(res.status, 200, JSON.stringify(body));
  return { 'x-chivago-device-key': body.data.deviceKey as string };
};
const send = (path: string, method: string, headers: Record<string, string>, body?: unknown) =>
  app.request(path, { method, headers: { ...headers, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
const team = { 'x-host-secret': 'test-host-secret-for-boat-desk-routes' };

const FORM = {
  name: 'เรือทดสอบ', fromPierId: 'pier-ko-loy', toPierId: 'pier-tha-lang',
  timesOut: '06:00, 23:30', timesBack: '', seats: 20, fareThb: 50, promptPay: '0812345678',
};

test('register, be checked, be booked, confirm - each as the right person', async () => {
  const owner = await register('901', 'operator');
  const traveller = await register('902', 'traveller');

  // The traveller cannot register a boat.
  assert.equal((await send('/boat-desk/boat', 'PUT', traveller, FORM)).status, 403);

  // A bad form names its problems.
  const bad = await parse(await send('/boat-desk/boat', 'PUT', owner, { ...FORM, seats: 0 }));
  assert.equal(bad.code, 'INVALID_BOAT');
  assert.deepEqual(bad.problems, ['seats']);

  const saved = await parse(await send('/boat-desk/boat', 'PUT', owner, FORM));
  assert.equal(saved.data.boat.status, 'pending');
  const boatId = saved.data.boat.id as string;

  // The team's door needs the secret.
  assert.equal((await send('/internal/boats', 'GET', owner)).status, 403);
  const waiting = await parse(await send('/internal/boats', 'GET', team));
  assert.ok(waiting.data.boats.some((b: { id: string }) => b.id === boatId));
  assert.equal((await send(`/internal/boats/${boatId}/decide`, 'POST', owner, { decision: 'verify' })).status, 403);
  const decided = await parse(await send(`/internal/boats/${boatId}/decide`, 'POST', team, { decision: 'verify', updatedAt: saved.data.boat.updatedAt }));
  assert.equal(decided.data.boat.status, 'verified');

  // The traveller sees it and books it, paying by PromptPay.
  const page = await parse(await send('/areas/koh-sichang/boats', 'GET', traveller));
  const crossing = page.data.crossings.find((x: { crossing: { id: string } }) => x.crossing.id === `boat-${boatId}-out`);
  assert.ok(crossing, 'the checked boat is on the page');
  assert.deepEqual(crossing.boat.pays, ['cash', 'promptpay']);

  // The 23:30 sailing runs every day, and today's island date is never in the past.
  const islandToday = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date());
  const held = await parse(await send(`/boats/boat-${boatId}-out/holds`, 'POST', traveller,
    { departDate: islandToday, departTime: '23:30', seats: 2, pay: 'promptpay' }));
  assert.equal(held.ok, true, JSON.stringify(held));
  assert.equal(held.data.hold.amountThb, 100);
  const ticket = held.data.hold.ticket as string;

  // A pay the boat does not take is a 400 with its own code.
  const other = await register('903', 'traveller');
  const badPay = await parse(await send(`/boats/boat-${boatId}-out/holds`, 'POST', other,
    { departDate: islandToday, departTime: '23:30', seats: 1, pay: 'bitcoin' }));
  assert.equal(badPay.code, 'BAD_PAY');

  // Another operator cannot confirm it.
  const stranger = await register('904', 'operator');
  await send('/boat-desk/boat', 'PUT', stranger, { ...FORM, name: 'เรืออื่น' });
  assert.equal((await send('/boat-desk/tickets', 'POST', stranger, { ticket })).status, 404);

  // The owner sees it on the day's list and scans it.
  const list = await parse(await send(`/boat-desk/bookings?date=${islandToday}`, 'GET', owner));
  assert.equal(list.data.bookings.length, 1);
  assert.equal(list.data.bookings[0].guestName, 'Boat 902');
  const confirmed = await parse(await send('/boat-desk/tickets', 'POST', owner, { ticket: `CHIVARGO-BOAT:${ticket}` }));
  assert.equal(confirmed.data.alreadyConfirmed, false);

  // The traveller sees it confirmed, and can no longer cancel it from the phone.
  const mine = await parse(await send('/boats/holds', 'GET', traveller));
  assert.ok(mine.data.holds[0].confirmedAt);
  const cancel = await parse(await send(`/boats/holds/${held.data.hold.id}`, 'DELETE', traveller));
  assert.equal(cancel.code, 'ALREADY_CONFIRMED');
});

test('a refusal from the team needs a reason the owner can read', async () => {
  const owner = await register('911', 'operator');
  const saved = await parse(await send('/boat-desk/boat', 'PUT', owner, FORM));
  const id = saved.data.boat.id as string;
  assert.equal((await send(`/internal/boats/${id}/decide`, 'POST', team, { decision: 'refuse' })).status, 400);
  await send(`/internal/boats/${id}/decide`, 'POST', team, { decision: 'refuse', because: 'ไม่พบเรือที่ท่า' });
  const desk = await parse(await send('/boat-desk', 'GET', owner));
  assert.equal(desk.data.boat.refusedBecause, 'ไม่พบเรือที่ท่า');
});
