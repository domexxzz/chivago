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
 * WHAT IT LOOKS LIKE TODAY: an empty list, and no way to tie anything,
 * because `BOAT_CROSSINGS` is empty until somebody stands at the Si Racha
 * pier (docs/87) and there is therefore no seat to tie. So the state that
 * matters most is the one with nothing in it, and what it must NOT say is
 * "no boats" or "nothing available" - it is a fact about this traveller's
 * own trips, not about the island.
 */

import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { BedDouble, Ship, Unlink } from 'lucide-react-native';
import {
  BUNDLE_CANCELS_NEITHER_HALF, BUNDLE_IS_NOT_A_BOOKING,
  type Bilingual, type SeatHold, type TravellerInquiry, type TripBundleView,
} from '@chivago/core';
import { api } from '../api/client.ts';
import { PushHeader } from '../components/Shell.tsx';
import { Body, Heading, Label } from '../components/Type.tsx';
import { useAsync } from '../state/store.tsx';
import { color, gutter, shadow } from '../theme/index.ts';
import { t } from '../i18n/locale.ts';

/** A card, as on the boat and quest pages. */
const CARD = 24;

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

export function TripPackagesScreen({ onBack, onToast, onOpenBoats, onOpenStays }: {
  onBack: () => void;
  onToast: (m: string) => void;
  onOpenBoats: () => void;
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
  const openHolds = (holds.data?.holds ?? []).filter((h) => h.status === 'open');
  const openStays = (asked.data ?? []).filter(tieable);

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

  return (
    <ScrollView style={{ flex: 1, backgroundColor: color.bg }}>
      <PushHeader context={title} onBack={onBack} />
      <View style={{ paddingHorizontal: gutter, paddingTop: 16, paddingBottom: 40, width: '100%', maxWidth: 760, alignSelf: 'center' }}>
        <Heading size={26} tracking={-0.4}>{title}</Heading>

        {/*
          The refusal first, and from core rather than written here, so the
          reader meets it before any package. One sentence, one place: the
          server says the same thing on every tie.
        */}
        <Body size={14} colour={color.neutral700} style={{ marginTop: 10 }}>
          {t(BUNDLE_IS_NOT_A_BOOKING)}
        </Body>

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
          onOpenBoats={onOpenBoats}
          onOpenStays={onOpenStays}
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
        line={`${bundle.boat.departDate} · ${bundle.boat.departTime}`}
        ended={bundle.standing.boat === 'ended'}
      />
      <Half
        icon={<BedDouble size={18} color={color.brand} strokeWidth={2.2} />}
        heading={t({ en: 'The place to stay', th: 'ที่พัก', zh: '住宿' })}
        line={`${bundle.stayName} · ${bundle.stay.forDate}`}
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
function Half({ icon, heading, line, ended }: {
  icon: React.ReactNode; heading: string; line: string; ended: boolean;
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
          en: 'You have not tied a crossing to a place to stay. When you have seats on a boat and a question open with somewhere to stay, you can read them together here.',
          th: 'คุณยังไม่ได้ผูกเรือเข้ากับที่พัก เมื่อมีที่นั่งบนเรือและมีคำถามที่ค้างอยู่กับที่พัก คุณจะอ่านทั้งสองอย่างรวมกันได้ที่นี่',
          zh: '你还没有把渡船和住宿绑在一起。当你持有船上座位、并且有一条住宿咨询仍在等待回复时，就可以在这里一起查看。',
        })}
      </Body>
    </View>
  );
}

/**
 * The picker, and the two reasons it usually is not one.
 *
 * A form offering to tie nothing to nothing is worse than no form: it tells
 * the reader the feature is broken rather than that they have not got there
 * yet. So when a half is missing, this says WHICH half and where it comes
 * from, and nothing is pressable that would fail.
 */
