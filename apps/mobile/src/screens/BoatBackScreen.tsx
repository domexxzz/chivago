/**
 * The boat back: when to leave HERE, not when the boat leaves.
 *
 * One question, so one large time. The sums and every sentence about a boat
 * are in `packages/core/src/boat-back.ts`; this draws them and reads the clock.
 *
 * IT WORKS WITHOUT THE SERVER. A beach at the far end of the island is where
 * this is needed and where the signal is worst, so the catalogue shipped with
 * the app is drawn at once and the server's answer replaces it when it comes.
 */

import React from 'react';
import { Linking, Pressable, ScrollView, View } from 'react-native';
import { Bell, Minus, Navigation, Phone, Plus } from 'lucide-react-native';
import {
  DEFAULT_TRAVEL_MIN, HEADS_UP_MIN, PIER_MARGIN_MIN, TRAVEL_MAX_MIN, TRAVEL_STEP_MIN,
  backReminders, crossingsIn, islandDateKey, mapsDirectionsUrl, operatorOf, pierName, piersIn, planBack,
  sayBack, sayBackSource, stillToSail, walkToPier, wayBack, type BackPlan, type BackState,
} from '@chivago/core';
import { api } from '../api/client.ts';
import { CLIPS_DOOR_CLEAR } from '../components/ClipsDoor.tsx';
import { Button } from '../components/Button.tsx';
import { PushHeader } from '../components/Shell.tsx';
import { Body, Heading, Label } from '../components/Type.tsx';
import { boatAlertsSet, canRemind, cancelBoatAlerts, setBoatAlerts } from '../notifications/boat-alerts.ts';
import { useArea } from '../state/area.ts';
import { useHere } from '../state/here.ts';
import { useAsync } from '../state/store.tsx';
import { color, gutter, onFill, shadow } from '../theme/index.ts';
import { t } from '../i18n/locale.ts';

const CARD = 24;
/** The late boats are the ones people come back on. The rest are one tap away. */
const SAILINGS_SHOWN = 3;
const TICK_MS = 15_000;

const TONE: Record<BackState, { bg: string; fg: string }> = {
  relaxed: { bg: color.brandDeep, fg: onFill.brandDeep },
  soon: { bg: color.goldSoft, fg: color.goldDeep },
  go: { bg: color.coralSoft, fg: color.coralDeep },
  missed: { bg: color.coralSoft, fg: color.coralDeep },
};

/** The time, while somebody is looking at it. */
function useNow(): Date {
  const [now, setNow] = React.useState(() => new Date());
  React.useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), TICK_MS);
    return () => clearInterval(timer);
  }, []);
  return now;
}

