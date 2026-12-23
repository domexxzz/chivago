/**
 * The creator space (docs/85, CHV-32a and CHV-34): practise, film, post.
 *
 * Three steps and they are in that order for a reason. The game is the two
 * decisions every post needs, made where a mistake costs nothing. The briefs
 * are what to film. The posts are what other people made of the same briefs.
 *
 * A BRIEF SAYS WHETHER IT PAYS BEFORE ANYBODY WALKS TO IT. One is worth XP
 * only once a host has agreed to review it, and the API is who knows that: a
 * brief whose code is in `/quests` is a quest, and every other one is a thing
 * worth filming with no reward attached. Drawing them alike would send
 * somebody to a beach for a number that never arrives.
 *
 * NO EARNINGS, AND IT SAYS SO. "Creator" reads as income to the people this is
 * for. The app takes no money and passes none on, so the page states it once,
 * at the foot, rather than leaving a creator to find out after ten posts.
 */

import React from 'react';
import { Image, Pressable, ScrollView, View } from 'react-native';
import { Camera, ChevronDown, ChevronRight, MapPin, Play } from 'lucide-react-native';
import {
  CREATOR_BRIEFS, creatorBrief, creatorCodeIn, creatorTag,
  type Bilingual, type CreatorBrief, type CreatorTheme, type Quest,
} from '@chivago/core';
import { tint, type TintKey } from '@chivago/tokens';

import creatorHero from '../../assets/quest-sichang-green-journey.webp';
import { api, type CommunityPost } from '../api/client.ts';
import { CLIPS_DOOR_CLEAR } from '../components/ClipsDoor.tsx';
import { Button } from '../components/Button.tsx';
import { GAME_ICON } from '../components/game-icons.ts';
import { PushHeader } from '../components/Shell.tsx';
import { ErrorState, LoadingState } from '../components/States.tsx';
import { Body, Heading, Label } from '../components/Type.tsx';
import { miniGame, type MiniGameKey } from '../games/index.ts';
import { t } from '../i18n/locale.ts';
import { useAsync } from '../state/store.tsx';
import { color, gutter, onFill, shadow } from '../theme/index.ts';
import { communityMediaUri } from './CommunityFeedScreen.tsx';

const PRACTICE: MiniGameKey = 'true-frame';

const THEME: Record<CreatorTheme, { tone: TintKey; label: Bilingual }> = {
  'clean-up': { tone: 'sand', label: { en: 'Clean-up', th: 'เก็บขยะ', zh: '清理垃圾' } },
  nature: { tone: 'teal', label: { en: 'Nature', th: 'รักษาธรรมชาติ', zh: '保护自然' } },
  wildlife: { tone: 'lilac', label: { en: 'Wildlife', th: 'ดูแลสัตว์ป่า', zh: '关爱野生动物' } },
  'how-to': { tone: 'sky', label: { en: 'How to visit', th: 'วิธีเที่ยว', zh: '旅行攻略' } },
};

/** What the composer opens with. The tag is what files the post under its brief. */
export const creatorDraft = (brief: CreatorBrief): string =>
  `${t(brief.name)}\n\n${creatorTag(brief.code)}`;

