/**
 * The room of the traveller's own ChangChang.
 *
 * Four things, in the order somebody asks them: who lives here and how it is
 * doing, what would move it on, what is on the shelf and why, and what does
 * and does not make it grow. Everything is `GET /changchang`; nothing on this
 * screen is counted here.
 *
 * NO METER FALLS. The bar only shows the way to the next stage, and the screen
 * says out loud that staying away costs nothing. `core/changchang.ts` has the
 * argument.
 */

import React from 'react';
import { Animated, Easing, Image, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { BadgeCheck, Check, ChevronLeft, ChevronRight, Footprints, MapPin, Shirt, Wallet, type LucideIcon } from 'lucide-react-native';
import {
  CHANGCHANG_KINDS_OF_PLACE, CHANGCHANG_LADDER, CHANGCHANG_STAGES, CHANGCHANG_STAGE_NAME, KEEPSAKE_NAME,
  changChangHave, changChangRung, greeterFor,
  type ChangChangEvidence, type ChangChangKeepsake, type ChangChangRoom, type ChangChangRung, type Greeter, type Localised,
} from '@chivago/core';
import { api } from '../../api/client.ts';
import { photoUri } from '../../api/photos.ts';
import { Button, IconButton } from '../../components/Button.tsx';
import { CLIPS_DOOR_CLEAR } from '../../components/ClipsDoor.tsx';
import { ErrorState, LoadingState } from '../../components/States.tsx';
import { Body, Heading, Label } from '../../components/Type.tsx';
import { formatDate } from '../../i18n/format.ts';
import { t } from '../../i18n/locale.ts';
import { useReduceMotion } from '../../components/reduce-motion.ts';
import { useAsync } from '../../state/store.tsx';
import { color, gutter, onFill, radius, shadow } from '../../theme/index.ts';
import { RoomScene } from './RoomScene.tsx';
import { KEEPSAKE_PICTURES } from './room-pictures.ts';

/** Wide enough for a tablet, narrow enough that the room stays a room. */
const COLUMN = 560;
/** The narrowest screen, at ordinary text size, that holds all five stage names. */
const NAMES_FIT = 360;
const WOOD = '#4A3520';
const WOOD_SOFT = '#75593A';
/** The unclimbed part of any bar on this screen: the room's own wood, not a grey. */
const UNCLIMBED = '#F0DCC0';
/** Long enough to read as a climb, short enough that nobody waits for it. */
const CLIMB_MS = 850;
/** Past this, the pips are thinner than the gaps between them and stop helping. */
const PIPS_MAX = 10;

export function ChangChangRoomScreen({ onBack, onFindQuest, onOpenFashion, onOpenMascots }: {
  onBack: () => void;
  onFindQuest: () => void;
  onOpenFashion: () => void;
  onOpenMascots: () => void;
}) {
  const { width } = useWindowDimensions();
  const room = useAsync(() => api.changChang(), []);
  const greeter = greeterFor('koh-sichang');
  const column = Math.min(width, COLUMN);

  return (
    <View style={{ flex: 1, backgroundColor: '#FFF8EE' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: gutter, paddingVertical: 12, backgroundColor: color.brandDeep }}>
        <IconButton inverted onPress={onBack} accessibilityLabel={t({ en: 'Back', th: 'ย้อนกลับ', zh: '返回' })}>
          <ChevronLeft size={20} color="#FFFFFF" strokeWidth={2} />
        </IconButton>
        <Heading size={18} colour={onFill.brandDeep} style={{ flex: 1 }}>
          {t({ en: 'Your ChangChang', th: 'ห้องของน้องชังชัง', zh: '你的昌昌' })}
        </Heading>
        {room.data ? (
          <Body size={13} colour="#FFD79A">{itemCount(room.data.keepsakes.length)}</Body>
        ) : null}
      </View>
      <ScrollView showsVerticalScrollIndicator={false}>
        {room.loading && !room.data ? <LoadingState /> : null}
        {room.error && !room.data ? <ErrorState message={room.error} onRetry={room.reload} /> : null}
        {room.data && greeter ? (
          <View style={{ width: column, alignSelf: 'center' }}>
            <RoomScene width={column} stage={room.data.stage} keepsakes={room.data.keepsakes} greeter={greeter} />
            <View style={{ paddingHorizontal: gutter, marginTop: -18, gap: 14 }}>
              <GrowthCard room={room.data} greeter={greeter} onFindQuest={onFindQuest} />
              <ShelfList keepsakes={room.data.keepsakes} />
              <WhatCounts />
              <Door
                icon={<Shirt size={20} color="#6B4BA8" />} ground="#ECE6F7" ink="#3F2A6B" onPress={onOpenFashion}
                title={{ en: 'Wardrobe', th: 'ตู้เสื้อผ้า', zh: '衣橱' }}
                sub={{ en: 'Outfits you have collected. An outfit never makes ChangChang grow.', th: 'ชุดที่สะสมไว้ ชุดไม่ได้ทำให้น้องโตขึ้น', zh: '你收集的服装。服装不会让昌昌成长。' }}
              />
              <Door
                icon={<MapPin size={20} color="#8F5A00" />} ground="#FDF0D6" ink="#5E3D05" onPress={onOpenMascots}
                title={{ en: 'Friends in 77 provinces', th: 'เพื่อนของน้อง 77 จังหวัด', zh: '77 府的伙伴' }}
                sub={{ en: 'One for each province. Go there to meet it.', th: 'จังหวัดละหนึ่งตัว ต้องไปถึงที่จึงจะได้เจอ', zh: '每府一位，亲自前往才能遇见。' }}
              />
              <Body size={13} colour={WOOD_SOFT}>{t(greeter.made)}</Body>
            </View>
          </View>
        ) : null}
        <View style={{ height: CLIPS_DOOR_CLEAR }} />
      </ScrollView>
    </View>
  );
}

const itemCount = (n: number): string => t({ en: `${n} ${n === 1 ? 'item' : 'items'}`, th: `ของ ${n} ชิ้น`, zh: `${n} 件物品` });

const card = { backgroundColor: color.surface, borderWidth: 1, borderColor: '#F0DCC0', borderRadius: radius.md, padding: 16 } as const;

function GrowthCard({ room, greeter, onFindQuest }: { room: ChangChangRoom; greeter: Greeter; onFindQuest: () => void }) {
  const { width, fontScale } = useWindowDimensions();
  const still = useReduceMotion();
  const reached = CHANGCHANG_STAGES.indexOf(room.stage);
  const { next } = room;

  // Where this traveller stands, measured in segments of the five-stage track:
  // one whole segment per stage reached, plus however far up the next rung they
  // have come. At the top it lands on five and the track is full.
  const target = reached + 1 + (next && next.need > 0 ? next.have / next.need : 0);
  const left = next ? changChangRung(next.stage)?.left(Math.max(1, next.need - next.have)) : null;

  // ONE value drives the whole card, so the track, the pips and the rung bars
  // sweep as a single movement rather than four that nearly agree. Width cannot
  // go on the native driver; this runs once on mount and never loops.
  const climb = React.useRef(new Animated.Value(0)).current;
  React.useEffect(() => {
    if (still) { climb.setValue(1); return undefined; }
    climb.setValue(0);
    const run = Animated.timing(climb, {
      toValue: 1, duration: CLIMB_MS, easing: Easing.out(Easing.cubic), useNativeDriver: false,
    });
    run.start();
    return () => run.stop();
  }, [still, climb, target]);

  // Five names side by side break mid-word on a small phone or in large type.
  // There the two ends are named, and the chip and the next step name the rest.
  const roomy = width / fontScale >= NAMES_FIT;
  const named = CHANGCHANG_STAGES.filter((_, i) => roomy || i === 0 || i === CHANGCHANG_STAGES.length - 1);

  return (
    <View style={[shadow.card, card]}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 10, rowGap: 4 }}>
        <Heading size={21} colour={WOOD}>{t(greeter.name)}</Heading>
        <View style={{ backgroundColor: color.accent, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 3 }}>
          <Body size={13} colour="#FFFFFF">{t(CHANGCHANG_STAGE_NAME[room.stage])}</Body>
        </View>
      </View>
      {left ? <Heading size={16} colour="#1F7A44" style={{ marginTop: 8 }}>{t(left)}</Heading> : null}
      {room.stage === 'egg' ? (
        <Body size={13} colour={WOOD_SOFT} style={{ marginTop: 4 }}>
          {t({
            en: 'The ChangChang on Home guides everybody. This egg is yours, and it hatches from what you do on Koh Sichang.',
            th: 'ชังชังที่หน้าแรกเป็นไกด์ของทุกคน ส่วนไข่ใบนี้เป็นของคุณ และจะฟักจากสิ่งที่คุณทำบนเกาะสีชัง',
            zh: '首页的昌昌是大家的向导。这枚蛋属于你，会随着你在锡昌岛上的行动而孵化。',
          })}
        </Body>
      ) : null}

      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={t({ en: 'Growth', th: 'ความคืบหน้าของน้อง', zh: '成长进度' })}
        accessibilityValue={{ min: 0, max: CHANGCHANG_STAGES.length, now: Math.round(target * 10) / 10 }}
        style={{ flexDirection: 'row', gap: 5, marginTop: 14 }}
      >
        {CHANGCHANG_STAGES.map((stage, i) => (
          <View key={stage} style={{ flex: 1, height: 12, borderRadius: 6, backgroundColor: UNCLIMBED, overflow: 'hidden' }}>
            <Animated.View
              style={{
                height: '100%',
                borderRadius: 6,
                backgroundColor: color.accent,
                width: climb.interpolate({
                  inputRange: [0, 1],
                  outputRange: ['0%', `${Math.max(0, Math.min(1, target - i)) * 100}%`],
                }),
              }}
            />
          </View>
        ))}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 5, marginTop: 5 }}>
        {named.map((stage) => (
          <Label
            key={stage} size={11} tracking={0}
            colour={CHANGCHANG_STAGES.indexOf(stage) <= reached ? '#1F7A44' : WOOD_SOFT}
            style={{ ...(roomy ? { flex: 1 } : null), textAlign: 'center', textTransform: 'none' }}
          >
            {t(CHANGCHANG_STAGE_NAME[stage])}
          </Label>
        ))}
      </View>

      <Ladder room={room} reached={reached} climb={climb} />

      {next ? null : (
        <Body size={13} colour={WOOD_SOFT} style={{ marginTop: 12 }}>
          {t({ en: 'The highest stage there is. New quests still add to the shelf.', th: 'ถึงขั้นสูงสุดแล้ว ภารกิจใหม่ยังได้ของขึ้นชั้นเหมือนเดิม', zh: '已达到最高阶段。新任务仍会为架子添上物品。' })}
        </Body>
      )}
      <View style={{ marginTop: 14 }}>
        <Button label="Find an island quest" thai="หาภารกิจบนเกาะ" chinese="寻找岛上任务" onPress={onFindQuest} />
      </View>
      <Body size={13} colour={WOOD_SOFT} style={{ marginTop: 12 }}>
        {t({
          en: 'ChangChang never gets hungry, sad or ill. Stay away for two months and it waits, exactly as you left it.',
          th: 'น้องไม่หิว ไม่เศร้า ไม่ป่วย หายไปสองเดือนน้องก็รออยู่ที่ขั้นเดิม',
          zh: '昌昌不会饿、不会难过，也不会生病。离开两个月，它仍在原来的阶段等你。',
        })}
      </Body>
    </View>
  );
}

