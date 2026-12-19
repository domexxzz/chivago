/**
 * One page for the boat and the bed, and one press that asks for both.
 *
 * The rules and the sentences are in `packages/core/src/trip-ask.ts`. What
 * this page must keep true: two sellers, two prices, no total, and nothing
 * sent until the one button at the bottom says exactly what it sends.
 */
import React from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { BedDouble, Ship } from 'lucide-react-native';
import {
  BOAT_PIERS, CHECK_WHERE_THE_STAY_IS, MAX_MESSAGE, PROBLEM_LABEL, SEATS_PER_HOLD_MAX, TRIP_NIGHTS_MAX,
  TRIP_PAYS_TWO_SELLERS, draftStayMessage, goesToIsland, pierName, sailingsOn, strings,
  type BoatPay, type CrossingToday, type ListingCard, type SeatHold, type TripBundleView, type Bilingual,
} from '@chivago/core';
import { api } from '../../api/client.ts';
import { Button } from '../../components/Button.tsx';
import { useRequireAccount } from '../../components/GuestActionGate.tsx';
import { Body, Heading, Label } from '../../components/Type.tsx';
import { t } from '../../i18n/locale.ts';
import { useAsync } from '../../state/store.tsx';
import { color, radius } from '../../theme/index.ts';
import { DayChips, Stepper } from '../ask/ask-sheet.tsx';
import { dayChoices, dayLabel } from '../ask/days.ts';
import { cardLines } from '../ask/listing-card.tsx';
import { ExampleMark } from '../ask/marks.tsx';
import { PayChoice } from '../boat/BoatTicket.tsx';
import { Choice, Part } from './parts.tsx';

const crossingTitle = (today: CrossingToday): string => {
  const name = (id: string) => {
    const pier = BOAT_PIERS.find((p) => p.id === id);
    return pier ? t(pierName(pier)) : '';
  };
  return today.boat?.name ?? [name(today.crossing.fromPierId), name(today.crossing.toPierId)].filter(Boolean).join(' → ');
};

/** The boats page's own sentences: the fare, and what asking means on this boat. */
const crossingLines = (today: CrossingToday): string[] =>
  [today.says.fare, today.says.holding].filter((s): s is Bilingual => Boolean(s)).map((s) => t(s));

