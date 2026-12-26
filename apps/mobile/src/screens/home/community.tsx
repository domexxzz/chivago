/**
 * Taking part: what a visitor can do here with the people of the place.
 *
 * The owner's call, 24 December. Home said where to go and never what to join,
 * and joining in is what this product has that a map does not. So the
 * activities are the first thing under the hero, with pictures.
 *
 * ONLY WHAT SOMEBODY CAN REALLY JOIN. The cards are the quests the server
 * publishes for this area, and on Ko Sichang the island's own tourism club,
 * from the team's survey. A card shows a date when an organiser gave one and
 * says "pilot schedule" when nobody did: an invented date sends a person
 * across the water for nothing.
 *
 * THE ORDER, because docs/73 asks for its basis: yours, then the ones with a
 * date, soonest first, then the ones done with other people, then the server's
 * order, and last the ones already finished. Never by reward.
 */

import React from 'react';
import { Image, Linking, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { Clock, Fish, Palette, Shell as ShellIcon, Ticket, Users } from 'lucide-react-native';
import {
  ACTIVE_QUESTS, areaByKey, inArea, isCreatorCode, isRetiredQuestCode, isShoreStretch, pickName, questEventState, SEED_QUESTS, SICHANG_PICKS, strings,
  type AreaKey, type Quest, type QuestProgress, type SichangPick,
} from '@chivago/core';
import { doorTint } from '@chivago/tokens';
import { api } from '../../api/client.ts';
import { countTap } from '../../api/count-tap.ts';
import { eventSeats, eventWhen, meetAt } from '../../components/QuestEvent.tsx';
import { isIslandBanner, questArtworkSource } from '../../components/QuestArtwork.tsx';
import { WIDE_TABS_AT } from '../../components/Shell.tsx';
import { Body, Heading, Label } from '../../components/Type.tsx';
import { sichangPilotBrief } from '../../data/sichang-quests.ts';
import { t } from '../../i18n/locale.ts';
import { questsWithFallback } from '../../offline/adventure-cache.ts';
import { useAsync } from '../../state/store.tsx';
import { color, gutter, onFill, radius, shadow } from '../../theme/index.ts';
import { SectionHead } from './sections.tsx';

/** How many Home offers: every one the island has without a date. The quests page has the rest. */
export const ACTIVITIES_ON_HOME = 7;

/** Done beside a supervisor, a shopkeeper or a cook, rather than alone. */
const WITH_PEOPLE = ['SG-03', 'SG-12', 'SG-04', 'SG-02'];

const CLUB: SichangPick | undefined = SICHANG_PICKS.find((p) => p.id === 'sc-ko-sichang-community-based-tourism-club');

type Progress = Record<string, QuestProgress>;

/** The activities Home offers, in the order it offers them. Pure, so it is tested without a screen. */
export function activitiesToJoin(quests: readonly Quest[], progress: Progress, areaKey: AreaKey, now: Date): Quest[] {
  const area = areaByKey(areaKey);
  const mine = (q: Quest) => progress[q.id] !== undefined && progress[q.id]!.stage !== 'complete';
  const done = (q: Quest) => progress[q.id]?.stage === 'complete';
  const joinable = (q: Quest) => {
    if (!q.event) return true;
    const state = questEventState(q.event, now);
    if (state === 'open' || state === 'full') return true;
    // Over, and nobody can check in to it now. Whoever did check in still has a proof to settle.
    return mine(q) && progress[q.id]!.stage !== 'joined';
  };
  const people = (q: Quest) => {
    const at = WITH_PEOPLE.indexOf(q.code.toUpperCase());
    return at < 0 ? WITH_PEOPLE.length : at;
  };
  const starts = (q: Quest) => (q.event ? Date.parse(q.event.startsAt) : Number.MAX_SAFE_INTEGER);
  return quests
    .filter((q) => inArea(area, q) && !isRetiredQuestCode(q.code) && !isCreatorCode(q.code) && !isShoreStretch(q.id) && joinable(q))
    .sort((a, b) => Number(done(a)) - Number(done(b))
      || Number(mine(b)) - Number(mine(a))
      || starts(a) - starts(b)
      || people(a) - people(b))
    .slice(0, ACTIVITIES_ON_HOME);
}

/**
 * How many cards to hold a place for while the server is asked: what this
 * release ships for the area. The doors stand under this row, so a row that
 * came late would move them under a thumb.
 */
export const cardsExpected = (areaKey: AreaKey, now: Date): number =>
  activitiesToJoin(ACTIVE_QUESTS, {}, areaKey, now).length || activitiesToJoin(SEED_QUESTS, {}, areaKey, now).length;

export function Community({ areaKey, now, onOpenQuest, onOpenQuests }: {
  areaKey: AreaKey; now: Date; onOpenQuest?: (id: string) => void; onOpenQuests: () => void;
}) {
  const quests = useAsync(() => questsWithFallback(() => api.quests()), []);
  const progress = quests.data?.progress ?? {};
  const list = quests.data ? activitiesToJoin(quests.data.quests, progress, areaKey, now) : [];
  const club = areaKey === 'koh-sichang' ? CLUB : undefined;
  const wide = useWindowDimensions().width >= WIDE_TABS_AT;

  const waiting = quests.loading && !quests.data ? cardsExpected(areaKey, now) : 0;

  if (list.length === 0 && !club && waiting === 0 && !quests.error) return null;
  const cards = (
    <>
      {Array.from({ length: waiting }, (_, n) => <View key={n} style={[card(wide), { backgroundColor: color.brandSoft }]} />)}
      {list.map((q) => (
        <ActivityCard key={q.id} quest={q} progress={progress[q.id] ?? null} now={now} wide={wide}
          onPress={() => (onOpenQuest ? onOpenQuest(q.id) : onOpenQuests())} />
      ))}
      {club ? <ClubCard club={club} wide={wide} /> : null}
    </>
  );

  return (
    <View style={{ paddingTop: 26 }}>
      <SectionHead
        en="Join in with the community" th="ร่วมกิจกรรมกับชุมชน" zh="与社区一起行动"
        note={t({ en: 'Do something with the people who live here', th: 'ลงมือทำด้วยกันกับคนในพื้นที่', zh: '和当地人一起动手' })}
        onSeeAll={onOpenQuests}
      />
      {quests.error ? (
        <Pressable onPress={quests.reload} accessibilityRole="button" style={{ paddingHorizontal: gutter, minHeight: 44, justifyContent: 'center' }}>
          <Body size={13} colour={color.coral}>
            {t({ en: 'Could not load activities. Try again.', th: 'โหลดกิจกรรมไม่สำเร็จ · ลองใหม่', zh: '活动加载失败 · 请重试' })}
          </Body>
        </Pressable>
      ) : null}
      {wide ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, paddingHorizontal: gutter }}>{cards}</View>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: gutter, paddingBottom: 10, gap: 12, alignItems: 'stretch' }}>
          {cards}
        </ScrollView>
      )}
    </View>
  );
}

