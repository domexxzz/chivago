/**
 * Finding a boat on a day that is not today.
 *
 * The screen the owner asked for on 25 December, from a design showing a
 * search form over a list of sailings. Everything the rest of this folder is
 * careful about still holds here, and three of those rules shaped what this
 * screen does NOT draw:
 *
 * 1. THE DESIGN PRINTED "45 นาที" AND "฿50" AGAINST EVERY SAILING. Those came
 *    from a blog, not from an operator. A crossing time or a fare nobody
 *    stated is left blank here with a line saying so, because a traveller
 *    planning a connection off an invented number plans off a guess.
 *
 * 2. SEATS LEFT IS NULL, NOT ZERO, WHEN NOBODY COUNTED. "0 ที่นั่ง" on a boat
 *    whose operator never stated a capacity reads as "full" to somebody who
 *    would in fact be welcome aboard, and sends them to another pier.
 *
 * 3. A CHILD FARE IS NOT A DISCOUNT THIS APP MAY INVENT. The design asked for
 *    adults and children separately. Children are counted - they take seats -
 *    but no operator here has stated a child fare, so the price line says
 *    that plainly rather than quietly charging a child the adult rate.
 *
 * THE APP TAKES NO MONEY. Searching holds nothing; the fare is paid to the
 * boat at the pier, which is what the sailing's own words say downstream.
 */

import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import {
  islandDateKey, pierName,
  type Bilingual, type BoatPay, type BoatPier, type CrossingOnDay,
} from '@chivago/core';
import { api } from '../../api/client.ts';
import { Body, Heading, Label } from '../../components/Type.tsx';
import { PayChoice } from './BoatTicket.tsx';
import { Button } from '../../components/Button.tsx';
import { color, radius, shadow } from '../../theme/index.ts';
import { t } from '../../i18n/locale.ts';

/** How many days ahead the chips offer. The server's own ceiling is far higher. */
const DAYS_ON_OFFER = 14;

/**
 * Seats below which the number is worth shouting about.
 *
 * The design had an orange "เหลือ 5 ที่นั่ง" badge. Five is the design's
 * number and it is as good as any: the point of the badge is that a traveller
 * deciding between two sailings should know when one of them is nearly gone.
 */
const NEARLY_GONE = 6;

type Trip = 'one-way' | 'return';

