/**
 * A crossing and a place to stay, asked for as one trip. CHV-31.
 *
 * THIS SCREEN DOES NOT COMPOSE SENTENCES ABOUT PACKAGES. Every line that
 * says what a package is, and what happens when half of it ends, arrives
 * from the server in `says` - written by `packages/core/src/trip-bundle.ts`.
 * It renders them. `BoatScreen.tsx` keeps the same rule, and here it matters
 * more sharply, because these sentences carry the one thing a traveller must
 * not be wrong about: WHEN ONE HALF ENDS, THE OTHER IS STILL THEIRS, AND
 * STILL THEIRS TO CANCEL. A screen free to write its own would write the
 * friendly version - "trip cancelled" - and somebody would walk away from a
 * held seat believing they had given it back.
 *
 * NOTHING ON THIS SCREEN CANCELS A HALF, and there is no control that does.
 * Untying stops the two being read together and touches neither; giving
 * seats back is on the boat screen and withdrawing a question is on the
 * question. That split is the ticket's answer to "can half be cancelled" -
 * yes, through the half's own door - and the screen keeps it visible rather
 * than offering a tidier button that would do both at once.
 *
 * TWO WAYS TO A TRIP. The form (`trip/TripAskForm.tsx`) asks a boat and a
 * property in one press. Somebody who already did those separately ties any
 * seat to any open question below, and chooses which.
 */

import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { BedDouble, Ship, Unlink } from 'lucide-react-native';
import {
  BUNDLE_CANCELS_NEITHER_HALF, BUNDLE_IS_NOT_A_BOOKING,
  BOAT_CROSSINGS, goesToIsland, hasLeft, registeredBoatIdOf,
  type Bilingual, type SeatHold, type TravellerInquiry, type TripBundleView,
} from '@chivago/core';
import { api } from '../api/client.ts';
import { CLIPS_DOOR_CLEAR } from '../components/ClipsDoor.tsx';
import { PushHeader } from '../components/Shell.tsx';
import { Body, Heading, Label } from '../components/Type.tsx';
import { useAsync } from '../state/store.tsx';
import { Button } from '../components/Button.tsx';
import { useArea } from '../state/area.ts';
import { color, gutter, shadow } from '../theme/index.ts';
import { t } from '../i18n/locale.ts';
import { dayLabel } from './ask/days.ts';
import { TripAskForm, holdLine } from './trip/TripAskForm.tsx';
import { CARD, Choice } from './trip/parts.tsx';

/**
 * A question this traveller could still tie to a crossing.
 *
 * `stay` only: the sentences in core talk about arriving somewhere with no
 * bed, and the server refuses anything else - offering a snorkelling trip in
 * the picker would be the screen proposing something the server will turn
 * down, with a sentence that would not have been true anyway.
 */
const tieable = (asked: TravellerInquiry): boolean =>
  asked.listing.kind === 'stay' && (asked.now === 'sent' || asked.now === 'answered');

/**
 * Seats that can still start a trip: not given back, not sailed, and headed
 * for the island. A registered boat's way home ends in `-back` (boat-desk.ts).
 */
const startsATrip = (hold: SeatHold): boolean => {
  if (hold.status !== 'open' || hasLeft(hold.departDate, hold.departTime)) return false;
  const surveyed = BOAT_CROSSINGS.find((c) => c.id === hold.crossingId);
  return surveyed ? goesToIsland(surveyed) : registeredBoatIdOf(hold.crossingId)?.direction !== 'back';
};