/**
 * The whole climb, written down before anybody has climbed it.
 *
 * The screen used to name only the next step, so the fourth rung was a surprise
 * three rungs away. A person deciding whether to spend a Saturday on this is
 * owed the whole price list, so every rung carries its number AND the unit that
 * number is counted in - days, approvals, kinds of place. There is no single
 * score to add them up with, and one would have to invent an exchange rate
 * between a habitat and a day that nothing honest supports.
 */
function Ladder({ room, reached, climb }: { room: ChangChangRoom; reached: number; climb: Animated.Value }) {
  return (
    <View style={{ marginTop: 18 }}>
      <Heading size={14} colour={WOOD} style={{ marginBottom: 6 }}>
        {t({ en: 'The whole climb', th: 'ทั้งเส้นทางกว่าน้องจะโต', zh: '完整的成长路线' })}
      </Heading>
      {CHANGCHANG_LADDER.map((rung, i) => {
        const at = CHANGCHANG_STAGES.indexOf(rung.stage);
        return (
          <Rung
            key={rung.stage} rung={rung} index={i + 1} last={i === CHANGCHANG_LADDER.length - 1}
            evidence={room.evidence} climb={climb}
            state={at <= reached ? 'done' : at === reached + 1 ? 'now' : 'ahead'}
          />
        );
      })}
    </View>
  );
}