/** Narrow enough on a phone that the next card shows its edge, so the row reads as a row. */
const CARD_WIDTH = 276;
/** The same before and after the answer arrives: the doors are under this row, and must not move under a thumb. */
const CARD_HEIGHT = 365;
const PICTURE = 136;
const card = (wide: boolean) => ({
  ...(wide ? { flexGrow: 1, flexBasis: CARD_WIDTH, maxWidth: 420 } : { width: CARD_WIDTH }),
  minHeight: CARD_HEIGHT, borderRadius: 22, borderWidth: 1, borderColor: color.neutral300, backgroundColor: color.surface, overflow: 'hidden' as const,
});

function Card({ wide, picture, title, host, about, when, label, extra, action, quiet = false, role = 'button', onPress }: {
  wide: boolean; picture: React.ReactNode; title: string; host: string; about: string; when: string; label: string;
  extra?: React.ReactNode; action: string;
  /** Nothing left to do on it: the pill states a fact rather than inviting a press. */
  quiet?: boolean;
  role?: 'button' | 'link'; onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} accessibilityRole={role} accessibilityLabel={label}
      style={({ pressed }) => [shadow.card, card(wide), { opacity: pressed ? 0.88 : 1 }]}>
      <View style={{ height: PICTURE, overflow: 'hidden', backgroundColor: color.brandSoft }}>{picture}</View>
      <View style={{ flex: 1, padding: 14 }}>
        <Heading size={17} colour={color.text} numberOfLines={2}>{title}</Heading>
        <Label size={10} tracking={0.02} colour={color.neutral600} style={{ marginTop: 3, textTransform: 'none' }}>{host}</Label>
        <Body size={13} colour={color.neutral700} numberOfLines={3} style={{ marginTop: 7 }}>{about}</Body>
        <Fact icon={<Clock size={14} color={color.brand} />} text={when} tone={color.neutral700} />
        {extra}
        <View style={{ flex: 1 }} />
        <View style={{ marginTop: 12, minHeight: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: quiet ? color.brandSoft : color.brand }}>
          <Heading size={14} colour={quiet ? color.brandDeep : onFill.brand}>{action}</Heading>
        </View>
      </View>
    </Pressable>
  );
}

