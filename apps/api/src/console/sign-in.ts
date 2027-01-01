/**
 * The way in for staff.
 *
 * It greeted everybody with "manage your accommodation" and asked for a
 * username, and the access key a reviewer holds was behind a small line of
 * grey text below it. A reviewer, a municipality and a community group all
 * hold a key, so the key comes first, and somebody whose account lives in the
 * app is told so instead of being refused.
 */

import { html, type Raw } from './escape.ts';
import { layout } from './html.ts';
import { loc, t, type Locale } from './i18n.ts';

const WORDS = {
  welcome: { th: 'ยินดีต้อนรับกลับ', en: 'Welcome back', zh: '欢迎回来' },
  intro: {
    th: 'หลังบ้าน ChivarGo สำหรับผู้ตรวจภารกิจ ชุมชน เทศบาล และทีมงาน',
    en: 'The ChivarGo console, for quest reviewers, communities, municipalities and the team.',
    zh: 'ChivarGo 控制台，供任务审核人、社区、市政机构与团队使用。',
  },
  way: { th: 'เลือกวิธีเข้าระบบ', en: 'How to sign in', zh: '选择登录方式' },
  byKey: { th: 'เข้าด้วย Access Key', en: 'Access key', zh: '访问密钥' },
  byName: { th: 'เข้าด้วยชื่อผู้ใช้', en: 'Username', zh: '用户名' },
  key: { th: 'รหัส Access Key ที่ทีมให้ไว้', en: 'The access key you were given', zh: '团队提供的访问密钥' },
  show: { th: 'แสดงรหัสที่พิมพ์', en: 'Show what I type', zh: '显示输入内容' },
  username: { th: 'ชื่อผู้ใช้', en: 'Username', zh: '用户名' },
  password: { th: 'รหัสผ่าน', en: 'Password', zh: '密码' },
  owner: { th: 'เป็นเจ้าของร้าน ที่พัก หรือทัวร์ใช่ไหม', en: 'Do you run a shop, a stay or tours?', zh: '您经营商店、住宿或旅游团吗？' },
  ownerLink: { th: 'เข้าด้วยบัญชีเดียวกับในแอป', en: 'Sign in with your app account', zh: '使用应用账户登录' },
} as const;

/** Where a business signs in: the app, which then hands it over to its desk. */
const BUSINESS_SIGN_IN = `/?signin=${encodeURIComponent('/console/inquiries')}`;

type Way = 'key' | 'name';

const goingTo = (next: string): Raw => html`<input type="hidden" name="next" value="${next}">`;

function keyForm(locale: Locale, next: string): Raw {
  return html`<form class="way-form way-key" method="post" action="/console/login">
    ${goingTo(next)}
    <div class="field">
      <label for="access-key">${loc(WORDS.key, locale)}</label>
      <input class="input" type="password" id="access-key" name="key" autocomplete="current-password"
        autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="chv_…" required dir="ltr">
      <label class="show-key" hidden><input type="checkbox" data-shows="access-key"> ${loc(WORDS.show, locale)}</label>
    </div>
    <div class="field" style="margin-top:14px">
      <label for="reviewer">${t('reviewerName', locale)}</label>
      <input class="input" type="text" id="reviewer" name="reviewer" autocomplete="name" required maxlength="80">
      <p class="muted" style="margin-top:6px">${t('reviewerHint', locale)}</p>
    </div>
    <button class="btn btn-primary btn-block" type="submit">${t('signIn', locale)}</button>
  </form>`;
}

function nameForm(locale: Locale, next: string): Raw {
  return html`<form class="way-form way-name" method="post" action="/console/login">
    ${goingTo(next)}
    <div class="field">
      <label for="username">${loc(WORDS.username, locale)}</label>
      <input class="input" type="text" id="username" name="username" autocomplete="username" autocapitalize="none" required>
    </div>
    <div class="field" style="margin-top:14px">
      <label for="key">${loc(WORDS.password, locale)}</label>
      <input class="input" type="password" id="key" name="key" autocomplete="current-password" required dir="ltr">
      <label class="show-key" hidden><input type="checkbox" data-shows="key"> ${loc(WORDS.show, locale)}</label>
    </div>
    <button class="btn btn-primary btn-block" type="submit" style="margin-top:18px">${t('signIn', locale)}</button>
  </form>`;
}

export interface SignInArgs {
  /** Where to go once in: one of this console's pages, already checked (routes.ts). */
  next?: string;
  /** 'reviewer' when the key came without a name. */
  error?: 'refused' | 'reviewer';
  way?: Way;
}

export function loginPage(locale: Locale, { next = '/console', error, way = 'key' }: SignInArgs = {}): string {
  const path = next === '/console' ? '/console/login' : `/console/login?next=${encodeURIComponent(next)}`;
  const isOn = (which: Way) => (which === way ? html`<input class="way" type="radio" name="way" id="way-${which}" checked>` : html`<input class="way" type="radio" name="way" id="way-${which}">`);
  return layout({ title: t('signIn', locale), locale, path, door: 'narrow' }, html`
    <h3>${loc(WORDS.welcome, locale)}</h3>
    <p class="muted" style="font-size:15px">${loc(WORDS.intro, locale)}</p>
    ${error ? html`<p role="alert" style="color:var(--color-accent-700)"><strong>${t(error === 'reviewer' ? 'reviewerRequired' : 'signInFailed', locale)}</strong></p>` : ''}
    <div role="group" aria-label="${loc(WORDS.way, locale)}">
    ${isOn('key')}${isOn('name')}
    <div class="ways"><label for="way-key">${loc(WORDS.byKey, locale)}</label><label for="way-name">${loc(WORDS.byName, locale)}</label></div>
    ${keyForm(locale, next)}
    ${nameForm(locale, next)}
    </div>
    <div class="door-foot"><p>${loc(WORDS.owner, locale)}</p><a href="${BUSINESS_SIGN_IN}">${loc(WORDS.ownerLink, locale)}</a></div>
    <script>
      // A key is twenty characters copied from paper: let somebody see what they typed.
      document.querySelectorAll('.show-key').forEach(function (row) {
        row.hidden = false;
        var box = row.querySelector('input');
        box.addEventListener('change', function () {
          document.getElementById(box.dataset.shows).type = box.checked ? 'text' : 'password';
        });
      });
    </script>`);
}
