/**
 * Does the demo still work, from the first page to the last number?
 *
 *   node scripts/practice-check.mjs
 *
 * Walks the practice server the way the stage does: a visitor joins the quest,
 * arrives and sends a photograph, the reviewer approves it, the shop takes the
 * coupon, and the count goes up. Ends with exit code 1 and the name of the
 * step that broke, or with 0.
 *
 * It empties the practice server before it starts and again when it is done,
 * whatever happened in between, so nobody should be rehearsing meanwhile.
 * Phones and consoles that were signed in stay signed in; its own do not.
 *
 * Reads CHIVAGO_PRACTICE_PASSWORD and CHIVAGO_PRACTICE_KEY and never prints
 * them. Never runs against chivargo.com: see lib/practice-server.mjs.
 *
 * It asks the server and does not open the app, so a button that is hidden or
 * a camera that will not start is still for a person with a phone to find.
 */
import {
  ask, mustBePractice, practiceAddress, practiceKey, practicePassword, refused, resetPractice, run, send, stop,
} from './lib/practice-server.mjs';

/** In order. The number told is the place in this list, and docs/116 lists the same ones. */
const STEPS = [
  'ติดต่อสนามซ้อม', 'ล้างก่อนเริ่ม', 'เปิดหน้าแอป', 'นักท่องเที่ยวเข้าสู่ระบบ', 'ร้านเข้าสู่ระบบ', 'ผู้รับรองเข้าหน้าทีมงาน',
  'รับภารกิจ', 'ถึงจุด', 'ส่งรูป', 'ผู้รับรองเห็นงานและรูป', 'อนุมัติ',
  'ได้คูปอง', 'ร้านรับคูปอง', 'ยอดขึ้นในหลังบ้าน', 'ล้างกลับจุดเริ่มต้น',
];

/** `PRACTICE_QUEST` and `PRACTICE_ADMIN` in apps/api/src/practice.ts. */
const QUEST = 'q-sg-trash-hero';
const ADMIN = 'practice';

/** One grey pixel, then nothing up to the size of a phone's photograph. There is nobody in it. */
const PHOTO = Buffer.concat([
  Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGOQ7joCAAItAWqy00egAAAAAElFTkSuQmCC', 'base64'),
  Buffer.alloc(2 * 1024 * 1024),
]);

const seconds = (since) => ((performance.now() - since) / 1000).toFixed(1);

/** Does one step and says how long it took, or stops the walk with its number and name. */
async function step(name, work) {
  const label = `${STEPS.indexOf(name) + 1} ${name}`;
  const started = performance.now();
  const result = await work().catch((err) => stop(`พังที่ขั้น ${label}: ${err.message}`));
  console.log(`  ผ่าน ${label} (${seconds(started)} วิ)`);
  return result;
}

const post = (body) => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

/** The page, and every program it loads. A missing program answers with the page itself, so the type is read too. */
async function openApp(address) {
  const page = await send(address, '/');
  const html = await page.text();
  if (!page.ok) refused('/', page.status, html);
  const programs = [...html.matchAll(/<script[^>]+src="(\/_expo\/[^"]+)"/g)].map((m) => m[1]);
  if (programs.length === 0) stop('หน้าแรกไม่ได้โหลดแอป');
  for (const path of programs) {
    const program = await send(address, path);
    await program.arrayBuffer();
    if (!program.ok || !program.headers.get('content-type')?.includes('javascript')) stop(`โหลดไฟล์แอปไม่ได้: ${path} ตอบ ${program.status}`);
  }
}

/** A phone signed in as one of the two practice accounts: how it asks, and how it signs out. */
async function signInPhone(address, identifier, password) {
  const { deviceKey } = await ask(address, '/auth/login', post({ identifier, password }));
  const as = (options = {}) => ({ ...options, headers: { ...options.headers, 'x-chivago-device-key': deviceKey } });
  const phone = { ask: (path, options) => ask(address, path, as(options)) };
  return { ...phone, signOut: () => phone.ask('/account/logout', post({})) };
}