export function CreatorScreen({
  onBack, onOpenGame, onOpenQuest, onPost, onOpenCommunity,
}: {
  onBack: () => void;
  onOpenGame: (key: MiniGameKey) => void;
  onOpenQuest: (id: string) => void;
  /** Opens the composer with these words already in it. */
  onPost: (draft: string) => void;
  onOpenCommunity: () => void;
}) {
  const quests = useAsync(() => api.quests(), []);
  const feed = useAsync(() => api.communityFeed(), []);
  const [openCode, setOpenCode] = React.useState<string | null>(null);
  const published = quests.data?.quests;
  const work = (feed.data?.posts ?? []).filter((post) => creatorCodeIn(post.body) !== null);

  return (
    <View style={{ flex: 1, backgroundColor: color.bg }}>
      <PushHeader context={t({ en: 'CREATOR SPACE', th: 'พื้นที่ครีเอเตอร์', zh: '创作者空间' })} onBack={onBack} />
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ width: '100%', maxWidth: 760, alignSelf: 'center', paddingHorizontal: gutter, paddingBottom: CLIPS_DOOR_CLEAR }}
        showsVerticalScrollIndicator={false}
      >
        <Viewfinder />
        <Heading size={27} style={{ marginTop: 18 }}>
          {t({ en: 'Film the island. Tell it straight.', th: 'ถ่ายเกาะให้สวย เล่าให้ตรง', zh: '拍好这座岛，讲真话' })}
        </Heading>
        <Body size={14} colour={color.neutral700} style={{ marginTop: 6 }}>
          {t({
            en: 'Practise a frame, pick a brief, then post what you filmed.',
            th: 'ซ้อมจัดเฟรม เลือกโจทย์ แล้วโพสต์งานที่ถ่าย',
            zh: '先练习取景，再选题拍摄，然后发布作品。',
          })}
        </Body>

        <Step n={1} title={t({ en: 'Practise the frame', th: 'ซ้อมจัดเฟรม', zh: '练习取景' })} />
        <PracticeCard onPress={() => onOpenGame(PRACTICE)} />

        <Step n={2} title={t({ en: 'Pick a brief', th: 'เลือกโจทย์ถ่าย', zh: '选择拍摄题目' })} />
        <View style={{ gap: 10 }}>
          {CREATOR_BRIEFS.map((brief) => (
            <BriefCard
              key={brief.code}
              brief={brief}
              quest={published && (published.find((q) => q.code === brief.code) ?? null)}
              open={openCode === brief.code}
              onToggle={() => setOpenCode((was) => (was === brief.code ? null : brief.code))}
              onOpenQuest={onOpenQuest}
              onPost={() => onPost(creatorDraft(brief))}
            />
          ))}
        </View>

        <Step n={3} title={t({ en: 'Work from creators', th: 'งานจากครีเอเตอร์', zh: '创作者作品' })} />
        {feed.error ? <ErrorState message={feed.error} onRetry={feed.reload} /> : null}
        {feed.loading && !feed.data ? <LoadingState /> : null}
        {feed.data && work.length === 0 ? (
          <Body size={14} colour={color.neutral700}>
            {t({
              // The feed hands over its newest posts only, so this cannot say "nobody ever".
              en: 'No recent posts answer a brief. Open one above and post yours.',
              th: 'ช่วงนี้ยังไม่มีโพสต์ตามโจทย์ เปิดโจทย์ด้านบนแล้วโพสต์งานของคุณได้เลย',
              zh: '近期还没有按题目发布的作品。打开上面的题目，发布你的作品吧。',
            })}
          </Body>
        ) : null}
        <View style={{ gap: 10 }}>
          {work.map((post) => <WorkRow key={post.id} post={post} />)}
        </View>
        <Button
          variant="secondary"
          label={t({ en: 'See the whole community feed', th: 'ดูฟีดชุมชนทั้งหมด', zh: '查看全部社区动态' })}
          onPress={onOpenCommunity}
          style={{ marginTop: 14 }}
        />

        <Body size={13} colour={color.neutral700} style={{ marginTop: 22 }}>
          {t({
            en: 'ChivarGo does not pay creators, and cannot take tips or subscriptions yet.',
            th: 'ตอนนี้ ChivarGo ยังไม่มีค่าตอบแทนให้ครีเอเตอร์ และยังรับเงินสนับสนุนหรือค่าสมาชิกไม่ได้',
            zh: 'ChivarGo 目前不向创作者付费，也暂不支持打赏或订阅。',
          })}
        </Body>
      </ScrollView>
    </View>
  );
}