export function BoatBackScreen({ onBack, onToast }: { onBack: () => void; onToast: (message: string) => void }) {
  const area = useArea();
  const now = useNow();
  // Watched, because a walk back along the beach changes the answer.
  const here = useHere({ watch: true });
  const boats = useAsync(() => api.boats(area.key), [area.key]);
  const [pick, setPick] = React.useState<string | null>(null);
  const [mine, setMine] = React.useState<number | null>(null);
  /* The way there a waiting reminder was set with. A fresh position beats it; our own default does not. */
  const [kept, setKept] = React.useState<number | null>(null);
  const [all, setAll] = React.useState(false);

  /* A boat that registered itself is another company's, and a ticket may not carry over. */
  const surveyed = (boats.data?.crossings ?? []).filter((c) => !c.boat);
  const back = wayBack(surveyed.map((c) => c.crossing), boats.data?.piers ?? [], now)
    ?? wayBack(crossingsIn(area.key), piersIn(area.key), now);
  const sailing = back?.sailings.find((s) => s.at === pick) ?? back?.sailings.at(-1) ?? null;

  const title = t({ en: 'The boat back', th: 'เรือกลับฝั่ง', zh: '返程船' });
  if (!back || !sailing) {
    return (
      <ScrollView style={{ flex: 1, backgroundColor: color.bg }}>
        <PushHeader context={title} onBack={onBack} />
        <Body size={14} colour={color.neutral700} style={{ padding: gutter }}>
          {t({
            en: 'Nobody has written down the boats back from here today. Ask at the pier.',
            th: 'ยังไม่มีรอบเรือกลับของวันนี้ที่จดไว้ ถามที่ท่าเรือได้เลย',
            zh: '今天尚无返程班次记录，请到码头询问。',
          })}
        </Body>
      </ScrollView>
    );
  }

  const walk = walkToPier(here, back.pier);
  const travel = mine ?? walk ?? kept ?? DEFAULT_TRAVEL_MIN;
  const plan = planBack(sailing, back.sailings, travel, now);
  const said = sayBack(plan, back.tomorrow);
  const tone = TONE[plan.state];
  const ahead = stillToSail(back, now);
  const shown = all ? ahead : ahead.slice(-SAILINGS_SHOWN);
  const contact = surveyed.find((c) => c.crossing.id === back.crossing.id)?.operator?.contact
    ?? operatorOf(back.crossing)?.contact ?? null;
  const pier = t(pierName(back.pier));
  const open = (url: string) => {
    void Linking.openURL(url).catch(() => onToast(t({
      en: 'This phone could not open that.', th: 'เครื่องนี้เปิดไม่ได้', zh: '此设备无法打开。',
    })));
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: color.bg }}>
      <PushHeader context={title} onBack={onBack} />
      <View style={{ paddingHorizontal: gutter, paddingTop: 16, paddingBottom: CLIPS_DOOR_CLEAR, width: '100%', maxWidth: 560, alignSelf: 'center', gap: 12 }}>
        <View style={{ backgroundColor: tone.bg, borderRadius: CARD, padding: 20 }}>
          {/* Only this line is announced: the one below counts down every minute. */}
          <View accessibilityLiveRegion="polite"><Body size={14} colour={tone.fg}>{t(said.lead)}</Body></View>
          <Heading size={52} colour={tone.fg} style={{ marginVertical: 2 }}>{said.big}</Heading>
          <Body size={14} colour={tone.fg}>{t(said.note)}</Body>
        </View>

        <NextStep
          plan={plan} contact={contact} pier={pier}
          onInstead={(at) => setPick(at)}
          onWay={() => open(mapsDirectionsUrl(back.pier))}
          onRing={(number) => open(`tel:${number}`)}
        />

        <Card>
          <Label>{t({ en: 'Getting to the pier takes', th: 'ใช้เวลาไปท่าเรือ', zh: '到码头所需时间' })}</Label>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 10 }}>
            <Round
              label={t({ en: '5 minutes less', th: 'ลด 5 นาที', zh: '减少 5 分钟' })}
              onPress={() => setMine(Math.max(0, travel - TRAVEL_STEP_MIN))}
            >
              <Minus size={20} color={color.brand} strokeWidth={2.4} />
            </Round>
            <Heading size={22} style={{ flex: 1, textAlign: 'center' }}>
              {t({ en: `${travel} min`, th: `${travel} นาที`, zh: `${travel} 分钟` })}
            </Heading>
            <Round
              label={t({ en: '5 minutes more', th: 'เพิ่ม 5 นาที', zh: '增加 5 分钟' })}
              onPress={() => setMine(Math.min(TRAVEL_MAX_MIN, travel + TRAVEL_STEP_MIN))}
            >
              <Plus size={20} color={color.brand} strokeWidth={2.4} />
            </Round>
          </View>
          <Body size={13} colour={color.neutral700} style={{ marginTop: 10 }}>
            {mine !== null
              ? t({ en: 'Your own number.', th: 'ตัวเลขที่คุณตั้งเอง', zh: '您自行设定的时间。' })
              : walk !== null
                ? t({ en: 'A rough walk from where you are. Change it if you have a ride.', th: 'เวลาเดินโดยประมาณจากจุดที่อยู่ ถ้ามีรถให้ปรับเอง', zh: '从当前位置步行的大致时间。如有车可自行调整。' })
                : kept !== null
                  ? t({ en: 'The time your reminder was set with.', th: 'เวลาที่ใช้ตอนตั้งเตือนไว้', zh: '设定提醒时使用的时间。' })
                  : t({ en: 'We do not know where you are, so set this yourself.', th: 'แอปไม่รู้ว่าคุณอยู่ตรงไหน ปรับเวลาเองได้เลย', zh: '应用不知道您的位置，请自行设定。' })}
            {' '}
            {t({
              en: `We add ${PIER_MARGIN_MIN} minutes to be safe.`,
              th: `แอปเผื่อให้อีก ${PIER_MARGIN_MIN} นาที`,
              zh: `应用另加 ${PIER_MARGIN_MIN} 分钟余量。`,
            })}
          </Body>
        </Card>

        {ahead.length > 0 ? (
          <Card>
            <Label>{t({ en: 'Which boat back', th: 'อยากกลับรอบไหน', zh: '选择返程班次' })}</Label>
            {pick !== null && pick !== sailing.at ? (
              <Body size={13} colour={color.coralDeep} style={{ marginTop: 6 }}>
                {t({
                  en: `The ${pick} is no longer on the list. This is the ${sailing.at}.`,
                  th: `รอบ ${pick} ไม่มีในรายการแล้ว ตอนนี้แสดงรอบ ${sailing.at}`,
                  zh: `${pick} 班次已不在列表中，现显示 ${sailing.at}。`,
                })}
              </Body>
            ) : null}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
              {shown.map((s) => (
                <Chip
                  key={s.at} at={s.at} on={s.at === sailing.at} last={s.at === back.sailings.at(-1)?.at}
                  onPress={() => setPick(s.at)}
                />
              ))}
            </View>
            {ahead.length > SAILINGS_SHOWN ? (
              <Pressable
                accessibilityRole="button" accessibilityState={{ expanded: all }} onPress={() => setAll(!all)}
                style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' }}
              >
                <Body size={14} colour={color.brand}>
                  {all
                    ? t({ en: 'Show fewer', th: 'ย่อรายการ', zh: '收起' })
                    : t({ en: `All ${ahead.length} left today`, th: `ดูทั้ง ${ahead.length} รอบที่เหลือวันนี้`, zh: `查看今天剩余的 ${ahead.length} 班` })}
                </Body>
              </Pressable>
            ) : null}
          </Card>
        ) : null}

        <Remind
          plan={plan} pier={pier} now={now}
          onFound={(set) => { setPick(set.sailing); setKept(set.travelMin); }}
        />

        <Card>
          <Label>{t({ en: 'Board at', th: 'ขึ้นเรือที่', zh: '登船地点' })}</Label>
          <Body size={14} style={{ marginTop: 4 }}>{pier}</Body>
          <Body size={13} colour={color.neutral700} style={{ marginTop: 8 }}>{t(sayBackSource(sailing))}</Body>
        </Card>
      </View>
    </ScrollView>
  );
}

