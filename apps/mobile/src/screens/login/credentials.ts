/**
 * What the sign-in form checks before it troubles the server.
 *
 * Three rules, which is few enough that leaving them inline looked harmless.
 * They were not: like the registration rules before them they were a closure
 * over component state that reported by calling `setErrorMessage`, inside a
 * screen the test suite does not mount. Three unobserved rules are not better
 * than ninety, only fewer.
 *
 * They carry more weight than their size suggests, because this is the form a
 * person meets when something has ALREADY gone wrong - a mistyped password,
 * or no memory of which email they signed up with. What it says then is most
 * of what it does.
 *
 * `test/login-credentials.test.ts` holds the behaviour.
 */

import type { Localised } from '@chivago/core';

export interface Credentials {
  /** Username, email or phone - the server works out which. */
  identifier: string;
  password: string;
}

/**
 * The shortest password that may be TYPED IN, which is not the shortest that
 * may be CHOSEN.
 *
 * Registration demands 8 (`screens/register/form.ts`). This deliberately
 * demands 6 and must never be raised to match: accounts created under an
 * older rule still have to get in. A sign-in form that refuses a correct
 * password for being short by today's policy locks out exactly the people who
 * have been here longest.
 */
const MIN_TYPED_PASSWORD = 6;

/**
 * The first thing wrong with these credentials, or null when nothing is.
 *
 * Identifier before password, matching the order of the fields on screen.
 *
 * Note what is NOT checked: the shape of the identifier. The field accepts a
 * username, an email or a phone number, and which one it is is a question
 * only the server can answer. Guessing here would lock out whoever signed up
 * with the form we guessed wrong about. Nor does anything here reveal whether
 * an account exists - that would hand anybody with a list of emails the
 * answer to which ones are registered.
 */
export function firstComplaint({ identifier, password }: Credentials): Localised | null {
  if (!identifier.trim()) {
    return { en: 'Enter your username, email or phone number.', th: 'กรุณากรอกชื่อผู้ใช้ อีเมล หรือเบอร์โทรศัพท์', zh: '请输入用户名、邮箱或手机号。' };
  }

  if (!password) {
    return { en: 'Enter your password.', th: 'กรุณากรอกรหัสผ่าน', zh: '请输入您的密码。' };
  }

  if (password.length < MIN_TYPED_PASSWORD) {
    return { en: 'Password must be at least 6 characters.', th: 'รหัสผ่านต้องมีความยาวอย่างน้อย 6 ตัวอักษร', zh: '密码至少需要 6 个字符。' };
  }

  return null;
}