/** Where the middle of a rung's number sits, measured from the top of its row. The path runs through it. */
const NODE = { size: 26, top: 9 } as const;

/** One rung. The one being climbed says more than the others, because it is the one somebody can act on today. */
function Rung({ rung, index, last, evidence, state, climb }: {
  rung: ChangChangRung; index: number; last: boolean; evidence: ChangChangEvidence;
  state: 'done' | 'now' | 'ahead'; climb: Animated.Value;
}) {
  const done = state === 'done';
  const now = state === 'now';
  const have = Math.min(changChangHave(evidence, rung.stage), rung.need);
  const count = `${have} / ${rung.need} ${t(rung.unit)}`;
  const reachedWord = t({ en: 'Reached', th: 'ถึงแล้ว', zh: '已达成' });
  const places = now && rung.stage === 'knowsIsland';
  return (
    <View
      accessible
      accessibilityLabel={[
        t(CHANGCHANG_STAGE_NAME[rung.stage]),
        done ? reachedWord : now ? `${count} · ${t(rung.how)}` : t(rung.price),
        places ? t({ en: 'Done: ', th: 'ผ่านแล้ว: ', zh: '已完成：' }) + (kindsDone(evidence).map((k) => t(k.name)).join(', ') || '0') : '',
      ].filter(Boolean).join(' · ')}
      style={{ flexDirection: 'row', gap: 10 }}
    >
      <View style={{ width: NODE.size, alignItems: 'center' }}>
        {index > 1 ? <Path from={0} height={NODE.top} walked={done || now} /> : null}
        {last ? null : <Path from={NODE.top + NODE.size} walked={done} />}
        <View
          style={{
            width: NODE.size, height: NODE.size, borderRadius: NODE.size / 2, marginTop: NODE.top,
            alignItems: 'center', justifyContent: 'center',
            backgroundColor: done ? color.accent : color.surface,
            borderWidth: done ? 0 : 2, borderColor: now ? color.accent : UNCLIMBED,
          }}
        >
          {done
            ? <Check size={16} color="#FFFFFF" strokeWidth={3} />
            : <Label size={11} tracking={0} colour={now ? '#1F7A44' : WOOD_SOFT}>{String(index)}</Label>}
        </View>
      </View>
      <View
        style={{
          flex: 1, minWidth: 0, borderRadius: 14, paddingVertical: now ? 11 : 10, paddingHorizontal: now ? 13 : 2,
          marginVertical: now ? 3 : 0, backgroundColor: now ? '#FFF6E8' : 'transparent',
        }}
      >
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: 8 }}>
          <Heading size={now ? 16 : 14} colour={done || now ? WOOD : WOOD_SOFT}>{t(CHANGCHANG_STAGE_NAME[rung.stage])}</Heading>
          {now
            ? <Heading size={16} colour="#1F7A44">{count}</Heading>
            : <Body size={13} colour={done ? '#1F7A44' : WOOD_SOFT}>{done ? reachedWord : t(rung.price)}</Body>}
        </View>
        {now ? <PipBar have={have} need={rung.need} climb={climb} /> : null}
        {places ? <PlacesToGo evidence={evidence} /> : null}
        {now ? (
          <Body size={13} colour={WOOD_SOFT} style={{ marginTop: 8 }}>
            {/* The four places are ticked off above, so the sentence that lists them would say it twice. */}
            {places
              ? t({ en: 'The host has to approve each one. A stretch of shoreline counts as the beach.', th: 'ผู้จัดต้องตรวจผ่าน ภารกิจเก็บขยะชายฝั่งนับเป็นชายหาด', zh: '每项都需主办方审核通过。海岸清洁任务算作海滩。' })
              : t(rung.how)}
          </Body>
        ) : null}
        {state === 'ahead' && have > 0 ? (
          // Work already behind this rung, counted before it is the one in front.
          // Somebody three rungs from guardian has still done some of it, and a
          // price list that hid that would be reading them the wrong total.
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 }}>
            <View style={{ flex: 1 }}><PipBar have={have} need={rung.need} climb={climb} slim /></View>
            <Label size={11} tracking={0} colour={WOOD_SOFT}>{`${have} / ${rung.need}`}</Label>
          </View>
        ) : null}
      </View>
    </View>
  );
}

