/**
 * Does the app open for a whole hall at once?
 *
 *   node scripts/practice-crowd.mjs [phones] [seconds]
 *
 * 200 new phones over 300 seconds unless told otherwise, all from this one
 * connection, which is how a hall on one wifi looks to the server. Each does
 * what a new phone does: opens the page, is given an account, and asks for
 * everything the home, quest and map pages ask for. Says how many opened each
 * page, how long the slowest took, and which refusal came first. Ends with
 * exit code 1 unless every phone opened all three.
 *
 * It empties the practice server before it starts, which also proves the key,
 * and again when it is done, so nobody should be rehearsing meanwhile.
 *
 * Reads CHIVAGO_PRACTICE_KEY and never prints it. Never runs against
 * chivargo.com: see lib/practice-server.mjs.
 *
 * What it cannot see: the pictures and the program files, which 200 phones
 * would pull through the hall's wifi and this pulls through one line, and any
 * rule set on the chivargo.com address itself, which the practice server is
 * not behind.
 */
import {
  mustBePractice, openApp, post, practiceAddress, practiceKey, resetPractice, run, seconds, send, stop,
} from './lib/practice-server.mjs';

const MOST_PHONES = 500;
const MOST_SECONDS = 3600;
/** `call` in apps/mobile/src/api/client.ts gives up here, and the person sees an error. */
const APP_WAITS_MS = 8_000;

const ISLAND = '/areas/koh-sichang';
/** What each page asks for once the phone has its key, as a browser showed it on 24 December. */
const PAGES = {
  หน้าแรก: ['/account', '/profile', '/sos', '/notifications', '/wallet', '/places', '/quests', `${ISLAND}/transit`, `${ISLAND}/weather`],
  ภารกิจ: ['/account', '/quests', '/standing', '/offers', '/wallet'],
  แผนที่: ['/account', '/places', '/quests?filter=today', '/explored', '/shops?area=koh-sichang', `${ISLAND}/stories`, `${ISLAND}/transit`],
};

function crowdSize([phones = '200', over = '300', ...rest]) {
  const whole = (text, least, most) => /^\d+$/.test(text) && Number(text) >= least && Number(text) <= most;
  if (rest.length > 0 || !whole(phones, 1, MOST_PHONES) || !whole(over, 0, MOST_SECONDS)) {
    stop(`ใส่จำนวนเครื่อง 1–${MOST_PHONES} แล้วตามด้วยจำนวนวินาที 0–${MOST_SECONDS} เช่น 200 300`);
  }
  return { phones: Number(phones), over: Number(over) };
}

/** Why an answer is no use to the app, or null. */
function wrongWith(path, status, body, ms) {
  if (ms > APP_WAITS_MS) return `ช้ากว่า ${APP_WAITS_MS / 1000} วิ แอปเลิกรอแล้ว`;
  if (status !== 200) return `ตอบ ${status}${body?.code ? ` ${body.code}` : ''}`;
  if (path === '/') return null;
  if (!body?.ok) return 'ตอบมาแต่อ่านไม่ได้';
  return path === '/quests' && !body.data.quests?.length ? 'ไม่มีภารกิจสักรายการ' : null;
}

/** One request, timed to the last byte. Never throws: a dropped connection is an answer too. */
async function timed(address, path, options) {
  const started = performance.now();
  const took = () => performance.now() - started;
  try {
    const res = await send(address, path, options);
    const text = await res.text();
    let body = null;
    try { body = JSON.parse(text); } catch { /* `wrongWith` tells it */ }
    return { path, ms: took(), data: body?.data, wrong: wrongWith(path, res.status, body, took()) };
  } catch (err) {
    return { path, ms: took(), wrong: `การเชื่อมต่อหลุด (${err.cause?.message ?? err.message})` };
  }
}