export function BoatSearch({ areaKey, onBack, onToast }: {
  areaKey: string;
  onBack: () => void;
  onToast: (message: string) => void;
}) {
  const [trip, setTrip] = React.useState<Trip>('one-way');
  const [date, setDate] = React.useState(() => islandDateKey(new Date()));
  const [backDate, setBackDate] = React.useState(() => islandDateKey(new Date()));
  const [adults, setAdults] = React.useState(1);
  const [kids, setKids] = React.useState(0);

  const [out, setOut] = React.useState<Found | null>(null);
  const [back, setBack] = React.useState<Found | null>(null);
  const [busy, setBusy] = React.useState(false);

  const people = adults + kids;

  const search = async () => {
    setBusy(true);
    setOut(null);
    setBack(null);
    const first = await lookUp(date);
    setOut(first);
    /*
      The return leg is a SECOND question about a different day, asked only
      when there is one. Asking both at once and showing one list would merge
      two days into a timetable that is true of neither.
    */
    if (trip === 'return') setBack(await lookUp(backDate));
    setBusy(false);
  };

  const lookUp = async (day: string): Promise<Found> => {
    const res = await api.boatsOnDay(areaKey, day);
    /*
      The server's own words. A bad or past date comes back as a refusal with
      a reason, and that reason is the useful thing to show: "that day has
      passed" is not the same screen as "nothing sails that day".
    */
    if (!res.ok) return { day, refused: res.serverMessage ?? res.error, crossings: [], piers: [] };
    /*
      The day the SERVER answered about, not the one asked for. They are the
      same today, but a hold is filed against this date, and the authority on
      what day these sailings belong to is the answer, not the question.
    */
    return { day: res.data.date, refused: null, crossings: res.data.crossings, piers: res.data.piers };
  };

  return (
    <View style={{ gap: 14, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
      <View style={{ borderRadius: 18, padding: 14, gap: 12, backgroundColor: color.neutral100, ...shadow.sm }}>
        <Label>{t({ en: 'Find a boat', th: 'ค้นหาเที่ยวเรือ', zh: '查找船班' })}</Label>

        <Choice
          value={trip}
          onChange={setTrip}
          options={[
            { key: 'one-way', words: { en: 'One way', th: 'เที่ยวเดียว', zh: '单程' } },
            { key: 'return', words: { en: 'Return', th: 'ไป-กลับ', zh: '往返' } },
          ]}
        />

        <Days
          label={{ en: 'Going out', th: 'วันที่เดินทางไป', zh: '去程日期' }}
          value={date}
          onChange={setDate}
        />
        {trip === 'return' ? (
          <Days
            label={{ en: 'Coming back', th: 'วันที่เดินทางกลับ', zh: '回程日期' }}
            value={backDate}
            onChange={setBackDate}
          />
        ) : null}

        <View style={{ gap: 8 }}>
          <Label size={11} tracking={0.08}>
            {t({ en: 'Who is going', th: 'ผู้เดินทาง', zh: '出行人数' })}
          </Label>
          <Count
            words={{ en: 'Adults', th: 'ผู้ใหญ่', zh: '成人' }}
            value={adults}
            onChange={setAdults}
            least={1}
          />
          <Count
            words={{ en: 'Children', th: 'เด็ก', zh: '儿童' }}
            value={kids}
            onChange={setKids}
            least={0}
          />
        </View>

        <Button
          label="Find sailings" thai="ค้นหาเที่ยวเรือ" chinese="查找船班"
          busy={busy}
          onPress={() => { void search(); }}
        />
      </View>

      {out ? (
        <Results
          found={out} people={people} kids={kids} onToast={onToast}
          onHeld={() => { void lookUp(out.day).then(setOut); }}
        />
      ) : null}
      {back ? (
        <Results
          found={back} people={people} kids={kids} onToast={onToast} returning
          onHeld={() => { void lookUp(back.day).then(setBack); }}
        />
      ) : null}

      <Button
        label="Back" thai="ย้อนกลับ" chinese="返回"
        variant="secondary"
        onPress={onBack}
      />
    </View>
  );
}

interface Found {
  day: string;
  /** The server's reason, when it refused. Never shown as an empty day. */
  refused: string | null;
  crossings: CrossingOnDay[];
  piers: BoatPier[];
}

function Results({ found, people, kids, onHeld, onToast, returning }: {
  found: Found;
  people: number;
  kids: number;
  /** Read this day again once seats have been taken off it. */
  onHeld: () => void;
  onToast: (message: string) => void;
  returning?: boolean;
}) {
  const heading = returning
    ? { en: 'Coming back', th: 'เที่ยวกลับ', zh: '回程' }
    : { en: 'Going out', th: 'เที่ยวไป', zh: '去程' };

  if (found.refused) {
    return (
      <View style={{ borderRadius: 18, padding: 14, gap: 6, backgroundColor: color.neutral100, ...shadow.sm }}>
        <Label>{t(heading)}</Label>
        <Body size={14} colour={color.neutral800}>{found.refused}</Body>
      </View>
    );
  }

  const sailing = found.crossings.filter((c) => c.sailings.length > 0);

  return (
    <View style={{ gap: 10 }}>
      <View style={{ gap: 2 }}>
        <Label>{t(heading)}</Label>
        <Body size={13} colour={color.neutral700}>
          {t({
            en: `${found.day} · ${people} ${people === 1 ? 'person' : 'people'}`,
            th: `${found.day} · ${people} คน`,
            zh: `${found.day} · ${people} 人`,
          })}
        </Body>
      </View>

      {sailing.length === 0 ? (
        <View style={{ borderRadius: 18, padding: 14, backgroundColor: color.neutral100, ...shadow.sm }}>
          <Body size={14} colour={color.neutral800}>
            {t({
              en: 'No operator has stated a sailing on this day. That is what is known, not that no boat runs - ask at the pier.',
              th: 'ยังไม่มีผู้ประกอบการแจ้งรอบเรือของวันนี้ ไม่ได้แปลว่าไม่มีเรือ แต่แปลว่ายังไม่มีใครแจ้ง สอบถามที่ท่าเรือได้',
              zh: '当天尚无船家公布班次。这表示无人公布，而非没有船；可到码头询问。',
            })}
          </Body>
        </View>
      ) : null}

      {sailing.map((c) => (
        <Route
          key={c.crossing.id} found={found} on={c}
          kids={kids} people={people} onHeld={onHeld} onToast={onToast}
        />
      ))}
    </View>
  );
}

function Route({ found, on, kids, people, onHeld, onToast }: {
  found: Found;
  on: CrossingOnDay;
  kids: number;
  /** Adults and children together: what a hold actually counts. */
  people: number;
  /** Read the day again, once seats have actually been taken off it. */
  onHeld: () => void;
  onToast: (message: string) => void;
}) {
  const from = found.piers.find((p) => p.id === on.crossing.fromPierId);
  const to = found.piers.find((p) => p.id === on.crossing.toPierId);
  const fare = on.crossing.fare?.value ?? null;

  /** How this traveller will pay, when the boat takes more than one way. */
  const [pay, setPay] = React.useState<BoatPay>(on.boat?.pays[0] ?? 'cash');
  /** The sailing a request is in flight for, so only its own button spins. */
  const [working, setWorking] = React.useState<string | null>(null);
  /*
    The server's last word, PER SAILING and kept on the page rather than
    flashed in a toast. Most of what comes back here is not a failure - "you
    already hold seats on that sailing" is the server telling the traveller
    something true - so it reads as a line under the sailing it is about.
  */
  const [said, setSaid] = React.useState<Record<string, Bilingual>>({});
  /** Sailings this traveller now holds seats on, so the button stops offering. */
  const [held, setHeld] = React.useState<string[]>([]);

  const askFor = async (at: string) => {
    setWorking(at);
    const res = await api.holdSeats(
      on.crossing.id, found.day, at, people,
      /* A boat that registered itself must be told how it will be paid. */
      on.boat ? pay : undefined,
    );
    setWorking(null);
    if (!res.ok) { onToast(res.serverMessage ?? res.error); return; }
    /*
      `says` arrives whether or not a hold was made, and is the sentence that
      carries "pay at the pier". A refusal has `hold: null` and still says
      why, so both are shown the same way.
    */
    setSaid((s) => ({ ...s, [at]: res.data.says }));
    if (res.data.hold) {
      setHeld((h) => [...h, at]);
      /*
        The seat counts on screen were read before these seats were taken.
        Leaving them would show a figure that is no longer true of any
        sailing on the page, so the day is read again rather than guessed at
        by subtracting locally.
      */
      onHeld();
    }
  };

  return (
    <View style={{ borderRadius: 18, padding: 14, gap: 10, backgroundColor: color.neutral100, ...shadow.sm }}>
      <View style={{ gap: 2 }}>
        <Label>
          {from && to ? `${t(pierName(from))} → ${t(pierName(to))}` : on.crossing.id}
        </Label>
        {on.boat?.name ? (
          <Body size={13} colour={color.neutral700}>{on.boat.name}</Body>
        ) : null}
      </View>

      {on.sailings.map((s) => (
        <View
          key={s.at}
          style={{
            borderRadius: radius.sm, borderWidth: 1, borderColor: color.neutral300,
            backgroundColor: color.bg, padding: 12, gap: 4,
          }}
        >
          <Heading size={18} colour={color.neutral900}>
            {s.arrives ? `${s.at} → ${s.arrives}` : s.at}
          </Heading>

          {s.minutes === null ? (
            <Body size={13} colour={color.neutral700}>
              {t({
                en: 'Nobody has stated how long the crossing takes.',
                th: 'ยังไม่มีใครแจ้งว่าข้ามฟากใช้เวลาเท่าไร',
                zh: '尚无人公布航程需时多久。',
              })}
            </Body>
          ) : (
            <Body size={13} colour={color.neutral700}>
              {t({
                en: `${s.minutes} minutes`, th: `ใช้เวลา ${s.minutes} นาที`, zh: `约 ${s.minutes} 分钟`,
              })}
            </Body>
          )}

          <Seats left={s.seatsLeft} />

          {fare ? (
            <Body size={13} colour={color.neutral800}>
              {t({
                en: `฿${fare.adultThb} per adult`,
                th: `ผู้ใหญ่ท่านละ ${fare.adultThb} บาท`,
                zh: `成人每位 ฿${fare.adultThb}`,
              })}
            </Body>
          ) : (
            <Body size={13} colour={color.neutral700}>
              {t({
                en: 'No fare has been stated for this crossing.',
                th: 'ยังไม่มีใครแจ้งค่าโดยสารของเส้นทางนี้',
                zh: '本航线尚未公布票价。',
              })}
            </Body>
          )}

          {/*
            The child line only appears when there IS a child aboard, and it
            says the fare is unstated rather than applying the adult one.
          */}
          {kids > 0 && fare && fare.childThb === null ? (
            <Body size={13} colour={color.neutral700}>
              {t({
                en: 'No child fare has been stated - ask the boat at the pier.',
                th: 'ยังไม่ได้แจ้งราคาเด็ก สอบถามกับเรือที่ท่าได้',
                zh: '尚未公布儿童票价，请在码头向船家询问。',
              })}
            </Body>
          ) : null}
          {kids > 0 && fare && fare.childThb !== null ? (
            <Body size={13} colour={color.neutral800}>
              {t({
                en: `฿${fare.childThb} per child`,
                th: `เด็กท่านละ ${fare.childThb} บาท`,
                zh: `儿童每位 ฿${fare.childThb}`,
              })}
            </Body>
          ) : null}

          {s.note ? <Body size={13} colour={color.neutral700}>{t(s.note)}</Body> : null}

          {/*
            A sailing with no seats left offers no button at all. A button
            that can only ever be refused is worse than no button: it reads
            as "try again" to somebody who should be looking at the 10:00.
          */}
          {s.seatsLeft === 0 ? null : held.includes(s.at) ? (
            <Body size={13} colour={color.brandDeep}>
              {t({
                en: 'You have asked for seats on this sailing.',
                th: 'คุณขอที่นั่งของรอบนี้ไว้แล้ว',
                zh: '您已申请本班次的座位。',
              })}
            </Body>
          ) : (
            <Button
              label={`Take this sailing · ${people} ${people === 1 ? 'seat' : 'seats'}`}
              thai={`เลือกเที่ยวนี้ · ${people} ที่นั่ง`}
              chinese={`选择本班次 · ${people} 个座位`}
              busy={working === s.at}
              onPress={() => { void askFor(s.at); }}
            />
          )}

          {/*
            The server's own sentence, under the sailing it is about. It is
            where "pay the boat at the pier" is written, so the screen renders
            it rather than composing its own version.
          */}
          {said[s.at] ? (
            <Body size={13} colour={color.neutral800}>{t(said[s.at]!)}</Body>
          ) : null}
        </View>
      ))}

      {/* Only when this boat takes more than one way; PayChoice draws nothing otherwise. */}
      {on.boat ? <PayChoice pays={on.boat.pays} value={pay} onChange={setPay} /> : null}

      <Body size={13} colour={color.neutral700}>
        {t({
          en: 'Asking holds seats; it does not pay for them. ChivarGo never takes the money - you pay the boat.',
          th: 'การขอที่นั่งเป็นการกันที่ไว้ ยังไม่ใช่การจ่ายเงิน ChivarGo ไม่ได้รับเงิน คุณจ่ายให้เรือเอง',
          zh: '申请只是保留座位，并非付款。ChivarGo 不经手款项，您直接付给船家。',
        })}
      </Body>
    </View>
  );
}

/**
 * What is left on one sailing.
 *
 * Null is its own sentence. See rule 2 at the top of this file: the one thing
 * this must never render is a figure for a boat nobody counted.
 */
function Seats({ left }: { left: number | null }) {
  if (left === null) {
    return (
      <Body size={13} colour={color.neutral700}>
        {t({
          en: 'Seats are not counted on this boat - ask at the pier.',
          th: 'เรือลำนี้ยังไม่ได้แจ้งจำนวนที่นั่ง สอบถามที่ท่าเรือได้',
          zh: '本船未公布座位数，请到码头询问。',
        })}
      </Body>
    );
  }
  if (left === 0) {
    return (
      <Body size={13} colour={color.coralDeep}>
        {t({ en: 'Full', th: 'เต็มแล้ว', zh: '已满' })}
      </Body>
    );
  }
  return (
    <Body size={13} colour={left < NEARLY_GONE ? color.coralDeep : color.neutral800}>
      {left < NEARLY_GONE
        ? t({ en: `Only ${left} seats left`, th: `เหลือ ${left} ที่นั่ง`, zh: `仅剩 ${left} 个座位` })
        : t({ en: `${left} seats left`, th: `ที่นั่งว่าง ${left} ที่`, zh: `剩余 ${left} 个座位` })}
    </Body>
  );
}

/** Two words, one chosen. The design's one-way / return pair. */
function Choice<K extends string>({ value, onChange, options }: {
  value: K;
  onChange: (key: K) => void;
  options: { key: K; words: { en: string; th: string; zh: string } }[];
}) {
  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable
            key={o.key}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={t(o.words)}
            onPress={() => onChange(o.key)}
            style={{
              flex: 1, minHeight: 44, borderRadius: radius.sm, borderWidth: 1,
              alignItems: 'center', justifyContent: 'center',
              borderColor: on ? color.brand : color.neutral300,
              backgroundColor: on ? color.brandSoft : color.bg,
            }}
          >
            <Body size={14} colour={on ? color.brandDeep : color.neutral800}>{t(o.words)}</Body>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * The next fortnight as chips, instead of a typed date.
 *
 * A typed `YYYY-MM-DD` is the one field in this folder people get wrong, and
 * a wrong date here is indistinguishable on screen from a quiet day. Chips
 * cannot be mistyped, and they cannot ask for a day that has already gone.
 */
function Days({ label, value, onChange }: {
  label: { en: string; th: string; zh: string };
  value: string;
  onChange: (day: string) => void;
}) {
  const days = React.useMemo(() => {
    const now = Date.now();
    return Array.from({ length: DAYS_ON_OFFER }, (_, i) => islandDateKey(new Date(now + i * 86_400_000)));
  }, []);

  return (
    <View style={{ gap: 6 }}>
      <Label size={11} tracking={0.08}>{t(label)}</Label>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {days.map((day, i) => {
          const on = day === value;
          return (
            <Pressable
              key={day}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${t(label)} ${day}`}
              onPress={() => onChange(day)}
              style={{
                minHeight: 44, paddingHorizontal: 14, borderRadius: radius.sm, borderWidth: 1,
                alignItems: 'center', justifyContent: 'center',
                borderColor: on ? color.brand : color.neutral300,
                backgroundColor: on ? color.brandSoft : color.bg,
              }}
            >
              <Body size={13} colour={on ? color.brandDeep : color.neutral800}>
                {i === 0
                  ? t({ en: 'Today', th: 'วันนี้', zh: '今天' })
                  : i === 1
                    ? t({ en: 'Tomorrow', th: 'พรุ่งนี้', zh: '明天' })
                    : day.slice(5)}
              </Body>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

/** One up, one down, never below `least`. */
function Count({ words, value, onChange, least }: {
  words: { en: string; th: string; zh: string };
  value: number;
  onChange: (n: number) => void;
  least: number;
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
      <Body size={14} colour={color.neutral800}>{t(words)}</Body>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Step
          label={`${t(words)} −`}
          sign="−"
          disabled={value <= least}
          onPress={() => onChange(value - 1)}
        />
        <Heading size={16} colour={color.neutral900}>{String(value)}</Heading>
        <Step label={`${t(words)} +`} sign="+" disabled={false} onPress={() => onChange(value + 1)} />
      </View>
    </View>
  );
}

function Step({ label, sign, disabled, onPress }: {
  label: string;
  sign: string;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{
        width: 44, height: 44, borderRadius: radius.sm, borderWidth: 1,
        alignItems: 'center', justifyContent: 'center',
        borderColor: color.neutral300,
        backgroundColor: disabled ? color.neutral100 : color.bg,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <Heading size={18} colour={color.neutral900}>{sign}</Heading>
    </Pressable>
  );
}