export function TripAskForm({ areaKey, holds, onSent, onOpenStays }: {
  areaKey: string;
  /** Seats this traveller already asked for and has not tied to anything. */
  holds: SeatHold[];
  onSent: (tied: TripBundleView, says: Bilingual) => void;
  onOpenStays: () => void;
}) {
  const requireAccount = useRequireAccount();
  const boats = useAsync(() => api.boats(areaKey), [areaKey]);
  const listings = useAsync(() => api.listings(), []);
  const days = React.useMemo(() => dayChoices(), []);

  const [holdId, setHoldId] = React.useState<string | null>(null);
  const [crossingId, setCrossingId] = React.useState<string | null>(null);
  const [day, setDay] = React.useState(days[1] ?? days[0]!);
  const [time, setTime] = React.useState<string | null>(null);
  const [people, setPeople] = React.useState(2);
  const [pay, setPay] = React.useState<BoatPay>('cash');
  const [listingId, setListingId] = React.useState<string | null>(null);
  const [nights, setNights] = React.useState(1);
  /** Null until they write their own: until then the draft follows the form. */
  const [ownWords, setOwnWords] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [failed, setFailed] = React.useState<string | null>(null);

  const crossings = (boats.data?.crossings ?? []).filter((c) => goesToIsland(c.crossing));
  const stays = (listings.data ?? []).filter((l) => l.kind === 'stay');
  const held = holds.find((h) => h.id === holdId) ?? null;
  const today = crossings.find((c) => c.crossing.id === crossingId) ?? crossings[0] ?? null;
  const sailings = today ? sailingsOn(today.crossing, day) : [];
  const sailing = sailings.find((s) => s.at === time) ?? sailings[0] ?? null;
  const stay = stays.find((s) => s.id === listingId) ?? null;
  const pays = today?.boat?.pays ?? [];

  const date = held?.departDate ?? day;
  const sailsAt = held?.departTime ?? sailing?.at ?? null;
  const party = held?.seats ?? people;
  const message = ownWords ?? (sailsAt ? t(draftStayMessage({ partySize: party, nights, sailsAt })) : '');
  const ready = sailsAt !== null && stay !== null && message.trim() !== '';

  const send = async () => {
    if (!ready || busy) return;
    if (requireAccount()) return;
    setBusy(true);
    setFailed(null);
    const res = await api.askTrip({
      boat: held ? { holdId: held.id } : {
        crossingId: today!.crossing.id, departDate: day, departTime: sailsAt, seats: people,
        ...(today!.boat ? { pay: pays.includes(pay) ? pay : pays[0] } : {}),
      },
      stay: { listingId: stay.id, forDate: date, partySize: party, message },
    });
    setBusy(false);
    if (res.ok) onSent(res.data.tied, res.data.says);
    // Said here and not in a toast, so it stays beside the button it answers.
    else setFailed(res.error);
  };

  if (boats.loading || listings.loading) {
    return <Body size={14} colour={color.neutral700} style={{ marginTop: 14 }}>{t({ en: 'Reading…', th: 'กำลังอ่าน…', zh: '读取中…' })}</Body>;
  }
  if (boats.error !== null || listings.error !== null) {
    return (
      <View style={{ marginTop: 14 }}>
        <Body size={14} colour={color.neutral700}>
          {t({ en: 'Could not load the boats and the places to stay.', th: 'โหลดข้อมูลเรือและที่พักไม่ได้', zh: '无法加载船班和住宿信息。' })}
        </Body>
        <Button
          label="Try again" thai="ลองใหม่" chinese="重试" variant="secondary" style={{ marginTop: 10 }}
          onPress={() => { boats.reload(); listings.reload(); }}
        />
      </View>
    );
  }

  return (
    <View>
      <Part icon={<Ship size={20} color={color.brand} strokeWidth={2.2} />} title={t({ en: '1. The boat', th: '1. เรือ', zh: '1. 船' })}>
        {holds.map((h) => (
          <Choice
            key={h.id}
            title={t({ en: 'Seats you already asked for', th: 'ที่นั่งที่คุณขอไว้แล้ว', zh: '你已申请的座位' })}
            lines={[holdLine(h)]}
            on={held?.id === h.id}
            onPress={() => setHoldId(h.id)}
          />
        ))}
        {crossings.map((c) => (
          <Choice
            key={c.crossing.id}
            title={crossingTitle(c)}
            lines={crossingLines(c)}
            on={held === null && today?.crossing.id === c.crossing.id}
            onPress={() => { setHoldId(null); setCrossingId(c.crossing.id); }}
          />
        ))}
        {crossings.length === 0 && holds.length === 0 ? (
          <Body size={14} colour={color.neutral700} style={{ marginTop: 8 }}>
            {t({ en: 'No sailing to the island has been written down for this area yet.', th: 'พื้นที่นี้ยังไม่มีข้อมูลรอบเรือไปเกาะ', zh: '该地区尚无前往岛上的船班记录。' })}
          </Body>
        ) : null}

        {held === null && today ? (
          <>
            <Label size={11} tracking={0} style={{ marginTop: 18 }}>{t({ en: 'Day', th: 'วันเดินทาง', zh: '出发日期' })}</Label>
            <DayChips days={days} forDate={day} onPick={setDay} />
            <Label size={11} tracking={0} style={{ marginTop: 18 }}>{t({ en: 'Sailing', th: 'รอบเรือ', zh: '班次' })}</Label>
            {sailings.length === 0 ? (
              <Body size={14} colour={color.neutral700} style={{ marginTop: 8 }}>
                {t({ en: 'No sailing left that day. Pick another day.', th: 'วันนั้นไม่มีรอบเรือเหลือแล้ว เลือกวันอื่น', zh: '当天没有剩余班次，请选择其他日期。' })}
              </Body>
            ) : (
              <TimeChips times={sailings.map((s) => s.at)} value={sailing?.at ?? ''} onPick={setTime} />
            )}
            <Count
              label={t({ en: 'People', th: 'จำนวนคน', zh: '人数' })}
              value={people} max={SEATS_PER_HOLD_MAX} onChange={setPeople}
              fewer={t(strings.ask.fewer)} more={t(strings.ask.more)}
            />
            <PayChoice pays={pays} value={pays.includes(pay) ? pay : pays[0] ?? 'cash'} onChange={setPay} />
          </>
        ) : null}
      </Part>

      <Part icon={<BedDouble size={20} color={color.brand} strokeWidth={2.2} />} title={t({ en: '2. The place to stay', th: '2. ที่พัก', zh: '2. 住宿' })}>
        {stays.length === 0 ? (
          <>
            <Body size={14} colour={color.neutral700} style={{ marginTop: 8 }}>
              {t({ en: 'No place to stay takes questions in the app yet.', th: 'ยังไม่มีที่พักที่รับคำถามในแอป', zh: '目前还没有住宿在应用中接受咨询。' })}
            </Body>
            <Button label="See places to stay" thai="ดูที่พัก" chinese="查看住宿" variant="secondary" onPress={onOpenStays} style={{ marginTop: 10 }} />
          </>
        ) : (
          <>
            <Body size={13} colour={color.neutral700} style={{ marginTop: 8 }}>{t(CHECK_WHERE_THE_STAY_IS)}</Body>
            {stays.map((s) => (
              <Choice key={s.id} title={t(s.title)} lines={stayLines(s)} on={stay?.id === s.id} onPress={() => setListingId(s.id)}>
                {s.example ? <ExampleMark /> : null}
              </Choice>
            ))}
            <Count
              label={t({ en: 'Nights', th: 'จำนวนคืน', zh: '晚数' })}
              value={nights} max={TRIP_NIGHTS_MAX} onChange={setNights}
              fewer={t({ en: 'One night fewer', th: 'ลดหนึ่งคืน', zh: '减少一晚' })}
              more={t({ en: 'One night more', th: 'เพิ่มหนึ่งคืน', zh: '增加一晚' })}
            />
            <Label size={11} tracking={0} style={{ marginTop: 18 }}>{t({ en: 'Your message to them', th: 'ข้อความถึงที่พัก', zh: '给住宿方的留言' })}</Label>
            <TextInput
              value={message}
              onChangeText={setOwnWords}
              multiline
              maxLength={MAX_MESSAGE}
              accessibilityLabel={t({ en: 'Your message to them', th: 'ข้อความถึงที่พัก', zh: '给住宿方的留言' })}
              style={{
                borderWidth: 1, borderColor: color.neutral400, borderRadius: radius.sm, padding: 12, marginTop: 6,
                minHeight: 110, fontSize: 15, lineHeight: 22, color: color.text, textAlignVertical: 'top',
              }}
            />
            {ownWords !== null && ownWords.trim() === '' ? (
              <Body size={13} colour={color.accent2} style={{ marginTop: 4 }}>{t(PROBLEM_LABEL.message)}</Body>
            ) : null}
            {ownWords !== null ? (
              <Pressable
                accessibilityRole="button" onPress={() => setOwnWords(null)}
                accessibilityLabel={t({ en: 'Use the drafted message', th: 'ใช้ข้อความที่ร่างไว้', zh: '使用草稿留言' })}
                style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' }}
              >
                <Body size={14} colour={color.brandDeep}>{t({ en: 'Use the drafted message', th: 'ใช้ข้อความที่ร่างไว้', zh: '使用草稿留言' })}</Body>
              </Pressable>
            ) : null}
          </>
        )}
      </Part>

      <View style={{ marginTop: 20 }}>
        {ready ? (
          <Body size={14} colour={color.text}>
            {t({
              en: `${dayLabel(date, true)}: the ${sailsAt} boat for ${party}, and a question to ${stay.operatorName} about ${nights} ${nights === 1 ? 'night' : 'nights'}.`,
              th: `${dayLabel(date, true)} เรือรอบ ${sailsAt} จำนวน ${party} คน และถาม ${stay.operatorName} เรื่องห้อง ${nights} คืน`,
              zh: `${dayLabel(date, true)}：${sailsAt} 的船，${party} 人，并向 ${stay.operatorName} 咨询 ${nights} 晚的房间。`,
            })}
          </Body>
        ) : (
          <Body size={14} colour={color.neutral700}>
            {t({ en: 'Pick a sailing and a place to stay to send.', th: 'เลือกรอบเรือและที่พักให้ครบก่อนส่ง', zh: '请先选择班次和住宿再发送。' })}
          </Body>
        )}
        <Body size={13} colour={color.neutral700} style={{ marginTop: 6 }}>{t(TRIP_PAYS_TWO_SELLERS)}</Body>
        <Button
          label="Ask the boat and the property" thai="ส่งคำขอถึงเรือและที่พัก" chinese="向船家和住宿方发送"
          onPress={() => { void send(); }} disabled={!ready} busy={busy}
          busyLabel={t({ en: 'Sending…', th: 'กำลังส่ง…', zh: '正在发送…' })}
          style={{ marginTop: 14 }}
        />
        {failed ? (
          <View accessibilityLiveRegion="polite" accessibilityRole="alert" style={{ marginTop: 8 }}>
            <Body size={14} colour={color.accent2}>
              {`${failed} ${t({ en: 'Neither request was sent.', th: 'ยังไม่ได้ส่งคำขอไปทั้งสองฝ่าย', zh: '两边的请求都没有发送。' })}`}
            </Body>
          </View>
        ) : null}
      </View>
    </View>
  );
}