/** A console window. An empty username is the quest's own reviewer. */
async function signInConsole(address, username, password) {
  const res = await send(address, '/console/login', {
    method: 'POST', body: new URLSearchParams({ key: password, reviewer: 'ตัวเช็กเดโม', username }),
  });
  const cookie = res.headers.get('set-cookie')?.split(';')[0];
  if (res.status !== 303 || !cookie) refused(`/console/login (${username || 'ผู้รับรอง'})`, res.status, await res.text());
  const get = async (path) => {
    const page = await send(address, path, { headers: { cookie } });
    if (!page.ok) refused(path, page.status, await page.text());
    return page;
  };
  /** The console answers a finished action by sending the browser on. Where to is what tells it from a refusal. */
  const sentTo = async (next, path, options = {}) => {
    const answer = await send(address, path, { ...options, headers: { cookie } });
    if (answer.status !== 303) refused(path, answer.status, await answer.text());
    if (answer.headers.get('location') !== next) stop(`${path} พาไป ${answer.headers.get('location')} แทนที่จะเป็น ${next}`);
  };
  return {
    get,
    page: async (path) => (await get(path)).text(),
    decide: (fields) => sentTo('/console', '/console/decide', { method: 'POST', body: new URLSearchParams(fields) }),
    signOut: () => sentTo('/console/login', '/console/logout'),
  };
}

/** The cells of every row of every table on a page, as a person reads them. */
const tableRows = (html) => [...html.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map(([, row]) =>
  [...row.matchAll(/<td>([\s\S]*?)<\/td>/g)].map(([, cell]) => cell.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()));

/** The proof is in the queue, and its page shows the photograph that was sent. Answers with the form's token. */
async function seeProof(reviewer, proofId) {
  const path = `/console/proof/${proofId}`;
  if (!(await reviewer.page('/console')).includes(path)) stop('งานที่ส่งไม่ขึ้นในคิวของผู้รับรอง');
  const html = await reviewer.page(path);
  const photo = html.match(/\/console\/photo\/[\w-]+/)?.[0] ?? stop('หน้าตรวจงานไม่มีรูป');
  const bytes = Buffer.from(await (await reviewer.get(photo)).arrayBuffer());
  if (!bytes.equals(PHOTO)) stop('รูปที่ผู้รับรองเห็นไม่ใช่รูปที่ส่ง');
  return html.match(/name="csrf" value="([^"]+)"/)?.[1] ?? stop('หน้าตรวจงานไม่มีปุ่มอนุมัติ');
}

async function sendPhoto(visitor) {
  const form = new FormData();
  form.append('photo', new File([PHOTO], 'practice-check.png', { type: 'image/png' }));
  form.append('weightKg', '1');
  form.append('meta', JSON.stringify([{ lat: null, lng: null, takenAt: new Date().toISOString() }]));
  return visitor.ask(`/quests/${QUEST}/proof`, { method: 'POST', body: form });
}

/** The shop's three taps: its own page, the code looked up, then handed over. The app needs each before the next. */
async function takeCoupon(shop, shopId, code) {
  const mine = await shop.ask('/shops?owner=me');
  if (!mine.some((s) => s.id === shopId)) stop('บัญชีร้านไม่เห็นหน้าร้านของตัวเอง');
  const coupon = `/shops/${shopId}/vouchers/${encodeURIComponent(code)}`;
  const { status } = await shop.ask(coupon);
  if (status !== 'active') stop(`ร้านตรวจสอบแล้วระบบบอกว่าคูปองใบใหม่เป็น ${status}`);
  const taken = await shop.ask(`${coupon}/redeem`, post({}));
  if (taken.alreadyRedeemed !== false) stop('ระบบบอกว่าคูปองใบใหม่ถูกใช้ไปแล้ว');
}

/** One coupon given and one used, in the three places somebody reads it. The count began at nothing. */
async function countIsOne(admin, shop, { shopId, shopName }) {
  const rows = tableRows(await admin.page('/console/quest-coupons'));
  const setting = rows.find((cells) => cells[1]?.startsWith(shopName));
  if (!setting || !/^1( |$)/.test(setting[2]) || setting[3] !== '1') stop('หน้าคูปองภารกิจของทีมงานไม่ขึ้นว่าออก 1 ใช้ 1');
  if (!rows.some((cells) => cells[1] === shopName && cells[2] === '1')) stop('ตารางรายเดือนของทีมงานไม่ขึ้นยอดของร้าน');
  const { questCoupons } = await shop.ask(`/shops/${shopId}/stats`);
  const line = questCoupons.find((c) => c.questId === QUEST);
  if (line?.issued !== 1 || line.used !== 1) stop('หน้าสถิติของร้านไม่ขึ้นว่าออก 1 ใช้ 1');
}

