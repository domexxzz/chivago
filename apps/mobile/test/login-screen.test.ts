import { strict as assert } from 'node:assert';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { createElement as h } from 'react';
import type { ReactTestInstance } from 'react-test-renderer';

import { LoginScreen } from '../src/screens/LoginScreen.tsx';
import { clearLoggedIn, hasLoggedIn } from '../src/state/auth.ts';
import { mountScreen, server, settle } from './interact.ts';
import { __setLocaleForTests } from '../src/i18n/locale.ts';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// These screens follow the app language; the assertions below are the Thai copy.
beforeEach(() => { __setLocaleForTests('th'); });
afterEach(() => { __setLocaleForTests('en'); });

describe('ChivarGo LoginScreen', () => {
  it('renders the complete Chinese authentication path', async () => {
    __setLocaleForTests('zh');
    const ui = await mountScreen(h(LoginScreen, {}));
    const out = ui.text();
    assert.match(out, /欢迎回来/);
    assert.match(out, /旅行者与商家登录/);
    assert.match(out, /使用 Google 登录/);
    assert.match(out, /使用 LINE 登录/);
    assert.match(out, /创建账户/);
    assert.doesNotMatch(out, /ยินดีต้อนรับกลับ/);
    ui.unmount();
  });

  it('renders branding, headings, inputs, and OAuth buttons', async () => {
    const ui = await mountScreen(h(LoginScreen, {}));
    const text = ui.text();

    assert.match(text, /เดินทางไปด้วยกันให้ไกลกว่าเดิม/);
    assert.match(text, /ยินดีต้อนรับกลับ/);
    assert.match(text, /เข้าสู่ระบบสำหรับนักท่องเที่ยวและผู้ประกอบการ/);
    assert.match(text, /ลืมรหัสผ่าน\?/);
    assert.match(text, /เข้าสู่ระบบ/);
    assert.match(text, /หรือ/);
    assert.match(text, /เข้าสู่ระบบด้วย Google/);
    assert.match(text, /เข้าสู่ระบบด้วย LINE/);
    assert.match(text, /ยังไม่มีบัญชี\?/);
    assert.match(text, /สมัครสมาชิก/);

    ui.unmount();
  });

  it('offers guest mode only when the app wires it, and calls it on press', async () => {
    const without = await mountScreen(h(LoginScreen, {}));
    assert.doesNotMatch(without.text(), /เข้าชมแบบผู้เยี่ยมชม/);
    without.unmount();

    let guests = 0;
    const ui = await mountScreen(h(LoginScreen, { onGuest: () => { guests += 1; } }));
    assert.match(ui.text(), /เข้าชมแบบผู้เยี่ยมชม/);
    await ui.pressText(/เข้าชมแบบผู้เยี่ยมชม/);
    assert.equal(guests, 1);
    ui.unmount();
  });

  it('validates empty inputs and displays Thai error messages', async () => {
    const ui = await mountScreen(h(LoginScreen, {}));

    // Press login with empty inputs
    await ui.press(/เข้าสู่ระบบ/);
    assert.match(ui.text(), /กรุณากรอกชื่อผู้ใช้ อีเมล หรือเบอร์โทรศัพท์/);

    // Type invalid email/phone format
    await ui.type('invalid-id', /อีเมลหรือเบอร์โทรศัพท์/);
    await ui.press(/เข้าสู่ระบบ/);
    assert.match(ui.text(), /กรุณากรอกรหัสผ่าน/);

    // Type valid email with empty password
    await ui.type('user@example.com', /อีเมลหรือเบอร์โทรศัพท์/);
    await ui.press(/เข้าสู่ระบบ/);
    assert.match(ui.text(), /กรุณากรอกรหัสผ่าน/);

    // Type short password (< 6 chars)
    await ui.type('123', /รหัสผ่าน/);
    await ui.press(/เข้าสู่ระบบ/);
    assert.match(ui.text(), /รหัสผ่านต้องมีความยาวอย่างน้อย 6 ตัวอักษร/);

    ui.unmount();
  });

  it('opens account recovery modal when forgot password is pressed', async () => {
    const ui = await mountScreen(h(LoginScreen, {}));

    await ui.press(/ลืมรหัสผ่าน\?/);
    const text = ui.text();
    assert.match(text, /การกู้คืนบัญชี/);
    assert.match(text, /ยังไม่มีระบบรีเซ็ตรหัสผ่านอัตโนมัติ/);
    assert.match(text, /กรุณาติดต่อทีม ChivarGo/);

    // Dismiss modal
    await ui.pressText(/เข้าใจแล้ว/);
    ui.unmount();
  });

  it('opens OAuth notice modal when Google or LINE is pressed', async () => {
    const ui = await mountScreen(h(LoginScreen, {}));

    // Press Google button
    await ui.press(/เข้าสู่ระบบด้วย Google/);
    assert.match(ui.text(), /เข้าสู่ระบบด้วย Google/);
    // Off the web build Google sign-in cannot run, and the notice says where it does.
    assert.match(ui.text(), /การเข้าสู่ระบบด้วย Google ใช้งานได้บนเว็บที่ chivargo\.com/);
    await ui.pressText(/ตกลง/);

    // Press LINE button
    await ui.press(/เข้าสู่ระบบด้วย LINE/);
    assert.match(ui.text(), /เข้าสู่ระบบด้วย LINE/);
    await ui.pressText(/ตกลง/);

    ui.unmount();
  });

  it('calls onRegister when registration link is pressed', async () => {
    let registered = false;
    const ui = await mountScreen(
      h(LoginScreen, {
        onRegister: () => {
          registered = true;
        },
      }),
    );

    await ui.press(/สมัครสมาชิก/);
    assert.equal(registered, true);

    ui.unmount();
  });

  it('calls onLoginSuccess on valid submission and marks logged in', async () => {
    await clearLoggedIn();
    assert.equal(await hasLoggedIn(), false);

    const s = server({
      'POST /auth/login': {
        userId: 'u_test',
        deviceKey: 'test_dev_key_123',
        name: 'Test User',
        email: 'test@example.com',
        phone: '0812345678',
      },
    });
    try {
      let success = false;
      const ui = await mountScreen(
        h(LoginScreen, {
          onLoginSuccess: () => {
            success = true;
          },
        }),
      );

      await ui.type('milk4taa', /อีเมลหรือเบอร์โทรศัพท์/);
      await ui.type('password123', /รหัสผ่าน/);
      await ui.press(/เข้าสู่ระบบ/);
      await settle();

      assert.equal(success, true);
      assert.equal(await hasLoggedIn(), true);
      ui.unmount();
    } finally {
      s.restore();
    }
  });

  it('signs a business operator in directly with email and password', async () => {
    const s = server({
      'POST /auth/login': {
        userId: 'u_operator', deviceKey: 'operator_device_key', name: 'โนโวเทล เกาะสีชัง',
        email: 'operator@example.com', phone: '0812345678', accountType: 'operator',
        businessName: 'โนโวเทล เกาะสีชัง', businessType: 'accommodation',
      },
    });
    try {
      let signedInAs: string | undefined;
      let signedInBusinessType: string | null | undefined;
      let signedInBusinessName: string | null | undefined;
      const ui = await mountScreen(h(LoginScreen, { onLoginSuccess: (accountType, businessType, businessName) => {
        signedInAs = accountType;
        signedInBusinessType = businessType;
        signedInBusinessName = businessName;
      } }));
      await ui.type('operator@example.com', /อีเมลหรือเบอร์โทรศัพท์/);
      await ui.type('password123', /รหัสผ่าน/);
      await ui.press(/เข้าสู่ระบบ/);
      await settle();
      assert.equal(signedInAs, 'operator');
      assert.equal(signedInBusinessType, 'accommodation');
      assert.equal(signedInBusinessName, 'โนโวเทล เกาะสีชัง');
      assert.equal(s.calls.some((call) => call.path === '/auth/login'), true);
      ui.unmount();
    } finally { s.restore(); }
  });

  it('displays server error message when login fails', async () => {
    const s = server({
      'POST /auth/login': {
        __refuses: {
          code: 'INVALID_CREDENTIALS',
          error: 'อีเมล เบอร์โทรศัพท์ หรือรหัสผ่านไม่ถูกต้อง',
        },
      },
    });
    try {
      let success = false;
      const ui = await mountScreen(
        h(LoginScreen, {
          onLoginSuccess: () => {
            success = true;
          },
        }),
      );

      await ui.type('0812345678', /อีเมลหรือเบอร์โทรศัพท์/);
      await ui.type('wrongpassword', /รหัสผ่าน/);
      await ui.press(/เข้าสู่ระบบ/);
      await settle();

      assert.equal(success, false);
      assert.match(ui.text(), /อีเมล เบอร์โทรศัพท์ หรือรหัสผ่านไม่ถูกต้อง/);
      ui.unmount();
    } finally {
      s.restore();
    }
  });

  it('recognises an operator id and access key without sending them to traveller login', async () => {
    const s = server({});
    try {
      const ui = await mountScreen(h(LoginScreen, {}));
      await ui.type('op-novotel-koh-sichang', /อีเมลหรือเบอร์โทรศัพท์/);
      await ui.type('chv_AAAAA-BBBBB-CCCCC-DDDDD', /รหัสผ่าน/);
      await ui.press(/เข้าสู่ระบบ/);
      await settle();

      assert.equal(s.calls.some((call) => call.path === '/auth/login'), false);
      assert.match(ui.text(), /Partner Console บนเว็บ/);
      ui.unmount();
    } finally {
      s.restore();
    }
  });

  it('accepts the local 1 / 1 operator walkthrough without weakening normal password validation', async () => {
    const s = server({});
    try {
      const ui = await mountScreen(h(LoginScreen, {}));
      await ui.type('1', /อีเมลหรือเบอร์โทรศัพท์/);
      await ui.type('1', /รหัสผ่าน/);
      await ui.press(/เข้าสู่ระบบ/);
      await settle();

      assert.doesNotMatch(ui.text(), /รหัสผ่านต้องมีความยาวอย่างน้อย 6 ตัวอักษร/);
      assert.equal(s.calls.some((call) => call.path === '/auth/login'), false);
      // There is no DOM in this component harness, so the browser form cannot
      // submit here; production web continues through openOperatorConsole.
      assert.match(ui.text(), /Partner Console บนเว็บ/);
      ui.unmount();
    } finally {
      s.restore();
    }
  });

  it('does not expose the legacy device-transfer flow', async () => {
    const ui = await mountScreen(h(LoginScreen, {}));
    assert.doesNotMatch(ui.text(), /ย้ายบัญชีจากเครื่องเดิม|รหัสเชื่อมต่อ/);
    ui.unmount();
  });

  it('does not ask for an account role on login', async () => {
    const ui = await mountScreen(
      h(LoginScreen, {
        onRegister: () => {},
      }),
    );

    assert.doesNotMatch(ui.text(), /เข้าสู่ระบบในฐานะ/);
    assert.match(ui.text(), /เข้าสู่ระบบสำหรับนักท่องเที่ยวและผู้ประกอบการ/);
    await ui.press(/สมัครสมาชิก/);

    ui.unmount();
  });
});

