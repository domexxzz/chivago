import { strict as assert } from 'node:assert';
import { afterEach, beforeEach, describe, test } from 'node:test';
import { createElement as h } from 'react';

import { ShopRewardsPanel } from '../src/components/ShopRewardsPanel.tsx';
import { CodeScanner } from '../src/components/CodeScanner.tsx';
import { mountScreen, refuses, server, settle } from './interact.ts';
import { __setLocaleForTests } from '../src/i18n/locale.ts';

/*
  THE SHOP'S CAMERA.

  Before this, the person at the counter read the code under a traveller's QR
  and typed it, or scanned with some other app and pasted what came out. On a
  stage, with a queue, that is the slowest step in the whole chain.

  What these guard is not that a camera exists. It is the two things a camera
  makes easy to get wrong:

  1. A SCAN MUST NOT SPEND THE VOUCHER. A camera fires on whatever is in front
     of it, many times a second, including the wrong QR and somebody else's.
     The voucher is gone the moment it is marked used, so the scan may only
     CHECK - the person still reads the reward name and presses the button.

  2. THE SHOP IS STILL THE SHOP. Scanning is a different route to the same
     counter, not a way around it: a voucher of another shop's, and one already
     handed over, must come back exactly as they do when the code is typed.

  Read in Thai where the words matter, because that is who stands at the
  counter.
*/

const noop = () => {};
let restore = noop;

const SHOP = 'shop-1';
const CODE = 'CG-ABCD1234';

beforeEach(() => { __setLocaleForTests('th'); });
afterEach(() => { __setLocaleForTests('en'); restore(); restore = noop; });

const voucher = (over: Record<string, unknown> = {}) => ({
  code: CODE,
  rewardName: 'กาแฟเย็นหนึ่งแก้ว',
  valueTHB: 60,
  costPoints: 200,
  status: 'active',
  issuedAt: '2026-12-20T03:00:00.000Z',
  expiresAt: '2027-01-20T03:00:00.000Z',
  redeemedAt: null,
  ...over,
});

const ROUTES = (over: Record<string, unknown> = {}) => ({
  [`/shops/${SHOP}/rewards`]: [],
  ...over,
});

async function counter(over: Record<string, unknown> = {}) {
  const stub = server(ROUTES(over));
  restore = stub.restore;
  const ui = await mountScreen(h(ShopRewardsPanel, { shopId: SHOP }));
  return { ui, calls: stub.calls };
}

/** Open the camera and fire one QR at it, the way a counter does. */
async function scan(ui: Awaited<ReturnType<typeof counter>>['ui'], text: string) {
  await ui.press(/^สแกนคูปอง$/);
  const camera = ui.root.findAll((n) => (n.type as unknown) === 'CameraView')[0];
  assert.ok(camera, 'the camera opened');
  camera.props.onBarcodeScanned({ data: text });
  await settle();
}

/* ------------------------------------------------------------ the camera */

describe('scanning a voucher at the counter', () => {
  test('the counter offers the camera, and says the code can be typed instead', async () => {
    const { ui } = await counter();

    assert.ok(ui.find(/^สแกนคูปอง$/), 'there is a way to open the camera');
    assert.match(ui.text(), /หรือพิมพ์รหัสที่อยู่ใต้ QR/, 'and typing is offered in the same breath');
    ui.unmount();
  });

  test('a scan reads the voucher and shows what it is for', async () => {
    const { ui } = await counter({ [`/shops/${SHOP}/vouchers/${CODE}`]: voucher() });
    await scan(ui, CODE);

    const text = ui.text();
    assert.match(text, /กาแฟเย็นหนึ่งแก้ว/, 'the reward is named');
    assert.match(text, /ใช้ได้ · ยังไม่ถูกใช้/, 'and said to be good');
    ui.unmount();
  });

  /*
    The one that matters. A camera is not a decision: it fires at whatever is
    in front of it. If a scan handed the voucher over, a counter sweeping past
    a traveller's phone would spend it before anybody read the name.
  */
  test('A SCAN ONLY CHECKS. IT NEVER MARKS THE VOUCHER USED', async () => {
    const { ui, calls } = await counter({ [`/shops/${SHOP}/vouchers/${CODE}`]: voucher() });
    await scan(ui, CODE);

    assert.equal(
      calls.filter((c) => c.path.endsWith('/redeem')).length, 0,
      'nothing was handed over by pointing a camera',
    );
    assert.ok(ui.find(/ส่งมอบและยืนยันการใช้/), 'the person still has to press it');
    ui.unmount();
  });

  test('and pressing the button afterwards is what hands it over', async () => {
    const { ui, calls } = await counter({
      [`/shops/${SHOP}/vouchers/${CODE}`]: voucher(),
      [`/shops/${SHOP}/vouchers/${CODE}/redeem`]: { ...voucher({ status: 'redeemed' }), alreadyRedeemed: false },
    });
    await scan(ui, CODE);
    await ui.press(/ส่งมอบและยืนยันการใช้/);
    await settle();

    assert.equal(calls.filter((c) => c.path.endsWith('/redeem')).length, 1);
    assert.match(ui.text(), /เรียบร้อย ส่งมอบ/);
    ui.unmount();
  });

  /*
    A camera keeps firing on the same QR. One scan, one check - otherwise a
    counter holding a phone still sends a request a second to its own server.
  */
  test('A CAMERA FIRING TWICE ON ONE QR CHECKS ONCE', async () => {
    const { ui, calls } = await counter({ [`/shops/${SHOP}/vouchers/${CODE}`]: voucher() });

    await ui.press(/^สแกนคูปอง$/);
    const camera = ui.root.findAll((n) => (n.type as unknown) === 'CameraView')[0]!;
    camera.props.onBarcodeScanned({ data: CODE });
    camera.props.onBarcodeScanned({ data: CODE });
    camera.props.onBarcodeScanned({ data: CODE });
    await settle();

    assert.equal(
      calls.filter((c) => c.path.includes('/vouchers/')).length, 1,
      'three firings, one check',
    );
    ui.unmount();
  });

  test('the camera closes once it has read one, so the answer is not behind it', async () => {
    const { ui } = await counter({ [`/shops/${SHOP}/vouchers/${CODE}`]: voucher() });
    await scan(ui, CODE);

    assert.equal(
      ui.root.findAll((n) => (n.type as unknown) === 'CameraView').length, 0,
      'the viewfinder is gone',
    );
    ui.unmount();
  });

  /* A QR read off a phone screen can carry a stray newline. */
  test('a code read with whitespace round it is still the code', async () => {
    const { ui, calls } = await counter({ [`/shops/${SHOP}/vouchers/${CODE}`]: voucher() });
    await scan(ui, `  ${CODE}\n`);

    assert.ok(
      calls.some((c) => c.path.includes(`/vouchers/${CODE}`)),
      'it was asked for without the whitespace',
    );
    ui.unmount();
  });
});

