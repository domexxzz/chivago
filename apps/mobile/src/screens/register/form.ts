/**
 * What a registration form must contain before it may be sent.
 *
 * These rules were a closure inside `RegisterScreen.tsx`. It read eight
 * pieces of component state, and reported by calling `setErrorMessage` -
 * which meant the only way to ask it a question was to mount a 1,777-line
 * screen the test suite does not mount. Ninety lines of the decisions that
 * determine whether somebody can sign up at all were therefore unobserved.
 *
 * Out here they are two pure functions over a plain object. Neither knows
 * what a screen is, and neither calls `t()`: they return the `Localised`
 * message and let the caller choose the language, so a test can read all
 * three at once.
 *
 * `test/register-form.test.ts` holds the behaviour, including the ORDER,
 * which is not an implementation detail - the form shows one message at a
 * time, so the order decides which of several wrong things a person hears
 * about first.
 */

import type { Localised } from '@chivago/core';

export type AccountType = 'traveller' | 'operator';

export interface RegisterForm {
  accountType: AccountType;
  /** Operators only; ignored entirely for travellers. */
  businessName: string;
  businessType: string;
  fullName: string;
  email: string;
  phone: string;
  password: string;
  confirmPassword: string;
  consentAgreed: boolean;
}

/** Shortest password we will accept. Repeated in the field's placeholder. */
const MIN_PASSWORD = 8;
/** A name or business name below this is a typo, not a name. */
const MIN_NAME = 2;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/*
  Deliberately loose: 8-15 digits with an optional +. Thai mobiles are 10,
  landlines 9, and a visiting traveller's own number can be anything. A
  stricter pattern here would refuse real customers to catch typos that the
  SMS they never receive would catch anyway.
*/
const PHONE = /^(\+?[0-9]{8,15})$/;

/** People write their number with the spaces and dashes it is printed with. */
const digitsOf = (phone: string) => phone.trim().replace(/[-\s]/g, '');

/**
 * The first thing wrong with this form, or null when nothing is.
 *
 * Top to bottom, in the order the fields appear on screen, with consent last
 * - the checkbox gates submitting the form, not reading it.
 */