/**
 * The screen a first-time visitor actually lands on.
 *
 * `App.tsx` starts at `login` (`useNav('login')`), so this is the first thing
 * anybody sees - including somebody who has just scanned a QR at the pier and
 * has never heard of ChivarGo. It greeted them with "Welcome back" and put the
 * one way in that costs nothing BELOW the password field, the sign-in button,
 * Google, LINE and "create an account" - six things down, past the fold.
 *
 * These assertions are about ORDER and ADDRESSEE, not about styling, because
 * those are the two things that were wrong.
 */
describe('the login screen as a first-time visitor meets it', () => {
  it('THE WAY IN THAT COSTS NOTHING COMES FIRST', async () => {
    const ui = await mountScreen(h(LoginScreen, { onGuest: () => {} }));
    const out = ui.text();

    const guest = out.indexOf('เข้าชมแบบผู้เยี่ยมชม');
    const password = out.indexOf('รหัสผ่าน');
    const google = out.indexOf('เข้าสู่ระบบด้วย Google');
    const register = out.indexOf('สมัครสมาชิก');

    assert.ok(guest >= 0, 'guest mode was not offered at all');
    // Every one of these used to come before it.
    assert.ok(guest < password, 'the password field still comes before looking around');
    assert.ok(guest < google, 'Google sign-in still comes before looking around');
    assert.ok(guest < register, 'create-an-account still comes before looking around');
    ui.unmount();
  });

  it('A FIRST-TIME VISITOR IS NOT GREETED AS A RETURNING ONE', async () => {
    /*
      "Welcome back" is not deleted - it is TRUE of the form it now heads, and
      a returning traveller should still read it. What may not happen is the
      card OPENING with it, because the first line on the first screen is
      addressed to somebody who has never been here.
    */
    const ui = await mountScreen(h(LoginScreen, { onGuest: () => {} }));
    const out = ui.text();

    assert.match(out, /ยินดีต้อนรับกลับ/);
    // indexOf returns -1 for a string that is absent, which would make the
    // ordering assertion below pass for a heading that was never rendered.
    const opener = out.indexOf('เริ่มจากดูเกาะก่อนก็ได้');
    assert.ok(opener >= 0, 'the card has no heading addressed to a newcomer');
    assert.ok(opener < out.indexOf('ยินดีต้อนรับกลับ'),
      'the card still opens by welcoming a newcomer back');
    ui.unmount();
  });

  it('IT SAYS WHAT AN ACCOUNT IS FOR, RATHER THAN ASSUMING ONE IS WANTED', async () => {
    const ui = await mountScreen(h(LoginScreen, { onGuest: () => {} }));
    assert.match(ui.text(), /เก็บแต้ม/);
    assert.match(ui.text(), /ทักหาที่พักและร้าน/);
    // It gave SOS as a reason to sign up. The app's SOS button is a simulation:
    // an account does not make it send anything.
    assert.doesNotMatch(ui.text(), /SOS/);
    ui.unmount();
  });

  it('THE LANGUAGE CAN BE CHANGED BEFORE SIGNING IN', async () => {
    /*
      The only language control used to be a flag inside the app's header,
      which is on the other side of this screen. A traveller who cannot read
      the screen cannot get past it to the control that would fix that.
    */
    const ui = await mountScreen(h(LoginScreen, {}));
    assert.match(ui.text(), /ไทย/);
    assert.match(ui.text(), /English/);
    assert.match(ui.text(), /中文/);

    await ui.press(/中文/);
    assert.match(ui.text(), /欢迎回来/);
    ui.unmount();
  });

  it('GUEST MODE IS STILL OFFERED ONLY WHEN THE APP WIRES IT', async () => {
    // Moving it to the top must not make it appear where it cannot work.
    const ui = await mountScreen(h(LoginScreen, {}));
    assert.doesNotMatch(ui.text(), /เข้าชมแบบผู้เยี่ยมชม/);
    ui.unmount();
  });
});