/** The path between two rungs: green where it has been walked. */
function Path({ from, height, walked }: { from: number; height?: number; walked: boolean }) {
  return (
    <View
      style={{
        position: 'absolute', top: from, width: 3, backgroundColor: walked ? color.accent : UNCLIMBED,
        ...(height === undefined ? { bottom: 0 } : { height }),
      }}
    />
  );
}

const kindsDone = (e: ChangChangEvidence) => CHANGCHANG_KINDS_OF_PLACE.filter((k) => e.habitatsVerified.includes(k.layer));

/** Which kinds of place are done and which are still to go. The number alone never said where to go next. */
function PlacesToGo({ evidence }: { evidence: ChangChangEvidence }) {
  const been = kindsDone(evidence);
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
      {CHANGCHANG_KINDS_OF_PLACE.map((kind) => {
        const done = been.includes(kind);
        return (
          <View
            key={kind.layer}
            style={{
              flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingHorizontal: 8, paddingVertical: 4, borderRadius: radius.lg,
              // Two and two, so no kind of place is ever left alone on a line of its own.
              flexGrow: 1, flexBasis: '45%',
              borderWidth: 1.5, borderColor: done ? color.accent : '#D9BE97', borderStyle: done ? 'solid' : 'dashed',
              backgroundColor: done ? color.accent : 'transparent',
            }}
          >
            {done ? <Check size={13} color="#FFFFFF" strokeWidth={3} /> : null}
            <Body size={13} colour={done ? '#FFFFFF' : WOOD_SOFT}>{t(kind.name)}</Body>
          </View>
        );
      })}
    </View>
  );
}

