/**
 * The boats off this island, and a seat asked for on one. CHV-30.
 *
 * THIS SCREEN DOES NOT COMPOSE SENTENCES ABOUT BOATS. Every line that says
 * when a boat goes, who said so, and what holding a seat actually means
 * arrives from the server in `says`, written by `packages/core/src/boat.ts`.
 * It renders them. That is a rule, not a shortcut: those sentences carry
 * "nobody has said how many this boat takes, so this is a request" and "pay
 * at the pier", and a screen free to write its own would, sooner or later,
 * write a friendlier one. The friendlier one is the one that leaves somebody
 * at a pier holding a seat that was never held.
 *
 * AN AREA WITH NO CROSSINGS MUST NOT SAY "NO BOATS". Nobody has looked, which
 * is a different thing. Any pier that has been surveyed is still shown, with
 * its position, because that much is known and checkable.
 */

import React from 'react';
import { Linking, Pressable, ScrollView, View } from 'react-native';
import { Anchor, ArrowRight, Ship, Clock, MapPin, MessageCircle, Phone, Ticket, Users } from 'lucide-react-native';
import {
  SEATS_PER_HOLD_MAX, islandDateKey, registeredBoatIdOf, sayBoatKind,
  type Bilingual, type BoatPay, type BoatPier, type CrossingToday, type SeatHold,
  pierName, saySeat,
} from '@chivago/core';
import { CLIPS_DOOR_CLEAR } from '../components/ClipsDoor.tsx';
import { BackDoor } from '../components/BackDoor.tsx';
import { CharterAsk } from './boat/CharterAsk.tsx';
import { BoatSearch } from './boat/BoatSearch.tsx';
import { BoatTicket, PayChoice } from './boat/BoatTicket.tsx';
import { MyHires } from './boat/MyHires.tsx';
import { SeatPicker } from './boat/SeatPicker.tsx';
import { TravellerChats, TravellerThread } from './boat/Threads.tsx';
import { api } from '../api/client.ts';
import { PushHeader } from '../components/Shell.tsx';
import { Body, Heading, Label } from '../components/Type.tsx';
import { Button } from '../components/Button.tsx';
import { useArea } from '../state/area.ts';
import { useAsync } from '../state/store.tsx';
import { color, gutter, shadow } from '../theme/index.ts';
import { t } from '../i18n/locale.ts';

/** A card, as on the quest and campus pages. */
const CARD = 24;
/**
 * How large a party the picker may offer on one crossing.
 *
 * `SEATS_PER_HOLD_MAX` is a limit on the REQUEST and says nothing about the
 * boat, so it only ever applies on a boat nobody has counted. Where somebody
 * HAS counted, the seats actually left are the smaller, truer limit and win.
 * Never the other way round: offering a thirteenth seat on a boat with three
 * left would be the picker contradicting the one real number on the screen.
 */
const partyCeiling = (seatsLeft: number | null): number =>
  seatsLeft === null ? SEATS_PER_HOLD_MAX : Math.max(1, Math.min(seatsLeft, SEATS_PER_HOLD_MAX));

