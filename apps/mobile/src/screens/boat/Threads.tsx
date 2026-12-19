/**
 * The two ends of a boat chat, and the lists that lead to them.
 *
 * `BoatChat` draws a thread; these decide whose. The traveller's names the
 * boat; the desk's names the traveller and always means the seller's own
 * boat (the server refuses anything else). Each keeps its `load` and `send`
 * stable, because `BoatChat` polls with them and a new function on every
 * render would restart the polling on every render.
 */

import React from 'react';
import { Pressable, View } from 'react-native';
import { ChevronRight, MessageCircle } from 'lucide-react-native';
import { BOAT_CHAT_POLL_MS, type BoatDeskBooking, type BoatDeskChat, type TravellerBoatChat } from '@chivago/core';
import { api } from '../../api/client.ts';
import { Body, Label } from '../../components/Type.tsx';
import { color, shadow } from '../../theme/index.ts';
import { t } from '../../i18n/locale.ts';
import { BoatChat } from './BoatChat.tsx';

/** How often a list of threads asks again while it is on screen. */
const LIST_POLL_MS = BOAT_CHAT_POLL_MS * 3;

// ---------------------------------------------------------------------------
// The traveller
// ---------------------------------------------------------------------------

export function TravellerThread({ boatId, boatName, onBack, onToast }: {
  boatId: string; boatName: string; onBack: () => void; onToast: (m: string) => void;
}) {
  const [open, setOpen] = React.useState(true);
  const [name, setName] = React.useState(boatName);
  const [contact, setContact] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    const res = await api.boatThread(boatId);
    if (res.ok) { setOpen(res.data.boat.open); setName(res.data.boat.name); setContact(res.data.boat.contact); }
    return res;
  }, [boatId]);
  const send = React.useCallback((body: string) => api.sendBoatMessage(boatId, body), [boatId]);

  return (
    <BoatChat
      title={name}
      subtitle={contact ? t({ en: `Also reachable: ${contact}`, th: `ติดต่อได้อีกทาง: ${contact}`, zh: `其他联系方式：${contact}` }) : undefined}
      load={load}
      send={send}
      canSend={open}
      closedNote={t({
        en: 'This boat is being checked again by the ChivarGo team. You can write once it is done.',
        th: 'ทีม ChivarGo กำลังตรวจเรือลำนี้อีกครั้ง ส่งข้อความได้เมื่อตรวจเสร็จ',
        zh: 'ChivarGo 团队正在重新核实这艘船，核实完成后即可发消息。',
      })}
      onBack={onBack}
      onToast={onToast}
    />
  );
}

/** Every boat the traveller has written to. Nothing at all when there are none. */
export function TravellerChats({ onOpen }: { onOpen: (chat: TravellerBoatChat) => void }) {
  const chats = usePolled(api.boatChats);
  if (!chats || chats.length === 0) return null;
  return (
    <View style={{ marginTop: 26 }}>
      <Label>{t({ en: 'Your chats with boats', th: 'แชทกับเรือ', zh: '与船方的聊天' })}</Label>
      {chats.map((c) => (
        <Row
          key={c.boatId}
          name={c.boatName}
          last={c.last.body}
          theirs={c.last.from === 'boat'}
          unread={c.unread}
          onPress={() => onOpen(c)}
        />
      ))}
    </View>
  );
}

// ---------------------------------------------------------------------------
// The boat
// ---------------------------------------------------------------------------