/** The chain itself. Everything it signs in goes into `signedIn`, for the end to sign out. */
async function walk(address, password, shopName, signedIn) {
  const signIn = async (name, ...accounts) => step(name, async () => {
    const opened = [];
    for (const open of accounts) {
      const session = await open();
      signedIn.push(session);
      opened.push(session);
    }
    return opened;
  });
  await step('เปิดหน้าแอป', () => openApp(address));
  const [visitor] = await signIn('นักท่องเที่ยวเข้าสู่ระบบ', () => signInPhone(address, 'visitor', password));
  const [shop] = await signIn('ร้านเข้าสู่ระบบ', () => signInPhone(address, 'shop', password));
  const [reviewer, admin] = await signIn('ผู้รับรองเข้าหน้าทีมงาน',
    () => signInConsole(address, '', password), () => signInConsole(address, ADMIN, password));

  const quest = `/quests/${QUEST}`;
  const shopId = await step('รับภารกิจ', async () => {
    const { quests } = await visitor.ask('/quests');
    if (!quests.some((q) => q.id === QUEST)) stop('ภารกิจไม่อยู่ในรายการที่นักท่องเที่ยวเลือก');
    const { quest: { coupon }, voucher } = await visitor.ask(quest);
    if (!coupon) stop('ภารกิจไม่ได้บอกว่าแจกคูปอง');
    if (voucher) stop('มีคูปองอยู่แล้วทั้งที่ยังไม่ได้ทำภารกิจ');
    await visitor.ask(`${quest}/join`, post({}));
    return coupon.shopId;
  });
  await step('ถึงจุด', () => visitor.ask(`${quest}/arrive`, post({})));
  const { proofId } = await step('ส่งรูป', () => sendPhoto(visitor));
  const csrf = await step('ผู้รับรองเห็นงานและรูป', () => seeProof(reviewer, proofId));
  await step('อนุมัติ', () => reviewer.decide({ csrf, proofId, decision: 'approve' }));
  const code = await step('ได้คูปอง', async () => {
    const { voucher } = await visitor.ask(quest);
    if (voucher?.status !== 'active') stop('อนุมัติแล้วแต่นักท่องเที่ยวไม่ได้คูปองที่ใช้ได้');
    return voucher.code;
  });
  await step('ร้านรับคูปอง', () => takeCoupon(shop, shopId, code));
  await step('ยอดขึ้นในหลังบ้าน', () => countIsOne(admin, shop, { shopId, shopName }));
}

await run(async () => {
  const started = performance.now();
  const address = practiceAddress();
  const password = practicePassword();
  const key = practiceKey();
  console.log(`[practice] เช็กเดโมทั้งเส้น ${address}`);
  await step('ติดต่อสนามซ้อม', () => mustBePractice(address));
  const { shopName } = await step('ล้างก่อนเริ่ม', () => resetPractice(address, key));
  const signedIn = [];
  const broken = await walk(address, password, shopName, signedIn).then(() => null, (err) => err);
  if (broken) console.error(`[practice] ${broken.message}`);
  // Signed out first: the reset keeps whoever is still signed in.
  await step('ล้างกลับจุดเริ่มต้น', async () => {
    const left = (await Promise.allSettled(signedIn.map((s) => s.signOut()))).filter((s) => s.status === 'rejected');
    await resetPractice(address, key);
    if (left.length > 0) stop(`ล้างแล้ว แต่ออกจากระบบไม่ครบ: ${left[0].reason.message}`);
  });
  if (broken) stop('เดโมยังใช้ไม่ได้ แก้ขั้นที่พังข้างบนแล้วเช็กใหม่');
  console.log(`[practice] เดโมใช้ได้ทั้งเส้น ${STEPS.length} ขั้น ใน ${seconds(started)} วิ`);
});