export function BoatScreen({ onBack, onToast, onOpenTrips, onOpenBack }: {
  onBack: () => void;
  onToast: (m: string) => void;
  /** The door to packages (CHV-31). Absent in tests that do not care. */
  onOpenTrips?: () => void;
  /** The door to "when do I leave for the boat back". */
  onOpenBack?: () => void;
}) {
  const area = useArea();
  const boats = useAsync(() => api.boats(area.key), [area.key]);
  const holds = useAsync(() => api.boatHolds(), []);
  const hires = useAsync(() => api.myCharterAsks(), []);
  const [working, setWorking] = React.useState<string | null>(null);
  /*
    A party PER CROSSING, not one for the screen. Two crossings on a page are
    two different decisions - the 09:30 with a friend and the 16:00 alone is
    an ordinary day - and a single shared number would silently carry one
    choice onto the other sailing.
  */
  const [party, setParty] = React.useState<Record<string, number>>({});
  /*
    The server's last word, kept so it can be shown where it belongs rather
    than flashed in a toast. A refusal here is usually not a failure - "you
    already hold seats on that sailing" is the server telling the traveller
    something true - so it reads as a line of text, not a red banner.
  */
  const [said, setSaid] = React.useState<Bilingual | null>(null);
  /*
    Seats tapped on the plan. Optional. Per SAILING: when the 08:00 leaves and
    the screen moves on to the 09:00, its seats are a different plan. A seat
    somebody else has since picked is dropped, so it shows as theirs.
  */
  const [picks, setPicks] = React.useState<Record<string, string[]>>({});
  const sailingKey = (today: CrossingToday) => `${today.crossing.id} ${today.next?.at ?? ''}`;
  const picksFor = (today: CrossingToday) =>
    (picks[sailingKey(today)] ?? []).filter((id) => !today.seatsPicked?.includes(id));
  /** How each registered boat will be paid, per crossing like the party. */
  const [pay, setPay] = React.useState<Record<string, BoatPay>>({});
  /**
   * The boat the traveller is talking to, if any. The thread opens in place
   * of the page rather than as a screen of its own, and Back returns here -
   * the crossing they were looking at is still where they left it.
   */
  const [chatWith, setChatWith] = React.useState<{ id: string; name: string } | null>(null);
  /** Whether the search for another day is open, in place of this page. */
  const [searching, setSearching] = React.useState(false);

  const title = t({ en: 'Boats', th: 'เรือ', zh: '船班' });
  const crossings = boats.data?.crossings ?? [];
  const piers = boats.data?.piers ?? [];

  const ask = async (today: CrossingToday, seats: number) => {
    const sailing = today.next;
    if (!sailing) return;
    setWorking(today.crossing.id);
    const res = await api.holdSeats(
      today.crossing.id, islandDateKey(new Date()), sailing.at, seats,
      today.boat ? pay[today.crossing.id] ?? 'cash' : undefined,
      picksFor(today),
    );
    setWorking(null);
    // A refusal arrives with `says` in the body; a transport failure does not.
    if (res.ok) {
      setSaid(res.data.says);
      if (res.data.hold) {
        setPicks((p) => ({ ...p, [sailingKey(today)]: [] }));
        holds.reload(); boats.reload();
      }
    } else {
      onToast(res.error);
      // The plan on screen is out of date: somebody picked one of these first.
      if (res.code === 'SEAT_TAKEN') {
        setPicks((p) => ({ ...p, [sailingKey(today)]: [] }));
        boats.reload();
      }
      // Somebody hired that sailing while the page was open. Show the one after it.
      if (res.code === 'SAILING_HIRED') boats.reload();
    }
  };

  const give = async (held: SeatHold) => {
    setWorking(held.id);
    const res = await api.cancelHold(held.id);
    setWorking(null);
    if (res.ok) { holds.reload(); boats.reload(); } else onToast(res.error);
  };

  if (chatWith) {
    return (
      <ScrollView style={{ flex: 1, backgroundColor: color.bg }} keyboardShouldPersistTaps="handled">
        <PushHeader context={title} onBack={onBack} />
        <View style={{ paddingHorizontal: gutter, paddingTop: 8, paddingBottom: CLIPS_DOOR_CLEAR, width: '100%', maxWidth: 760, alignSelf: 'center' }}>
          <TravellerThread boatId={chatWith.id} boatName={chatWith.name} onBack={() => setChatWith(null)} onToast={onToast} />
        </View>
      </ScrollView>
    );
  }

  /*
    Searching opens IN PLACE, the way the chat above does, so Back returns to
    the crossing the traveller was looking at. A page of its own would lose
    it, and "what sails on Tuesday" is usually asked while standing in front
    of today's answer.
  */
  if (searching) {
    return (
      <ScrollView style={{ flex: 1, backgroundColor: color.bg }} keyboardShouldPersistTaps="handled">
        <PushHeader context={title} onBack={onBack} />
        <View style={{ paddingHorizontal: gutter, paddingTop: 16, paddingBottom: CLIPS_DOOR_CLEAR, width: '100%', maxWidth: 760, alignSelf: 'center' }}>
          <BoatSearch areaKey={area.key} onBack={() => setSearching(false)} onToast={onToast} />
        </View>
      </ScrollView>
    );
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: color.bg }}>
      <PushHeader context={title} onBack={onBack} />
      <View style={{ paddingHorizontal: gutter, paddingTop: 16, paddingBottom: CLIPS_DOOR_CLEAR, width: '100%', maxWidth: 760, alignSelf: 'center' }}>
        <Heading size={26} tracking={-0.4}>{t(area.name)}</Heading>
        <BackDoor areaKey={area.key} onOpen={onOpenBack} />
        <MyHires
          hires={hires.data?.requests ?? []}
          onChanged={() => { hires.reload(); boats.reload(); }}
          onChat={setChatWith}
          onToast={onToast}
        />
        <View style={{ marginTop: 10 }}>
          <Button
            label="Find a boat on another day" thai="ค้นหาเที่ยวเรือวันอื่น" chinese="查找其他日期的船班"
            variant="secondary"
            onPress={() => setSearching(true)}
          />
        </View>

        {boats.loading ? (
          <Body size={14} colour={color.neutral700} style={{ marginTop: 10 }}>
            {t({ en: 'Reading…', th: 'กำลังอ่าน…', zh: '读取中…' })}
          </Body>
        ) : boats.error !== null ? (
          <Body size={14} colour={color.neutral700} style={{ marginTop: 10 }}>
            {t({
              en: 'Could not reach the boat information just now.',
              th: 'ติดต่อข้อมูลเรือไม่ได้ตอนนี้',
              zh: '当前无法获取船班信息。',
            })}
          </Body>
        ) : crossings.length === 0 ? (
          <NotSurveyedYet piers={piers} />
        ) : (
          crossings.map((today) => (
            <Crossing
              key={today.crossing.id}
              today={today}
              piers={piers}
              busy={working === today.crossing.id}
              seats={Math.min(party[today.crossing.id] ?? 1, partyCeiling(today.seatsLeft))}
              onSeats={(n) => {
                setParty((p) => ({ ...p, [today.crossing.id]: n }));
                setPicks((p) => ({ ...p, [sailingKey(today)]: picksFor(today).slice(0, n) }));
              }}
              picks={picksFor(today)}
              onPicks={(ids) => setPicks((p) => ({ ...p, [sailingKey(today)]: ids }))}
              pay={pay[today.crossing.id] ?? 'cash'}
              onPay={(next) => setPay((p) => ({ ...p, [today.crossing.id]: next }))}
              onAsk={(n) => { void ask(today, n); }}
              onChat={(boat) => setChatWith(boat)}
              onHired={hires.reload}
              onStale={boats.reload}
              onToast={onToast}
            />
          ))
        )}

        {said ? (
          <Body size={14} colour={color.text} style={{ marginTop: 14 }}>{t(said)}</Body>
        ) : null}

        <MyHolds holds={holds.data?.holds ?? []} busy={working} onGive={(held) => { void give(held); }} />

        <TravellerChats onOpen={(c) => setChatWith({ id: c.boatId, name: c.boatName })} />

        {/*
          The door to packages (CHV-31), and it is here rather than on Home
          because a package needs a seat before it is anything, and the seat
          is asked for on this page. Always shown, including with no holds:
          the screen it opens explains what a package is, which is more use
          to somebody who has not got one than a door that is not there.
        */}
        {onOpenTrips ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t({
              en: 'Ask for a boat and a place to stay together',
              th: 'ขอเรือพร้อมที่พักในครั้งเดียว',
              zh: '一次申请船票和住宿',
            })}
            onPress={onOpenTrips}
            style={({ pressed }) => ({
              marginTop: 26, minHeight: 44, borderRadius: 22, paddingHorizontal: 14,
              alignSelf: 'flex-start', justifyContent: 'center',
              backgroundColor: pressed ? color.bg : color.neutral100,
              borderWidth: 1, borderColor: color.neutral300,
            })}
          >
            <Body size={14} colour={color.neutral800}>
              {t({
                en: 'Ask for a boat and a place to stay together',
                th: 'ขอเรือพร้อมที่พักในครั้งเดียว',
                zh: '一次申请船票和住宿',
              })}
            </Body>
          </Pressable>
        ) : null}
      </View>
    </ScrollView>
  );
}

