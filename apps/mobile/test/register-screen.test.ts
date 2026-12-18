import { strict as assert } from 'node:assert';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { createElement as h } from 'react';

import { RegisterScreen } from '../src/screens/RegisterScreen.tsx';
import { clearLoggedIn, hasLoggedIn } from '../src/state/auth.ts';
import { mountScreen, server, settle } from './interact.ts';
import { __setLocaleForTests } from '../src/i18n/locale.ts';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// These screens follow the app language; the assertions below are the Thai copy.
beforeEach(() => { __setLocaleForTests('th'); });
afterEach(() => { __setLocaleForTests('en'); });

describe('ChivarGo RegisterScreen', () => {
  it('renders Chinese role selection and registration actions', async () => {
    __setLocaleForTests('zh');
    const ui = await mountScreen(h(RegisterScreen, {}));
    const out = ui.text();
    assert.match(out, /创建 ChivarGo 账户/);
    assert.match(out, /注册身份/);
    assert.match(out, /旅行者/);
    assert.match(out, /商家/);
    assert.match(out, /使用 Google 注册/);
    assert.match(out, /使用 LINE 注册/);
    assert.doesNotMatch(out, /ลงทะเบียนในฐานะ/);
    ui.unmount();
  });

  it('renders branding, headings, 5 form fields, and action buttons', async () => {
    const ui = await mountScreen(h(RegisterScreen, {}));
    const text = ui.text();

    assert.match(text, /เดินทางไปด้วยกันให้ไกลกว่าเดิม/);
    assert.match(text, /สมัครสมาชิก/);
    assert.match(text, /เริ่มสะสมประสบการณ์ทั่วไทย/);
    assert.match(text, /ลงทะเบียนในฐานะ/);
    assert.match(text, /นักท่องเที่ยว/);
    assert.match(text, /ผู้ประกอบการ/);
    assert.match(text, /ชื่อ-นามสกุล/);
    assert.match(text, /อีเมล/);
    assert.match(text, /เบอร์โทรศัพท์/);
    assert.match(text, /รหัสผ่าน/);
    assert.match(text, /ยืนยันรหัสผ่าน/);
    assert.match(text, /ฉันยอมรับ/);
    assert.match(text, /ข้อตกลงการให้บริการ/);
    assert.match(text, /นโยบายความเป็นส่วนตัว/);
    assert.match(text, /หรือสมัครด้วย/);
    assert.match(text, /สมัครด้วย Google/);
    assert.match(text, /สมัครด้วย LINE/);
    assert.match(text, /มีบัญชีอยู่แล้ว\?/);
    assert.match(text, /เข้าสู่ระบบ/);

    ui.unmount();
  });

  it('validates empty inputs and displays Thai error messages step-by-step', async () => {
    const ui = await mountScreen(h(RegisterScreen, {}));

    // 1. Submit empty -> Full name required
    await ui.press(/สมัครสมาชิก/);
    assert.match(ui.text(), /กรุณากรอกชื่อ-นามสกุล/);

    // 2. Short name -> At least 2 characters
    await ui.type('A', /ชื่อ-นามสกุล/);
    await ui.press(/สมัครสมาชิก/);
    assert.match(ui.text(), /ชื่อ-นามสกุลต้องมีความยาวอย่างน้อย 2 ตัวอักษร/);

    // 3. Valid name, empty email -> Email required
    await ui.type('สมชาย ใจดี', /ชื่อ-นามสกุล/);
    await ui.press(/สมัครสมาชิก/);
    assert.match(ui.text(), /กรุณากรอกอีเมล/);

    // 4. Invalid email format -> Format error
    await ui.type('invalid-email', /อีเมล/);
    await ui.press(/สมัครสมาชิก/);
    assert.match(ui.text(), /รูปแบบอีเมลไม่ถูกต้อง/);

    // 5. Valid email, empty phone -> Phone required
    await ui.type('somchai@example.com', /อีเมล/);
    await ui.press(/สมัครสมาชิก/);
    assert.match(ui.text(), /กรุณากรอกเบอร์โทรศัพท์/);

    // 6. Invalid phone format -> Format error
    await ui.type('123', /เบอร์โทรศัพท์/);
    await ui.press(/สมัครสมาชิก/);
    assert.match(ui.text(), /รูปแบบเบอร์โทรศัพท์ไม่ถูกต้อง/);

    // 7. Valid phone, empty password -> Password required
    await ui.type('0812345678', /เบอร์โทรศัพท์/);
    await ui.press(/สมัครสมาชิก/);
    assert.match(ui.text(), /กรุณากรอกรหัสผ่าน/);

    // 8. Short password (< 8 chars) -> Minimum 8 chars error
    await ui.type('pass123', /รหัสผ่าน/);
    await ui.press(/สมัครสมาชิก/);
    assert.match(ui.text(), /รหัสผ่านต้องมีความยาวอย่างน้อย 8 ตัวอักษร/);

    // 9. Valid password, empty confirm password -> Confirm password required
    await ui.type('password123', /รหัสผ่าน/);
    await ui.press(/สมัครสมาชิก/);
    assert.match(ui.text(), /กรุณากรอกยืนยันรหัสผ่าน/);

    // 10. Mismatched confirm password -> Passwords do not match error
    await ui.type('password999', /ยืนยันรหัสผ่าน/);
    await ui.press(/สมัครสมาชิก/);
    assert.match(ui.text(), /รหัสผ่านและการยืนยันรหัสผ่านไม่ตรงกัน/);

    // 11. Matching password, unchecked consent -> Consent required error
    await ui.type('password123', /ยืนยันรหัสผ่าน/);
    await ui.press(/สมัครสมาชิก/);
    assert.match(ui.text(), /กรุณายอมรับข้อตกลงการให้บริการและนโยบายความเป็นส่วนตัว/);

    ui.unmount();
  });

  it('validates business name when operator role is selected', async () => {
    const ui = await mountScreen(h(RegisterScreen, {}));

    // Switch to operator
    await ui.press(/ผู้ประกอบการ/);
    assert.match(ui.text(), /ชื่อธุรกิจ \/ สถานประกอบการ/);

    // Try submitting empty as operator -> requires business name
    await ui.press(/สมัครสมาชิก/);
    assert.match(ui.text(), /กรุณากรอกชื่อธุรกิจหรือสถานประกอบการ/);

    // Type short business name
    await ui.type('A', /ชื่อธุรกิจหรือสถานประกอบการ/);
    await ui.press(/สมัครสมาชิก/);
    assert.match(ui.text(), /ชื่อธุรกิจหรือสถานประกอบการต้องมีความยาวอย่างน้อย 2 ตัวอักษร/);

    ui.unmount();
  });

  it('submits valid operator registration with businessName', async () => {
    let capturedBody: any = null;
    const s = server({
      'POST /auth/register': (body) => {
        capturedBody = body;
        return {
          userId: 'u_operator_1',
          deviceKey: 'test_operator_dev_key',
          name: 'สมคิด เจ้าของรีสอร์ท',
          email: 'somkid@resort.com',
          phone: '0829998877',
          accountType: 'operator',
          businessName: 'สีชัง ซันเซ็ท วิลล่า',
          businessType: 'accommodation',
        };
      },
      'PUT /profile': {
        purposes: [],
        activity: null,
        watch: [],
        completedAt: null,
      },
    });

    try {
      let registered = false;
      let registeredBusinessType: string | null | undefined;
      let registeredBusinessName: string | null | undefined;
      const ui = await mountScreen(
        h(RegisterScreen, {
          onRegisterSuccess: (_accountType, businessType, businessName) => {
            registered = true;
            registeredBusinessType = businessType;
            registeredBusinessName = businessName;
          },
        }),
      );

      /*
        FIVE THINGS, AND THE TYPE IS NOT ONE OF THEM.

        No email, no second password and no consent tick are typed here,
        because an operator is no longer shown any of the three - and the
        business type is never pressed, because 'วิลล่า' in the name sets it.
      */
      await ui.press(/ผู้ประกอบการ/);
      await ui.type('สีชัง ซันเซ็ท วิลล่า', /ชื่อธุรกิจหรือสถานประกอบการ/);
      await ui.type('สมคิด เจ้าของรีสอร์ท', /ชื่อสำหรับติดต่อ/);
      await ui.type('0829998877', /เบอร์โทรศัพท์/);
      await ui.type('securePass123', /รหัสผ่าน/);
      /* The button reads "สมัครสมาชิกผู้ประกอบการ"; its label is the shorter one. */
      await ui.press(/สมัครสมาชิก/);
      await settle();

      assert.equal(registered, true);
      assert.equal(registeredBusinessType, 'accommodation');
      assert.equal(registeredBusinessName, 'สีชัง ซันเซ็ท วิลล่า');
      assert.equal(capturedBody?.accountType, 'operator');
      assert.equal(capturedBody?.businessName, 'สีชัง ซันเซ็ท วิลล่า');
      assert.equal(capturedBody?.businessType, 'accommodation',
        'the type was read off the name, never pressed');
      assert.equal(capturedBody?.email, '', 'an operator sends no address');
      ui.unmount();
    } finally {
      s.restore();
    }
  });

  it('opens Terms of Service modal and Privacy Policy modal', async () => {
    const ui = await mountScreen(h(RegisterScreen, {}));

    // Terms modal
    await ui.pressText(/ข้อตกลงการให้บริการ/);
    assert.match(ui.text(), /การใช้งานบัญชีและระบบนำทาง/);
    await ui.pressText(/เข้าใจและยอมรับ/);

    // Privacy modal
    await ui.pressText(/นโยบายความเป็นส่วนตัว/);
    assert.match(ui.text(), /PDPA/);
    assert.match(ui.text(), /SecureStore/);
    await ui.pressText(/รับทราบ/);

    ui.unmount();
  });

  it('opens OAuth modals when Google or LINE is pressed', async () => {
    const ui = await mountScreen(h(RegisterScreen, {}));

    await ui.press(/สมัครด้วย Google/);
    assert.match(ui.text(), /สมัครด้วย Google/);
    // Off the web build Google sign-up cannot run, and the notice says where it does.
    assert.match(ui.text(), /การเข้าสู่ระบบด้วย Google ใช้งานได้บนเว็บที่ chivargo\.com/);
    await ui.pressText(/ตกลง/);

    await ui.press(/สมัครด้วย LINE/);
    assert.match(ui.text(), /สมัครด้วย LINE/);
    await ui.pressText(/ตกลง/);

    ui.unmount();
  });

  it('calls onLogin when login link is pressed with corresponding role', async () => {
    let loginRole: string | undefined;
    const ui = await mountScreen(
      h(RegisterScreen, {
        onLogin: (role) => {
          loginRole = role;
        },
      }),
    );

    await ui.press(/เข้าสู่ระบบ/);
    assert.equal(loginRole, 'traveller');

    await ui.press(/ผู้ประกอบการ/);
    await ui.press(/เข้าสู่ระบบผู้ประกอบการ/);
    assert.equal(loginRole, 'operator');

    ui.unmount();
  });

  it('submits valid registration, records consent, and marks logged in', async () => {
    await clearLoggedIn();
    assert.equal(await hasLoggedIn(), false);

    const s = server({
      'POST /auth/register': {
        userId: 'u_new_reg',
        deviceKey: 'test_reg_dev_key',
        name: 'สมศรี รักดี',
        email: 'somsri@example.com',
        phone: '0899998888',
      },
      'PUT /profile': {
        purposes: [],
        activity: null,
        watch: [],
        completedAt: null,
      },
    });

    try {
      let registered = false;
      const ui = await mountScreen(
        h(RegisterScreen, {
          onRegisterSuccess: () => {
            registered = true;
          },
        }),
      );

      await ui.type('สมศรี รักดี', /ชื่อ-นามสกุล/);
      await ui.type('somsri@example.com', /อีเมล/);
      await ui.type('0899998888', /เบอร์โทรศัพท์/);
      await ui.type('securePass123', /รหัสผ่าน/);
      await ui.type('securePass123', /ยืนยันรหัสผ่าน/);
      await ui.press(/ฉันยอมรับ/);
      await ui.press(/สมัครสมาชิก/);
      await settle();

      assert.equal(registered, true);
      assert.equal(await hasLoggedIn(), true);
      ui.unmount();
    } finally {
      s.restore();
    }
  });

  it('displays server error message when registration fails', async () => {
    const s = server({
      'POST /auth/register': {
        __refuses: {
          code: 'EMAIL_EXISTS',
          error: 'อีเมลนี้ถูกใช้งานแล้วในระบบ',
        },
      },
    });

    try {
      let registered = false;
      const ui = await mountScreen(
        h(RegisterScreen, {
          onRegisterSuccess: () => {
            registered = true;
          },
        }),
      );

      await ui.type('สมศรี รักดี', /ชื่อ-นามสกุล/);
      await ui.type('somsri@example.com', /อีเมล/);
      await ui.type('0899998888', /เบอร์โทรศัพท์/);
      await ui.type('securePass123', /รหัสผ่าน/);
      await ui.type('securePass123', /ยืนยันรหัสผ่าน/);
      await ui.press(/ฉันยอมรับ/);
      await ui.press(/สมัครสมาชิก/);
      await settle();

      assert.equal(registered, false);
      assert.match(ui.text(), /อีเมลนี้ถูกใช้งานแล้วในระบบ/);
      ui.unmount();
    } finally {
      s.restore();
    }
  });
});

