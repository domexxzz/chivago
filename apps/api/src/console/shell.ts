/**
 * What stands round every console page a member of staff opens: the bar at the
 * top, the menu at the side on a desk, and the tabs under the thumb on a phone.
 *
 * It wears the app's look on purpose - white cards on the pale sky, the same
 * drawn icons, the same tab bar at the bottom. Somebody who reviews for the
 * island has usually used the app first, and should not feel they left it.
 *
 * No script is needed to get anywhere: the groups are `<details>`, and the
 * phone's menu is a page of its own, so the back button works.
 */

import type { Localised } from '@chivago/core';
import type { ConsoleArt } from './console-art.ts';
import { html, raw, type Raw } from './escape.ts';
import { LOCALE_NAMES, LOCALES, loc, t, type Locale } from './i18n.ts';
import { MENU_PATH, menuFor, tabsFor, type MenuGroup, type MenuItem } from './menu.ts';
import type { Viewer } from './viewer.ts';

export const SHELL_WORDS = {
  menu: { th: 'เมนู', en: 'Menu', zh: '菜单' },
  menuTitle: { th: 'เมนูทั้งหมด', en: 'Everything here', zh: '全部菜单' },
  language: { th: 'ภาษา', en: 'Language', zh: '语言' },
  place: { th: 'หลังบ้าน ChivarGo', en: 'ChivarGo console', zh: 'ChivarGo 控制台' },
} as const satisfies Record<string, Localised>;

export const artUrl = (name: ConsoleArt): string => `/console/assets/art/${name}.webp`;

/** Decoration: the words beside it say the same thing, so it has no alternative text. */
export const art = (name: ConsoleArt, size: number, className = ''): Raw =>
  html`<img class="${className}" src="${artUrl(name)}" width="${size}" height="${size}" alt="">`;

const on = (isOn: boolean): Raw => raw(isOn ? ' class="on" aria-current="page"' : '');
const beside = (item: MenuItem): Raw => raw(item.outside ? ' target="_blank" rel="noopener"' : '');

/** A number that the page's poll keeps current (html.ts). */
const badge = (id: string, n: number): Raw => html`<span class="count" id="${id}">${n > 0 ? n : ''}</span>`;
/** The same number in three places - the tab, the side, the line on the menu page - each with an id of its own. */
const AT = { tab: '', side: '-side', line: '-line' } as const;
const badgeFor = (item: MenuItem, waiting: number, where: keyof typeof AT): Raw | '' => {
  if (item.key === 'queue') return badge(`pending-badge${AT[where]}`, waiting);
  return item.key === 'accommodations' ? badge(`stay-badge${AT[where]}`, 0) : '';
};

export function languages(locale: Locale, returnTo: string): Raw {
  return html`<div class="lang" role="group" aria-label="${loc(SHELL_WORDS.language, locale)}">
    ${LOCALES.map((l) => html`<a href="/console/lang/${l}?to=${encodeURIComponent(returnTo)}"${on(l === locale)} hreflang="${l}" lang="${l}">${LOCALE_NAMES[l]}</a>`)}
  </div>`;
}

function sideGroup(group: MenuGroup, active: string, waiting: number, locale: Locale): Raw {
  const isOpen = group.key === 'daily' || group.items.some((item) => item.key === active);
  return html`<details${raw(isOpen ? ' open' : '')}>
    <summary>${art(group.art, 28)}<span>${loc(group.label, locale)}</span></summary>
    ${group.items.map((item) => html`<a href="${item.href}"${on(item.key === active)}${beside(item)} data-key="${item.key}">${loc(item.label, locale)}${badgeFor(item, waiting, 'side')}</a>`)}
  </details>`;
}

export interface ShellArgs { viewer: Viewer; locale: Locale; active: string; waiting: number; returnTo: string }

export function staffShell({ viewer, locale, active, waiting, returnTo }: ShellArgs, body: Raw): Raw {
  const tabs = tabsFor(viewer);
  // The stays desk brings a <main> of its own, and a page has one.
  const holder = raw(body.value.includes('<main') ? 'div' : 'main');
  return html`
<header class="top">
  <a class="top-home" href="/console">${art('logo', 44, 'top-logo')}
    <span><b>${viewer.hostName}</b><small>${viewer.reviewer && viewer.reviewer !== viewer.hostName ? viewer.reviewer : loc(SHELL_WORDS.place, locale)}</small></span></a>
  <div class="top-tools">${languages(locale, returnTo)}<a class="top-out" href="/console/logout">${t('signOut', locale)}</a></div>
</header>
<aside class="side"><nav class="menu" aria-label="${loc(SHELL_WORDS.menu, locale)}">
  ${menuFor(viewer).map((group) => sideGroup(group, active, waiting, locale))}
</nav></aside>
<${holder} class="page">${body}</${holder}>
<nav class="tabs" aria-label="${loc(SHELL_WORDS.menu, locale)}">
  ${tabs.map(({ item, art: picture, label }) => html`<a href="${item.href}"${on(item.key === active)}>${art(picture, 30)}<span>${loc(label, locale)}</span>${badgeFor(item, waiting, 'tab')}</a>`)}
  <a href="${MENU_PATH}"${active === 'menu' ? on(true) : raw(tabs.some(({ item }) => item.key === active) ? '' : ' class="on"')}>${art('person', 30)}<span>${loc(SHELL_WORDS.menu, locale)}</span>${badge('stay-badge', 0)}</a>
</nav>`;
}

/** One line of the menu page: its name, and what it is for. */
export const menuLine = (item: MenuItem, locale: Locale): Raw => html`<a class="line" href="${item.href}"${beside(item)}>
  <span><b>${loc(item.label, locale)}</b><small>${loc(item.hint, locale)}</small></span>${badgeFor(item, 0, 'line')}<i aria-hidden="true">›</i></a>`;

/** The phone's menu: every group, each line with what it is for. */
export function menuBody(viewer: Viewer, locale: Locale): Raw {
  return html`
  <h1>${loc(SHELL_WORDS.menuTitle, locale)}</h1>
  ${menuFor(viewer).map((group) => html`<section class="sheet">
    <h2>${art(group.art, 36)}${loc(group.label, locale)}</h2>
    ${group.items.map((item) => menuLine(item, locale))}
  </section>`)}
  <section class="sheet"><h2>${loc(SHELL_WORDS.language, locale)}</h2>${languages(locale, MENU_PATH)}</section>
  <a class="btn btn-secondary menu-out" href="/console/logout">${t('signOut', locale)}</a>`;
}

/**
 * The way in: the app's own sign-in, with its sea, its logo and its language
 * pills. Everything somebody meets before they have a session is drawn here.
 */
export function doorShell(args: { locale: Locale; returnTo: string; withLanguages: boolean; wide: boolean }, body: Raw): Raw {
  return html`
<header class="sea">
  ${art('logo', 132, 'sea-logo')}
  ${args.withLanguages ? languages(args.locale, args.returnTo) : ''}
  <svg class="sea-wave" viewBox="0 0 1440 120" preserveAspectRatio="none" aria-hidden="true"><path d="M0 70C240 120 480 120 760 74S1240 10 1440 44V120H0Z"/></svg>
</header>
<main class="door${args.wide ? ' door-wide' : ''}">${body}</main>`;
}
