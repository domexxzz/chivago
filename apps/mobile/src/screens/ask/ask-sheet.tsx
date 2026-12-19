/**
 * The question itself: the sheet a listing card opens.
 *
 * UX review item 6. The form was sound - day chips, a party stepper, one
 * button, the not-a-booking sentence above it - but it said nothing about the
 * one thing somebody tapping "Send" most wants to know: what happens next. It
 * now says the three steps, until when the operator can answer, and where the
 * answer will be.
 *
 * THE DEADLINE IS THE REAL ONE. An operator has `ANSWER_WINDOW_DAYS` to
 * answer, or until the day asked about ends, whichever comes first
 * (`answerBy`, the same function that expires the question). "Three days"
 * printed on the sheet would be wrong for every question about tomorrow, so
 * the sheet computes it for the day chosen and says it to the minute.
 *
 * Problems are shown only after a first attempt, then kept live - so a
 * traveller is not greeted by red text before typing, and once they have
 * tried, each field clears its own complaint as they fix it.
 */

import React, { useState } from 'react';
import { Image, Modal, Pressable, ScrollView, TextInput, View } from 'react-native';
import { Clock, X } from 'lucide-react-native';
import { tint } from '@chivago/tokens';
import {
  MAX_MESSAGE, MAX_PARTY, PROBLEM_LABEL,
  answerBy, inquiryProblems, listingFacts, strings,
  type InquiryProblem, type ListingCard,
} from '@chivago/core';
import { api } from '../../api/client.ts';
import { photoUri } from '../../api/photos.ts';
import { color, gutter, layout, onFill, radius } from '../../theme/index.ts';
import { Body, Heading, Label } from '../../components/Type.tsx';
import { Button } from '../../components/Button.tsx';
import { useRequireAccount } from '../../components/GuestActionGate.tsx';
import { t } from '../../i18n/locale.ts';
import { KIND_LOOK, cardLines } from './listing-card.tsx';
import { dayChoices, dayLabel, deadlineLabel } from './days.ts';
import { ExampleMark, NotABooking } from './marks.tsx';

const THUMB = 56;
const STEP_DOT = 26;
const STEPS = [strings.ask.stepAsk, strings.ask.stepAnswer, strings.ask.stepConfirm] as const;

/** The card's photograph, small, so the sheet is plainly about the card just tapped. */
function Thumb({ listing }: { listing: ListingCard }) {
  const [failed, setFailed] = useState(false);
  const look = KIND_LOOK[listing.kind] ?? KIND_LOOK.tour;
  const frame = {
    width: THUMB, height: THUMB, borderRadius: radius.sm, backgroundColor: tint[look.tone].fill,
  } as const;
  if (listing.photoUrl !== null && !failed) {
    return (
      <Image
        source={{ uri: photoUri(listing.photoUrl) }}
        resizeMode="cover"
        onError={() => setFailed(true)}
        style={frame}
      />
    );
  }
  return (
    <View style={[frame, { alignItems: 'center', justifyContent: 'center' }]}>
      <look.Icon size={24} color={tint[look.tone].ink} strokeWidth={1.7} />
    </View>
  );
}

function SheetHeader({ listing, onClose }: { listing: ListingCard; onClose: () => void }) {
  const duration = listingFacts(listing).find((f) => f.kind === 'duration');
  const terms = [cardLines(listing).price, duration ? t(duration.text) : null]
    .filter((s): s is string => s !== null)
    .join(' · ');
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
      <Thumb key={listing.photoUrl ?? 'none'} listing={listing} />
      <View style={{ flex: 1 }}>
        <Heading size={18}>{t(listing.title)}</Heading>
        <Label size={11} tracking={0} style={{ textTransform: 'none', marginTop: 3 }}>
          {`${listing.operatorName} · ${listing.whereLabel}`}
        </Label>
        <Body size={13} colour={color.neutral700} style={{ marginTop: 2 }}>{terms}</Body>
        {listing.example ? <ExampleMark /> : null}
      </View>
      <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={t(strings.common.close)} hitSlop={12}>
        <X size={20} color={color.text} strokeWidth={2} />
      </Pressable>
    </View>
  );
}

/**
 * Ask, answer, and - only if they go - confirm. The first is filled, and says
 * in words that it is where the traveller is: the fill alone would be the
 * only sign, and a colour is not one a screen reader can read.
 *
 * A LIST, NOT A LABEL. react-native-web 0.21 drops `accessibilityRole="text"`
 * and ignores `accessible`, which would leave one long aria-label on a bare
 * div that many screen readers skip. A list of three items reads the same on
 * every platform, from the words on screen.
 */