/**
 * The bar for the rung being climbed, divided into the units it is counted in.
 *
 * The divisions are the point: two days reads as two boxes, one of them filled,
 * which is countable at a glance in a way that "1 / 2" under a smooth bar is
 * not. Past ten the divisions are thinner than the gaps and the bar goes plain.
 */
function PipBar({ have, need, climb, slim }: { have: number; need: number; climb: Animated.Value; slim?: boolean }) {
  const pips = need > 1 && need <= PIPS_MAX ? need : 0;
  const h = slim ? 6 : 10;
  return (
    <View style={{ height: h, borderRadius: h / 2, backgroundColor: UNCLIMBED, overflow: 'hidden', marginTop: slim ? 6 : 9 }}>
      <Animated.View
        style={{
          height: '100%', borderRadius: h / 2, backgroundColor: slim ? '#9BC4A8' : color.accent,
          width: climb.interpolate({ inputRange: [0, 1], outputRange: ['0%', `${(have / need) * 100}%`] }),
        }}
      />
      {Array.from({ length: Math.max(0, pips - 1) }).map((_, k) => (
        <View
          key={k}
          style={{
            position: 'absolute', top: 0, bottom: 0, width: 2,
            left: `${((k + 1) / need) * 100}%`, backgroundColor: '#FFF8EE',
          }}
        />
      ))}
    </View>
  );
}

function ShelfList({ keepsakes }: { keepsakes: readonly ChangChangKeepsake[] }) {
  return (
    <View style={card}>
      <Heading size={17} colour={WOOD}>{t({ en: 'On the shelf', th: 'ของบนชั้น', zh: '架子上的物品' })}</Heading>
      <Body size={13} colour={WOOD_SOFT} style={{ marginTop: 3 }}>
        {keepsakes.length > 0
          ? t({ en: 'None of it can be bought. The items are models made for this room; the dates and places are your real record.', th: 'ซื้อไม่ได้สักชิ้น ตัวของเป็นโมเดลที่ปั้นขึ้นสำหรับห้องนี้ ส่วนวันที่และสถานที่คือบันทึกจริงของคุณ', zh: '一件都买不到。物品是为这个房间制作的模型，日期和地点是你真实的记录。' })
          : t({ en: 'Still empty. Your first check-in on Koh Sichang leaves a postcard here.', th: 'ยังว่างอยู่ เช็กอินครั้งแรกบนเกาะสีชังแล้วจะได้โปสการ์ดมาวางใบแรก', zh: '还是空的。你在锡昌岛的第一次签到会留下一张明信片。' })}
      </Body>
      {keepsakes.map((item) => <ShelfRow key={item.id} item={item} />)}
    </View>
  );
}