export function TripPackagesScreen({ onBack, onToast, onOpenStays }: {
  onBack: () => void;
  onToast: (m: string) => void;
  onOpenStays: () => void;
}) {
  const packages = useAsync(() => api.tripPackages(), []);
  const holds = useAsync(() => api.boatHolds(), []);
  const asked = useAsync(() => api.myInquiries(), []);
  const [working, setWorking] = React.useState<string | null>(null);
  /*
    The server's last word, kept so it can be read where it belongs rather
    than flashed past in a toast. Most of what lands here is not a failure -
    "neither was cancelled" is the server telling the traveller something
    they need - so it reads as a line of text, not a red banner. Same
    decision as `BoatScreen`.
  */
  const [said, setSaid] = React.useState<Bilingual | null>(null);

  const title = t({ en: 'Your trips', th: 'ทริปของคุณ', zh: '你的行程' });
  const tied = packages.data?.packages ?? [];
  const area = useArea();
  const [asking, setAsking] = React.useState(false);
  // One already in a trip cannot be in another: the server would refuse it.
  const openHolds = (holds.data?.holds ?? [])
    .filter((h) => startsATrip(h) && !tied.some((b) => b.holdId === h.id));
  const openStays = (asked.data ?? []).filter((i) => tieable(i) && !tied.some((b) => b.inquiryId === i.id));

  const untie = async (bundle: TripBundleView) => {
    setWorking(bundle.id);
    const res = await api.untieTrip(bundle.id);
    setWorking(null);
    // A refusal arrives with `says` in the body; a transport failure does not.
    if (res.ok) { setSaid(res.data.says); packages.reload(); } else onToast(res.error);
  };

  const tie = async (hold: SeatHold, stay: TravellerInquiry) => {
    setWorking(hold.id);
    const res = await api.tieTrip(hold.id, stay.id);
    setWorking(null);
    if (res.ok) {
      setSaid(res.data.says);
      if (res.data.tied) { packages.reload(); holds.reload(); asked.reload(); }
    } else onToast(res.error);
  };

  if (asking) {
    const heading = t({ en: 'A boat and a place to stay', th: 'เรือพร้อมที่พัก', zh: '船票加住宿' });
    return (
      <ScrollView key="ask" style={{ flex: 1, backgroundColor: color.bg }} keyboardShouldPersistTaps="handled">
        <PushHeader context={title} onBack={() => { setAsking(false); packages.reload(); holds.reload(); asked.reload(); }} />
        <View style={{ paddingHorizontal: gutter, paddingTop: 16, paddingBottom: CLIPS_DOOR_CLEAR, width: '100%', maxWidth: 760, alignSelf: 'center' }}>
          <Heading size={26} tracking={-0.4}>{heading}</Heading>
          <TripAskForm
            areaKey={area.key}
            holds={openHolds}
            onOpenStays={onOpenStays}
            onSent={() => {
              setAsking(false);
              packages.reload(); holds.reload(); asked.reload();
            }}
          />
        </View>
      </ScrollView>
    );
  }

  return (
    <ScrollView key="list" style={{ flex: 1, backgroundColor: color.bg }}>
      <PushHeader context={title} onBack={onBack} />
      <View style={{ paddingHorizontal: gutter, paddingTop: 16, paddingBottom: CLIPS_DOOR_CLEAR, width: '100%', maxWidth: 760, alignSelf: 'center' }}>
        <Heading size={26} tracking={-0.4}>{title}</Heading>

        {/*
          The refusal first, and from core rather than written here, so the
          reader meets it before any package. One sentence, one place: the
          server says the same thing on every tie.
        */}
        <Body size={14} colour={color.neutral700} style={{ marginTop: 10 }}>
          {t(BUNDLE_IS_NOT_A_BOOKING)}
        </Body>

        <Button
          label="Ask for a boat and a room" thai="ขอเรือพร้อมที่พัก" chinese="申请船票加住宿"
          onPress={() => { setSaid(null); setAsking(true); }}
          style={{ marginTop: 16 }}
        />

        {packages.loading ? (
          <Body size={14} colour={color.neutral700} style={{ marginTop: 14 }}>
            {t({ en: 'Reading…', th: 'กำลังอ่าน…', zh: '读取中…' })}
          </Body>
        ) : packages.error !== null ? (
          <Body size={14} colour={color.neutral700} style={{ marginTop: 14 }}>
            {t({
              en: 'Could not reach your trips just now.',
              th: 'ติดต่อข้อมูลทริปของคุณไม่ได้ตอนนี้',
              zh: '当前无法读取你的行程。',
            })}
          </Body>
        ) : tied.length === 0 ? (
          <NothingTiedYet />
        ) : (
          tied.map((bundle) => (
            <Package
              key={bundle.id}
              bundle={bundle}
              busy={working === bundle.id}
              onUntie={() => { void untie(bundle); }}
            />
          ))
        )}

        {said ? (
          <Body size={14} colour={color.text} style={{ marginTop: 14 }}>{t(said)}</Body>
        ) : null}

        <TieSomething
          holds={openHolds}
          stays={openStays}
          busy={working}
          onTie={(hold, stay) => { void tie(hold, stay); }}
        />
      </View>
    </ScrollView>
  );
}

