/**
 * The whole chain through the real routes: a quest that promises a coffee, the
 * work, a host's yes, the coupon, the counter, and the shop reading its count.
 */
import { strict as assert } from 'node:assert';
import { test } from 'node:test';

delete process.env.CHIVAGO_OPEN_IDENTITY;
delete process.env.CHIVAGO_FENCE_OFF;
process.env.CHIVAGO_DB = ':memory:';
process.env.CHIVAGO_REGISTRATIONS_PER_HOUR = '0';
const { app, db } = await import('./server-node.ts');
const { resolveVerification } = await import('./quest-service.ts');
const { setQuestCoupon } = await import('./quest-coupon-service.ts');
const { inbox } = await import('./notification-service.ts');

type Key = Record<string, string>;
const SITE = { lat: 13.15, lng: 100.8 };
const call = async (key: Key, path: string, method = 'GET', body?: unknown) => {
  const res = await app.request(path, {
    method, headers: { ...key, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() as any };
};
const register = async (n: number, accountType: 'operator' | 'traveller') => {
  const made = await call({}, '/auth/register', 'POST', {
    fullName: `Coupon ${n}`, email: `coupon${n}@example.com`, phone: `084000000${n}`, password: 'password123', accountType,
    businessName: accountType === 'operator' ? `Coupon Shop ${n}` : undefined,
  });
  assert.equal(made.status, 200, JSON.stringify(made.body));
  return { key: { 'x-chivago-device-key': made.body.data.deviceKey as string }, userId: made.body.data.userId as string };
};
const addQuest = (id: string, exp: number) => db.prepare(
  `INSERT INTO quests (id, code, name_en, name_th, where_label, duration, reward_points, reward_exp, reward_currency,
     host_id, kind, lat, lng, geofence_radius_m) VALUES (?,?,'Trash Hero','ฮีโร่เก็บขยะ','Beach','45 min',0,?,'trip','h-coupon','today',?,?,250)`,
).run(id, id, exp, SITE.lat, SITE.lng);

/** Join, arrive, stay a while, send proof - then a host's decision. */
const doQuest = async (who: { key: Key; userId: string }, questId: string, approved: boolean) => {
  if ((db.prepare('SELECT 1 FROM quest_progress WHERE user_id = ? AND quest_id = ?').get(who.userId, questId)) === undefined) {
    assert.equal((await call(who.key, `/quests/${questId}/join`, 'POST', {})).status, 200);
    assert.equal((await call(who.key, `/quests/${questId}/arrive`, 'POST', SITE)).status, 200);
    db.prepare('UPDATE quest_progress SET arrived_at = ? WHERE user_id = ?').run(new Date(Date.now() - 20 * 60_000).toISOString(), who.userId);
  }
  const sent = await call(who.key, `/quests/${questId}/proof`, 'POST', {
    photos: [{ uri: 'file:///proof.jpg', ...SITE, takenAt: new Date().toISOString() }], weightKg: 1, position: SITE,
  });
  assert.equal(sent.status, 200, JSON.stringify(sent.body));
  const { id } = db.prepare('SELECT id FROM proofs WHERE user_id = ? AND quest_id = ? AND reviewed_at IS NULL').get(who.userId, questId) as { id: string };
  resolveVerification(db, { userId: who.userId, questId, proofId: id, approved, reasonKey: approved ? null : 'no_work_shown' });
};

test('from a promise on a quest to a coupon the shop marked used', async () => {
  db.prepare("INSERT INTO hosts (id, name, type) VALUES ('h-coupon','ทีมเกาะสีชัง','community')").run();
  addQuest('q-gives', 200);
  addQuest('q-plain', 150);
  const owner = await register(1, 'operator');
  const traveller = await register(2, 'traveller');
  const shop = await call(owner.key, '/shops', 'POST', {
    name: 'ร้านกาแฟท่าล่าง', category: 'ร้านอาหาร', areaKey: 'koh-sichang', description: '', address: 'Tha Lang', lat: 13.16, lng: 100.81,
    phone: '0811111111', email: 'c@example.com', openingHours: '09:00-18:00', amenities: [], active: true,
  });
  const shopId = shop.body.data.id as string;
  const reward = await call(owner.key, `/shops/${shopId}/rewards`, 'POST', { name: 'กาแฟเย็น 1 แก้ว', costPoints: 100, valueTHB: 45 });
  assert.deepEqual((await call(owner.key, `/shops/${shopId}/stats`)).body.data.questCoupons, []);
  setQuestCoupon(db, {
    questId: 'q-gives', offerId: reward.body.data.id, expiresDays: 30, limit: 5, fundedByOrg: null, shopAgreed: true,
  }, 'Nok');

  // Before joining: the promise, on the one quest that makes it.
  const before = (await call(traveller.key, '/quests/q-gives')).body.data;
  assert.deepEqual(before.quest.coupon, {
    rewardName: 'กาแฟเย็น 1 แก้ว', merchant: 'ร้านกาแฟท่าล่าง', shopId, valueTHB: 45, expiresDays: 30, left: 5,
  });
  assert.equal(before.voucher, null);
  assert.equal('coupon' in (await call(traveller.key, '/quests/q-plain')).body.data.quest, false);

  // A host saying no gives nothing.
  await doQuest(traveller, 'q-gives', false);
  assert.equal((await call(traveller.key, '/quests/q-gives')).body.data.voucher, null);
  await doQuest(traveller, 'q-gives', true);
  const { voucher } = (await call(traveller.key, '/quests/q-gives')).body.data;
  assert.equal(voucher.rewardName, 'กาแฟเย็น 1 แก้ว');
  assert.equal(voucher.status, 'active');
  assert.deepEqual((await call(traveller.key, '/vouchers')).body.data, [voucher]);
  const news = inbox(db, traveller.userId)[0]!;
  assert.equal(news.kind, 'quest_approved_coupon');
  assert.match(news.body.th, /ฮีโร่เก็บขยะ แล้ว คูปอง กาแฟเย็น 1 แก้ว ที่ ร้านกาแฟท่าล่าง อยู่ในกระเป๋า/);

  // Only the shop's owner can use it up, and then the shop can read it.
  const redeem = `/shops/${shopId}/vouchers/${voucher.code}/redeem`;
  assert.equal((await call(traveller.key, redeem, 'POST', {})).status, 403);
  assert.equal((await call(owner.key, redeem, 'POST', {})).body.data.alreadyRedeemed, false);
  assert.equal((await call(owner.key, redeem, 'POST', {})).body.data.alreadyRedeemed, true);
  const [line] = (await call(owner.key, `/shops/${shopId}/stats`)).body.data.questCoupons;
  assert.deepEqual([line.questName.th, line.issued, line.used, line.limit], ['ฮีโร่เก็บขยะ', 1, 1, 5]);
  assert.equal((await call(traveller.key, `/shops/${shopId}/stats`)).status, 403);
});

test('a quest that pays only EXP says how much EXP, and not "+0 Green Points"', async () => {
  const traveller = await register(3, 'traveller');
  await doQuest(traveller, 'q-plain', true);
  const news = inbox(db, traveller.userId)[0]!;
  assert.equal(news.kind, 'quest_approved_exp');
  assert.match(news.body.th, /ได้รับ 150 EXP/);
  assert.doesNotMatch(news.body.en, /Green|\+0/);
  assert.deepEqual((await call(traveller.key, '/vouchers')).body.data, []);
});