function ShelfRow({ item }: { item: ChangChangKeepsake }) {
  // The island's own day, whatever time zone the reader has gone home to.
  const day = formatDate(`${item.on}T12:00:00+07:00`, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Bangkok' });
  const proof = item.approvedBy
    ? t({ en: `Approved by ${item.approvedBy}`, th: `ตรวจโดย ${item.approvedBy}`, zh: `审核方：${item.approvedBy}` })
    : t({ en: 'Measured by your phone', th: 'วัดจากมือถือของคุณ', zh: '由你的手机测得' });
  return (
    <View accessible style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 12 }}>
      <View style={{ width: 56, height: 56, borderRadius: 16, backgroundColor: '#FBEFDD', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
        <Image source={{ uri: photoUri(KEEPSAKE_PICTURES[item.kind]) }} accessible={false} resizeMode="contain" style={{ width: 52, height: 52 }} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Heading size={14} colour={WOOD}>{t(KEEPSAKE_NAME[item.kind])}</Heading>
        <Body size={13} colour={WOOD}>{t(item.what)}</Body>
        <Body size={13} colour={WOOD_SOFT}>{`${day} · ${proof}`}</Body>
      </View>
    </View>
  );
}

const COUNTS: { key: string; icon: LucideIcon; grows: boolean; what: Localised; effect: Localised }[] = [
  {
    key: 'quest', icon: BadgeCheck, grows: true,
    what: { en: 'A quest the host approved', th: 'ภารกิจที่ผู้จัดตรวจผ่าน', zh: '主办方审核通过的任务' },
    effect: { en: 'Grows, and adds an item', th: 'ทำให้โต และได้ของหนึ่งชิ้น', zh: '促进成长，并获得一件物品' },
  },
  {
    key: 'walk', icon: Footprints, grows: true,
    what: { en: 'A walk between two check-ins', th: 'เดินจากจุดเช็กอินหนึ่งไปอีกจุด', zh: '在两个签到点之间步行' },
    effect: { en: 'Hatches the egg', th: 'ทำให้ไข่ฟัก', zh: '让蛋孵化' },
  },
  {
    key: 'visit', icon: MapPin, grows: false,
    what: { en: 'A single check-in', th: 'เช็กอินครั้งเดียว', zh: '仅一次签到' },
    effect: { en: 'A postcard, but no growth', th: 'ได้โปสการ์ด แต่ยังไม่โต', zh: '获得明信片，但不会成长' },
  },
  {
    key: 'pay', icon: Wallet, grows: false,
    what: { en: 'Money or points', th: 'เงินหรือแต้ม', zh: '金钱或积分' },
    effect: { en: 'No effect at all', th: 'ไม่มีผล', zh: '没有任何作用' },
  },
];

function WhatCounts() {
  return (
    <View style={card}>
      <Heading size={17} colour={WOOD}>{t({ en: 'What makes it grow', th: 'อะไรทำให้น้องโต', zh: '什么能让它成长' })}</Heading>
      {COUNTS.map(({ key, icon: Icon, grows, what, effect }) => (
        <View key={key} accessible style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 12 }}>
          <Icon size={20} color={grows ? color.accent : WOOD_SOFT} strokeWidth={2} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Body size={14} colour={WOOD}>{t(what)}</Body>
            <Body size={13} colour={grows ? '#1F7A44' : WOOD_SOFT}>{t(effect)}</Body>
          </View>
        </View>
      ))}
    </View>
  );
}

function Door({ icon, ground, ink, title, sub, onPress }: {
  icon: React.ReactNode; ground: string; ink: string; title: Localised; sub: Localised; onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress} accessibilityRole="button" accessibilityLabel={t(title)}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, padding: 14, borderRadius: radius.md, backgroundColor: ground, opacity: pressed ? 0.8 : 1 })}
    >
      <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }}>{icon}</View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Heading size={15} colour={ink}>{t(title)}</Heading>
        <Body size={13} colour={ink}>{t(sub)}</Body>
      </View>
      <ChevronRight size={18} color={ink} strokeWidth={2.2} />
    </Pressable>
  );
}