/**
 * RegisterScreen against the design system.
 *
 * This screen did something worse than drift: it OPENED BY DECLARING A RIVAL
 * PALETTE. Its doc comment read
 *
 *   "Brand palette: Deep teal (#006A83), Primary teal (#009DB7),
 *    Cyan accent (#26B6D8), Action blue (#168BE0)"
 *
 * and not one of those four is a value in `packages/tokens/src/index.ts`,
 * whose own header says "Never hard-code a hex, a font name or a px value
 * that a token already carries". A file that drifts can be pulled back; a
 * file that documents its drift teaches the next person to drift too, and
 * this one is the screen somebody reads first when they want to know what a
 * ChivarGo form looks like.
 *
 * The behaviour of this screen is covered above. These assertions are only
 * about where its colours come from.
 */
describe('RegisterScreen and the design system', () => {
  /*
    THE WHOLE REGISTRATION SURFACE, not just the screen file.

    This used to read `RegisterScreen.tsx` alone, which was the whole screen.
    Once it was split into `src/screens/register/*`, reading only the screen
    would have made every assertion below pass for the wrong reason: the
    colours did not go away, they moved into the stylesheet next door. A
    ratchet you can satisfy by moving code is not a ratchet.

    So the count is over the screen AND everything it was broken into. The
    number is a property of the registration screen, however many files it
    happens to be spread across today.

    The brand marks are counted too. They left `register/` for
    `components/brand-marks.tsx` when the sign-in screen started sharing
    them, and for a while that took them out of this count without anyone
    noticing - the test below exists so a move cannot do that again. The
    colours Google and LINE specify are exactly the exceptions the ceiling
    allows, so they must sit inside what it counts, not quietly outside it.
  */
  const PIECES = [
    '../src/screens/RegisterScreen.tsx',
    '../src/components/brand-marks.tsx',
    ...readdirSync(fileURLToPath(new URL('../src/screens/register', import.meta.url)))
      .map((name) => `../src/screens/register/${name}`),
  ];

  const FILE = PIECES
    .map((rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8'))
    .join('\n');

  /*
    Comments come off before counting: the ratchet measures colours in CODE.
    The files are allowed to say in prose which palette they used to carry.
  */
  const SOURCE = FILE.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*/g, '');

  /**
   * A RATCHET, and it may only go down. 40 distinct hex literals against a
   * single token import line is where this started.
   *
   * It does not demand zero. Google's four marks and LINE's green are owned
   * by other companies and specified by them; white, the drop shadow and the
   * decorative illustration have no token to carry them. It demands that the
   * number never climbs back.
   */
  const CEILING = 8;

  it('HARD-CODED COLOURS MAY ONLY DECREASE', () => {
    const hexes = new Set((SOURCE.match(/#[0-9A-Fa-f]{6}\b/g) ?? []).map((x) => x.toUpperCase()));
    assert.ok(
      hexes.size <= CEILING,
      `the registration screen has ${hexes.size} distinct hard-coded colours `
      + `across ${PIECES.length} files; the ceiling is ${CEILING}. `
      + `Found: ${[...hexes].sort().join(' ')}`,
    );
  });

  it('THE COUNT REACHES EVERY FILE THE SCREEN TAKES A COLOUR FROM', () => {
    /*
      The ceiling above is only as good as the list of files it reads.

      When the Google and LINE marks moved out of `register/` into
      `components/brand-marks.tsx`, to be shared with the sign-in screen, they
      left that list. The count fell from 8 to 3 with nothing changed on
      screen, and a ceiling of 8 quietly gave five colours of room back. Nobody
      had to do anything wrong for that to happen; a file only had to move.

      So the list is checked against what its files actually import. Any
      module they draw from that carries a hard-coded colour has to be inside
      the count. The theme is exempt - that is where colours are meant to
      come from.
    */
    const counted = new Set(PIECES.map((rel) => new URL(rel, import.meta.url).href));
    const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*/g, '');
    const missed = new Set<string>();

    for (const rel of PIECES) {
      const here = new URL(rel, import.meta.url);
      for (const found of readFileSync(fileURLToPath(here), 'utf8').matchAll(/from '(\.[^']+\.tsx?)'/g)) {
        const dep = new URL(found[1] ?? '', here);
        if (counted.has(dep.href) || dep.pathname.includes('/src/theme/')) continue;
        if (/#[0-9A-Fa-f]{6}\b/.test(strip(readFileSync(fileURLToPath(dep), 'utf8')))) {
          missed.add(dep.pathname.slice(dep.pathname.indexOf('/src/') + 1));
        }
      }
    }

    assert.deepEqual(
      [...missed],
      [],
      'these carry hard-coded colours the registration screen draws with, and the ceiling does not count them',
    );
  });

  it('THE FILE NO LONGER DECLARES A BRAND PALETTE OF ITS OWN', () => {
    // The whole file, comments included - this one is ABOUT the comment.
    assert.doesNotMatch(
      FILE,
      /Brand palette:/,
      'the doc comment still announces a palette; the palette lives in @chivago/tokens',
    );
  });

  it('THE FOUR DECLARED COLOURS ARE GONE FROM THE CODE', () => {
    for (const hex of ['#006A83', '#009DB7', '#26B6D8', '#168BE0']) {
      assert.ok(
        !SOURCE.toUpperCase().includes(hex),
        `${hex} was one of the four this file invented for itself`,
      );
    }
  });

  it('the placeholder and label greys come from the neutral ramp', () => {
    // #8AA3B5 was every placeholder in the form, #66869D every inactive icon.
    for (const grey of ['#8AA3B5', '#66869D', '#183B56']) {
      assert.ok(!SOURCE.toUpperCase().includes(grey), `${grey} is not a ChivarGo token`);
    }
  });

  it('THE STYLESHEET IS WHERE THE COLOURS LIVE, NOT THE SCREEN', () => {
    /*
      The point of the split, stated as a measurement. A colour reappearing in
      the screen file means a style was written inline at a call site - which
      is how the one inline style object this screen used to carry came to
      have a border grey that matched nothing else on the form.
    */
    const screen = readFileSync(
      fileURLToPath(new URL('../src/screens/RegisterScreen.tsx', import.meta.url)), 'utf8',
    ).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*/g, '');
    const inScreen = new Set(
      (screen.match(/#[0-9A-Fa-f]{6}\b/g) ?? []).map((x) => x.toUpperCase()),
    );
    assert.ok(
      inScreen.size <= 1,
      `${inScreen.size} colours written into the screen itself: `
      + `${[...inScreen].sort().join(' ')}`,
    );
  });

  it('the one token import line has grown into real use', () => {
    const uses = (SOURCE.match(/\bcolor\.\w+/g) ?? []).length;
    assert.ok(uses >= 60, `only ${uses} token references; this screen has ~40 colours to carry`);
  });
});
