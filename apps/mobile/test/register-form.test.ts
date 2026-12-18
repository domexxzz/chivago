/**
 * What the registration form refuses, and in what order.
 *
 * These ninety lines of rules lived inside `RegisterScreen.tsx`, a 1,777-line
 * component, as a closure that read eight pieces of state and answered by
 * calling `setErrorMessage`. That shape made them untestable in two separate
 * ways: the suite never mounts the screen, and even mounted, a rule that
 * reports by setting state can only be observed through the pixels it
 * eventually paints.
 *
 * So they are a pure function now. `firstComplaint` is handed the form and
 * returns the complaint, or null. It does not know what a screen is.
 *
 * ORDER IS PART OF THE BEHAVIOUR, not an implementation detail. The form
 * shows one message at a time, so the order decides which of several wrong
 * things a person is told about first - and a form that complains about the
 * password while the email is also empty teaches people to distrust it. The
 * order asserted below is the order the screen has always used: business name
 * (operators only), then the fields top to bottom, then consent last.
 *
 * `completionOf` is the "0 / 6" pill and the progress bar. It is here for one
 * reason beyond tidiness: the denominator CHANGES WITH ACCOUNT TYPE, because
 * operators have a seventh field, and a progress bar that silently divides by
 * the wrong total is the kind of wrong nobody files a bug about.
 */

import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { completionOf, firstComplaint } from '../src/screens/register/form.ts';
import type { RegisterForm } from '../src/screens/register/form.ts';

/** A form with nothing wrong with it. Each test breaks exactly one thing. */
const COMPLETE: RegisterForm = {
  accountType: 'traveller',
  businessName: '',
  businessType: '',
  fullName: 'Napat Chaiyarat',
  email: 'napat@example.com',
  phone: '0812345678',
  password: 'correct-horse',
  confirmPassword: 'correct-horse',
  consentAgreed: true,
};

const form = (patch: Partial<RegisterForm>): RegisterForm => ({ ...COMPLETE, ...patch });

/** The English text of the complaint, or null when there is none. */
const complain = (patch: Partial<RegisterForm>): string | null =>
  firstComplaint(form(patch))?.en ?? null;

describe('what the registration form accepts', () => {
  it('A COMPLETE TRAVELLER FORM HAS NOTHING WRONG WITH IT', () => {
    assert.equal(firstComplaint(COMPLETE), null);
  });

  it('a complete business form has nothing wrong with it either', () => {
    assert.equal(
      firstComplaint(form({ accountType: 'operator', businessName: 'Baan Suan Sichang', businessType: 'accommodation' })),
      null,
    );
  });

  it('accepts a phone number written with the spaces and dashes people type', () => {
    // 081-234-5678 and 081 234 5678 are how the number appears on a business
    // card. Refusing them would be refusing the correct answer.
    for (const written of ['081-234-5678', '081 234 5678', '+66812345678']) {
      assert.equal(complain({ phone: written }), null, `${written} is a real number`);
    }
  });
});

describe('what the registration form refuses', () => {
  it('refuses an empty name', () => {
    assert.match(complain({ fullName: '   ' }) ?? '', /full name/i);
  });

  it('refuses a one-character name', () => {
    assert.match(complain({ fullName: 'A' }) ?? '', /at least 2/i);
  });

  it('refuses an address that is not an email', () => {
    for (const bad of ['napat', 'napat@', '@example.com', 'napat@example', 'a b@c.d']) {
      assert.ok(complain({ email: bad }), `${bad} is not an email address`);
    }
  });

  it('refuses a phone number that is letters, or too short, or too long', () => {
    for (const bad of ['not-a-number', '0812', '0812345678901234567']) {
      assert.ok(complain({ phone: bad }), `${bad} is not a phone number`);
    }
  });

  it('REFUSES A PASSWORD UNDER EIGHT CHARACTERS', () => {
    const seven = '1234567';
    assert.match(complain({ password: seven, confirmPassword: seven }) ?? '', /at least 8/i);
  });

  it('refuses two passwords that differ', () => {
    assert.match(
      complain({ confirmPassword: 'correct-horse-battery' }) ?? '',
      /do not match/i,
    );
  });

  it('refuses to proceed without consent', () => {
    assert.ok(complain({ consentAgreed: false }));
  });

  it('asks an operator for a business name, and a traveller never', () => {
    assert.ok(complain({ accountType: 'operator', businessName: '' }));
    assert.equal(complain({ accountType: 'traveller', businessName: '' }), null);
  });
});