const Card = ({ children }: { children: React.ReactNode }) => (
  <View style={{ backgroundColor: color.surface, borderRadius: CARD, padding: 16, ...shadow.sm }}>{children}</View>
);

/** The one thing worth doing next, which is not always "go to the pier". */
function NextStep({ plan, contact, pier, onInstead, onWay, onRing }: {
  plan: BackPlan; contact: string | null; pier: string;
  onInstead: (at: string) => void; onWay: () => void; onRing: (number: string) => void;
}) {
  const { instead } = plan;
  if (instead) {
    return (
      <Button
        label={t({ en: `Change to the ${instead.at}`, th: `เปลี่ยนเป็นรอบ ${instead.at}`, zh: `改乘 ${instead.at} 的船` })}
        height={54} onPress={() => onInstead(instead.at)}
      />
    );
  }
  if (plan.state === 'missed') {
    return contact ? (
      <Button
        label={t({ en: `Ring the boat ${contact}`, th: `โทรหาเรือ ${contact}`, zh: `致电船家 ${contact}` })}
        height={54} icon={<Phone size={18} color={onFill.brand} strokeWidth={2.2} />} onPress={() => onRing(contact)}
      />
    ) : null;
  }
  return (
    <Button
      label={t({ en: 'Directions to the pier', th: 'นำทางไปท่าเรือ', zh: '导航到码头' })}
      accessibilityLabel={t({ en: `Directions to ${pier}`, th: `นำทางไป${pier}`, zh: `导航到${pier}` })}
      height={54} icon={<Navigation size={18} color={onFill.brand} strokeWidth={2.2} />} onPress={onWay}
    />
  );
}

function Round({ label, onPress, children }: { label: string; onPress: () => void; children: React.ReactNode }) {
  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={({ pressed }) => ({
        width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center',
        borderWidth: 1, borderColor: color.neutral300, backgroundColor: pressed ? color.brandSoft : color.surface,
      })}
    >
      {children}
    </Pressable>
  );
}