export function DeskThread({ travellerId, guestName, onBack, onToast }: {
  travellerId: string; guestName: string; onBack: () => void; onToast: (m: string) => void;
}) {
  const [name, setName] = React.useState(guestName);
  const [bookings, setBookings] = React.useState<BoatDeskBooking[]>([]);

  const load = React.useCallback(async () => {
    const res = await api.deskThread(travellerId);
    if (res.ok) { setName(res.data.guestName); setBookings(res.data.bookings); }
    return res;
  }, [travellerId]);
  const send = React.useCallback((body: string) => api.replyAsBoat(travellerId, body), [travellerId]);

  return (
    <BoatChat title={name} load={load} send={send} onBack={onBack} onToast={onToast}>
      {/*
        What they booked, beside what they said: "I transferred" is checked
        against the booking, not taken on trust and not looked up elsewhere.
      */}
      {bookings.length > 0 ? (
        <View style={{ marginTop: 12, gap: 4 }}>
          <Label>{t({ en: 'Their bookings on your boat', th: 'การจองของเขากับเรือคุณ', zh: '对方在您船上的预订' })}</Label>
          {bookings.map((b) => (
            <Body key={b.holdId} size={13} colour={color.neutral700}>
              {`${b.departDate} · ${b.departTime} · `}
              {t({
                en: `${b.seats} seats · ${b.pay === 'promptpay' ? 'PromptPay' : 'cash'} ฿${b.amountThb} · ${b.status === 'cancelled' ? 'cancelled' : b.confirmedAt ? 'paid' : 'not confirmed yet'}`,
                th: `${b.seats} ที่นั่ง · ${b.pay === 'promptpay' ? 'พร้อมเพย์' : 'เงินสด'} ${b.amountThb} บาท · ${b.status === 'cancelled' ? 'ยกเลิกแล้ว' : b.confirmedAt ? 'จ่ายแล้ว' : 'ยังไม่ยืนยัน'}`,
                zh: `${b.seats} 个座位 · ${b.pay === 'promptpay' ? 'PromptPay' : '现金'} ฿${b.amountThb} · ${b.status === 'cancelled' ? '已取消' : b.confirmedAt ? '已付款' : '尚未确认'}`,
              })}
            </Body>
          ))}
        </View>
      ) : null}
    </BoatChat>
  );
}

/** Everybody who wrote to the boat, the latest first, unread counted. */
export function DeskChats({ onOpen }: { onOpen: (chat: BoatDeskChat) => void }) {
  const chats = usePolled(api.deskChats);
  return (
    <View style={{ marginTop: 22 }}>
      <Label>{t({ en: 'Messages', th: 'ข้อความ', zh: '消息' })}</Label>
      {chats === null ? null : chats.length === 0 ? (
        <Body size={13} colour={color.neutral700} style={{ marginTop: 8 }}>
          {t({
            en: 'No messages yet. Travellers can write to your boat from the boat page; you answer here.',
            th: 'ยังไม่มีข้อความ นักท่องเที่ยวส่งข้อความถึงเรือได้จากหน้าเรือ แล้วคุณตอบที่นี่',
            zh: '还没有消息。旅客可在船班页面给您的船发消息，您在这里回复。',
          })}
        </Body>
      ) : chats.map((c) => (
        <Row
          key={c.travellerId}
          name={c.guestName}
          last={c.last.body}
          theirs={c.last.from === 'traveller'}
          unread={c.unread}
          onPress={() => onOpen(c)}
        />
      ))}
    </View>
  );
}

// ---------------------------------------------------------------------------

/** A list that asks again while it is on screen. Null until the first answer. */
function usePolled<T>(fetchList: () => Promise<{ ok: true; data: { chats: T[] } } | { ok: false }>): T[] | null {
  const [list, setList] = React.useState<T[] | null>(null);
  React.useEffect(() => {
    let alive = true;
    const read = async () => {
      const res = await fetchList();
      if (alive && res.ok) setList(res.data.chats);
    };
    void read();
    const timer = setInterval(() => { void read(); }, LIST_POLL_MS);
    return () => { alive = false; clearInterval(timer); };
  }, [fetchList]);
  return list;
}

function Row({ name, last, theirs, unread, onPress }: {
  name: string; last: string; theirs: boolean; unread: number; onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={unread > 0
        ? t({ en: `Chat with ${name}, ${unread} unread`, th: `แชทกับ ${name} ยังไม่อ่าน ${unread}`, zh: `与 ${name} 的聊天，${unread} 条未读` })
        : t({ en: `Chat with ${name}`, th: `แชทกับ ${name}`, zh: `与 ${name} 的聊天` })}
      onPress={onPress}
      style={({ pressed }) => ({
        marginTop: 10, borderRadius: 18, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 10,
        backgroundColor: pressed ? color.bg : color.surface, ...shadow.sm,
      })}
    >
      <MessageCircle size={20} color={unread > 0 ? color.brand : color.neutral600} strokeWidth={2.2} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Body size={14}>{name}</Body>
        <Body size={13} colour={color.neutral700} numberOfLines={1}>
          {theirs ? last : `${t({ en: 'You', th: 'คุณ', zh: '你' })}: ${last}`}
        </Body>
      </View>
      {unread > 0 ? (
        <View style={{ minWidth: 24, height: 24, borderRadius: 12, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: color.brand }}>
          <Label size={10} colour="#FFFFFF">{String(unread)}</Label>
        </View>
      ) : null}
      <ChevronRight size={18} color={color.neutral600} />
    </Pressable>
  );
}