/** One phone, from the QR code to the map. `tell` hears every answer as it comes, and every page once it is whole. */
async function visit(address, tell) {
  const get = async (path, options) => {
    const answer = await timed(address, path, options);
    tell.answer(answer);
    return answer;
  };
  let started = performance.now();
  const html = await get('/');
  const [config, account] = await Promise.all([get('/config'), get('/devices', post({ locale: 'th' }))]);
  // The app goes on without an account and is refused everything. Asking it all would only bury the reason.
  // One that came too late is no account either: the app had stopped listening.
  if (account.wrong || !account.data?.deviceKey) return;
  const headers = { 'x-chivago-device-key': account.data.deviceKey };
  let opened = !html.wrong && !config.wrong;
  for (const [name, paths] of Object.entries(PAGES)) {
    const answers = await Promise.all(paths.map((path) => get(path, { headers })));
    tell.page(name, performance.now() - started, opened && answers.every((a) => !a.wrong));
    started = performance.now();
    opened = true;
  }
}

/** Sends them all, spread evenly, and gathers what they met. */
async function openTheDoors(address, phones, over) {
  const met = { answers: [], wrong: [], pages: Object.fromEntries(Object.keys(PAGES).map((name) => [name, { opened: 0, ms: [] }])) };
  let done = 0;
  await Promise.all(Array.from({ length: phones }, async (_, i) => {
    await new Promise((go) => { setTimeout(go, (i * over * 1000) / phones); });
    await visit(address, {
      answer: (answer) => {
        met.answers.push(answer);
        if (answer.wrong) met.wrong.push({ ...answer, phone: i + 1 });
      },
      page: (name, ms, opened) => {
        met.pages[name].ms.push(ms);
        if (opened) met.pages[name].opened += 1;
      },
    });
    done += 1;
    if (done % Math.ceil(phones / 10) === 0) console.log(`  เสร็จแล้ว ${done}/${phones} เครื่อง`);
  }));
  return met;
}

const told = (ms) => (ms === undefined ? '-' : `${(ms / 1000).toFixed(2)} วิ`);

function report({ answers, wrong, pages }, phones) {
  console.log('\n  หน้า · เปิดได้ · ครึ่งหนึ่งเปิดเสร็จภายใน · ช้าที่สุด (เวลานับเฉพาะเครื่องที่ได้เข้า)');
  for (const [name, { opened, ms }] of Object.entries(pages)) {
    const sorted = ms.toSorted((a, b) => a - b);
    console.log(`  ${name} ${opened}/${phones} · ${told(sorted[Math.floor((sorted.length - 1) / 2)])} · ${told(sorted.at(-1))}`);
  }
  const slowest = answers.reduce((a, b) => (b.ms > a.ms ? b : a));
  console.log(`  คำตอบเดียวที่ช้าที่สุด: ${slowest.path} ${told(slowest.ms)} จาก ${answers.length} คำตอบ`);
  if (wrong.length === 0) return;
  console.log(`  ติดก่อน: เครื่องที่ ${wrong[0].phone} ${wrong[0].path} ${wrong[0].wrong}`);
  const kinds = Map.groupBy(wrong, ({ path, wrong: why }) => `${path} ${why}`);
  for (const [kind, all] of kinds) console.log(`  ${all.length} ครั้ง: ${kind}`);
}

await run(async () => {
  const { phones, over } = crowdSize(process.argv.slice(2));
  const address = practiceAddress();
  const key = practiceKey();
  await mustBePractice(address);
  await openApp(address);
  await resetPractice(address, key);
  console.log(`[practice] ${phones} เครื่องใหม่ใน ${over} วิ จากเน็ตเดียวกัน ที่ ${address}`);
  const started = performance.now();
  const met = await openTheDoors(address, phones, over);
  const left = await resetPractice(address, key).then(() => null, (err) => err);
  report(met, phones);
  if (left) stop(`ล้างไม่สำเร็จ เครื่องที่สร้างไว้ยังค้างอยู่ รัน scripts/practice-reset.mjs อีกครั้ง: ${left.message}`);
  const full = Object.values(met.pages).every(({ opened }) => opened === phones);
  if (!full) stop('เปิดได้ไม่ครบทุกเครื่อง ดูเหตุผลข้างบน ล้างข้อมูลซ้อมให้แล้ว');
  console.log(`[practice] ทั้ง ${phones} เครื่องเปิดได้ครบทุกหน้า ใน ${seconds(started)} วิ ล้างข้อมูลซ้อมให้แล้ว`);
});