function Chip({ at, on, last, onPress }: { at: string; on: boolean; last: boolean; onPress: () => void }) {
  const name = last ? t({ en: `${at} last`, th: `${at} สุดท้าย`, zh: `${at} 末班` }) : at;
  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel={name} accessibilityState={{ selected: on }} onPress={onPress}
      style={{
        minHeight: 44, borderRadius: 22, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center',
        borderWidth: 1, borderColor: on ? color.brand : color.neutral300, backgroundColor: on ? color.brand : color.surface,
      }}
    >
      <Body size={14} colour={on ? onFill.brand : color.text}>{name}</Body>
    </Pressable>
  );
}

/**
 * Off until tapped: the tap is what asks the phone for permission.
 *
 * MOUNTED IN EVERY STATE, drawn only while there is something ahead to remind
 * about. If it went away with its card, a longer way there would leave the old
 * reminder ringing at a time that is now too late, with no switch to stop it.
 */
function Remind({ plan, pier, now, onFound }: {
  plan: BackPlan; pier: string; now: Date;
  /** A reminder set on an earlier visit: the screen goes back to that boat. */
  onFound: (set: { sailing: string; travelMin: number }) => void;
}) {
  const day = islandDateKey(now);
  /* Kept with its day: a screen left open overnight does not set one for the morning nobody asked about. */
  const [onFor, setOnFor] = React.useState<string | null>(null);
  const on = onFor === day;
  const [refused, setRefused] = React.useState(false);
  const key = `${day} ${plan.sailing.at} ${plan.leaveAt}`;

  React.useEffect(() => {
    let live = true;
    void boatAlertsSet().then((set) => { if (live && set) { onFound(set); setOnFor(day); } });
    return () => { live = false; };
  }, []);

  /* A different boat, or a longer way there, moves the reminder with it. */
  React.useEffect(() => {
    if (!on) return;
    let live = true;
    void setBoatAlerts(plan, pier, now).then((set) => { if (live && !set) { setOnFor(null); setRefused(true); } });
    return () => { live = false; };
    // `key` is everything about the plan a reminder depends on; the plan itself is new every tick.
  }, [on, key]);

  if (plan.state === 'go' || plan.state === 'missed') return null;
  if (!canRemind()) {
    return (
      <Card>
        <Body size={14}>
          {t({
            en: `A web page cannot wake your phone. Set an alarm for ${plan.leaveAt}.`,
            th: `หน้าเว็บปลุกเครื่องให้ไม่ได้ ตั้งนาฬิกาปลุกไว้ตอน ${plan.leaveAt}`,
            zh: `网页无法唤醒手机，请自行设定 ${plan.leaveAt} 的闹钟。`,
          })}
        </Body>
      </Card>
    );
  }

  const times = backReminders(plan, now).map((r) => new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(r.at)).join(' · ');
  const title = t({ en: 'Remind me to leave', th: 'เตือนก่อนถึงเวลาออก', zh: '提醒我出发' });
  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Bell size={20} color={color.brand} strokeWidth={2.2} />
        <View style={{ flex: 1 }}>
          <Body size={14}>{title}</Body>
          <Body size={13} colour={color.neutral700}>
            {on
              ? t({ en: `Set for ${times}`, th: `จะเตือนตอน ${times}`, zh: `将在 ${times} 提醒` })
              : refused
                ? t({ en: 'This phone is not letting the app send reminders.', th: 'เครื่องนี้ยังไม่อนุญาตให้แอปแจ้งเตือน', zh: '此设备未允许应用发送提醒。' })
                : t({ en: `${HEADS_UP_MIN} minutes before, and when it is time`, th: `ก่อนออก ${HEADS_UP_MIN} นาที และเมื่อถึงเวลา`, zh: `提前 ${HEADS_UP_MIN} 分钟及到点时` })}
          </Body>
        </View>
        <Pressable
          accessibilityRole="switch" accessibilityLabel={title} accessibilityState={{ checked: on }}
          onPress={() => {
            setRefused(false);
            if (on) void cancelBoatAlerts();
            setOnFor(on ? null : day);
          }}
          style={{
            minHeight: 44, minWidth: 72, borderRadius: 22, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14,
            borderWidth: 1, borderColor: on ? color.brand : color.neutral300, backgroundColor: on ? color.brand : color.surface,
          }}
        >
          <Body size={14} colour={on ? onFill.brand : color.text}>
            {on ? t({ en: 'On', th: 'เปิดอยู่', zh: '已开启' }) : t({ en: 'Turn on', th: 'เปิด', zh: '开启' })}
          </Body>
        </Pressable>
      </View>
    </Card>
  );
}
