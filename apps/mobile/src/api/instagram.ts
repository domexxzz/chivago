/**
 * Connecting an Instagram account, on the web build, and what is said about it.
 *
 * A round trip like the one google-signin.ts makes, with one difference: the
 * traveller is already signed in, so the server is asked for the address with
 * their key and answers with a cookie that remembers who left.
 *
 * ONLY BY LINK, for now. Until Meta has reviewed the app, Instagram connects
 * the accounts the team has added in Meta's dashboard and refuses the rest,
 * so a button everybody could see would fail for almost everybody. The team
 * opens `/?connect=instagram`. See docs/104.
 */

import type { Localised } from '@chivago/core';

import { t } from '../i18n/locale.ts';
import { api, type InstagramProblem } from './client.ts';

/** The address that opens the panel, and where Meta sends the browser back to. */
export const CONNECT_PAGE = '/?connect=instagram';

const OUTCOMES = ['ok', 'cancelled', 'expired', 'none', 'several', 'failed'] as const;
export type InstagramOutcome = typeof OUTCOMES[number];

/** How a connection ended, or null when the page was opened to start one. */
export interface InstagramLink { outcome: InstagramOutcome | null }

/** Read what the address asks for and clear it, so a reload does not say it again. */
export function takeInstagramLink(): InstagramLink | null {
  if (typeof window === 'undefined' || !window.location) return null;
  const params = new URLSearchParams(window.location.search);
  const said = /^#instagram=(.*)$/.exec(window.location.hash ?? '')?.[1];
  if (params.get('connect') !== 'instagram' && said === undefined) return null;
  params.delete('connect');
  const rest = params.toString();
  try {
    window.history.replaceState(null, '', `${window.location.pathname}${rest ? `?${rest}` : ''}${said === undefined ? window.location.hash : ''}`);
  } catch { /* a browser that refuses is not a reason to drop the answer */ }
  if (said === undefined) return { outcome: null };
  return { outcome: OUTCOMES.find((o) => o === said) ?? 'failed' };
}

/**
 * Leave for Meta's page. Answers with the reason when that could not be done,
 * and with null when the browser's Back button brought this page back as it
 * was: the caller's button has to work again.
 */
export async function startInstagramConnection(): Promise<string | null> {
  if (typeof window === 'undefined' || !window.location) {
    return t({ en: 'Open chivargo.com in a browser to connect Instagram.', th: 'เปิด chivargo.com ในเบราว์เซอร์เพื่อเชื่อม Instagram', zh: '请在浏览器中打开 chivargo.com 连接 Instagram。' });
  }
  const res = await api.connectInstagram(CONNECT_PAGE);
  if (!res.ok) return res.error;
  const back = new Promise<null>((shown) => { window.addEventListener('pageshow', () => shown(null), { once: true }); });
  window.location.assign(res.data.url);
  return back;
}

export const INSTAGRAM_OUTCOME: Readonly<Record<InstagramOutcome, Localised>> = {
  ok: { en: 'Instagram is connected.', th: 'เชื่อม Instagram แล้ว', zh: '已连接 Instagram。' },
  cancelled: {
    en: 'It was cancelled on Meta’s page, so nothing was connected.',
    th: 'ยังไม่ได้เชื่อม เพราะกดยกเลิกในหน้าของ Meta',
    zh: '你在 Meta 页面取消了，因此尚未连接。',
  },
  expired: {
    en: 'It has to be finished in the same browser, within 15 minutes. Press Connect and try again.',
    th: 'ต้องทำให้เสร็จในเบราว์เซอร์เดียวกันภายใน 15 นาที กดเชื่อมใหม่อีกครั้ง',
    zh: '需在同一浏览器中于 15 分钟内完成。请重新点按连接。',
  },
  none: {
    en: 'No Instagram account came back from Meta’s page, so nothing was connected. Connect again and choose one. It has to be a professional account.',
    th: 'ยังไม่ได้เชื่อม เพราะหน้าของ Meta ไม่ได้ส่งบัญชี Instagram กลับมา กดเชื่อมใหม่แล้วเลือกบัญชี ต้องเป็นบัญชีมืออาชีพ',
    zh: 'Meta 页面没有返回 Instagram 账户，因此尚未连接。请重新连接并选择一个账户，须为专业账户。',
  },
  several: {
    en: 'More than one Instagram account was chosen, so nothing was connected. Connect again and choose only the one your clips should go to.',
    th: 'ยังไม่ได้เชื่อม เพราะเลือกบัญชี Instagram มาหลายบัญชี กดเชื่อมใหม่แล้วเลือกเฉพาะบัญชีที่จะลงสตอรี่',
    zh: '你选择了多个 Instagram 账户，因此尚未连接。请重新连接，只选择要发布短片的那一个。',
  },
  failed: { en: 'Instagram did not finish connecting. Try again.', th: 'เชื่อม Instagram ไม่สำเร็จ ลองอีกครั้ง', zh: 'Instagram 连接未完成，请重试。' },
};