/**
 * One package, as the server describes it.
 *
 * Both halves are drawn, including a half that has ended, because a half
 * removed from the card is a half the reader stops thinking about - and the
 * one they stop thinking about is the one still costing them a seat.
 */
function Package({ bundle, busy, onUntie }: {
  bundle: TripBundleView; busy: boolean; onUntie: () => void;
}) {
  return (
    <View style={{ marginTop: 14, backgroundColor: color.surface, borderRadius: CARD, padding: 18, ...shadow.sm }}>
      <Half
        icon={<Ship size={18} color={color.brand} strokeWidth={2.2} />}
        heading={t({ en: 'The crossing', th: 'เรือข้ามฝาก', zh: '渡船' })}
        line={holdLine(bundle.boat)}
        says={bundle.halves?.boat}
        ended={bundle.standing.boat === 'ended'}
      />
      <Half
        icon={<BedDouble size={18} color={color.brand} strokeWidth={2.2} />}
        heading={t({ en: 'The place to stay', th: 'ที่พัก', zh: '住宿' })}
        line={`${bundle.stayName} · ${dayLabel(bundle.stay.forDate)}`}
        says={bundle.halves?.stay}
        answer={bundle.stay.answer}
        ended={bundle.standing.stay === 'ended'}
      />

      {/*
        THE SENTENCE THIS SCREEN EXISTS FOR. Composed in core, sent by the
        server, rendered here untouched: it names the half that ended and the
        half that has not, and it never says one cancellation reached both.
      */}
      <Body size={14} colour={color.text} style={{ marginTop: 12 }}>{t(bundle.says)}</Body>

      <Body size={13} colour={color.neutral700} style={{ marginTop: 12 }}>
        {t(BUNDLE_CANCELS_NEITHER_HALF)}
      </Body>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t({
          en: 'Untie these two',
          th: 'แยกสองส่วนนี้ออกจากกัน',
          zh: '解除这两者的关联',
        })}
        onPress={onUntie}
        disabled={busy}
        style={({ pressed }) => ({
          marginTop: 10, minHeight: 44, borderRadius: 22, paddingHorizontal: 14,
          flexDirection: 'row', alignItems: 'center', gap: 8,
          alignSelf: 'flex-start',
          backgroundColor: pressed ? color.bg : color.neutral100,
          borderWidth: 1, borderColor: color.neutral300,
          opacity: busy ? 0.5 : 1,
        })}
      >
        <Unlink size={16} color={color.neutral800} strokeWidth={2} />
        <Body size={14} colour={color.neutral800}>
          {t({ en: 'Untie these two', th: 'แยกสองส่วนนี้ออกจากกัน', zh: '解除这两者的关联' })}
        </Body>
      </Pressable>
    </View>
  );
}