/**
 * The state this screen is in today, and the one it was hardest to word.
 *
 * "No boats today" would be a claim about the sea. What is true is narrower
 * and duller: nobody has been to the pier and written the times down. The
 * boats run - people take them every day - and this app has not looked yet.
 * Saying the second as if it were the first is how an app teaches people
 * that it knows things it does not.
 */
function NotSurveyedYet({ piers }: { piers: BoatPier[] }) {
  return (
    <View style={{ marginTop: 14, backgroundColor: color.surface, borderRadius: CARD, padding: 18, ...shadow.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Ship size={20} color={color.brand} strokeWidth={2.2} />
        <Label>{t({ en: 'Sailing times', th: 'เวลารอบเรือ', zh: '班次时间' })}</Label>
      </View>
      <Body size={14} colour={color.neutral700} style={{ marginTop: 8 }}>
        {t({
          en: 'The sailing times here have not been written down yet. Nobody from this team has been to the pier and asked, so this app has nothing to tell you about when the boats go.',
          th: 'เวลารอบเรือที่นี่ยังไม่ได้ถูกจดไว้ ยังไม่มีใครจากทีมนี้ไปถามที่ท่าเรือ แอปจึงยังบอกเวลาเรือไม่ได้',
          zh: '此处的班次时间尚未记录。本团队还没有到码头询问，因此应用暂时无法告知开船时间。',
        })}
      </Body>
      <Body size={14} colour={color.neutral700} style={{ marginTop: 8 }}>
        {t({
          en: 'Ask at the pier. The times on the pier’s own sign are the ones to trust.',
          th: 'ถามที่ท่าเรือได้เลย เวลาบนป้ายของท่าเรือคือเวลาที่เชื่อถือได้',
          zh: '请到码头询问。以码头告示牌上的时间为准。',
        })}
      </Body>

      {piers.length > 0 ? (
        <View style={{ marginTop: 14, gap: 8 }}>
          <Label>{t({ en: 'The pier', th: 'ท่าเรือ', zh: '码头' })}</Label>
          {piers.map((pier) => (
            <View key={pier.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Anchor size={16} color={color.neutral700} strokeWidth={2} />
              {/*
                A pier may be known only by its Thai name - `BoatPier.name.en`
                is nullable for exactly that reason. Falling back to the Thai
                is the honest answer; inventing a transliteration would be
                this screen making up a name nobody at the pier uses.
              */}
              <Body size={14}>
                {t(pierName(pier))}
              </Body>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** One crossing: when it goes, who said so, and what asking for a seat means. */
/**
 * WHICH WAY THIS BOAT GOES, AT THE TOP OF THE CARD.
 *
 * Two crossings landed on 12 Dec 2026 and the card carried no direction, so
 * both of them read "next stated sailing 15:00" and nothing on screen told a
 * reader which one left the mainland. On a crossing the direction is the
 * first thing you need and the most expensive thing to get wrong - the wrong
 * one is a boat going away from where you are standing.
 *
 * THE NAMES COME FROM THE PIERS THE SERVER SENT, never from the id. An id
 * like `pier-ko-loy` reads like a name and is not one: it is ours, not the
 * pier's. If either pier is missing from that list the line is left out
 * instead of guessed, because half a direction is worse than none.
 */
function Direction({ from, to }: { from: BoatPier | undefined; to: BoatPier | undefined }) {
  if (!from || !to) return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10, flexWrap: 'wrap' }}>
      <Body size={14} colour={color.text}>{t(pierName(from))}</Body>
      <ArrowRight size={15} color={color.neutral400} strokeWidth={2.4} />
      <Body size={14} colour={color.text}>{t(pierName(to))}</Body>
    </View>
  );
}

function Crossing({ today, piers, busy, seats, onSeats, picks, onPicks, pay, onPay, onAsk, onChat, onHired, onStale, onToast }: {
  today: CrossingToday; piers: BoatPier[]; busy: boolean; seats: number;
  onSeats: (n: number) => void; picks: string[]; onPicks: (ids: string[]) => void; pay: BoatPay; onPay: (pay: BoatPay) => void; onAsk: (n: number) => void;
  onChat: (boat: { id: string; name: string }) => void;
  /** A whole-boat ask was sent. */
  onHired: () => void;
  /** The boat has changed since this page was read. */
  onStale: () => void;
  onToast: (message: string) => void;
}) {
  /* Only a registered boat has somebody to answer; the catalogue's crossings have nobody. */
  const boatId = today.boat ? registeredBoatIdOf(today.crossing.id)?.boatId ?? null : null;
  const canAsk = today.bookability !== 'not-yet' && today.next !== null;
  const ceiling = partyCeiling(today.seatsLeft);
  const at = today.next?.at ?? '';

  return (
    <View style={{ marginTop: 14, backgroundColor: color.surface, borderRadius: CARD, padding: 18, ...shadow.sm }}>
      {/*
        A boat that registered itself names itself; the surveyed catalogue's
        crossings carry no operator name the team has checked, so they show none.
      */}
      {today.boat ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }}>
          <Ship size={18} color={color.brand} strokeWidth={2.2} />
          <Heading size={18} style={{ flex: 1 }}>{today.boat.name}</Heading>
          {boatId ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t({ en: `Message ${today.boat.name}`, th: `ส่งข้อความถึง ${today.boat.name}`, zh: `给 ${today.boat.name} 发消息` })}
              onPress={() => onChat({ id: boatId, name: today.boat!.name })}
              style={({ pressed }) => ({
                minHeight: 40, borderRadius: 20, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 6,
                backgroundColor: pressed ? color.brandSoft : color.neutral100, borderWidth: 1, borderColor: color.neutral300,
              })}
            >
              <MessageCircle size={16} color={color.brand} strokeWidth={2.2} />
              <Label size={10} colour={color.brand}>{t({ en: 'Message', th: 'แชท', zh: '聊天' })}</Label>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      <Direction
        from={piers.find((p) => p.id === today.crossing.fromPierId)}
        to={piers.find((p) => p.id === today.crossing.toPierId)}
      />
      {today.boat?.kind ? (
        <Body size={14} colour={color.neutral700} style={{ marginBottom: 10 }}>
          {t(sayBoatKind(today.boat.kind, today.crossing.crossingMinutes?.value ?? null))}
        </Body>
      ) : null}

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Clock size={18} color={color.brand} strokeWidth={2.2} />
        <Label>{t(today.says.departures)}</Label>
      </View>

      <FareAndSeller today={today} />

      {/*
        The seat line. A number ONLY when the server sent one: `seatsLeft` is
        null when nobody has counted the boat, and a "0 left" or a "plenty"
        in that case would both be this screen making something up.
      */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 }}>
        <Users size={16} color={color.neutral700} strokeWidth={2} />
        <Body size={14} colour={color.neutral700}>
          {today.seatsLeft === null
            ? t(today.says.holding)
            : today.boat
              ? t({
                en: `${today.seatsLeft} seats left.`,
                th: `เหลือ ${today.seatsLeft} ที่นั่ง`,
                zh: `剩余 ${today.seatsLeft} 个座位。`,
              })
              : t({
              en: `${today.seatsLeft} seats left. Pay at the pier.`,
              th: `เหลือ ${today.seatsLeft} ที่นั่ง จ่ายที่ท่าเรือ`,
              zh: `剩余 ${today.seatsLeft} 个座位。请在码头付款。`,
            })}
        </Body>
      </View>

      {/*
        A registered boat's own sentence: how booking it works, cash or the
        boat's PromptPay. The seat line above gives only the count for one.
      */}
      {today.boat && today.seatsLeft !== null ? (
        <Body size={13} colour={color.neutral700} style={{ marginTop: 6 }}>{t(today.says.holding)}</Body>
      ) : null}

      {/*
        Hiring the whole boat, where its owner priced one. Below the seats on
        purpose: most people want a seat, and a charter is the other question.
        An older server sends no `id`, and a boat not for hire sends no price,
        so this shows itself only where there is really something to ask for.
      */}
      {today.boat?.id && today.boat.wholeBoatThb ? (
        <View style={{ marginTop: 12 }}>
          <CharterAsk
            crossing={today.crossing}
            wholeBoatThb={today.boat.wholeBoatThb}
            onSent={onHired}
            onStale={onStale}
            onToast={onToast}
          />
        </View>
      ) : null}

      {canAsk ? (
        <>
          {today.boat ? <PayChoice pays={today.boat.pays} value={pay} onChange={onPay} /> : null}
          <Party
            at={at}
            seats={seats}
            ceiling={ceiling}
            onSeats={onSeats}
            /*
              Said ONLY where the ceiling is the request limit rather than a
              counted boat. On a counted boat the seats-left line above is
              already the true number and this would argue with it.
            */
            limitIsTheRequest={today.seatsLeft === null && seats >= ceiling}
          />
          {/* Sent only for a boat whose layout is known. */}
          {today.seatsPicked ? (
            <SeatPicker taken={today.seatsPicked} picks={picks} party={seats} onPicks={onPicks} />
          ) : null}
          <Button
            /*
              "a seat" at one, never "1 seats". The count also goes in the
              label rather than only in the picker, so the thing being
              pressed states what it is about to ask for.
            */
            label={seats === 1 ? `Hold a seat on the ${at}` : `Hold ${seats} seats on the ${at}`}
            thai={seats === 1 ? `ขอที่นั่งรอบ ${at}` : `ขอ ${seats} ที่นั่ง รอบ ${at}`}
            chinese={seats === 1 ? `预订 ${at} 班次座位` : `预订 ${at} 班次 ${seats} 个座位`}
            accessibilityLabel={seats === 1 ? `Hold a seat on the ${at}` : `Hold ${seats} seats on the ${at}`}
            busy={busy}
            onPress={() => onAsk(seats)}
            style={{ marginTop: 12 }}
          />
        </>
      ) : null}
    </View>
  );
}

/**
 * What it costs and who to ring, each only when somebody has stated it. An
 * unstated fare draws nothing: "fare unknown" on a boat people pay for every
 * day reads as a fault, and a guess is worse.
 */
function FareAndSeller({ today }: { today: CrossingToday }) {
  const { operator } = today;
  const seller = operator ? t(pierName(operator)) : '';
  return (
    <>
      {today.says.fare ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 }}>
          <Ticket size={16} color={color.neutral700} strokeWidth={2} />
          <Body size={14} colour={color.text} style={{ flex: 1 }}>{t(today.says.fare)}</Body>
        </View>
      ) : null}
      {operator ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t({
            en: `Call ${seller} ${operator.contact}`,
            th: `โทรหา ${seller} ${operator.contact}`,
            zh: `致电 ${seller} ${operator.contact}`,
          })}
          onPress={() => void Linking.openURL(`tel:${operator.contact.replace(/\D/g, '')}`)}
          style={({ pressed }) => ({
            flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, marginTop: 4, opacity: pressed ? 0.6 : 1,
          })}
        >
          <Phone size={16} color={color.brand} strokeWidth={2.2} />
          <View style={{ flex: 1 }}>
            <Body size={14} colour={color.text}>{seller}</Body>
            <Body size={14} colour={color.brand}>{operator.contact}</Body>
          </View>
        </Pressable>
      ) : null}
    </>
  );
}

