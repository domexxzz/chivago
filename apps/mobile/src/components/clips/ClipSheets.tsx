/** What opens over a clip: its comments, its menu, and the person who made it. */

import React from 'react';
import { ActivityIndicator, Pressable, ScrollView, TextInput, View } from 'react-native';
import { Flag, Link2, Send, Trash2 } from 'lucide-react-native';
import type { Bilingual } from '@chivago/core';

import { api, type ClipAuthorPage, type CommunityPost, type ReportReason } from '../../api/client.ts';
import { joined } from '../../clips/use-clip-feed.ts';
import { formatDateTime, formatInteger } from '../../i18n/format.ts';
import { t } from '../../i18n/locale.ts';
import { useAsync } from '../../state/store.tsx';
import { color, gutter } from '../../theme/index.ts';
import { Button } from '../Button.tsx';
import { ErrorState, LoadingState } from '../States.tsx';
import { Body, Heading, Label } from '../Type.tsx';
import { ClipAvatar } from './ClipPage.tsx';
import { CoverPicture } from './CoverPicture.tsx';
import { Sheet } from './Sheet.tsx';

const COMMENT_MAX = 500;

export function CommentsSheet({
  clip, onSend, onClose,
}: { clip: CommunityPost; onSend: (body: string) => Promise<boolean>; onClose: () => void }) {
  const [words, setWords] = React.useState('');
  const [sending, setSending] = React.useState(false);
  const ready = words.trim().length > 0 && !sending;
  const send = async () => {
    if (!ready) return;
    setSending(true);
    const went = await onSend(words.trim());
    setSending(false);
    if (went) setWords('');
  };
  return (
    <Sheet title={t({ en: `Comments (${formatInteger(clip.commentCount)})`, th: `ความคิดเห็น (${formatInteger(clip.commentCount)})`, zh: `评论 (${formatInteger(clip.commentCount)})` })} onClose={onClose}>
      <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ paddingHorizontal: gutter, paddingBottom: 12, gap: 14 }} keyboardShouldPersistTaps="handled">
        {clip.comments.length === 0 ? (
          <Body size={14} colour={color.neutral600} style={{ paddingVertical: 24, textAlign: 'center' }}>
            {t({ en: 'No comments yet. Say something first.', th: 'ยังไม่มีความคิดเห็น เริ่มคุยเป็นคนแรกได้เลย', zh: '还没有评论，来说第一句吧。' })}
          </Body>
        ) : clip.comments.map((item) => (
          <View key={item.id} style={{ flexDirection: 'row', gap: 10 }}>
            <ClipAvatar author={item.author} size={34} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Label size={11} tracking={0} colour={color.neutral700} style={{ textTransform: 'none' }}>{`${item.author.displayName} · ${formatDateTime(item.createdAt)}`}</Label>
              <Body size={14} colour={color.text} style={{ marginTop: 1 }}>{item.body}</Body>
            </View>
          </View>
        ))}
      </ScrollView>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: gutter, paddingTop: 10, paddingBottom: 18, borderTopWidth: 1, borderTopColor: color.neutral200 }}>
        <TextInput
          value={words}
          onChangeText={setWords}
          maxLength={COMMENT_MAX}
          multiline
          accessibilityLabel={t({ en: 'Write a comment', th: 'เขียนความคิดเห็น', zh: '撰写评论' })}
          placeholder={t({ en: 'Write a comment…', th: 'เขียนความคิดเห็น…', zh: '写评论…' })}
          placeholderTextColor={color.neutral600}
          style={{ flex: 1, minHeight: 46, maxHeight: 110, borderRadius: 23, paddingHorizontal: 16, paddingVertical: 11, backgroundColor: '#F2F8FA', borderWidth: 1, borderColor: '#D7ECF2', color: color.text, fontSize: 16 }}
        />
        <Pressable
          onPress={() => { void send(); }}
          disabled={!ready}
          accessibilityRole="button"
          accessibilityLabel={t({ en: 'Send comment', th: 'ส่งความคิดเห็น', zh: '发送评论' })}
          style={{ width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: ready ? '#005BBB' : '#C9DDE2' }}
        >
          {sending ? <ActivityIndicator color="#FFFFFF" /> : <Send size={19} color="#FFFFFF" />}
        </Pressable>
      </View>
    </Sheet>
  );
}