export function firstComplaint(form: RegisterForm): Localised | null {
  if (form.accountType === 'operator') {
    const business = form.businessName.trim();
    if (!business) {
      return { en: 'Enter your business name.', th: 'กรุณากรอกชื่อธุรกิจหรือสถานประกอบการ', zh: '请输入您的商家名称。' };
    }
    if (business.length < MIN_NAME) {
      return { en: 'Business name must be at least 2 characters.', th: 'ชื่อธุรกิจหรือสถานประกอบการต้องมีความยาวอย่างน้อย 2 ตัวอักษร', zh: '商家名称至少需要 2 个字符。' };
    }
    if (!form.businessType) {
      return { en: 'Choose your business type.', th: 'กรุณาเลือกประเภทสถานประกอบการ', zh: '请选择商家类型。' };
    }
  }

  const name = form.fullName.trim();
  if (!name) {
    return { en: 'Enter your full name.', th: 'กรุณากรอกชื่อ-นามสกุล', zh: '请输入您的姓名。' };
  }
  if (name.length < MIN_NAME) {
    return { en: 'Name must be at least 2 characters.', th: 'ชื่อ-นามสกุลต้องมีความยาวอย่างน้อย 2 ตัวอักษร', zh: '姓名至少需要 2 个字符。' };
  }

  /*
    AN OPERATOR IS NOT ASKED FOR AN EMAIL. A shopkeeper signing up on the
    pier has a phone in their hand and a number on their sign; an email
    address is a thing many of them only have because some other form once
    demanded one, and a demanded address is a dead one. They sign in with
    the phone number instead, which `loginUser` has always accepted.

    Travellers still give one - theirs is how a booking confirmation reaches
    somebody who is about to leave the country.
  */
  const email = form.email.trim();
  if (form.accountType === 'operator') {
    if (email && !EMAIL.test(email)) {
      return { en: 'Enter a valid email address.', th: 'รูปแบบอีเมลไม่ถูกต้อง', zh: '邮箱地址格式不正确。' };
    }
  } else {
    if (!email) {
      return { en: 'Enter your email address.', th: 'กรุณากรอกอีเมล', zh: '请输入您的邮箱地址。' };
    }
    if (!EMAIL.test(email)) {
      return { en: 'Enter a valid email address.', th: 'รูปแบบอีเมลไม่ถูกต้อง', zh: '邮箱地址格式不正确。' };
    }
  }

  const phone = digitsOf(form.phone);
  if (!phone) {
    return { en: 'Enter your phone number.', th: 'กรุณากรอกเบอร์โทรศัพท์', zh: '请输入您的手机号。' };
  }
  if (!PHONE.test(phone)) {
    return { en: 'Enter a valid phone number.', th: 'รูปแบบเบอร์โทรศัพท์ไม่ถูกต้อง', zh: '手机号格式不正确。' };
  }

  if (!form.password) {
    return { en: 'Enter a password.', th: 'กรุณากรอกรหัสผ่าน', zh: '请输入密码。' };
  }
  if (form.password.length < MIN_PASSWORD) {
    return { en: 'Password must be at least 8 characters.', th: 'รหัสผ่านต้องมีความยาวอย่างน้อย 8 ตัวอักษร', zh: '密码至少需要 8 个字符。' };
  }

  /*
    Operators are not asked to type the password twice. The field exists to
    catch a typo in something you cannot see, and the field next to it has
    an eye that shows exactly that - so it catches the typo only for people
    who never press it. Travellers keep it; an operator's account is the one
    somebody is standing at a counter trying to make.
  */
  if (form.accountType !== 'operator') {
    if (!form.confirmPassword) {
      return { en: 'Confirm your password.', th: 'กรุณากรอกยืนยันรหัสผ่าน', zh: '请确认您的密码。' };
    }
    if (form.password !== form.confirmPassword) {
      return { en: 'Passwords do not match.', th: 'รหัสผ่านและการยืนยันรหัสผ่านไม่ตรงกัน', zh: '两次输入的密码不一致。' };
    }
  }

  /*
    Consent is still required and still logged - see the PDPA note on
    `profiles` - but an operator agrees by pressing the button under the
    sentence that says so, rather than by ticking a box first. The record
    kept is the same; the step removed is the one that only ever stopped
    people who had already read it.
  */
  if (!form.consentAgreed) {
    return { en: 'Accept the Terms of Service and Privacy Policy to continue.', th: 'กรุณายอมรับข้อตกลงการให้บริการและนโยบายความเป็นส่วนตัว', zh: '请接受服务条款和隐私政策后继续。' };
  }

  return null;
}

export interface Completion {
  completed: number;
  required: number;
  /** 0-100, for the bar's width. */
  percent: number;
}

/**
 * How far along the form is, for the "3 / 6" pill and the progress bar.
 *
 * THE DENOMINATOR CHANGES WITH ACCOUNT TYPE, and not only by one: a traveller
 * fills in six things, an operator five entirely different ones. A bar that
 * counted the same list for everybody would show an operator 100% with a
 * field still empty, or stall them at 5/6 over a box they are never shown.
 */
export function completionOf(form: RegisterForm): Completion {
  const operator = form.accountType === 'operator';
  const values = operator
    /* The five an operator is asked for, in the order they are asked. */
    ? [
      form.businessName.trim(),
      form.businessType,
      form.fullName.trim(),
      form.phone.trim(),
      form.password,
    ]
    : [
      form.fullName.trim(),
      form.email.trim(),
      form.phone.trim(),
      form.password,
      form.confirmPassword,
      form.consentAgreed ? 'accepted' : '',
    ];
  const completed = values.filter(Boolean).length;
  const required = values.length;
  return { completed, required, percent: Math.round((completed / required) * 100) };
}