/**
 * How many people, as a stepper rather than a field.
 *
 * A stepper and not a text field because the only valid answers are a short
 * run of small whole numbers, and because a field lets somebody type 40 and
 * read a refusal - the picker simply never offers the party the server would
 * turn down. The buttons name the sailing in their labels ("One more person
 * on the 16:00") so that a screen reader on a page with two crossings is
 * never ambiguous about which boat is being added to.
 */
function Party({ at, seats, ceiling, limitIsTheRequest, onSeats }: {
  at: string; seats: number; ceiling: number; limitIsTheRequest: boolean;
  onSeats: (n: number) => void;
}) {
  const step = (to: number) => onSeats(Math.max(1, Math.min(to, ceiling)));

  return (
    <View style={{ marginTop: 14 }}>
      <Label size={11} tracking={0.08} colour={color.neutral700}>
        {t({ en: 'How many people', th: 'กี่คน', zh: '几位' })}
      </Label>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 8 }}>
        <Step
          label={`One fewer person on the ${at}`}
          sign="−"
          disabled={seats <= 1}
          onPress={() => step(seats - 1)}
        />
        <Body size={14} style={{ minWidth: 28, textAlign: 'center' }}>{String(seats)}</Body>
        <Step
          label={`One more person on the ${at}`}
          sign="+"
          disabled={seats >= ceiling}
          onPress={() => step(seats + 1)}
        />
      </View>
      {limitIsTheRequest ? (
        /*
          THE SENTENCE THAT KEEPS TWELVE OFF THE BOAT. Nobody holds seats
          here, so the only honest thing twelve can be about is the request.
          Worded so it cannot be read as "the boat takes twelve".
        */
        <Body size={13} colour={color.neutral700} style={{ marginTop: 8 }}>
          {t({
            en: `You can ask for up to ${SEATS_PER_HOLD_MAX} people at a time. That is a limit on the request, not on the boat.`,
            th: `ขอได้ครั้งละไม่เกิน ${SEATS_PER_HOLD_MAX} คน เป็นข้อจำกัดของการขอ ไม่ใช่ของเรือ`,
            zh: `每次最多可请求 ${SEATS_PER_HOLD_MAX} 人。这是请求的上限，不是船的上限。`,
          })}
        </Body>
      ) : null}
    </View>
  );
}

