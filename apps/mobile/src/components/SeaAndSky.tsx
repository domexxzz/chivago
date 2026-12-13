/**
 * The sea and sky above the area you are looking at, live from Open-Meteo
 * through the API (apps/api/src/weather.ts).
 *
 * Same card discipline as the stalls and the courts: a figure the service did
 * not just give is DATED, and when it could not be reached that is said -
 * never a nought, which on a wave height reads as a flat calm.
 *
 * It says it is not a navigation forecast, because it is not one: Open-Meteo
 * is a model, the reading is at the area's centre, and nobody should cross a
 * channel on it.
 */

import React from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import { Bell, ChevronDown, ChevronRight, Cloud, CloudRain, CloudSun, Compass, Ship, Thermometer, Waves } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import { areaByKey, categoriesFor, strings, weatherDescription, type AreaKey, type AreaWeather, type WeatherCategoryKey } from '@chivago/core';
import { api } from '../api/client.ts';
import { useAsync } from '../state/store.tsx';
import { color, platformShadow } from '../theme/index.ts';
import { Body, Heading, Label } from './Type.tsx';
import { Button } from './Button.tsx';
import { WeatherCategoriesBar } from './WeatherCategoriesBar.tsx';
import { t } from '../i18n/locale.ts';
import { areaWords, type AreaWords } from '../i18n/area-words.ts';
import { formatDecimal, formatTime } from '../i18n/format.ts';