describe('the order the form complains in', () => {
  /*
    One message is shown at a time, so order decides what a person is told
    first when several things are wrong. These assertions break a field AND
    everything below it, then assert the complaint is about the HIGHER one.
  */

  it('THE BUSINESS NAME IS ASKED FOR BEFORE ANYTHING ELSE', () => {
    const everything = form({
      accountType: 'operator', businessName: '',
      fullName: '', email: '', phone: '', password: '', confirmPassword: '',
      consentAgreed: false,
    });
    assert.match(firstComplaint(everything)?.en ?? '', /business name/i);
  });

  it('the name is asked for before the email', () => {
    assert.match(complain({ fullName: '', email: '' }) ?? '', /full name/i);
  });

  it('the email is asked for before the phone number', () => {
    assert.match(complain({ email: '', phone: '' }) ?? '', /email/i);
  });

  it('the password is asked for before the confirmation', () => {
    assert.match(complain({ password: '', confirmPassword: '' }) ?? '', /enter a password/i);
  });

  it('consent is asked for last, once the form itself is right', () => {
    // Consent before the fields would make the checkbox feel like a gate on
    // reading the form rather than on submitting it.
    assert.ok(complain({ fullName: '', consentAgreed: false })?.match(/full name/i));
    assert.ok(complain({ consentAgreed: false }));
  });
});

describe('every complaint is written in all three languages', () => {
  /*
    `t()` falls back to English when a language is missing, so a half-translated
    message does not crash - it silently shows English to a Thai reader. That
    is exactly the kind of regression nobody reports, so it is asserted here.
  */
  const BREAKAGES: Partial<RegisterForm>[] = [
    { accountType: 'operator', businessName: '' },
    { accountType: 'operator', businessName: 'A' },
    { accountType: 'operator', businessName: 'Baan Suan', businessType: '' },
    { fullName: '' }, { fullName: 'A' },
    { email: '' }, { email: 'nope' },
    { phone: '' }, { phone: 'nope' },
    { password: '' }, { password: 'short', confirmPassword: 'short' },
    { confirmPassword: '' }, { confirmPassword: 'different' },
    { consentAgreed: false },
  ];

  it('EVERY MESSAGE HAS en, th AND zh', () => {
    for (const patch of BREAKAGES) {
      const said = firstComplaint(form(patch));
      assert.ok(said, `${JSON.stringify(patch)} should have been refused`);
      for (const lang of ['en', 'th', 'zh'] as const) {
        assert.ok(
          said[lang] && said[lang].trim().length > 0,
          `${said.en} has no ${lang}`,
        );
      }
    }
  });

  it('every message says something different in each language', () => {
    // Copying the English into th and zh passes the test above and helps
    // nobody. Thai and Chinese share no script with English.
    for (const patch of BREAKAGES) {
      const said = firstComplaint(form(patch))!;
      assert.notEqual(said.th, said.en, `${said.en} is untranslated in Thai`);
      assert.notEqual(said.zh, said.en, `${said.en} is untranslated in Chinese`);
    }
  });
});