const REASONS: { key: ReportReason; label: Bilingual }[] = [
  { key: 'danger', label: { en: 'Dangerous, or shows people how to get hurt', th: 'อันตราย หรือชวนให้ทำตามแล้วบาดเจ็บ', zh: '危险行为，或可能误导他人受伤' } },
  { key: 'harassment', label: { en: 'Bullying or insulting somebody', th: 'กลั่นแกล้งหรือดูหมิ่นผู้อื่น', zh: '欺凌或侮辱他人' } },
  { key: 'privacy', label: { en: 'Shows somebody who did not agree to it', th: 'ถ่ายติดคนที่ไม่ได้ยินยอม', zh: '未经同意拍摄他人' } },
  { key: 'nudity', label: { en: 'Nudity or sexual content', th: 'ภาพโป๊เปลือยหรือเรื่องเพศ', zh: '裸露或色情内容' } },
  { key: 'spam', label: { en: 'Spam or a scam', th: 'สแปมหรือหลอกลวง', zh: '垃圾信息或诈骗' } },
  { key: 'other', label: { en: 'Something else', th: 'เรื่องอื่น', zh: '其他问题' } },
];

export function MenuSheet({
  clip, onCopyLink, onDelete, onReport, onClose,
}: {
  clip: CommunityPost;
  onCopyLink: () => void;
  onDelete: () => Promise<void>;
  onReport: (reason: ReportReason) => Promise<void>;
  onClose: () => void;
}) {
  const [step, setStep] = React.useState<'menu' | 'delete' | 'report'>('menu');
  const [busy, setBusy] = React.useState(false);
  const once = (act: () => Promise<void>) => { if (!busy) { setBusy(true); void act().finally(() => setBusy(false)); } };

  if (step === 'delete') {
    return (
      <Sheet title={t({ en: 'Delete this post?', th: 'ลบโพสต์นี้ไหม', zh: '删除这条内容？' })} onClose={onClose}>
        <View style={{ paddingHorizontal: gutter, paddingBottom: 26, gap: 12 }}>
          <Body size={14}>{t({ en: 'The file, its likes and its comments are removed for good.', th: 'ไฟล์ ยอดถูกใจ และความคิดเห็นจะถูกลบถาวร กู้คืนไม่ได้', zh: '文件、点赞和评论都会被永久删除。' })}</Body>
          <Button label="Delete" thai="ลบถาวร" chinese="永久删除" busy={busy} onPress={() => once(onDelete)} icon={<Trash2 size={18} color="#FFFFFF" />} />
          <Button label="Keep it" thai="เก็บไว้" chinese="保留" variant="secondary" onPress={onClose} />
        </View>
      </Sheet>
    );
  }
  if (step === 'report') {
    return (
      <Sheet title={t({ en: 'What is wrong with it?', th: 'โพสต์นี้มีปัญหาอะไร', zh: '这条内容有什么问题？' })} onClose={onClose}>
        <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ paddingBottom: 26 }}>
          {REASONS.map((reason) => (
            <Row key={reason.key} label={t(reason.label)} disabled={busy} onPress={() => once(() => onReport(reason.key))} />
          ))}
        </ScrollView>
      </Sheet>
    );
  }
  return (
    <Sheet title={t({ en: 'More', th: 'ตัวเลือกเพิ่มเติม', zh: '更多' })} onClose={onClose}>
      <View style={{ paddingBottom: 26 }}>
        <Row Icon={Link2} label={t({ en: 'Copy link', th: 'คัดลอกลิงก์', zh: '复制链接' })} onPress={onCopyLink} />
        {clip.mine
          ? <Row Icon={Trash2} danger label={t({ en: 'Delete', th: 'ลบโพสต์', zh: '删除' })} onPress={() => setStep('delete')} />
          : <Row Icon={Flag} danger label={t({ en: 'Report', th: 'รายงานโพสต์', zh: '举报' })} onPress={() => setStep('report')} />}
      </View>
    </Sheet>
  );
}

function Row({
  Icon, label, onPress, danger = false, disabled = false,
}: { Icon?: typeof Flag; label: string; onPress: () => void; danger?: boolean; disabled?: boolean }) {
  const ink = danger ? '#B3261E' : color.text;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({ minHeight: 54, paddingHorizontal: gutter, flexDirection: 'row', alignItems: 'center', gap: 13, backgroundColor: pressed ? '#EDF6F9' : 'transparent', opacity: disabled ? 0.5 : 1 })}
    >
      {Icon ? <Icon size={21} color={ink} /> : null}
      <Body size={14} colour={ink} style={{ flex: 1 }}>{label}</Body>
    </Pressable>
  );
}

const CELL_GAP = 3;
const WALL_PAGE = 30;