/** "22:45" on the island's clock, whatever the phone's own is set to. */
function clock(iso: string): string {
  return formatTime(iso, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Bangkok' });
}

function weatherSource(data: AreaWeather | null | undefined, sea: boolean, words: AreaWords): string {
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

/**
 * How long a reading is shown without a date on it. Open-Meteo steps every
 * fifteen minutes, so a quarter hour is as fresh as the feed itself gets.
 */
export const LIVE_FOR_MS = 15 * 60_000;

/**
 * When this answer reached the phone, on the phone's own clock.
 *
 * Exported for the bar's weather mark (`WeatherAction.tsx`), which has to
 * decide "fresh" by the same measure this card does: two answers to that
 * question would let the corner say one thing and the card another.
 */
export function useReceivedAt(data: unknown): number {
  const stamp = React.useRef<{ data: unknown; at: number }>({ data: undefined, at: 0 });
  if (stamp.current.data !== data) stamp.current = { data, at: Date.now() };
  return stamp.current.at;
}

/**
 * The card, or - `folded` - one line of it inside another card.
 *
 * FOLDED is how Home carries it now (UX review item 5): the temperature, the
 * sky, the waves and the wind on one line under the area's score, and every
 * other figure a tap away. Folded is not quieter about what it is: the line
 * keeps its FORECAST / OBSERVED chip, a dated or missing reading still says
 * so, and an official warning is never folded away - that is the one thing
 * on this card somebody must see without asking.
 */
export function SeaAndSkyCard({ area, liveForMs = LIVE_FOR_MS, folded = false }: { area: AreaKey; liveForMs?: number; folded?: boolean }) {
  const res = useAsync(() => api.weather(area), [area]);
  // A university is not a coast: it has no sea to report and no ferry to catch.
  // One lookup, so the words and the icons cannot drift apart.
  const here = areaByKey(area);
  const words = areaWords(here);
  const sea = here.university !== true;
  const data = res.data;
  const receivedAt = useReceivedAt(data);
  const [picked, setPicked] = React.useState<WeatherCategoryKey | null>(null);
  const [detailsOpen, setDetailsOpen] = React.useState(false);
  const [open, setOpen] = React.useState(false);

  const offered = data ? categoriesFor(data) : [];
  // The chosen tab, or the first the reading can fill. A tab that stops being
  // answerable (the sea feed drops out) falls back rather than showing empty.
  const selected = picked !== null && offered.includes(picked) ? picked : offered[0];

  // 'estimated' is a reading that arrived just now and that TMD disagrees
  // with: as fresh as 'live', and never to be shown as an outage.
  const unsure = data?.provenance === 'estimated';
  const live = data?.provenance === 'live' || unsure;
  const fresh = live && Date.now() - receivedAt < liveForMs;
  const condition = data ? weatherDescription(data.weatherCode) : null;
  const officialAlert = data?.officialAlerts?.[0] ?? null;

  // Nothing read: say so plainly rather than drawing an empty bar.
  const nothing = !data || offered.length === 0;
  const note = nothing
    ? t(res.error !== null || data ? strings.place.weatherDown : strings.place.weatherNoStatus)
    : !data.observedAt
      ? t(strings.place.weatherNoStatus)
      : unsure
        ? t(strings.place.weatherUnsure)
        : fresh
        ? null
        : t(live
          ? strings.place.weatherAsOf(clock(data.observedAt))
          : strings.place.weatherStale(clock(data.observedAt)));

  // Everything below the header is drawn when the card is a card, or when
  // the folded line has been opened.
  const body = !folded || open;
  // The warnings row stays on a folded line unless the check ran and found
  // nothing: a warning, or a check that could not be made, is never folded
  // away, because a calm line with no word on warnings reads as "none".
  // Not while loading, when nothing has been checked or failed yet.
  const alertsRow = body || officialAlert !== null || (!res.loading && data?.officialAlertStatus !== 'none');
  const chip = data ? (fresh
    ? data.readingKind === 'observation'
      ? t({ en: 'OBSERVED', th: 'ตรวจวัดจริง', zh: '实测数据' })
      : t({ en: 'FORECAST', th: 'ข้อมูลพยากรณ์', zh: '预报数据' })
    : t({ en: 'EARLIER DATA', th: 'ข้อมูลก่อนหน้า', zh: '较早数据' })) : null;

  return (
    <View style={folded
      ? { marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: color.divider }
      : { marginTop: 16, padding: 11, backgroundColor: '#F8FDFF', borderRadius: 22, borderWidth: 1, borderColor: '#BFE6EF', ...platformShadow('0 5px 16px rgba(0, 119, 182, 0.10)', { shadowColor: '#0077B6', shadowOffset: { width: 0, height: 5 }, shadowOpacity: 0.10, shadowRadius: 16, elevation: 4 }) }}>
      {folded ? (
        <FoldedLine
          title={t(words.weatherTitle)}
          summary={data && !nothing ? summaryOf(data, condition) : null}
          code={data?.weatherCode ?? null}
          sea={sea}
          // A reading-kind chip beside no readings would vouch for nothing.
          chip={nothing ? null : chip}
          open={open}
          onToggle={() => setOpen((was) => !was)}
        />
      ) : (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
        <View style={{ width: 32, height: 32, borderRadius: 11, backgroundColor: '#E1F8FC', alignItems: 'center', justifyContent: 'center' }}>{sea ? <Waves size={20} color="#08AFC3" /> : <CloudSun size={20} color="#08AFC3" />}</View>
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.76}
          style={{ flex: 1, minWidth: 0, color: '#102F55', fontSize: 18, lineHeight: 26, fontWeight: '900' }}
        >
          {t(words.weatherTitle)}
        </Text>
        {data ? (
          <View style={{ flexShrink: 0, alignItems: 'flex-end', gap: 2 }}>
            <View style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 11, backgroundColor: fresh ? '#FFF0D7' : '#FFF2D9' }}>
              <Label size={9} numberOfLines={1} tracking={0.02} colour="#D56B22">{chip}</Label>
            </View>
            {data.observedAt ? (
              <Label size={9} numberOfLines={1} colour="#60778C" style={{ textTransform: 'none' }}>
                {t({ en: `Updated ${clock(data.observedAt)}`, th: `อัปเดต ${clock(data.observedAt)} น.`, zh: `${clock(data.observedAt)} 更新` })}
              </Label>
            ) : null}
          </View>
        ) : null}
      </View>
      )}

      {res.loading && !data ? <Body size={13} style={{ marginTop: 12 }}>…</Body> : null}

      {body && data && !nothing ? (
        <>
          <View style={{ marginTop: 10, padding: 9, borderRadius: 18, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#D9EEF4', flexDirection: 'row', gap: 8 }}>
            <View style={{ width: 88, paddingRight: 8, borderRightWidth: 1, borderRightColor: '#D9EEF4', alignItems: 'center', justifyContent: 'center' }}>
              <WeatherMark code={data.weatherCode} />
              <View style={{ flexDirection: 'row', alignItems: 'flex-start', marginTop: 2 }}>
                <Text style={{ color: '#102F55', fontSize: 34, lineHeight: 38, fontWeight: '900' }}>{data.tempC === null ? '—' : formatDecimal(data.tempC, 1)}</Text>
                {data.tempC !== null ? <Text style={{ color: '#102F55', fontSize: 14, fontWeight: '800', marginTop: 3 }}>°C</Text> : null}
              </View>
              <Text numberOfLines={2} style={{ color: '#506B82', fontSize: 10, lineHeight: 14, fontWeight: '700', textAlign: 'center' }}>{condition ? t(condition) : t({ en: 'Condition unavailable', th: 'ไม่มีข้อมูลสภาพอากาศ', zh: '天气状况暂无' })}</Text>
            </View>
            <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', columnGap: 6, rowGap: 6 }}>
              {data.rainMm !== null ? <WeatherFact Mark={CloudRain} label={t({ en: 'Rainfall now', th: 'ฝนขณะนี้', zh: '当前降雨' })} value={`${formatDecimal(data.rainMm, 1)} mm`} /> : null}
              {data.windKn !== null ? <WeatherFact Mark={Compass} label={t({ en: 'Wind', th: 'ลม', zh: '风速' })} value={`${formatDecimal(data.windKn, 1)} ${t({ en: 'kn', th: 'นอต', zh: '节' })}${data.windDirectionDeg !== null && data.windDirectionDeg !== undefined ? ` · ${formatDecimal(data.windDirectionDeg, 0)}°` : ''}`} /> : null}
              {data.relativeHumidityPct !== null && data.relativeHumidityPct !== undefined ? <WeatherFact Mark={CloudRain} label={t({ en: 'Humidity', th: 'ความชื้น', zh: '湿度' })} value={`${formatDecimal(data.relativeHumidityPct, 0)}%`} /> : null}
              {data.wavePeriodS !== null ? <WeatherFact Mark={Thermometer} label={t({ en: 'Wave period', th: 'คาบคลื่น', zh: '波浪周期' })} value={`${formatDecimal(data.wavePeriodS, 1)} s`} /> : null}
              {data.waveHeightM !== null ? <WeatherFact Mark={Waves} label={t({ en: 'Waves', th: 'คลื่น', zh: '浪高' })} value={`${formatDecimal(data.waveHeightM, 1)} m`} /> : null}
            </View>
          </View>

          <View style={{ marginTop: 8, paddingVertical: 7, paddingHorizontal: 10, borderRadius: 12, backgroundColor: '#FFF4DE', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
            <CloudSun size={20} color="#E99A14" />
            <Body size={13} colour="#7C5819" style={{ flexShrink: 1, textAlign: 'center' }}>{t(data.readingKind === 'observation' ? words.weatherNoteObserved : words.weatherNoteModel)}</Body>
          </View>

          <Pressable accessibilityRole="button" accessibilityState={{ expanded: detailsOpen }} onPress={() => setDetailsOpen((open) => !open)} style={({ pressed }) => ({ marginTop: 9, minHeight: 42, borderRadius: 21, paddingHorizontal: 16, backgroundColor: pressed ? '#008D98' : '#06A6B2', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 })}>
            <Heading size={13} colour="#FFFFFF">{detailsOpen ? t({ en: 'Hide details', th: 'ซ่อนรายละเอียด', zh: '收起详情' }) : t({ en: 'View data details', th: 'ดูรายละเอียดข้อมูล', zh: '查看数据详情' })}</Heading>
            <ChevronRight size={17} color="#FFFFFF" style={{ transform: [{ rotate: detailsOpen ? '90deg' : '0deg' }] }} />
          </Pressable>

          {detailsOpen && selected ? <WeatherCategoriesBar weather={data} selected={selected} onSelect={setPicked} /> : null}
        </>
      ) : null}

      {note ? <Body size={13} colour={color.neutral700} style={{ marginTop: 10 }}>{note}</Body> : null}
      {nothing ? <Button label={t(strings.place.weatherAgain)} onPress={res.reload} variant="ghost" busy={res.loading} style={{ marginTop: 4 }} /> : null}

      {alertsRow ? <Pressable
        accessibilityRole={officialAlert?.url ? 'link' : undefined}
        disabled={!officialAlert?.url}
        onPress={() => { if (officialAlert?.url) void Linking.openURL(officialAlert.url); }}
        style={({ pressed }) => ({ marginTop: 9, paddingVertical: 9, paddingHorizontal: 10, borderRadius: 14, backgroundColor: officialAlert ? '#FFF4EA' : '#FFFFFF', borderWidth: 1, borderColor: officialAlert ? '#F3B27C' : '#D9EEF4', flexDirection: 'row', alignItems: 'center', gap: 9, opacity: pressed ? 0.82 : 1 })}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}><Bell size={20} color="#E6A313" />{sea ? <Ship size={21} color="#087FB7" /> : null}</View>
        <View style={{ flex: 1 }}>
          <Heading size={13} colour="#173A5E">{t(words.alertsTitle)}</Heading>
          <Body size={13} colour={officialAlert ? '#8A461D' : '#60778C'} style={{ marginTop: 2 }}>{officialAlert
            ? `${t({ en: 'TMD: ', th: 'กรมอุตุนิยมวิทยา: ', zh: '泰国气象局：' })}${officialAlert.title}`
            : t(data?.officialAlertStatus === 'none' ? words.alertsNone : words.alertsUnavailable)}</Body>
        </View>
        {officialAlert?.url ? <ChevronRight size={18} color="#173A5E" /> : null}
      </Pressable> : null}

      {body ? <Label size={10} tracking={0.02} colour={color.neutral600} style={{ marginTop: 8, textTransform: 'none' }}>{weatherSource(data, sea, words)}</Label> : null}
    </View>
  );
}

/** "24.4°C Overcast · Waves 0.1 m · Wind 3 kn": what the folded line says, from figures the feed gave. */
function summaryOf(data: AreaWeather, condition: ReturnType<typeof weatherDescription> | null): string {
  const air = [
    data.tempC !== null ? `${formatDecimal(data.tempC, 1)}°C` : null,
    condition ? t(condition) : null,
  ].filter(Boolean).join(' ');
  return [
    air || null,
    data.waveHeightM !== null ? `${t({ en: 'Waves', th: 'คลื่น', zh: '浪高' })} ${formatDecimal(data.waveHeightM, 1)} m` : null,
    data.windKn !== null ? `${t({ en: 'Wind', th: 'ลม', zh: '风速' })} ${formatDecimal(data.windKn, 1)} ${t({ en: 'kn', th: 'นอต', zh: '节' })}` : null,
  ].filter(Boolean).join(' · ');
}

/**
 * The folded card's one line, and the control that opens it.
 *
 * Named for the card and then its figures, so a screen reader hears the same
 * line a reader sees, and hears that it opens.
 */
function FoldedLine({ title, summary, code, sea, chip, open, onToggle }: {
  title: string; summary: string | null; code: number | null; sea: boolean; chip: string | null;
  open: boolean; onToggle: () => void;
}) {
  const Mark = code === null ? (sea ? Waves : CloudSun) : code >= 51 ? CloudRain : code <= 2 ? CloudSun : Cloud;
  return (
    <Pressable
      onPress={onToggle}
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      aria-expanded={open}
      // The chip too: heard without it, a forecast or an hour-old reading
      // sounds like a measurement taken now.
      accessibilityLabel={[title, summary, chip].filter(Boolean).join(' · ')}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 }}
    >
      <Mark size={24} color={color.brand} strokeWidth={1.9} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Label size={10} tracking={0.08} colour={color.neutral700} numberOfLines={1}>{title}</Label>
        {summary ? <Body size={13} colour={color.text} style={{ marginTop: 1 }}>{summary}</Body> : null}
      </View>
      {chip ? (
        <View style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 11, backgroundColor: color.goldSoft }}>
          <Label size={9} numberOfLines={1} tracking={0.02} colour={color.goldDeep}>{chip}</Label>
        </View>
      ) : null}
      <ChevronDown size={18} color={color.neutral600} style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }} />
    </Pressable>
  );
}

function WeatherMark({ code }: { code: number | null }) {
  const Mark = code !== null && code >= 51 ? CloudRain : code !== null && code <= 2 ? CloudSun : Cloud;
  return <View style={{ width: 54, height: 46, alignItems: 'center', justifyContent: 'center' }}><Mark size={42} color={code !== null && code <= 2 ? '#F4B522' : '#18B7C9'} strokeWidth={1.8} /></View>;
}

function WeatherFact({ Mark, label, value }: { Mark: LucideIcon; label: string; value: string }) {
  return (
    <View style={{ width: '48%', minWidth: 0, minHeight: 58, paddingHorizontal: 7, paddingVertical: 7, borderRadius: 12, backgroundColor: '#EFF9FC', flexDirection: 'row', alignItems: 'center', gap: 5 }}>
      <Mark size={18} color="#0AAFC0" />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ color: '#526F84', fontSize: 9, fontWeight: '700' }}>{label}</Text>
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.76} style={{ color: '#102F55', fontSize: 13, fontWeight: '900', marginTop: 1 }}>{value}</Text>
      </View>
    </View>
  );
}