function TieSomething({ holds, stays, busy, onTie, onOpenBoats, onOpenStays }: {
  holds: SeatHold[];
  stays: TravellerInquiry[];
  busy: string | null;
  onTie: (hold: SeatHold, stay: TravellerInquiry) => void;
  onOpenBoats: () => void;
  onOpenStays: () => void;
}) {
  if (holds.length === 0 || stays.length === 0) {
    return (
      <View style={{ marginTop: 26 }}>
        <Label>{t({ en: 'To tie a trip', th: 'ถ้าจะผูกทริป', zh: '要绑定行程' })}</Label>
        {holds.length === 0 ? (
          <Missing
            words={t({
              en: 'You hold no seats on a crossing. Seats are asked for on the boats page.',
              th: 'คุณยังไม่ได้ถือที่นั่งบนเรือ ขอที่นั่งได้ที่หน้าเรือ',
              zh: '你还没有持有渡船座位。可在船班页面提出请求。',
            })}
            label={t({ en: 'Open the boats page', th: 'เปิดหน้าเรือ', zh: '打开船班页面' })}
            onPress={onOpenBoats}
          />
        ) : null}
        {stays.length === 0 ? (
          <Missing
            words={t({
              en: 'You have no question open with a place to stay. Questions are asked from Stays & tours.',
              th: 'คุณยังไม่มีคำถามที่ค้างอยู่กับที่พัก ถามได้จากหน้าที่พักและทัวร์',
              zh: '你还没有向住宿方提出仍在等待回复的咨询。可从「住宿与行程」页面提问。',
            })}
            label={t({ en: 'Open Stays & tours', th: 'เปิดหน้าที่พักและทัวร์', zh: '打开住宿与行程' })}
            onPress={onOpenStays}
          />
        ) : null}
      </View>
    );
  }

  /*
    Both halves exist, so the simplest honest offer: the newest seat and the
    newest question, named in full, tied in one press. A pair of dropdowns
    would be the right answer for somebody holding four of each.

    THIS BRANCH NOW RENDERS. It was written when the crossings catalogue was
    empty and the comment said so - "today this branch renders for no one" -
    and the Ko Loy ferry went in on 12 December 2026 with 24 sailings. So a
    traveller CAN hold three seats now, and this takes `holds[0]` and
    `stays[0]`, the newest of each, with no way on the screen to choose
    another. That is a real limit, named here rather than left for somebody to
    find at the pier. No seat is lost by it - `MyHolds` on the boats page
    lists every hold a traveller has, and each can be given back from there -
    but a second or third seat cannot be TIED from this screen at all.
    Dropdowns are the fix, and they are not pretended to exist.
  */
  const hold = holds[0]!;
  const stay = stays[0]!;
  return (
    <View style={{ marginTop: 26 }}>
      <Label>{t({ en: 'Tie a trip', th: 'ผูกทริป', zh: '绑定行程' })}</Label>
      <View style={{ marginTop: 10, backgroundColor: color.surface, borderRadius: CARD, padding: 18, ...shadow.sm }}>
        <Half
          icon={<Ship size={18} color={color.brand} strokeWidth={2.2} />}
          heading={t({ en: 'The crossing', th: 'เรือข้ามฝาก', zh: '渡船' })}
          line={`${hold.departDate} · ${hold.departTime}`}
          ended={false}
        />
        <Half
          icon={<BedDouble size={18} color={color.brand} strokeWidth={2.2} />}
          heading={t({ en: 'The place to stay', th: 'ที่พัก', zh: '住宿' })}
          line={`${stay.listing.operatorName} · ${stay.forDate}`}
          ended={false}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t({
            en: 'Tie the crossing to the place to stay',
            th: 'ผูกเรือเข้ากับที่พัก',
            zh: '把渡船与住宿绑定',
          })}
          onPress={() => onTie(hold, stay)}
          disabled={busy === hold.id}
          style={({ pressed }) => ({
            marginTop: 14, minHeight: 44, borderRadius: 22, paddingHorizontal: 16,
            alignSelf: 'flex-start', justifyContent: 'center',
            backgroundColor: pressed ? color.brandSoft : color.brand,
            opacity: busy === hold.id ? 0.5 : 1,
          })}
        >
          <Body size={14} colour={color.surface}>
            {t({ en: 'Tie these two', th: 'ผูกสองส่วนนี้', zh: '绑定这两者' })}
          </Body>
        </Pressable>
      </View>
    </View>
  );
}

/** A half the traveller has not got yet, and the door it comes from. */
function Missing({ words, label, onPress }: { words: string; label: string; onPress: () => void }) {
  return (
    <View style={{ marginTop: 10, backgroundColor: color.surface, borderRadius: CARD, padding: 16, ...shadow.sm }}>
      <Body size={14} colour={color.neutral700}>{words}</Body>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={onPress}
        style={({ pressed }) => ({
          marginTop: 10, minHeight: 44, borderRadius: 22, paddingHorizontal: 14,
          alignSelf: 'flex-start', justifyContent: 'center',
          backgroundColor: pressed ? color.bg : color.neutral100,
          borderWidth: 1, borderColor: color.neutral300,
        })}
      >
        <Body size={14} colour={color.neutral800}>{label}</Body>
      </Pressable>
    </View>
  );
}
