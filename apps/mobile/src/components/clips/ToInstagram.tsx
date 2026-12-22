/** The part of the share panel that puts a person's own clip in their Instagram story, for those who connected one. */

import React from 'react';
import { View } from 'react-native';
import { Check, Instagram } from 'lucide-react-native';

import { INSTAGRAM_PROBLEM, startInstagramConnection } from '../../api/instagram.ts';
import type { CommunityPost, InstagramProblem } from '../../api/client.ts';
import { useInstagramStory } from '../../clips/use-instagram-story.ts';
import { t } from '../../i18n/locale.ts';
import { color, gutter } from '../../theme/index.ts';
import { Button } from '../Button.tsx';
import { Body, Heading } from '../Type.tsx';

const RED = '#B3261E';
/** Sending these again would be refused again. */
const FINAL: readonly InstagramProblem[] = ['file', 'gone'];
/** Worth saying after the connection itself is gone. The rest is about an account that is no longer here. */
const OUTLIVES: readonly InstagramProblem[] = ['reconnect', 'unsure'];

export function ToInstagram({ clip, onSent }: { clip: CommunityPost; onSent: () => void }) {
  const { page, busy, error, send } = useInstagramStory(clip, onSent);
  if (!page) return null;
  const { account, story } = page;
  const lost = account === null ? OUTLIVES.find((p) => p === story?.problem) : undefined;
  if (account === null && !lost) return null;
  return (
    <View style={{ paddingHorizontal: gutter, paddingTop: 4, paddingBottom: 18, gap: 12 }}>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <Instagram size={24} color="#C13584" />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Heading size={17}>{t({ en: 'Your Instagram story', th: 'สตอรี่ Instagram ของคุณ', zh: '你的 Instagram 快拍' })}</Heading>
          {account ? <Body size={13} colour={color.neutral700}>{`@${account.username}`}</Body> : null}
        </View>
      </View>
      {lost ? <ConnectAgain why={lost} /> : story?.state === 'posted' ? <Posted /> : (
        <Send sending={busy || story?.state === 'sending'} problem={story?.state === 'failed' ? story.problem : null} error={error} onSend={send} />
      )}
    </View>
  );
}

function Posted() {
  return (
    <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
      <Check size={19} color={color.accent} />
      <Body size={14}>{t({ en: 'It is in your story now.', th: 'ขึ้นสตอรี่แล้ว', zh: '已发布到你的快拍。' })}</Body>
    </View>
  );
}

function Send({ sending, problem, error, onSend }: { sending: boolean; problem: InstagramProblem | null; error: string | null; onSend: () => void }) {
  // Connected again since, so the old reason no longer holds.
  const refused = sending || problem === 'reconnect' ? null : problem;
  const said = error ?? (refused ? t(INSTAGRAM_PROBLEM[refused]) : null);
  const label = said
    ? { en: 'Send it again', th: 'ส่งอีกครั้ง', zh: '重新发送' }
    : { en: 'Post to my story', th: 'ลงสตอรี่เลย', zh: '发布到快拍' };
  return (
    <>
      {said ? <View accessibilityLiveRegion="polite"><Body size={13} colour={RED}>{said}</Body></View> : null}
      {refused && FINAL.includes(refused) ? null : (
        <Button
          label={label.en} thai={label.th} chinese={label.zh} icon={null} onPress={onSend}
          busy={sending} keepWords busyLabel={t({ en: 'Sending to Instagram…', th: 'กำลังส่งขึ้น Instagram…', zh: '正在发送到 Instagram…' })}
        />
      )}
      {said ? null : (
        <Body size={13} colour={color.neutral700}>
          {sending
            ? t({ en: 'It can take a minute or two. You can close this, and it will still go up.', th: 'อาจใช้เวลาหนึ่งถึงสองนาที ปิดหน้านี้ได้เลย สตอรี่จะขึ้นเอง', zh: '可能需要一两分钟。你可以关闭此页面，快拍仍会发布。' })
            : t({ en: 'It goes straight up. You do not need to open Instagram.', th: 'ขึ้นสตอรี่ให้เลย ไม่ต้องเปิดแอป Instagram', zh: '直接发布，无需打开 Instagram。' })}
        </Body>
      )}
    </>
  );
}

function ConnectAgain({ why }: { why: InstagramProblem }) {
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const connect = async () => {
    setBusy(true);
    setError(await startInstagramConnection());
    setBusy(false);
  };
  return (
    <>
      <Body size={13} colour={RED}>{error ?? t(INSTAGRAM_PROBLEM[why])}</Body>
      <Button label="Connect again" thai="เชื่อมใหม่" chinese="重新连接" icon={null} busy={busy} onPress={() => { void connect(); }} />
    </>
  );
}