/** One half of a package. A half that has ended is dimmed, never removed. */
function Half({ icon, heading, line, says, answer, ended }: {
  icon: React.ReactNode; heading: string; line: string; ended: boolean;
  /** Where this half stands with its own operator, from core. */
  says?: Bilingual;
  /** The property's own words, when it has written any. */
  answer?: string | null;
}) {
  return (
    <View style={{ marginTop: 10, opacity: ended ? 0.55 : 1 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {icon}
        <Label>{heading}</Label>
      </View>
      <Body size={14} colour={ended ? color.neutral700 : color.text} style={{ marginTop: 4 }}>
        {line}
      </Body>
      {says ? <Body size={14} colour={color.neutral700} style={{ marginTop: 2 }}>{t(says)}</Body> : null}
      {answer ? (
        <View style={{ marginTop: 6, paddingLeft: 10, borderLeftWidth: 2, borderLeftColor: color.neutral300 }}>
          <Body size={14} colour={color.neutral800}>{answer}</Body>
        </View>
      ) : null}
    </View>
  );
}

/**
 * The state this screen is in today, and the one that was hardest to word.
 *
 * "No boats" or "nothing available" would be claims about the island. What
 * is true is narrower: this traveller has not tied anything together. The
 * boats run and the rooms exist; nothing here has been asked for yet.
 */
function NothingTiedYet() {
  return (
    <View style={{ marginTop: 14, backgroundColor: color.surface, borderRadius: CARD, padding: 18, ...shadow.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Ship size={20} color={color.brand} strokeWidth={2.2} />
        <Label>{t({ en: 'No trip tied yet', th: 'ยังไม่มีทริปที่ผูกไว้', zh: '尚未绑定行程' })}</Label>
      </View>
      <Body size={14} colour={color.neutral700} style={{ marginTop: 8 }}>
        {t({
          en: 'You have not tied a crossing to a place to stay. Ask for both with the button above, and where each one stands is shown here.',
          th: 'คุณยังไม่ได้ขอเรือคู่กับที่พัก กดปุ่มด้านบนเพื่อขอทั้งสองอย่าง แล้วดูได้ที่นี่ว่าแต่ละฝ่ายตอบว่าอะไร',
          zh: '你还没有把渡船和住宿放在一起。用上面的按钮同时申请，双方的进展会显示在这里。',
        })}
      </Body>
    </View>
  );
}

/**
 * Tying two things already asked for separately. Drawn only when there is at
 * least one of each: with a half missing, the form above is the way.
 */
function TieSomething({ holds, stays, busy, onTie }: {
  holds: SeatHold[]; stays: TravellerInquiry[]; busy: string | null;
  onTie: (hold: SeatHold, stay: TravellerInquiry) => void;
}) {
  const [holdId, setHoldId] = React.useState<string | null>(null);
  const [stayId, setStayId] = React.useState<string | null>(null);
  const hold = holds.find((h) => h.id === holdId) ?? holds[0];
  const stay = stays.find((s) => s.id === stayId) ?? stays[0];
  if (!hold || !stay) return null;

  return (
    <View style={{ marginTop: 26 }}>
      <Label>{t({ en: 'Tie two you already asked for', th: 'ผูกสองอย่างที่ขอไว้แล้ว', zh: '绑定已申请的两项' })}</Label>
      <View style={{ marginTop: 10, backgroundColor: color.surface, borderRadius: CARD, padding: 18, ...shadow.sm }}>
        <View accessibilityRole="radiogroup">
        {holds.map((h) => (
          <Choice
            key={h.id}
            title={h.boat?.name ?? t({ en: 'The crossing', th: 'เรือข้ามฝาก', zh: '渡船' })}
            lines={[holdLine(h)]}
            on={h.id === hold.id}
            onPress={() => setHoldId(h.id)}
          />
        ))}
        </View>
        <View accessibilityRole="radiogroup" style={{ marginTop: 10 }}>
        {stays.map((s) => (
          <Choice
            key={s.id} title={s.listing.operatorName} lines={[dayLabel(s.forDate)]}
            on={s.id === stay.id} onPress={() => setStayId(s.id)}
          />
        ))}
        </View>
        <Button
          label="Tie these two" thai="ผูกสองส่วนนี้" chinese="绑定这两者" variant="secondary" icon={null}
          accessibilityLabel={t({ en: 'Tie the crossing to the place to stay', th: 'ผูกเรือเข้ากับที่พัก', zh: '把渡船与住宿绑定' })}
          onPress={() => onTie(hold, stay)} busy={busy === hold.id} style={{ marginTop: 14 }}
        />
      </View>
    </View>
  );
}