/** Somebody's clips, a page at a time. */
function useWall(authorId: string) {
  const first = useAsync(() => api.clips({ author: authorId, limit: WALL_PAGE }), [authorId]);
  const [later, setLater] = React.useState<{ clips: CommunityPost[]; next: string | null } | null>(null);
  const [more, setMore] = React.useState<'idle' | 'loading' | 'failed'>('idle');
  const next = later ? later.next : first.data?.next ?? null;
  const showMore = async () => {
    if (!next || more === 'loading') return;
    setMore('loading');
    const page = await api.clips({ author: authorId, limit: WALL_PAGE, before: next });
    setMore(page.ok ? 'idle' : 'failed');
    if (page.ok) setLater((had) => ({ clips: joined(had?.clips ?? [], page.data.clips), next: page.data.next }));
  };
  return { clips: joined(first.data?.clips ?? [], later?.clips ?? []), loading: first.loading && !first.data, next, more, showMore };
}

/** Somebody's clips as a wall of covers, with how many people follow them. */
export function AuthorSheet({
  authorId, onFollow, onOpenClip, onClose,
}: {
  authorId: string;
  onFollow: () => Promise<boolean | null>;
  onOpenClip: (clip: CommunityPost, author: ClipAuthorPage['author']) => void;
  onClose: () => void;
}) {
  const page = useAsync(() => api.clipAuthor(authorId), [authorId]);
  const wall = useWall(authorId);
  const [following, setFollowing] = React.useState<boolean | null>(null);
  const who = page.data;
  const follows = following ?? who?.following ?? false;
  const follow = async () => {
    setFollowing(!follows);
    // What the server says wins, and a refusal puts it back.
    setFollowing((await onFollow()) ?? follows);
  };
  const followers = who ? who.followerCount + (follows === who.following ? 0 : follows ? 1 : -1) : 0;
  return (
    <Sheet title={who?.author.displayName ?? t({ en: 'Clips', th: 'คลิป', zh: '短片' })} onClose={onClose}>
      {page.error ? <ErrorState message={page.error} onRetry={page.reload} /> : null}
      {who ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: gutter, paddingBottom: 14 }}>
          <ClipAvatar author={who.author} size={56} />
          <View style={{ flex: 1, flexDirection: 'row', gap: 18 }}>
            <Figure value={who.clipCount} label={t({ en: 'Posts', th: 'โพสต์', zh: '作品' })} />
            <Figure value={followers} label={t({ en: 'Followers', th: 'ผู้ติดตาม', zh: '粉丝' })} />
            <Figure value={who.followingCount} label={t({ en: 'Following', th: 'กำลังติดตาม', zh: '关注' })} />
          </View>
        </View>
      ) : null}
      {who && !who.mine ? (
        <Button
          label={follows ? t({ en: 'Following', th: 'ติดตามแล้ว', zh: '已关注' }) : t({ en: 'Follow', th: 'ติดตาม', zh: '关注' })}
          variant={follows ? 'secondary' : 'primary'}
          icon={null}
          height={44}
          onPress={() => { void follow(); }}
          style={{ marginHorizontal: gutter, marginBottom: 14 }}
        />
      ) : null}
      <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ flexDirection: 'row', flexWrap: 'wrap', gap: CELL_GAP, paddingBottom: 24 }}>
        {wall.loading ? <View style={{ width: '100%' }}><LoadingState /></View> : null}
        {wall.clips.map((clip) => (
          <Pressable
            key={clip.id}
            onPress={() => onOpenClip(clip, who?.author ?? clip.author)}
            accessibilityRole="button"
            accessibilityLabel={`${t({ en: 'Open clip', th: 'เปิดคลิป', zh: '打开短片' })} ${clip.body}`.trim()}
            style={{ width: '32.8%', aspectRatio: 3 / 4, backgroundColor: '#0B4152' }}
          >
            <CoverPicture clip={clip} />
          </Pressable>
        ))}
        {wall.next ? (
          <View style={{ width: '100%', alignItems: 'center', paddingTop: 12 }}>
            <Button
              label={wall.more === 'failed' ? 'Try again' : 'Show more'} thai={wall.more === 'failed' ? 'ลองอีกครั้ง' : 'ดูเพิ่ม'} chinese={wall.more === 'failed' ? '重试' : '查看更多'}
              variant="secondary" icon={null} height={44} busy={wall.more === 'loading'} onPress={() => { void wall.showMore(); }}
            />
          </View>
        ) : null}
      </ScrollView>
    </Sheet>
  );
}

function Figure({ value, label }: { value: number; label: string }) {
  return (
    <View style={{ alignItems: 'flex-start' }}>
      <Heading size={17}>{formatInteger(value)}</Heading>
      <Label size={10} tracking={0} colour={color.neutral600} style={{ textTransform: 'none' }}>{label}</Label>
    </View>
  );
}
