/**
 * What the commands for the practice server share: which address they may talk
 * to, how a secret is read, and how a refusal is told.
 *
 * Three locks, in order, before anything secret leaves this computer. The name
 * chivargo.com is refused. Plain http is refused, except to this computer. And
 * the server is asked whether it checks positions: chivargo.com always does,
 * so a wrong address in a hurry costs nothing and gives the secrets to nobody.
 */

/** The address in apps/api/practice.wrangler.jsonc. CHIVAGO_PRACTICE_URL is for trying against `wrangler dev`. */
const PRACTICE = 'https://chivago-practice.dometeenlek.workers.dev';
/** Long enough for a phone-size photograph over a poor connection. */
const TIMEOUT_MS = 60_000;

/**
 * A reason a person can act on. Thrown and reported by `run`, not
 * `process.exit`: leaving while a request is still closing crashes Node on
 * Windows, which is where these are run.
 */
export class Stopped extends Error {}
export const stop = (why) => { throw new Stopped(why); };

export function practiceAddress() {
  const address = process.env.CHIVAGO_PRACTICE_URL || PRACTICE;
  if (!URL.canParse(address)) stop(`CHIVAGO_PRACTICE_URL ไม่ใช่ที่อยู่เว็บ: ${address}`);
  const { protocol, hostname } = new URL(address);
  if (/(^|\.)chivargo\.com\.?$/i.test(hostname)) stop('นี่คือเว็บจริง คำสั่งนี้ใช้ได้กับสนามซ้อมเท่านั้น');
  if (protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(hostname)) stop(`ต้องเป็น https เท่านั้น: ${address}`);
  return address;
}

/** One secret from the environment, never quoted. `usable` is what it may look like. */
function secret(name, usable) {
  const value = process.env[name];
  if (!value) stop(`ยังไม่มีรหัส ตั้ง ${name} ในหน้าต่างนี้ก่อน`);
  if (!usable.test(value)) stop(`${name} มีช่องว่าง ขึ้นบรรทัดใหม่ หรือตัวอักษรที่ใช้ไม่ได้ คัดลอกใหม่อีกครั้ง`);
  return value;
}

/** Checked here because `fetch` quotes a header it cannot send, key and all. */
export const practiceKey = () => secret('CHIVAGO_PRACTICE_KEY', /^[\x21-\x7e]+$/);
/** Any one line that does not begin or end with a space, which is what a bad copy looks like. */
export const practicePassword = () => secret('CHIVAGO_PRACTICE_PASSWORD', /^\S(.*\S)?$/);

export const post = (body) => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
/** How long ago `since` was, as it is told to a person. */
export const seconds = (since) => ((performance.now() - since) / 1000).toFixed(1);

/** One request. `manual`, so nothing secret is carried on to another address. */
export const send = (address, path, options = {}) =>
  fetch(new URL(path, address), { ...options, redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) })
    .catch((err) => stop(`ติดต่อ ${address} ไม่ได้: ${err.cause?.message ?? err.message}`));

/** Ends the run with the server's own reason. A page is not a reason, so only its status is told. */
export function refused(path, status, text) {
  let reason = /^\s*</.test(text) ? '' : text.trim().slice(0, 300);
  try { reason = JSON.parse(text).error ?? reason; } catch { /* told as it came */ }
  const wait = status === 503 ? ' (ถ้าเพิ่ง deploy หรือเพิ่งเปลี่ยนรหัส รอ 2 นาทีแล้วลองใหม่)' : '';
  return stop(`${path} ตอบ ${status}${reason && `: ${reason}`}${wait}`);
}

/** The `data` of a JSON answer, or the end of the run. */
export async function ask(address, path, options) {
  const res = await send(address, path, options);
  const text = await res.text();
  let body = null;
  try { body = JSON.parse(text); } catch { /* `refused` tells it as it came */ }
  return res.ok && body?.ok ? body.data : refused(path, res.status, text);
}

/** The page, and every program it loads. A missing program answers with the page itself, so the type is read too. */
export async function openApp(address) {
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

export async function mustBePractice(address) {
  const { fenceOff } = await ask(address, '/config');
  if (fenceOff !== true) stop(`${address} ยังตรวจพิกัดอยู่ จึงไม่ใช่สนามซ้อม ไม่ได้ทำอะไร`);
}

export const resetPractice = (address, key) =>
  ask(address, '/practice/reset', { method: 'POST', headers: { 'x-practice-key': key } });

/** Runs one command. Says why it stopped, and leaves an exit code other programs can read. */
export async function run(command) {
  await command().catch((err) => {
    console.error(`[practice] ${err instanceof Stopped ? err.message : err.stack}`);
    process.exitCode = 1;
  });
}
