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
  type Bilingual, type BoatPay, type BoatPier, type CrossingOnDay, type SeatHold,
} from '@chivago/core';
import { api } from '../../api/client.ts';
import { Body, Heading, Label } from '../../components/Type.tsx';
import { BoatTicket, PayChoice } from './BoatTicket.tsx';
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
  /** The sailing being confirmed. Nothing is held until this screen says so. */
  const [chosen, setChosen] = React.useState<{ found: Found; on: CrossingOnDay; at: string } | null>(null);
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

  /*
    Step three. Choosing a sailing no longer holds it: what it costs and how
    it gets paid for were decided on a strip of a row the traveller had
    already scrolled past, and the total was never shown at all. The choice
    opens this instead, and the hold is taken here, after the money has been
    read.
  */
  if (chosen) {
    return (
      <Confirm
        found={chosen.found}
        on={chosen.on}
        at={chosen.at}
        adults={adults}
        kids={kids}
        onToast={onToast}
        onBack={() => {
          /*
            The seat counts behind this screen were read before these seats
            were taken, so the day is read again on the way out rather than
            guessed at by subtracting locally.
          */
          const day = chosen.found.day;
          setChosen(null);
          void lookUp(day).then((f) => { if (f.day === out?.day) setOut(f); else setBack(f); });
        }}
      />
    );
  }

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
          found={out} people={people} kids={kids}
          onChoose={(on, at) => setChosen({ found: out, on, at })}
          onNextDay={() => {
            /* Move the chip too, so the form agrees with what is on screen. */
            const next = dayAfter(out.day);
            setDate(next);
            setBusy(true);
            void lookUp(next).then(setOut).finally(() => setBusy(false));
          }}
        />
      ) : null}
      {back ? (
        <Results
          found={back} people={people} kids={kids} returning
          onChoose={(on, at) => setChosen({ found: back, on, at })}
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

/**
 * The island day after this one.
 *
 * Noon UTC+5 keeps the arithmetic away from both midnights, the same margin
 * `sailingsOnDay` takes in core.
 */
function dayAfter(dateKey: string): string {
  return islandDateKey(new Date(new Date(`${dateKey}T05:00:00Z`).getTime() + 86_400_000));
}

interface Found {
  day: string;
  /** The server's reason, when it refused. Never shown as an empty day. */
  refused: string | null;
  crossings: CrossingOnDay[];
  piers: BoatPier[];
}

function Results({ found, people, kids, onChoose, onNextDay, returning }: {
  found: Found;
  people: number;
  kids: number;
  /** Carry a chosen sailing to the confirm step. */
  onChoose: (on: CrossingOnDay, at: string) => void;
  /** Move the search to the next day, when today's boats have all gone. */
  onNextDay?: () => void;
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
  /* Departures this day had that are now behind us, across every crossing. */
  const gone = found.crossings.reduce((n, c) => n + c.gone, 0);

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
        <View style={{ borderRadius: 18, padding: 14, gap: 10, backgroundColor: color.neutral100, ...shadow.sm }}>
          {/*
            Two different empty days, and they send the traveller to different
            places. "The boats have gone" means come back tomorrow; "nobody
            has stated one" means ask at the pier. Saying the second when the
            first is true - which is what this screen did after 18:00 - reads
            as "there is no ferry to Ko Sichang", which is false.
          */}
          {gone > 0 ? (
            <>
              <Body size={14} colour={color.neutral800}>
                {t({
                  en: `Today's boats have all left - ${gone} sailings, the last one gone.`,
                  th: `เรือของวันนี้ออกครบแล้ว ทั้งหมด ${gone} รอบ`,
                  zh: `今天的船都已开出，共 ${gone} 班。`,
                })}
              </Body>
              {onNextDay ? (
                <Button
                  label="Look at tomorrow" thai="ดูเที่ยวเรือพรุ่งนี้" chinese="查看明天的船班"
                  variant="secondary"
                  onPress={onNextDay}
                />
              ) : null}
            </>
          ) : (
            <Body size={14} colour={color.neutral800}>
              {t({
                en: 'No operator has stated a sailing on this day. That is what is known, not that no boat runs - ask at the pier.',
                th: 'ยังไม่มีผู้ประกอบการแจ้งรอบเรือของวันนี้ ไม่ได้แปลว่าไม่มีเรือ แต่แปลว่ายังไม่มีใครแจ้ง สอบถามที่ท่าเรือได้',
                zh: '当天尚无船家公布班次。这表示无人公布，而非没有船；可到码头询问。',
              })}
            </Body>
          )}
        </View>
      ) : null}

      {sailing.map((c) => (
        <Route
          key={c.crossing.id} found={found} on={c}
          kids={kids} people={people} onChoose={(at) => onChoose(c, at)}
        />
      ))}
    </View>
  );
}