function NextSteps() {
  return (
    <View style={{ marginTop: 18 }}>
      <Label size={10} tracking={0.14}>{t(strings.ask.nextSteps)}</Label>
      <View role="list" accessibilityLabel={t(strings.ask.nextSteps)} style={{ flexDirection: 'row', marginTop: 10 }}>
        {STEPS.map((step, i) => {
          const here = i === 0;
          const rule = (shown: boolean) => (
            <View style={{ flex: 1, height: 2, backgroundColor: shown ? color.neutral300 : 'transparent' }} />
          );
          return (
            <View key={step.en} role="listitem" accessible style={{ flex: 1, alignItems: 'center' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch' }}>
                {rule(i > 0)}
                <View
                  style={{
                    width: STEP_DOT, height: STEP_DOT, borderRadius: STEP_DOT / 2, borderWidth: 2,
                    alignItems: 'center', justifyContent: 'center',
                    borderColor: here ? color.brand : color.neutral300,
                    backgroundColor: here ? color.brand : color.surface,
                  }}
                >
                  <Label size={11} tracking={0} colour={here ? onFill.brand : color.neutral700}>{String(i + 1)}</Label>
                </View>
                {rule(i < STEPS.length - 1)}
              </View>
              <Body
                size={13}
                colour={here ? color.text : color.neutral700}
                style={{ marginTop: 6, paddingHorizontal: 4, textAlign: 'center' }}
              >
                {t(step)}
              </Body>
              {here ? (
                <Label size={10} tracking={0.05} colour={color.brand} style={{ marginTop: 2, textTransform: 'none' }}>
                  {t(strings.ask.youAreHere)}
                </Label>
              ) : null}
            </View>
          );
        })}
      </View>
    </View>
  );
}

/** Until when, for the day chosen - and where the answer will be. */
function AnswerWindow({ listing, forDate }: { listing: ListingCard; forDate: string }) {
  // Read at render, so it moves with the day chip. The question's own clock
  // starts when it is sent, a little later, so the true deadline is never
  // earlier than the one shown.
  const by = answerBy({ sentAt: new Date().toISOString(), forDate });
  return (
    <View
      style={{
        flexDirection: 'row', gap: 10, alignItems: 'flex-start', marginTop: 18, padding: 12,
        borderRadius: radius.sm, backgroundColor: color.brandSoft,
      }}
    >
      <Clock size={17} color={color.brandDeep} strokeWidth={2} style={{ marginTop: 1 }} />
      <View style={{ flex: 1 }}>
        <Body size={13} colour={color.text}>
          {t(strings.ask.answerUntil(listing.operatorName, deadlineLabel(by)))}
        </Body>
        <Body size={13} colour={color.neutral700} style={{ marginTop: 3 }}>{t(strings.ask.answerAppears)}</Body>
      </View>
    </View>
  );
}

export function Stepper({
  sign, label, onPress, disabled,
}: { sign: string; label: string; onPress: () => void; disabled: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      hitSlop={8}
      style={{
        width: 40, height: 40, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center',
        borderWidth: layout.ruleStrong, borderColor: disabled ? color.neutral300 : color.text,
      }}
    >
      <Heading size={18} colour={disabled ? color.neutral400 : color.text}>{sign}</Heading>
    </Pressable>
  );
}

export function DayChips({ days, forDate, onPick }: { days: string[]; forDate: string; onPick: (d: string) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {days.map((d) => {
          const on = d === forDate;
          return (
            <Pressable
              key={d}
              onPress={() => onPick(d)}
              accessibilityRole="button"
              accessibilityLabel={dayLabel(d, true)}
              accessibilityState={{ selected: on }}
              style={{
                paddingVertical: 8, paddingHorizontal: 10, borderRadius: radius.sm,
                borderWidth: layout.ruleStrong, borderColor: on ? color.text : color.neutral300,
                backgroundColor: on ? color.text : 'transparent',
              }}
            >
              <Label size={11} tracking={0} colour={on ? onFill.text : color.text} style={{ textTransform: 'none' }}>
                {dayLabel(d)}
              </Label>
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}

export function AskSheet({
  listing, onClose, onSent,
}: {
  listing: ListingCard | null;
  onClose: () => void;
  onSent: () => void;
}) {
  const requireAccount = useRequireAccount();
  const days = React.useMemo(() => dayChoices(), [listing?.id]);
  const [forDate, setForDate] = React.useState<string>(days[1] ?? days[0]!);
  const [partySize, setPartySize] = React.useState(2);
  const [message, setMessage] = React.useState('');
  const [tried, setTried] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [failed, setFailed] = React.useState<string | null>(null);

  React.useEffect(() => {
    // A fresh sheet for each listing: last listing's question is not this one's.
    setForDate(days[1] ?? days[0]!);
    setPartySize(2);
    setMessage('');
    setTried(false);
    setFailed(null);
  }, [listing?.id, days]);

  if (!listing) return null;

  const problems: InquiryProblem[] = inquiryProblems({ forDate, partySize, message });
  const shown = tried ? problems : [];
  const problem = (p: InquiryProblem) =>
    shown.includes(p) ? (
      <Body size={13} colour={color.accent2} style={{ marginTop: 4 }}>{t(PROBLEM_LABEL[p])}</Body>
    ) : null;

  const send = async () => {
    if (requireAccount({ en: 'Please sign in or create an account to contact this operator.', th: 'กรุณาสมัครสมาชิกหรือเข้าสู่ระบบเพื่อติดต่อผู้ประกอบการ', zh: '请登录或注册账号，以联系这家商家。' })) return;
    setTried(true);
    if (problems.length > 0) return;
    setBusy(true);
    setFailed(null);
    const res = await api.inquire(listing.id, { forDate, partySize, message });
    setBusy(false);
    // A refusal is said HERE, under the button, and not in a toast. The toast
    // draws beneath this Modal, so a send that failed - offline on a pier -
    // read as a button that did nothing, and a traveller could close the
    // sheet believing the question had gone.
    if (res.ok) onSent();
    else setFailed(res.error);
  };

  return (
    <Modal visible animationType="slide" transparent onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: 'rgba(32,30,29,0.45)', justifyContent: 'flex-end' }}>
        <ScrollView
          style={{ backgroundColor: color.bg, maxHeight: '92%' }}
          contentContainerStyle={{ padding: gutter, paddingBottom: 32 }}
          keyboardShouldPersistTaps="handled"
        >
          <SheetHeader listing={listing} onClose={onClose} />
          <NextSteps />

          <Label size={10} tracking={0.14} style={{ marginTop: 20 }}>{t(strings.ask.day)}</Label>
          <DayChips days={days} forDate={forDate} onPick={setForDate} />
          {problem('date_past')}{problem('date_far')}{problem('date_format')}

          <Label size={10} tracking={0.14} style={{ marginTop: 18 }}>{t(strings.ask.party)}</Label>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18, marginTop: 8 }}>
            <Stepper sign="−" label={t(strings.ask.fewer)} onPress={() => setPartySize((n) => Math.max(1, n - 1))} disabled={partySize <= 1} />
            <Heading size={20} style={{ minWidth: 28, textAlign: 'center' }}>{String(partySize)}</Heading>
            <Stepper sign="+" label={t(strings.ask.more)} onPress={() => setPartySize((n) => Math.min(MAX_PARTY, n + 1))} disabled={partySize >= MAX_PARTY} />
          </View>
          {problem('party_size')}

          <Label size={10} tracking={0.14} style={{ marginTop: 18 }}>{t(strings.ask.question)}</Label>
          <TextInput
            value={message}
            onChangeText={setMessage}
            multiline
            maxLength={MAX_MESSAGE}
            placeholder={t(strings.ask.questionHint)}
            placeholderTextColor={color.neutral500}
            accessibilityLabel={t(strings.ask.question)}
            style={{
              borderWidth: 1, borderColor: color.neutral400, borderRadius: radius.sm,
              paddingHorizontal: 10, paddingVertical: 10, marginTop: 6, minHeight: 100,
              fontSize: 15, color: color.text, textAlignVertical: 'top',
            }}
          />
          {problem('message')}

          <AnswerWindow listing={listing} forDate={forDate} />

          <View style={{ marginTop: 6 }}>
            <NotABooking />
          </View>

          <Button
            label={strings.ask.send.en}
            thai={strings.ask.send.th}
            chinese={strings.ask.send.zh}
            onPress={send}
            busy={busy}
            busyLabel={t({ en: 'Sending…', th: 'กำลังส่ง…', zh: '正在发送…' })}
            style={{ marginTop: 16 }}
          />
          {failed ? (
            <View accessibilityLiveRegion="polite" accessibilityRole="alert" style={{ marginTop: 8 }}>
              <Body size={13} colour={color.accent2}>{failed}</Body>
            </View>
          ) : null}
        </ScrollView>
      </View>
    </Modal>
  );
}