/** "Tue 19 Jan · 10:00 · 2 seats" */
export const holdLine = (h: SeatHold): string => [
  dayLabel(h.departDate), h.departTime,
  t({ en: `${h.seats} ${h.seats === 1 ? 'seat' : 'seats'}`, th: `${h.seats} ที่นั่ง`, zh: `${h.seats} 个座位` }),
].join(' · ');

const stayLines = (s: ListingCard): string[] => [`${s.operatorName} · ${s.whereLabel}`, cardLines(s).price];

function TimeChips({ times, value, onPick }: { times: string[]; value: string; onPick: (at: string) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }}>
      <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', gap: 8 }}>
        {times.map((at) => {
          const on = at === value;
          return (
            <Pressable
              key={at}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              accessibilityLabel={t({ en: `The ${at} boat`, th: `เรือรอบ ${at}`, zh: `${at} 的船` })}
              onPress={() => onPick(at)}
              style={{
                minHeight: 44, minWidth: 66, borderRadius: 22, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center',
                backgroundColor: on ? color.brandSoft : color.bg, borderWidth: 1, borderColor: on ? color.brand : color.neutral300,
              }}
            >
              <Body size={14} colour={on ? color.brandDeep : color.neutral800}>{at}</Body>
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}

function Count({ label, value, max, onChange, fewer, more }: {
  label: string; value: number; max: number; onChange: (n: number) => void; fewer: string; more: string;
}) {
  return (
    <View style={{ marginTop: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <Body size={14} colour={color.text}>{label}</Body>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <Stepper sign="−" label={fewer} onPress={() => onChange(Math.max(1, value - 1))} disabled={value <= 1} />
        <Heading size={20} style={{ minWidth: 28, textAlign: 'center' }}>{String(value)}</Heading>
        <Stepper sign="+" label={more} onPress={() => onChange(Math.min(max, value + 1))} disabled={value >= max} />
      </View>
    </View>
  );
}
