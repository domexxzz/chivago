/**
 * Start the practice server again, between two rounds of a rehearsal.
 *
 *   node scripts/practice-reset.mjs
 *
 * Reads the key from CHIVAGO_PRACTICE_KEY and never prints it. The address is
 * the one in apps/api/practice.wrangler.jsonc unless CHIVAGO_PRACTICE_URL says
 * another, which is for trying it against `wrangler dev`.
 *
 * It asks the server whether it checks positions BEFORE it sends the key, and
 * stops if it does. chivargo.com checks them, always, so a wrong address in a
 * hurry costs nothing and gives the key to nobody. The live server also has no
 * reset to call; this is the second lock, not the only one.
 */

const PRACTICE = 'https://chivago-practice.dometeenlek.workers.dev';

/*
  Thrown and reported at the end, not `process.exit`: leaving while a request
  is still closing crashes Node on Windows, which is where this is run.
*/
class Stopped extends Error {}
const stop = (why) => { throw new Stopped(why); };

/** The answer's body, or the end of the run with the server's own reason. */
async function ask(address, path, options = {}) {
  // `redirect: 'error'`, so the key cannot be carried on to another address.
  const res = await fetch(new URL(path, address), { ...options, redirect: 'error', signal: AbortSignal.timeout(60_000) })
    .catch((err) => stop(`ติดต่อ ${address} ไม่ได้: ${err.cause?.message ?? err.message}`));
  const text = await res.text();
  let body = null;
  try { body = JSON.parse(text); } catch { /* said below, as it came */ }
  if (!res.ok || !body?.ok) stop(`${path} ตอบ ${res.status}: ${body?.error ?? text.slice(0, 300)}`);
  return body.data;
}

async function reset() {
  const address = process.env.CHIVAGO_PRACTICE_URL || PRACTICE;
  const key = process.env.CHIVAGO_PRACTICE_KEY;
  if (!URL.canParse(address)) stop(`CHIVAGO_PRACTICE_URL ไม่ใช่ที่อยู่เว็บ: ${address}`);
  if (/(^|\.)chivargo\.com\.?$/i.test(new URL(address).hostname)) stop('นี่คือเว็บจริง คำสั่งนี้ใช้ได้กับสนามซ้อมเท่านั้น');
  const { protocol, hostname } = new URL(address);
  if (protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(hostname)) stop(`ต้องเป็น https เท่านั้น: ${address}`);
  if (!key) stop('ยังไม่มีรหัส ตั้ง CHIVAGO_PRACTICE_KEY ในหน้าต่างนี้ก่อน');
  // Checked here because `fetch` quotes a header it cannot send, key and all.
  if (!/^[\x21-\x7e]+$/.test(key)) stop('CHIVAGO_PRACTICE_KEY มีช่องว่าง ขึ้นบรรทัดใหม่ หรือตัวอักษรที่ใช้ไม่ได้ คัดลอกใหม่อีกครั้ง');

  const { fenceOff } = await ask(address, '/config');
  if (fenceOff !== true) stop(`${address} ยังตรวจพิกัดอยู่ จึงไม่ใช่สนามซ้อม ไม่ได้ล้างอะไร`);

  const done = await ask(address, '/practice/reset', { method: 'POST', headers: { 'x-practice-key': key } });
  console.log(`[practice] ล้างแล้ว ${address}`);
  console.log(`  ร้าน: ${done.shopName}`);
  console.log(`  ยังล็อกอินอยู่: มือถือ ${done.phones} เครื่อง หน้าทีมงาน ${done.consoles} หน้าต่าง`);
  console.log(`  ลบรูปซ้อม: ${done.photos} รูป`);
}

await reset().catch((err) => {
  console.error(`[practice] ${err instanceof Stopped ? err.message : err.stack}`);
  process.exitCode = 1;
});