describe('LoginScreen and the design system', () => {
  /*
    THE WHOLE SIGN-IN SURFACE, not just the screen file.

    This read `LoginScreen.tsx` alone, back when that file was the whole
    screen. Once it was split into `src/screens/login/*`, reading only the
    screen would have made every assertion below pass for the wrong reason:
    the colours did not go away, they moved into the stylesheet next door. A
    ratchet you can satisfy by moving code is not a ratchet.

    The brand marks are counted too. They left this screen for
    `components/brand-marks.tsx` because RegisterScreen carried a
    byte-identical copy, and the five colours Google and LINE specify are
    exactly the exceptions the ceiling below exists to allow - so they must
    still be inside what it counts, not quietly outside it.
  */
  const PIECES = [
    '../src/screens/LoginScreen.tsx',
    '../src/components/brand-marks.tsx',
    ...readdirSync(fileURLToPath(new URL('../src/screens/login', import.meta.url)))
      .map((name) => `../src/screens/login/${name}`),
  ];

  const FILE = PIECES
    .map((rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8'))
    .join('\n');

  /*
    The ratchet below measures COLOURS IN CODE, so the comments come off first.
    The file's own doc comment names the colours it got rid of (that is what a
    doc comment is for), and a test that cannot tell prose from a style rule
    would forbid the file from explaining itself.
  */
  const SOURCE = FILE.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*/g, '');

  /**
   * A RATCHET, and it may only go down.
   *
   * `packages/tokens/src/index.ts` opens with "Never hard-code a hex, a font
   * name or a px value that a token already carries", and this screen - the
   * FIRST one anybody sees - carried 50 distinct hex literals against a single
   * token import. Three of them were near-identical blues (#0077B6, which IS
   * the brand token, plus #0077CC and #0077D4) and two were Tailwind slate,
   * from a design system this app does not use.
   *
   * This does not demand zero: the Google and LINE marks are owned by other
   * companies and their colours are specified by them, so they stay literal.
   * It demands that the number never climbs back.
   */
  const CEILING = 18;

  it('HARD-CODED COLOURS MAY ONLY DECREASE', () => {
    const hexes = new Set((SOURCE.match(/#[0-9A-Fa-f]{6}\b/g) ?? []).map((h) => h.toUpperCase()));
    assert.ok(
      hexes.size <= CEILING,
      `the sign-in screen has ${hexes.size} distinct hard-coded colours across `
      + `${PIECES.length} files; the ceiling is ${CEILING}. `
      + 'Use a token from @chivago/tokens, or lower the ceiling in this test if you removed some.',
    );
  });

  it('THE STYLESHEET IS WHERE THE COLOURS LIVE, NOT THE SCREEN', () => {
    /*
      The point of the split, as a measurement. A colour reappearing in the
      screen file means a style was written inline at a call site, which is
      how two copies of the same input row came to use two different greys
      for their icon.
    */
    const screen = readFileSync(
      fileURLToPath(new URL('../src/screens/LoginScreen.tsx', import.meta.url)), 'utf8',
    ).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*/g, '');
    const inScreen = new Set(
      (screen.match(/#[0-9A-Fa-f]{6}\b/g) ?? []).map((h) => h.toUpperCase()),
    );
    assert.ok(
      inScreen.size <= 2,
      `${inScreen.size} colours written into the screen itself: `
      + `${[...inScreen].sort().join(' ')}`,
    );
  });

  it('THE THREE NEAR-IDENTICAL BLUES ARE GONE', () => {
    // #0077B6 is the brand token's own value and is allowed to appear via the
    // token; the two look-alikes beside it were never anything but a slip.
    assert.doesNotMatch(SOURCE, /#0077CC/i);
    assert.doesNotMatch(SOURCE, /#0077D4/i);
  });

  it('NO TAILWIND SLATE', () => {
    for (const slate of ['#475569', '#64748B', '#F8FAFC']) {
      assert.ok(!SOURCE.toUpperCase().includes(slate), `${slate} is Tailwind, not a ChivarGo token`);
    }
  });
});

/**
 * A button's spoken name must contain the words printed on it (WCAG 2.5.3,
 * Label in Name).
 *
 * Somebody using voice control says what they can see - "tap Continue as a
 * guest" - and nothing happens when the button's spoken name is "Browse as a
 * guest". Somebody sighted with a screen reader hears one name while reading
 * another. The guest button was exactly that in English and Chinese: two
 * strings written separately, one edited and the other not. Thai matched only
 * because nobody had changed it yet.
 *
 * Checked in all three languages, because the drift was per language.
 */
describe('every button on the login screen is called what it says', () => {
  /** Every string rendered inside this node, whitespace collapsed. */
  const says = (node: ReactTestInstance): string => {
    const parts: string[] = [];
    const walk = (n: ReactTestInstance | string): void => {
      if (typeof n === 'string') { parts.push(n); return; }
      n.children.forEach(walk);
    };
    walk(node);
    return parts.join(' ').replace(/\s+/g, ' ').trim();
  };

  for (const locale of ['en', 'th', 'zh'] as const) {
    it(`IN ${locale.toUpperCase()}, NO BUTTON IS SPOKEN AS SOMETHING IT DOES NOT SAY`, async () => {
      __setLocaleForTests(locale);
      const ui = await mountScreen(h(LoginScreen, { onGuest: () => {} }));

      const misnamed = ui.root
        .findAll(
          (n) => typeof n.props.onPress === 'function'
            && typeof n.props.accessibilityLabel === 'string',
          { deep: true },
        )
        .map((n) => ({ spoken: n.props.accessibilityLabel as string, printed: says(n) }))
        .filter(({ spoken, printed }) =>
          printed !== '' && !spoken.toLowerCase().includes(printed.toLowerCase()));
      ui.unmount();

      assert.deepEqual(misnamed, [], 'a button whose spoken name leaves out its own words');
    });
  }
});

describe('arriving at sign-in from a console page', () => {
  it('SAYS WHERE THEY WERE GOING, AND GIVES THE TEAM THEIR KEY FORM', async () => {
    __setLocaleForTests('en');
    const used: string[] = [];
    const ui = await mountScreen(h(LoginScreen, { consoleArrival: { onUseKey: () => used.push('key') } }));
    try {
      const text = ui.text();
      assert.match(text, /Opening the business console/);
      assert.match(text, /business account/);
      await ui.pressText(/Team member\? Sign in with your access key/);
      assert.deepEqual(used, ['key']);
    } finally {
      ui.unmount();
    }
  });

  it('is not there for somebody who simply opened the app', async () => {
    __setLocaleForTests('en');
    const ui = await mountScreen(h(LoginScreen, {}));
    try {
      assert.doesNotMatch(ui.text(), /business console|access key/i);
    } finally {
      ui.unmount();
    }
  });

  it('speaks Thai to a Thai reader', async () => {
    const ui = await mountScreen(h(LoginScreen, { consoleArrival: { onUseKey: () => {} } }));
    try {
      assert.match(ui.text(), /กำลังเข้าคอนโซลธุรกิจ/);
      assert.match(ui.text(), /ทีมงาน\? เข้าด้วย Access Key/);
    } finally {
      ui.unmount();
    }
  });
});

describe('somebody a friend invited to a party', () => {
  it('is told what signing in is for, above the way in for visitors', async () => {
    const ui = await mountScreen(h(LoginScreen, { onGuest: () => {}, partyInvite: 'H4X9TR' }));
    try {
      const text = ui.text();
      assert.match(text, /เพื่อนชวนคุณเข้าปาร์ตี้/);
      assert.match(text, /H4X9TR/);
      assert.ok(text.indexOf('H4X9TR') < text.indexOf('เข้าชมแบบผู้เยี่ยมชม'), 'a visitor cannot join, and would press that first');
    } finally {
      ui.unmount();
    }
  });

  it('and nobody else sees it', async () => {
    const ui = await mountScreen(h(LoginScreen, {}));
    try { assert.doesNotMatch(ui.text(), /ปาร์ตี้/); } finally { ui.unmount(); }
  });
});
