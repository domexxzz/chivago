import { strict as assert } from 'node:assert';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { createElement as h } from 'react';

import { LoginScreen } from '../src/screens/LoginScreen.tsx';
import { clearLoggedIn, hasLoggedIn } from '../src/state/auth.ts';
import { mountScreen, server, settle } from './interact.ts';
import { __setLocaleForTests } from '../src/i18n/locale.ts';

// These screens follow the app language; the assertions below are the Thai copy.
beforeEach(() => { __setLocaleForTests('th'); });
afterEach(() => { __setLocaleForTests('en'); });

describe('Chivargo LoginScreen', () => {
  it('renders branding, headings, inputs, and OAuth buttons', async () => {
    const ui = await mountScreen(h(LoginScreen, {}));
    const text = ui.text();

    assert.match(text, /เดินทางไปด้วยกันให้ไกลกว่าเดิม/);
    assert.match(text, /ยินดีต้อนรับกลับ/);
    assert.match(text, /เข้าสู่ระบบเพื่อไปยัง Chivargo/);
    assert.match(text, /จดจำฉันไว้/);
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
    await ui.press(/เข้าชมแบบผู้เยี่ยมชม/);
    assert.equal(guests, 1);
    ui.unmount();
  });

  it('validates empty inputs and displays Thai error messages', async () => {
    const ui = await mountScreen(h(LoginScreen, {}));

    // Press login with empty inputs
    await ui.press(/เข้าสู่ระบบ/);
    assert.match(ui.text(), /กรุณากรอกอีเมลหรือเบอร์โทรศัพท์/);

    // Type invalid email/phone format
    await ui.type('invalid-id', /อีเมลหรือเบอร์โทรศัพท์/);
    await ui.press(/เข้าสู่ระบบ/);
    assert.match(ui.text(), /รูปแบบอีเมลหรือเบอร์โทรศัพท์ไม่ถูกต้อง/);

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
    assert.match(text, /กุญแจอุปกรณ์/);
    assert.match(text, /รหัสเชื่อมต่อ 8 หลัก/);

    // Dismiss modal
    await ui.pressText(/เข้าใจแล้ว/);
    ui.unmount();
  });

  it('keeps the placeholder notice for Google and launches the real LINE flow', async () => {
    const ui = await mountScreen(h(LoginScreen, {}));

    // Press Google button
    await ui.press(/เข้าสู่ระบบด้วย Google/);
    assert.match(ui.text(), /เข้าสู่ระบบด้วย Google/);
    assert.match(ui.text(), /กำลังเตรียมพร้อมสำหรับการอัปเดตเวอร์ชันถัดไป/);
    await ui.pressText(/ตกลง/);

    // LINE now leaves the app for the real OAuth authorization page rather
    // than promising a future update in a modal.
    await ui.press(/เข้าสู่ระบบด้วย LINE/);
    assert.doesNotMatch(ui.text(), /กำลังเตรียมพร้อมสำหรับการอัปเดตเวอร์ชันถัดไป/);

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

      await ui.type('0812345678', /อีเมลหรือเบอร์โทรศัพท์/);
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

  it('supports logging in via 8-character device link code', async () => {
    await clearLoggedIn();
    assert.equal(await hasLoggedIn(), false);

    const s = server({
      'POST /account/claim': { userId: 'u_linked', deviceKey: 'test_linked_key' },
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

      await ui.type('RHW6 FXT7', /อีเมลหรือเบอร์โทรศัพท์/);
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

  it('does not ask for an account role on login', async () => {
    const ui = await mountScreen(
      h(LoginScreen, {
        onRegister: () => {},
      }),
    );

    assert.doesNotMatch(ui.text(), /เข้าสู่ระบบในฐานะ|นักท่องเที่ยว|ผู้ประกอบการ/);
    assert.match(ui.text(), /เข้าสู่ระบบเพื่อไปยัง Chivargo/);
    await ui.press(/สมัครสมาชิก/);

    ui.unmount();
  });
});