/** One side of the stepper. Disabled rather than hidden, so the row never jumps. */
function Step({ label, sign, disabled, onPress }: {
  label: string; sign: string; disabled: boolean; onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center',
        backgroundColor: pressed && !disabled ? color.brandSoft : color.bg,
        borderWidth: 1, borderColor: disabled ? color.neutral200 : color.neutral300,
        opacity: disabled ? 0.45 : 1,
      })}
    >
      <Body size={14} colour={disabled ? color.neutral400 : color.text}>{sign}</Body>
    </Pressable>
  );
}

/** What this traveller has asked for, including what they have given back. */
function MyHolds({ holds, busy, onGive }: {
  holds: SeatHold[]; busy: string | null; onGive: (held: SeatHold) => void;
}) {
  if (holds.length === 0) return null;

  return (
    <View style={{ marginTop: 26 }}>
      <Label>{t({ en: 'Your seats', th: 'ที่นั่งของคุณ', zh: '你的座位' })}</Label>
      {holds.map((held) => {
        const open = held.status === 'open';
        return (
          <View
            key={held.id}
            style={{ marginTop: 10, backgroundColor: color.surface, borderRadius: CARD, padding: 16, ...shadow.sm }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <MapPin size={16} color={color.neutral700} strokeWidth={2} />
              <Label>{`${held.departDate} · ${held.departTime}`}</Label>
            </View>
            <Body size={14} colour={color.neutral700} style={{ marginTop: 6 }}>
              {!open
                ? t({ en: 'Cancelled.', th: 'ยกเลิกแล้ว', zh: '已取消。' })
                : held.ticket
                  /* A registered boat: how it is paid is on the ticket below. */
                  ? t({
                    en: `${held.seats} seats held on ${held.boat?.name ?? 'the boat'}.`,
                    th: `จองไว้ ${held.seats} ที่นั่ง กับ ${held.boat?.name ?? 'เรือ'}`,
                    zh: `已在 ${held.boat?.name ?? '船上'} 预订 ${held.seats} 个座位。`,
                  })
                : held.wasCounted
                  ? t({
                    en: `${held.seats} held. Pay at the pier.`,
                    th: `กันไว้ ${held.seats} ที่ จ่ายที่ท่าเรือ`,
                    zh: `已预留 ${held.seats} 个。请在码头付款。`,
                  })
                  /*
                      THE LINE THIS WHOLE TICKET TURNS ON. Nobody had counted
                      the boat when this was taken, so it was passed on as a
                      request - and it stays worded that way afterwards, even
                      once somebody surveys the boat, because what this person
                      was told is a fact about that moment. `was_counted` on
                      the row is what makes that possible.
                    */
                  : t({
                    en: `${held.seats} asked for — a request, not a held seat. Pay at the pier.`,
                    th: `ขอไว้ ${held.seats} ที่ — เป็นคำขอ ไม่ใช่ที่นั่งที่กันไว้แล้ว จ่ายที่ท่าเรือ`,
                    zh: `已请求 ${held.seats} 个 — 这是请求，而非已预留座位。请在码头付款。`,
                  })}
            </Body>
            {open && held.seatIds?.length ? (
              <Body size={14} colour={color.text} style={{ marginTop: 6 }}>
                {t({ en: 'Seats you would like: ', th: 'ที่นั่งที่อยากได้: ', zh: '想要的座位：' })}
                {held.seatIds.map((id) => t(saySeat(id))).join(' · ')}
              </Body>
            ) : null}
            <BoatTicket held={held} />
            {/*
              Giving seats back cannot give money back: the app never had it.
              Said before the button, for the one case where money may have moved.
            */}
            {open && !held.confirmedAt && held.pay === 'promptpay' ? (
              <Body size={13} colour={color.neutral700} style={{ marginTop: 10 }}>
                {t({
                  en: 'If you already transferred, talk to the seller before giving the seats back. ChivarGo never had the money, so it cannot refund it.',
                  th: 'ถ้าโอนไปแล้ว คุยกับคนขายตั๋วก่อนคืนที่นั่ง ChivarGo ไม่ได้ถือเงิน จึงคืนเงินให้ไม่ได้',
                  zh: '如果您已转账，请先联系售票员再退回座位。ChivarGo 从未经手这笔钱，无法退款。',
                })}
              </Body>
            ) : null}
            {open && !held.confirmedAt ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Cancel the ${held.departTime} on ${held.departDate}`}
                onPress={() => onGive(held)}
                disabled={busy === held.id}
                style={({ pressed }) => ({
                  marginTop: 12, minHeight: 44, borderRadius: 22, paddingHorizontal: 14,
                  alignSelf: 'flex-start', justifyContent: 'center',
                  backgroundColor: pressed ? color.bg : color.neutral100,
                  borderWidth: 1, borderColor: color.neutral300,
                })}
              >
                <Body size={14} colour={color.neutral800}>
                  {t({ en: 'Give the seats back', th: 'คืนที่นั่ง', zh: '退回座位' })}
                </Body>
              </Pressable>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}