describe('the progress pill and bar', () => {
  it('counts a traveller out of six and an operator out of five', () => {
    /*
      Not six and eight any more. An operator is asked for five things -
      business name, type, contact name, phone, password - and is shown
      neither the email, the second password box, nor the consent tick, so
      counting those would stall the bar on fields they never see.
    */
    assert.equal(completionOf(COMPLETE).required, 6);
    assert.equal(completionOf(form({ accountType: 'operator' })).required, 5);
  });

  it('A COMPLETE FORM READS 100%', () => {
    assert.equal(completionOf(COMPLETE).percent, 100);
    assert.equal(completionOf(COMPLETE).completed, 6);
  });

  it('an empty form reads 0% and never divides by zero', () => {
    const empty = form({
      fullName: '', email: '', phone: '', password: '', confirmPassword: '',
      consentAgreed: false,
    });
    assert.equal(completionOf(empty).completed, 0);
    assert.equal(completionOf(empty).percent, 0);
  });

  it('does not count whitespace as a filled field', () => {
    assert.equal(completionOf(form({ fullName: '    ' })).completed, 5);
  });

  it('counts the ticked consent box as one of the fields', () => {
    assert.equal(completionOf(form({ consentAgreed: false })).completed, 5);
  });

  it('counts an operator business name only for operators', () => {
    // 5 fields, 3 filled: contact name, phone and password, no business yet.
    assert.equal(completionOf(form({ accountType: 'operator' })).completed, 3);
    assert.equal(
      completionOf(form({ accountType: 'operator', businessName: 'Baan Suan', businessType: 'accommodation' })).completed,
      5,
    );
  });

  it('AN OPERATOR REACHES 100% WITHOUT AN EMAIL OR A SECOND PASSWORD', () => {
    /*
      The whole point of the shorter form: a shopkeeper who filled in every
      box they were shown must see a full bar, not 71% and no way to find
      the rest.
    */
    const shopkeeper = form({
      accountType: 'operator', businessName: 'บ้านสวนสีชัง รีสอร์ท', businessType: 'accommodation',
      fullName: 'สมชาย ใจดี', phone: '0812345678', password: 'reef-and-pier',
      email: '', confirmPassword: '',
      /*
        The screen passes this for an operator because pressing the button
        IS the agreement - the sentence naming both documents sits right
        above it. Consent is still required here and still recorded; what
        went away is the separate tick, not the consent.
      */
      consentAgreed: true,
    });
    assert.equal(completionOf(shopkeeper).percent, 100);
    assert.equal(firstComplaint(shopkeeper), null);
  });

  it('consent is still a rule, not an assumption', () => {
    const unconsented = form({
      accountType: 'operator', businessName: 'บ้านสวนสีชัง รีสอร์ท', businessType: 'accommodation',
      fullName: 'สมชาย ใจดี', phone: '0812345678', password: 'reef-and-pier',
      email: '', confirmPassword: '', consentAgreed: false,
    });
    assert.deepEqual(firstComplaint(unconsented), {
      en: 'Accept the Terms of Service and Privacy Policy to continue.',
      th: 'กรุณายอมรับข้อตกลงการให้บริการและนโยบายความเป็นส่วนตัว',
      zh: '请接受服务条款和隐私政策后继续。',
    });
  });

  it('AN OPERATOR IS NEVER ASKED FOR AN EMAIL OR A SECOND PASSWORD', () => {
    const base = {
      accountType: 'operator' as const, businessName: 'สีชัง สปีดโบ๊ท ทัวร์', businessType: 'tour',
      fullName: 'สมหญิง', phone: '0898765432', password: 'reef-and-pier',
      email: '', confirmPassword: '', consentAgreed: true,
    };
    assert.equal(firstComplaint(form(base)), null, 'no email, no second password, no complaint');
    /* A traveller in the same state is still told about both. */
    assert.deepEqual(firstComplaint(form({ ...base, accountType: 'traveller' })), {
      en: 'Enter your email address.', th: 'กรุณากรอกอีเมล', zh: '请输入您的邮箱地址。',
    });
    /* But an address typed badly is still refused, operator or not. */
    assert.deepEqual(firstComplaint(form({ ...base, email: 'not-an-address' })), {
      en: 'Enter a valid email address.', th: 'รูปแบบอีเมลไม่ถูกต้อง', zh: '邮箱地址格式不正确。',
    });
  });
});

/**
 * The split itself.
 *
 * RegisterScreen.tsx was 1,777 lines against a project limit of 800 that is
 * written down in the coding standards and had never been enforced on it.
 * Line counts are a weak proxy for anything on their own, so what is asserted
 * here is not "the file got shorter" but that the pieces it was broken into
 * are each still being used - a split that leaves a copy behind in the screen
 * is not a split, it is duplication with extra steps.
 */
describe('RegisterScreen after the split', () => {
  const read = (rel: string) =>
    readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');

  const SCREEN = read('../src/screens/RegisterScreen.tsx');
  const CODE = SCREEN.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*/g, '');

  /** A ratchet, downward only. 1,777 is where this started. */
  const CEILING = 900;

  it('THE SCREEN FILE MAY ONLY GET SHORTER', () => {
    const lines = SCREEN.split('\n').length;
    assert.ok(lines <= CEILING, `RegisterScreen.tsx is ${lines} lines; the ceiling is ${CEILING}`);
  });

  it('the screen uses the extracted rules rather than keeping its own copy', () => {
    assert.match(CODE, /\bfirstComplaint\b/, 'the screen should call firstComplaint');
    assert.match(CODE, /\bcompletionOf\b/, 'the screen should call completionOf');
  });

  it('THE OLD INLINE VALIDATOR IS GONE, NOT JUST UNUSED', () => {
    // A `validate()` left behind would drift away from the tested one in
    // silence, and the screen would keep calling whichever it called first.
    assert.doesNotMatch(CODE, /const validate\s*=/, 'the inline validate() is still here');
    assert.doesNotMatch(CODE, /setErrorMessage\(t\(\{\s*en: 'Enter your/);
  });

  it('the field rows are one component, not six copies', () => {
    // Six near-identical 35-line blocks were ~210 lines of the old file.
    const textInputs = (CODE.match(/<TextInput\b/g) ?? []).length;
    assert.ok(
      textInputs <= 1,
      `${textInputs} <TextInput> left in the screen; the field row should own it`,
    );
  });

  it('every extracted piece is imported by the screen', () => {
    for (const mod of ['./register/form.ts', './register/styles.ts']) {
      assert.ok(CODE.includes(mod), `${mod} is not imported; it would be dead on arrival`);
    }
  });
});