function Fact({ icon, text, tone }: { icon: React.ReactNode; text: string; tone: string }) {
  return (
    <View style={{ marginTop: 7, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      {icon}
      <Body size={13} colour={tone} numberOfLines={2} style={{ flex: 1, minWidth: 0 }}>{text}</Body>
    </View>
  );
}

function actionFor(progress: QuestProgress | null, full: boolean): { action: string; quiet: boolean } {
  if (progress?.stage === 'complete') return { action: t({ en: 'Done', th: 'ทำสำเร็จแล้ว', zh: '已完成' }), quiet: true };
  if (progress?.stage === 'proof_submitted' || progress?.stage === 'host_verification') {
    return { action: t({ en: 'Waiting for approval', th: 'รอผู้รับรองตรวจ', zh: '等待审核' }), quiet: true };
  }
  if (progress) return { action: t({ en: 'Carry on', th: 'ทำต่อ', zh: '继续' }), quiet: false };
  if (full) return { action: t({ en: 'Full', th: 'เต็มแล้ว', zh: '名额已满' }), quiet: true };
  return { action: t({ en: 'Join in', th: 'เข้าร่วม', zh: '参加' }), quiet: false };
}

function ActivityCard({ quest, progress, now, wide, onPress }: {
  quest: Quest; progress: QuestProgress | null; now: Date; wide: boolean; onPress: () => void;
}) {
  const state = quest.event ? questEventState(quest.event, now) : null;
  const summary = quest.about ?? sichangPilotBrief(quest.code)?.summary;
  const about = summary ? t(summary) : quest.event ? meetAt(quest.where) : t(quest.where);
  const host = t(strings.quests.by(quest.host.name));
  const when = quest.event ? eventWhen(quest.event) : t(quest.duration);
  const coupon = quest.coupon && progress?.stage !== 'complete'
    ? t({ en: `Coupon: ${quest.coupon.rewardName}`, th: `คูปอง: ${quest.coupon.rewardName}`, zh: `优惠券：${quest.coupon.rewardName}` })
    : null;
  const seats = quest.event && state ? eventSeats(quest.event, state) : null;
  const next = actionFor(progress, state === 'full');
  return (
    <Card
      wide={wide} onPress={onPress} title={t(quest.name)} host={host} about={about} when={when} {...next}
      label={[t(quest.name), about, host, when, seats, coupon, next.action].filter(Boolean).join(', ')}
      picture={<ActivityPicture quest={quest} />}
      extra={(
        <>
          {seats ? <Fact icon={<Users size={14} color={color.brand} />} text={seats} tone={color.neutral700} /> : null}
          {coupon ? <Fact icon={<Ticket size={14} color={color.accent700} />} text={coupon} tone={color.accent700} /> : null}
        </>
      )}
    />
  );
}

/** The island's drawings are banners five times as wide as they are tall, with their figures right of the middle. */
const BANNER = { ratio: 1540 / 306, focus: 0.62 } as const;

function ActivityPicture({ quest }: { quest: Quest }) {
  const source = questArtworkSource(quest);
  if (!isIslandBanner(quest)) return <Image source={source} accessible={false} resizeMode="cover" style={{ width: '100%', height: '100%' }} />;
  const width = PICTURE * BANNER.ratio;
  return (
    <Image source={source} accessible={false} resizeMode="cover"
      style={{ position: 'absolute', top: 0, left: '50%', marginLeft: -BANNER.focus * width, width, height: PICTURE }} />
  );
}

/**
 * The people of the island who already run workshops, whether or not this app
 * exists. Their page takes the booking, so the card opens it, and the tap is
 * counted as the one on their Local Picks card is.
 *
 * NO PHOTOGRAPH: nobody has given one the right to be here, and a picture of
 * some other workshop would be read as theirs.
 */
function ClubCard({ club, wide }: { club: SichangPick; wide: boolean }) {
  const link = club.link;
  if (!link) return null;
  const title = t({ en: 'Workshops with islanders', th: 'เวิร์กช็อปกับคนเกาะ', zh: '与岛民一起做手作' });
  const host = t(strings.quests.by(t(pickName(club))));
  const about = t({
    en: 'Hand-stitched batik, planting coral and releasing young crabs.',
    th: 'ทำผ้าบาติกเย็บมือ ปลูกปะการัง และปล่อยปูม้า',
    zh: '手缝蜡染、种植珊瑚、放流梭子蟹。',
  });
  const when = t({ en: 'Ask the club for dates and prices', th: 'ถามรอบและราคากับชมรม', zh: '日期与价格请询问该团体' });
  return (
    <Card
      wide={wide} role="link" title={title} host={host} about={about} when={when}
      action={t({ en: "Open the club's page", th: 'เปิดเพจชมรม', zh: '打开团体主页' })}
      label={[title, about, host, when].join(', ')}
      onPress={() => { countTap(club.id, 'page'); void Linking.openURL(link); }}
      picture={(
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 14, backgroundColor: doorTint.gashapon.fill }}>
          {[Palette, ShellIcon, Fish].map((Icon, i) => (
            <View key={i} style={{ width: 58, height: 58, borderRadius: radius.md, backgroundColor: color.surface, alignItems: 'center', justifyContent: 'center' }}>
              <Icon size={28} color={doorTint.gashapon.ink} strokeWidth={1.8} />
            </View>
          ))}
        </View>
      )}
    />
  );
}