export const INSTAGRAM_PROBLEM: Readonly<Record<InstagramProblem, Localised>> = {
  file: {
    en: 'Instagram could not use this file. A clip in a story has to be 3 to 60 seconds long.',
    th: 'Instagram ใช้ไฟล์นี้ไม่ได้ คลิปในสตอรี่ต้องยาว 3 ถึง 60 วินาที',
    zh: 'Instagram 无法使用此文件。快拍短片需为 3 至 60 秒。',
  },
  fetch: {
    en: 'Instagram could not collect the file from ChivarGo. Try again in a moment.',
    th: 'Instagram มารับไฟล์จาก ChivarGo ไม่ได้ รอสักครู่แล้วลองอีกครั้ง',
    zh: 'Instagram 无法从 ChivarGo 获取文件，请稍后重试。',
  },
  limit: {
    en: 'This Instagram account has reached its posting limit for the day. Try again tomorrow.',
    th: 'บัญชี Instagram นี้โพสต์ครบจำนวนของวันนี้แล้ว ลองใหม่พรุ่งนี้',
    zh: '此 Instagram 账户今日发布次数已达上限，请明天再试。',
  },
  account: {
    en: 'Instagram is not letting this account post right now. Open the Instagram app and look for a notice.',
    th: 'ตอนนี้ Instagram ยังไม่ให้บัญชีนี้โพสต์ เปิดแอป Instagram แล้วดูว่ามีข้อความแจ้งอะไรไหม',
    zh: 'Instagram 目前不允许此账户发布。请打开 Instagram 应用查看通知。',
  },
  permission: {
    en: 'This Instagram account has not allowed posting. Disconnect it in Settings, then connect it again and allow what Meta’s page asks for.',
    th: 'บัญชี Instagram นี้ยังไม่ให้สิทธิ์โพสต์ ยกเลิกการเชื่อมในหน้าตั้งค่า แล้วเชื่อมใหม่โดยอนุญาตตามที่หน้าของ Meta ถาม',
    zh: '此 Instagram 账户未授予发布权限。请在设置中断开，再重新连接并允许 Meta 页面请求的权限。',
  },
  reconnect: {
    en: 'The connection to Instagram has ended. Connect it again to keep posting.',
    th: 'การเชื่อมกับ Instagram หมดอายุแล้ว เชื่อมใหม่เพื่อลงสตอรี่ต่อ',
    zh: '与 Instagram 的连接已失效，请重新连接后继续发布。',
  },
  gone: { en: 'This post is no longer available.', th: 'โพสต์นี้ไม่มีแล้ว', zh: '此内容已不存在。' },
  slow: {
    en: 'Instagram took too long over this one, so it was not sent. Try again.',
    th: 'Instagram ใช้เวลานานเกินไป จึงยังไม่ได้ส่ง ลองอีกครั้ง',
    zh: 'Instagram 处理时间过长，尚未发送。请重试。',
  },
  offline: {
    en: 'Instagram could not be reached. Try again in a moment.',
    th: 'ติดต่อ Instagram ไม่ได้ รอสักครู่แล้วลองอีกครั้ง',
    zh: '无法连接 Instagram，请稍后重试。',
  },
  unsure: {
    en: 'Instagram did not say whether it went up. Look at your story in the Instagram app before sending it again.',
    th: 'Instagram ไม่ได้ยืนยันว่าขึ้นแล้วหรือยัง เปิดดูสตอรี่ในแอป Instagram ก่อนส่งซ้ำ',
    zh: 'Instagram 未确认是否已发布。再次发送前，请先在 Instagram 应用中查看你的快拍。',
  },
  other: { en: 'Instagram did not accept it. Try again.', th: 'Instagram ไม่รับโพสต์นี้ ลองอีกครั้ง', zh: 'Instagram 未接受此内容，请重试。' },
};
