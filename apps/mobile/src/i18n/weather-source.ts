/**
 * Who a weather reading came from, in the reader's language.
 *
 * The server's own `source` string is written once, part of it in English and
 * part in Thai, so it is not something to print. `provider` says who it was.
 */
import type { AreaWeather } from '@chivago/core';

import type { AreaWords } from './area-words.ts';
import { t } from './locale.ts';

/** `sea` is whether waves are shown beside it: the marine model is credited only then. */
export function weatherSource(data: AreaWeather | null | undefined, sea: boolean, words: AreaWords): string {
  // The marine model is named only where there is a sea to model.
  const marine = sea ? t({ en: ' · waves: Open-Meteo Marine', th: ' · คลื่น: Open-Meteo Marine', zh: ' · 海浪：Open-Meteo Marine' }) : '';
  if (data?.provider === 'tmd-station') return t({
    en: 'Thai Meteorological Department · Ko Sichang station (WMO 48460)',
    th: 'กรมอุตุนิยมวิทยา · สถานีเกาะสีชัง (WMO 48460)',
    zh: '泰国气象局 · 西昌岛气象站（WMO 48460）',
  }) + marine;
  if (data?.provider === 'tmd-nwp') return t({
    en: 'Thai Meteorological Department · location NWP',
    th: 'กรมอุตุนิยมวิทยา · แบบจำลอง NWP ตามพิกัด',
    zh: '泰国气象局 · 坐标 NWP 模型',
  }) + marine;
  if (data?.provider === 'open-meteo') return t(sea ? {
    en: 'Open-Meteo · weather forecast and marine model',
    th: 'Open-Meteo · พยากรณ์อากาศและแบบจำลองคลื่น',
    zh: 'Open-Meteo · 天气预报与海浪模型',
  } : {
    en: 'Open-Meteo · weather forecast',
    th: 'Open-Meteo · พยากรณ์อากาศ',
    zh: 'Open-Meteo · 天气预报',
  }) + (data.tmdCheck === 'agrees' ? t({
    // Said only when a comparison was made and agreed; a disagreement has its own note.
    en: ' · checked against TMD',
    th: ' · ตรวจเทียบกับกรมอุตุนิยมวิทยาแล้ว',
    zh: ' · 已与泰国气象局核对',
  }) : '');
  return (sea ? data?.source : null) || t(words.weatherVia);
}