/** The hero, seen the way a creator sees it: through the corners of a frame. */
function Viewfinder() {
  const corner = { position: 'absolute' as const, width: 30, height: 30, borderColor: '#FFFFFF' };
  return (
    <View style={{ marginTop: 16, height: 190, borderRadius: 6, overflow: 'hidden', backgroundColor: color.brandSoft }}>
      <Image
        source={creatorHero}
        resizeMode="cover"
        accessibilityLabel={t({
          en: 'Two squirrels walking by the sea, one with a camera',
          th: 'กระรอกสองตัวเดินริมทะเล ตัวหนึ่งคล้องกล้อง',
          zh: '两只松鼠在海边散步，其中一只挂着相机',
        })}
        style={{ width: '100%', height: '100%' }}
      />
      <View style={[corner, { top: 14, left: 14, borderTopWidth: 4, borderLeftWidth: 4 }]} />
      <View style={[corner, { top: 14, right: 14, borderTopWidth: 4, borderRightWidth: 4 }]} />
      <View style={[corner, { bottom: 14, left: 14, borderBottomWidth: 4, borderLeftWidth: 4 }]} />
      <View style={[corner, { bottom: 14, right: 14, borderBottomWidth: 4, borderRightWidth: 4 }]} />
    </View>
  );
}

function Step({ n, title }: { n: number; title: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 28, marginBottom: 12 }}>
      <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: color.brand, alignItems: 'center', justifyContent: 'center' }}>
        <Label size={11} tracking={0} colour={onFill.brand}>{n}</Label>
      </View>
      <Heading size={19}>{title}</Heading>
    </View>
  );
}

function PracticeCard({ onPress }: { onPress: () => void }) {
  const game = miniGame(PRACTICE)!;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={t(game.name)}
      accessibilityHint={t(game.blurb)}
      style={({ pressed }) => [shadow.card, {
        flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, borderRadius: 20,
        backgroundColor: color.surface, borderWidth: 1, borderColor: '#CBE7F0', opacity: pressed ? 0.86 : 1,
      }]}
    >
      <Image source={GAME_ICON[PRACTICE]} resizeMode="contain" style={{ width: 64, height: 64, borderRadius: 14 }} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Heading size={17}>{t(game.name)}</Heading>
        <Body size={13} colour={color.neutral700} style={{ marginTop: 3 }}>{t(game.blurb)}</Body>
      </View>
      <ChevronRight size={20} color={color.brand} strokeWidth={2.2} />
    </Pressable>
  );
}

function BriefCard({
  brief, quest, open, onToggle, onOpenQuest, onPost,
}: {
  brief: CreatorBrief;
  /** The live quest for this brief, null when no host has opened it, undefined until the API has said. */
  quest: Quest | null | undefined;
  open: boolean;
  onToggle: () => void;
  onOpenQuest: (id: string) => void;
  onPost: () => void;
}) {
  const theme = THEME[brief.theme];
  const tone = tint[theme.tone];
  const place = `${t(brief.where)} · ${t({ en: `about ${brief.minutes} min`, th: `ราว ${brief.minutes} นาที`, zh: `约 ${brief.minutes} 分钟` })}`;
  return (
    <View style={[shadow.card, { borderRadius: 20, overflow: 'hidden', backgroundColor: color.surface, borderWidth: 1, borderColor: open ? color.brand : '#DCEFF5' }]}>
      <Pressable
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityLabel={`${t(brief.name)}, ${t(theme.label)}, ${place}`}
        accessibilityState={{ expanded: open }}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, opacity: pressed ? 0.8 : 1 })}
      >
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={{ alignSelf: 'flex-start', paddingHorizontal: 9, paddingVertical: 3, borderRadius: 6, backgroundColor: tone.fill }}>
            <Body size={13} colour={tone.ink}>{t(theme.label)}</Body>
          </View>
          <Heading size={17} style={{ marginTop: 7 }}>{t(brief.name)}</Heading>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 4 }}>
            <MapPin size={14} color={color.brand} />
            <Body size={13} colour={color.neutral700} style={{ flex: 1 }}>
              {place}
            </Body>
          </View>
        </View>
        <ChevronDown size={20} color={color.brand} strokeWidth={2.2} style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }} />
      </Pressable>
      {open ? (
        <View style={{ paddingHorizontal: 16, paddingBottom: 16, gap: 12 }}>
          <Part title={t({ en: 'Film', th: 'ถ่าย', zh: '拍摄' })} lines={brief.shots.map((s) => t(s))} />
          <Part title={t({ en: 'Write', th: 'เขียน', zh: '撰写' })} lines={[t(brief.caption)]} />
          <Part title={t({ en: 'Take care', th: 'ระวัง', zh: '注意' })} lines={[t(brief.care)]} />
          <Body size={13} colour={quest ? color.text : color.neutral700}>
            {quest
              ? t({
                en: `${quest.host.name} reviews this one: +${quest.rewardExp ?? 0} XP once approved.`,
                th: `${quest.host.name} เป็นคนตรวจ ผ่านแล้วได้ +${quest.rewardExp ?? 0} XP`,
                zh: `由 ${quest.host.name} 审核，通过后 +${quest.rewardExp ?? 0} XP。`,
              })
              : quest === undefined ? t({
                en: 'You can film and post this today. Whether it gives XP could not be checked yet.',
                th: 'ถ่ายและโพสต์ได้เลยวันนี้ ส่วน XP ยังตรวจไม่ได้ว่ามีหรือไม่',
                zh: '今天就可以拍摄并发布。暂时无法确认是否有 XP。',
              }) : t({
                en: 'You can film and post this today. It gives no XP until a host agrees to review it.',
                th: 'ถ่ายและโพสต์ได้เลยวันนี้ ยังไม่มี XP จนกว่าจะมีเจ้าภาพรับตรวจ',
                zh: '今天就可以拍摄并发布。在主办方同意审核之前没有 XP。',
              })}
          </Body>
          {quest ? (
            <Button label={t({ en: 'Open the quest', th: 'เปิดเควสนี้', zh: '打开任务' })} onPress={() => onOpenQuest(quest.id)} />
          ) : null}
          <Button
            variant={quest ? 'secondary' : 'primary'}
            label={t({ en: 'Post my work', th: 'โพสต์งานของฉัน', zh: '发布我的作品' })}
            onPress={onPost}
          />
        </View>
      ) : null}
    </View>
  );
}

