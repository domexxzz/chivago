/**
 * One conversation between a traveller and a boat, as either of them sees it.
 *
 * The same view on both sides: the traveller's boat page and the seller's
 * desk each hand it how to load the thread and how to send, and it does the
 * rest - asking again every few seconds while it is open, so an answer
 * arrives without anybody pulling to refresh.
 *
 * WHAT IS TYPED IS NOT LOST. A refused or failed send leaves the words in
 * the box: somebody who typed out where they are staying on a pier with one
 * bar of signal should not have to type it again.
 *
 * A CHAT HOLDS NO SEAT, and the thread says so at the top, to both sides -
 * "yes, come" from a boat is not a booking, and neither of them should read
 * it as one.
 */

import React from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { ChevronLeft, MessageCircle, Send } from 'lucide-react-native';
import {
  BOAT_CHAT_MAX_LENGTH, BOAT_CHAT_NOT_A_BOOKING, BOAT_CHAT_POLL_MS, type BoatChatMessage,
} from '@chivago/core';
import type { Result } from '../../api/client.ts';
import { Body, Heading, Label } from '../../components/Type.tsx';
import { color, shadow } from '../../theme/index.ts';
import { t } from '../../i18n/locale.ts';

const CARD = 22;

export function BoatChat({ title, subtitle, load, send, canSend = true, closedNote, onBack, onToast, children }: {
  title: string;
  subtitle?: string;
  load: () => Promise<Result<{ messages: BoatChatMessage[] }>>;
  send: (body: string) => Promise<Result<{ message: BoatChatMessage }>>;
  /** False when this side may not write now; `closedNote` says why. */
  canSend?: boolean;
  closedNote?: string;
  onBack: () => void;
  onToast: (message: string) => void;
  /** Shown between the notice and the thread, e.g. the traveller's bookings. */
  children?: React.ReactNode;
}) {
  const [messages, setMessages] = React.useState<BoatChatMessage[] | null>(null);
  const [failed, setFailed] = React.useState(false);
  const [text, setText] = React.useState('');
  const [sending, setSending] = React.useState(false);

  /*
    ONLY THE NEWEST ANSWER IS SHOWN. On a pier the answers come back out of
    order, and a poll that left before a send can land after it - without
    these, the message somebody just sent would vanish until the next poll.
    `asked` numbers each poll; `shown` is the newest one applied; `sends`
    moves on with every send, and a poll that started before it is dropped.
  */
  const asked = React.useRef(0);
  const shown = React.useRef(0);
  const sends = React.useRef(0);
  const alive = React.useRef(true);
  /* A ref, not the `sending` state: two taps inside one render are two sends. */
  const busy = React.useRef(false);

  React.useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const refresh = React.useCallback(async () => {
    const n = ++asked.current;
    const sendsBefore = sends.current;
    const res = await load();
    if (!alive.current || n < shown.current || sendsBefore !== sends.current) return;
    shown.current = n;
    if (res.ok) { setMessages(res.data.messages); setFailed(false); } else setFailed(true);
  }, [load]);

  React.useEffect(() => {
    void refresh();
    const timer = setInterval(() => { void refresh(); }, BOAT_CHAT_POLL_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  const submit = async () => {
    const body = text.trim();
    if (!body || busy.current) return;
    busy.current = true;
    setSending(true);
    const res = await send(body);
    busy.current = false;
    if (!alive.current) return;
    setSending(false);
    if (!res.ok) { onToast(res.error); return; }
    sends.current += 1;
    setText('');
    setMessages((before) => [...(before ?? []).filter((m) => m.id !== res.data.message.id), res.data.message]);
  };

  return (
    <View style={{ marginTop: 6 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t({ en: 'Back', th: 'กลับ', zh: '返回' })}
        onPress={onBack}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, alignSelf: 'flex-start' }}
      >
        <ChevronLeft size={18} color={color.brand} strokeWidth={2.4} />
        <Label colour={color.brand}>{t({ en: 'Back', th: 'กลับ', zh: '返回' })}</Label>
      </Pressable>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 }}>
        <MessageCircle size={20} color={color.brand} strokeWidth={2.2} />
        <Heading size={20} style={{ flex: 1 }}>{title}</Heading>
      </View>
      {subtitle ? <Body size={13} colour={color.neutral700} style={{ marginTop: 4 }}>{subtitle}</Body> : null}

      <View style={{ marginTop: 12, borderRadius: 14, padding: 12, backgroundColor: color.goldSoft }}>
        <Body size={13} colour={color.neutral900}>{t(BOAT_CHAT_NOT_A_BOOKING)}</Body>
      </View>

      {children}

      <View style={{ marginTop: 14, backgroundColor: color.surface, borderRadius: CARD, padding: 14, gap: 8, ...shadow.sm }}>
        {messages === null ? (
          <Body size={14} colour={color.neutral700}>
            {failed
              ? t({ en: 'Could not load the messages just now.', th: 'โหลดข้อความไม่ได้ตอนนี้', zh: '暂时无法加载消息。' })
              : t({ en: 'Reading…', th: 'กำลังอ่าน…', zh: '读取中…' })}
          </Body>
        ) : messages.length === 0 ? (
          <Body size={14} colour={color.neutral700}>
            {t({
              en: 'No messages yet. Ask about seats, times or where to wait.',
              th: 'ยังไม่มีข้อความ ถามเรื่องที่นั่ง เวลา หรือจุดรอขึ้นเรือได้',
              zh: '还没有消息。可以询问座位、时间或候船地点。',
            })}
          </Body>
        ) : messages.map((m) => <Bubble key={m.id} message={m} />)}
        {/* After a first answer, a dead connection would otherwise be silent. */}
        {messages !== null && failed ? (
          <Body size={13} colour={color.coralDeep}>
            {t({
              en: 'Not connected just now. New messages may be missing; trying again.',
              th: 'ยังเชื่อมต่อไม่ได้ ข้อความใหม่อาจยังไม่ขึ้น กำลังลองใหม่',
              zh: '暂时无法连接。新消息可能尚未显示，正在重试。',
            })}
          </Body>
        ) : null}
      </View>

      {canSend ? (
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 12, alignItems: 'flex-end' }}>
          <TextInput
            accessibilityLabel={t({ en: 'Message', th: 'ข้อความ', zh: '消息' })}
            value={text}
            onChangeText={setText}
            multiline
            maxLength={BOAT_CHAT_MAX_LENGTH}
            placeholder={t({ en: 'Write a message…', th: 'พิมพ์ข้อความ…', zh: '输入消息…' })}
            placeholderTextColor={color.neutral600}
            style={{
              flex: 1, minHeight: 46, maxHeight: 140, borderRadius: 14, borderWidth: 1, borderColor: color.neutral300,
              backgroundColor: color.surface, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: color.text,
            }}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t({ en: 'Send', th: 'ส่ง', zh: '发送' })}
            accessibilityState={{ disabled: sending || !text.trim() }}
            disabled={sending || !text.trim()}
            onPress={() => { void submit(); }}
            style={({ pressed }) => ({
              minWidth: 52, minHeight: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center',
              backgroundColor: !text.trim() ? color.neutral300 : pressed ? color.brandDeep : color.brand,
            })}
          >
            <Send size={18} color="#FFFFFF" strokeWidth={2.2} />
          </Pressable>
        </View>
      ) : closedNote ? (
        <Body size={13} colour={color.neutral700} style={{ marginTop: 12 }}>{closedNote}</Body>
      ) : null}
    </View>
  );
}

function Bubble({ message }: { message: BoatChatMessage }) {
  const time = islandTime(message.sentAt);
  return (
    <View style={{
      alignSelf: message.mine ? 'flex-end' : 'flex-start', maxWidth: '86%',
      borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8,
      backgroundColor: message.mine ? color.brandSoft : color.neutral100,
    }}>
      <Body size={14}>{message.body}</Body>
      <Label size={9} colour={color.neutral600} style={{ marginTop: 3, alignSelf: 'flex-end' }}>
        {message.mine && message.readAt
          ? `${time} · ${t({ en: 'Read', th: 'อ่านแล้ว', zh: '已读' })}`
          : time}
      </Label>
    </View>
  );
}

/** HH:MM on the island (UTC+7), whatever the phone's clock is set to. */
function islandTime(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  return new Date(ms + 7 * 60 * 60 * 1000).toISOString().slice(11, 16);
}