/* ------------------------------------------------- the rules still apply */

/*
  These are the server's rules, and the point of testing them here is that the
  camera is a SECOND DOOR to the same counter. A door that answered
  differently would be the bug.
*/
describe('scanning is not a way round the counter', () => {
  test('ANOTHER SHOP\'S VOUCHER DOES NOT PASS', async () => {
    const { ui } = await counter({
      [`/shops/${SHOP}/vouchers/${CODE}`]: refuses('NOT_FOUND', 'ไม่พบคูปองนี้ในร้านของคุณ'),
    });
    await scan(ui, CODE);

    assert.match(ui.text(), /ไม่พบคูปองนี้ในร้านของคุณ/, 'the shop is told whose it is not');
    assert.equal(ui.find(/ส่งมอบและยืนยันการใช้/), undefined, 'and is never offered the button');
    ui.unmount();
  });

  test('ONE ALREADY HANDED OVER READS "ALREADY USED", WITH NO BUTTON', async () => {
    const { ui } = await counter({
      [`/shops/${SHOP}/vouchers/${CODE}`]: voucher({ status: 'redeemed', redeemedAt: '2026-12-22T04:00:00.000Z' }),
    });
    await scan(ui, CODE);

    assert.match(ui.text(), /ใช้ไปแล้ว/);
    assert.equal(ui.find(/ส่งมอบและยืนยันการใช้/), undefined, 'it cannot be spent twice');
    ui.unmount();
  });

  test('an expired one says so rather than being handed over', async () => {
    const { ui } = await counter({
      [`/shops/${SHOP}/vouchers/${CODE}`]: voucher({ status: 'expired' }),
    });
    await scan(ui, CODE);

    assert.match(ui.text(), /หมดอายุแล้ว/);
    assert.equal(ui.find(/ส่งมอบและยืนยันการใช้/), undefined);
    ui.unmount();
  });
});

/* ----------------------------------------------- when there is no camera */

/*
  A shop that never granted the camera, a browser that refuses it, a cracked
  lens. The counter has to keep working: this is the path the screen is
  allowed to fail to, so it is tested as a path and not as a fallback.
*/
describe('a counter with no camera', () => {
  test('THE CODE CAN STILL BE TYPED AND CHECKED, WITH THE CAMERA NEVER OPENED', async () => {
    const { ui, calls } = await counter({ [`/shops/${SHOP}/vouchers/${CODE}`]: voucher() });

    await ui.type(CODE, /รหัสคูปอง/);
    await ui.press(/^ตรวจสอบ$/);
    await settle();

    assert.equal(
      ui.root.findAll((n) => (n.type as unknown) === 'CameraView').length, 0,
      'no camera was ever opened',
    );
    assert.ok(calls.some((c) => c.path.includes(`/vouchers/${CODE}`)), 'and it was checked all the same');
    assert.match(ui.text(), /กาแฟเย็นหนึ่งแก้ว/);
    ui.unmount();
  });
});

/* -------------------------------------------------------- the words used */

describe('the scanner says what it is pointed at', () => {
  test('the shop is told about a voucher, and is promised no code length', async () => {
    const ui = await mountScreen(h(CodeScanner, { kind: 'voucher', onCode: noop, onClose: noop }));

    assert.match(ui.text(), /สแกนคูปอง/);
    assert.doesNotMatch(ui.text(), /ตั๋ว/, 'nothing here mentions a boat ticket');
    ui.unmount();
  });

  /*
    The boat desk was here first and must read exactly as it did. Its code IS
    six letters, so that sentence stays - it is the voucher that must not
    inherit it.
  */
  test('THE BOAT DESK READS EXACTLY AS IT DID', async () => {
    const ui = await mountScreen(h(CodeScanner, { kind: 'ticket', onCode: noop, onClose: noop }));

    assert.match(ui.text(), /สแกนตั๋ว/);
    assert.doesNotMatch(ui.text(), /คูปอง/, 'and says nothing about vouchers');
    ui.unmount();
  });

  test('a scanner asked for nothing in particular is the ticket one, as it always was', async () => {
    const ui = await mountScreen(h(CodeScanner, { onCode: noop, onClose: noop }));
    assert.match(ui.text(), /สแกนตั๋ว/);
    ui.unmount();
  });
});