function Part({ title, lines }: { title: string; lines: string[] }) {
  return (
    <View style={{ flexDirection: 'row', gap: 12 }}>
      <View style={{ width: 52 }}><Heading size={14} colour={color.brand}>{title}</Heading></View>
      <View style={{ flex: 1, gap: 5 }}>
        {lines.map((line) => <Body key={line} size={14} colour={color.text}>{line}</Body>)}
      </View>
    </View>
  );
}

function WorkRow({ post }: { post: CommunityPost }) {
  const brief = creatorBrief(creatorCodeIn(post.body) ?? '');
  // The tag and the brief's own title came from the composer, and the row
  // already says which brief this is: what is left is what the person wrote.
  const untagged = post.body.replace(/#CC\d{2}(?!\d)/gi, '').trim();
  const title = brief ? Object.values(brief.name).find((name) => untagged.split('\n')[0] === name) : undefined;
  const words = title ? untagged.slice(title.length).trim() : untagged;
  return (
    <View style={{ flexDirection: 'row', gap: 12, padding: 12, borderRadius: 16, backgroundColor: color.surface, borderWidth: 1, borderColor: '#DCEFF5' }}>
      <View style={{ width: 84, height: 84, borderRadius: 6, overflow: 'hidden', backgroundColor: color.brandSoft, alignItems: 'center', justifyContent: 'center' }}>
        {post.media?.kind === 'image'
          ? <Image source={{ uri: communityMediaUri(post.media.url) }} resizeMode="cover" accessibilityLabel={t({ en: `Photo by ${post.author.displayName}`, th: `ภาพจาก ${post.author.displayName}`, zh: `${post.author.displayName} 的照片` })} style={{ width: '100%', height: '100%' }} />
          : post.media ? <Play size={26} color={color.brand} /> : <Camera size={26} color={color.brand} />}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Heading size={15}>{post.author.displayName}</Heading>
        {brief ? <Body size={13} colour={color.brand}>{t(brief.name)}</Body> : null}
        {words ? <Body size={14} colour={color.text} style={{ marginTop: 3 }}>{words}</Body> : null}
      </View>
    </View>
  );
}