function Route({ found, on, kids, people, onChoose }: {
  found: Found;
  on: CrossingOnDay;
  kids: number;
  /** Adults and children together: what a hold actually counts. */
  people: number;
  /** Hand this sailing to the confirm step. Nothing is held from here. */
  onChoose: (at: string) => void;
}) {
  const from = found.piers.find((p) => p.id === on.crossing.fromPierId);
  const to = found.piers.find((p) => p.id === on.crossing.toPierId);
  const fare = on.crossing.fare?.value ?? null;
  /*
    Facts that belong to the CROSSING, not to the sailing: how long it takes,
    what it costs, whether seats are counted. They used to be reprinted under
    every departure, so a day with twelve sailings said "45 minutes" twelve
    times and the times themselves - the only thing that differed - were
    buried. They are stated once up here now.

    The duration is only lifted when every sailing agrees on it. The type
    allows them to differ, and a single figure over a list that disagrees
    would be a lie told for tidiness.
  */
  const everyMinute = on.sailings.map((s) => s.minutes);
  const sharedMinutes = everyMinute.length > 0 && everyMinute.every((m) => m === everyMinute[0])
    ? everyMinute[0]
    : null;
  const uncounted = on.sailings.length > 0 && on.sailings.every((s) => s.seatsLeft === null);

  const facts: string[] = [];
  if (sharedMinutes !== null) {
    facts.push(t({
      en: `${sharedMinutes} minutes`, th: `ใช้เวลา ${sharedMinutes} นาที`, zh: `约 ${sharedMinutes} 分钟`,
    }));
  }
  if (fare) {
    facts.push(t({
      en: `฿${fare.adultThb} per adult`,
      th: `ผู้ใหญ่ ${fare.adultThb} บาท`,
      zh: `成人 ฿${fare.adultThb}`,
    }));
    if (kids > 0 && fare.childThb !== null) {
      facts.push(t({
        en: `฿${fare.childThb} per child`, th: `เด็ก ${fare.childThb} บาท`, zh: `儿童 ฿${fare.childThb}`,
      }));
    }
  }

  return (
    <View style={{ borderRadius: 18, padding: 14, gap: 10, backgroundColor: color.neutral100, ...shadow.sm }}>
      <View style={{ gap: 2 }}>
        <Label>
          {from && to ? `${t(pierName(from))} → ${t(pierName(to))}` : on.crossing.id}
        </Label>
        {on.boat?.name ? (
          <Body size={13} colour={color.neutral700}>{on.boat.name}</Body>
        ) : null}
        {facts.length > 0 ? (
          <Body size={13} colour={color.neutral800}>{facts.join(' · ')}</Body>
        ) : null}
      </View>

      {/*
        The things nobody has stated. They are warnings, not details, so they
        sit apart from the facts line rather than being punctuated into it.
      */}
      {sharedMinutes === null && on.sailings.length > 0 ? (
        <Body size={13} colour={color.neutral700}>
          {t({
            en: 'Nobody has stated how long the crossing takes.',
            th: 'ยังไม่มีใครแจ้งว่าข้ามฟากใช้เวลาเท่าไร',
            zh: '尚无人公布航程需时多久。',
          })}
        </Body>
      ) : null}
      {!fare ? (
        <Body size={13} colour={color.neutral700}>
          {t({
            en: 'No fare has been stated for this crossing.',
            th: 'ยังไม่มีใครแจ้งค่าโดยสารของเส้นทางนี้',
            zh: '本航线尚未公布票价。',
          })}
        </Body>
      ) : null}
      {kids > 0 && fare && fare.childThb === null ? (
        <Body size={13} colour={color.neutral700}>
          {t({
            en: 'No child fare has been stated - ask the boat at the pier.',
            th: 'ยังไม่ได้แจ้งราคาเด็ก สอบถามกับเรือที่ท่าได้',
            zh: '尚未公布儿童票价，请在码头向船家询问。',
          })}
        </Body>
      ) : null}
      {uncounted ? (
        <Body size={13} colour={color.neutral700}>
          {t({
            en: 'Seats are not counted on this boat - ask at the pier.',
            th: 'เรือลำนี้ยังไม่ได้แจ้งจำนวนที่นั่ง สอบถามที่ท่าเรือได้',
            zh: '本船未公布座位数，请到码头询问。',
          })}
        </Body>
      ) : null}

      {on.sailings.map((s) => (
        <View
          key={s.at}
          style={{
            borderRadius: radius.sm, borderWidth: 1, borderColor: color.neutral300,
            backgroundColor: color.bg, paddingVertical: 10, paddingHorizontal: 12, gap: 6,
          }}
        >
          {/*
            One line per departure: the time, what is left, and the way to take
            it. `flexWrap` lets the button drop under the time on a narrow
            phone rather than squeezing the clock.
          */}
          <View
            style={{
              flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center',
              justifyContent: 'space-between', gap: 8,
            }}
          >
            <View style={{ gap: 2 }}>
              <Heading size={18} colour={color.neutral900}>
                {s.arrives ? `${s.at} → ${s.arrives}` : s.at}
              </Heading>
              {/* Only what this one sailing says. The boat-wide note is above. */}
              {uncounted ? null : <Seats left={s.seatsLeft} />}
            </View>

            {s.seatsLeft === 0 ? null : (
              <Button
                label="Take this" thai="เลือกเที่ยวนี้" chinese="选择本班次"
                height={40}
                icon={null}
                style={{ flexGrow: 0, paddingHorizontal: 18 }}
                accessibilityLabel={`Take the ${s.at} sailing for ${people} ${people === 1 ? 'seat' : 'seats'}`}
                onPress={() => onChoose(s.at)}
              />
            )}
          </View>

          {s.note ? <Body size={13} colour={color.neutral700}>{t(s.note)}</Body> : null}
        </View>
      ))}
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

/**
 * Step three: what this comes to, and how the boat gets paid.
 *
 * Drawn from the mockup of 25 December, with one deliberate departure. The
 * mockup offers "ชำระออนไลน์ (บัตรเครดิต/เดบิต)" and a PromptPay QR beside
 * it, and ChivarGo has neither: there is no payment gateway, the app takes
 * no money, and the project's own rules forbid opening one without a
 * configured gateway. So the money section says how the traveller will pay
 * THE BOAT - cash at the pier, or PromptPay to the boat's own number, which
 * is what the rest of this app already does. The QR here is the boarding
 * ticket the seller scans, not a receipt for a payment nobody took.
 */
function Confirm({ found, on, at, adults, kids, onBack, onToast }: {
  found: Found;
  on: CrossingOnDay;
  at: string;
  adults: number;
  kids: number;
  onBack: () => void;
  onToast: (message: string) => void;
}) {
  const people = adults + kids;
  const from = found.piers.find((p) => p.id === on.crossing.fromPierId);
  const to = found.piers.find((p) => p.id === on.crossing.toPierId);
  const fare = on.crossing.fare?.value ?? null;
  const sail = on.sailings.find((s) => s.at === at) ?? null;

  const [pay, setPay] = React.useState<BoatPay>(on.boat?.pays[0] ?? 'cash');
  const [busy, setBusy] = React.useState(false);
  const [said, setSaid] = React.useState<Bilingual | null>(null);
  const [hold, setHold] = React.useState<SeatHold | null>(null);

  /*
    A total is only shown when every head aboard has a stated price. A child
    with no stated fare makes the sum unknowable, and adding the adult fare
    for them, or quietly leaving them out, would both put a number on this
    screen that the traveller could be asked to pay against.
  */
  const childUnpriced = kids > 0 && (!fare || fare.childThb === null);
  const total = fare && !childUnpriced
    ? fare.adultThb * adults + (fare.childThb ?? 0) * kids
    : null;

  const confirm = async () => {
    setBusy(true);
    const res = await api.holdSeats(
      on.crossing.id, found.day, at, people,
      /* A boat that registered itself must be told how it will be paid. */
      on.boat ? pay : undefined,
    );
    setBusy(false);
    if (!res.ok) { onToast(res.serverMessage ?? res.error); return; }
    setSaid(res.data.says);
    if (res.data.hold) setHold(res.data.hold);
  };

  const row = (label: Bilingual, value: string) => (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
      <Body size={13} colour={color.neutral700}>{t(label)}</Body>
      <Body size={13} colour={color.neutral900}>{value}</Body>
    </View>
  );

  return (
    <View style={{ gap: 14, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
      <Heading size={22} colour={color.neutral900}>
        {t({ en: 'Confirm your seats', th: 'ยืนยันการจอง', zh: '确认订座' })}
      </Heading>

      <View style={{ borderRadius: 18, padding: 14, gap: 8, backgroundColor: color.neutral100, ...shadow.sm }}>
        <Label>{t({ en: 'Your trip', th: 'สรุปการเดินทาง', zh: '行程摘要' })}</Label>
        {row(
          { en: 'Route', th: 'เส้นทาง', zh: '航线' },
          from && to ? `${t(pierName(from))} → ${t(pierName(to))}` : on.crossing.id,
        )}
        {row({ en: 'Date', th: 'วันเดินทาง', zh: '出行日期' }, found.day)}
        {row(
          { en: 'Time', th: 'เวลาเรือ', zh: '船班时间' },
          sail?.arrives ? `${at} → ${sail.arrives}` : at,
        )}
        {sail?.minutes !== null && sail?.minutes !== undefined
          ? row(
              { en: 'Crossing', th: 'ใช้เวลา', zh: '航程' },
              t({ en: `${sail.minutes} minutes`, th: `${sail.minutes} นาที`, zh: `${sail.minutes} 分钟` }),
            )
          : null}
        {row(
          { en: 'Adults', th: 'ผู้ใหญ่', zh: '成人' },
          t({ en: `${adults}`, th: `${adults} คน`, zh: `${adults} 人` }),
        )}
        {kids > 0
          ? row({ en: 'Children', th: 'เด็ก', zh: '儿童' }, t({ en: `${kids}`, th: `${kids} คน`, zh: `${kids} 人` }))
          : null}
      </View>

      <View style={{ borderRadius: 18, padding: 14, gap: 10, backgroundColor: color.neutral100, ...shadow.sm }}>
        <Label>{t({ en: 'What it costs', th: 'ค่าโดยสาร', zh: '票价' })}</Label>
        {total !== null ? (
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
            <Body size={14} colour={color.neutral800}>
              {t({ en: 'Total', th: 'ราคารวม', zh: '合计' })}
            </Body>
            <Heading size={22} colour={color.brandDeep}>
              {t({ en: `฿${total}`, th: `${total} บาท`, zh: `฿${total}` })}
            </Heading>
          </View>
        ) : (
          <Body size={13} colour={color.neutral700}>
            {childUnpriced && fare
              ? t({
                  en: 'No child fare has been stated, so the total cannot be worked out here - ask the boat at the pier.',
                  th: 'ยังไม่ได้แจ้งราคาเด็ก จึงคิดราคารวมให้ไม่ได้ สอบถามกับเรือที่ท่า',
                  zh: '尚未公布儿童票价，无法在此计算合计，请在码头向船家询问。',
                })
              : t({
                  en: 'No fare has been stated for this crossing - ask the boat at the pier.',
                  th: 'ยังไม่มีใครแจ้งค่าโดยสารของเส้นทางนี้ สอบถามกับเรือที่ท่า',
                  zh: '本航线尚未公布票价，请在码头向船家询问。',
                })}
          </Body>
        )}

        {/* Only when this boat takes more than one way; PayChoice draws nothing otherwise. */}
        {on.boat ? <PayChoice pays={on.boat.pays} value={pay} onChange={setPay} /> : null}

        <Body size={13} colour={color.neutral700}>
          {t({
            en: 'ChivarGo never takes the money - you pay the boat. Confirming holds the seats; it does not pay for them.',
            th: 'ChivarGo ไม่ได้รับเงิน คุณจ่ายให้เรือเอง การยืนยันเป็นการกันที่นั่งไว้ ยังไม่ใช่การจ่ายเงิน',
            zh: 'ChivarGo 不经手款项，您直接付给船家。确认只是保留座位，并非付款。',
          })}
        </Body>
      </View>

      {/*
        The server's own sentence. It is where "pay at the pier" is written,
        and a refusal arrives the same way with no hold beside it, so both
        are rendered here rather than rephrased.
      */}
      {said ? (
        <View style={{ borderRadius: 18, padding: 14, backgroundColor: color.brandSoft }}>
          <Body size={14} colour={color.brandDeep}>{t(said)}</Body>
        </View>
      ) : null}

      {/* The boarding ticket and its QR, once seats are actually held. */}
      {hold ? <BoatTicket held={hold} /> : (
        <Button
          label="Confirm these seats" thai="ยืนยันการจอง" chinese="确认订座"
          busy={busy}
          onPress={() => { void confirm(); }}
        />
      )}

      <Button
        label="Back to the sailings" thai="กลับไปเลือกเที่ยวเรือ" chinese="返回选择船班"
        variant="secondary"
        onPress={onBack}
      />
    </View>
  );
}
