/**
 * The boat desk: a boat owner registers their boat, and their seller sees
 * who booked and says who paid.
 *
 * Asked for on 19 Dec 2026: the boats wanted booking through ChivarGo, paid
 * in cash or by scanning the boat's own PromptPay, and confirmed by the
 * ticket seller in the easiest way possible. So once a boat is checked, this
 * screen opens on today's bookings, not on the form - the form is for once,
 * the list is for every sailing.
 *
 * THE APP TAKES NO MONEY. Nothing here moves any. "Cash received" and
 * "Transfer received" are the seller's word, recorded so the traveller's
 * phone can show it.
 */

import React from 'react';
import { ScrollView, View } from 'react-native';
import { Ship } from 'lucide-react-native';
import { BOAT_STATUS_WORDS, type RegisteredBoat } from '@chivago/core';
import { api, type BoatForm as BoatFormValues } from '../api/client.ts';
import { CLIPS_DOOR_CLEAR } from '../components/ClipsDoor.tsx';
import { PushHeader } from '../components/Shell.tsx';
import { Body, Heading, Label } from '../components/Type.tsx';
import { Button } from '../components/Button.tsx';
import { ErrorState, LoadingState } from '../components/States.tsx';
import { useAsync } from '../state/store.tsx';
import { color, gutter, shadow } from '../theme/index.ts';
import { t } from '../i18n/locale.ts';
import { BoatForm } from './boat/BoatForm.tsx';
import { CharterInbox } from './boat/CharterInbox.tsx';
import { DeskBookings } from './boat/DeskBookings.tsx';
import { DeskChats, DeskThread } from './boat/Threads.tsx';

export function BoatDeskScreen({ onBack, onToast }: {
  onBack: () => void;
  onToast: (message: string) => void;
}) {
  const desk = useAsync(() => api.boatDesk(), []);
  const [saving, setSaving] = React.useState(false);
  const [editing, setEditing] = React.useState(false);
  /** The traveller whose thread is open, in place of the desk; Back returns to it. */
  const [chatWith, setChatWith] = React.useState<{ travellerId: string; guestName: string } | null>(null);
  const title = t({ en: 'My boat', th: 'เรือของฉัน', zh: '我的船' });

  const save = async (form: BoatFormValues) => {
    setSaving(true);
    const res = await api.saveBoat(form);
    setSaving(false);
    if (!res.ok) { onToast(res.error); return; }
    setEditing(false);
    onToast(res.data.boat.status === 'verified'
      ? t({ en: 'Saved.', th: 'บันทึกแล้ว', zh: '已保存。' })
      : t({ en: 'Saved. The ChivarGo team will check your boat.', th: 'บันทึกแล้ว ทีม ChivarGo จะตรวจเรือของคุณ', zh: '已保存。ChivarGo 团队将核实您的船。' }));
    desk.reload();
  };

  if (desk.loading && !desk.data) {
    return <View style={{ flex: 1, backgroundColor: color.bg }}><PushHeader context={title} onBack={onBack} /><LoadingState /></View>;
  }
  if (desk.error || !desk.data) {
    return (
      <View style={{ flex: 1, backgroundColor: color.bg }}>
        <PushHeader context={title} onBack={onBack} />
        <ErrorState message={desk.error ?? ''} onRetry={desk.reload} />
      </View>
    );
  }

  const { boat, piers, suggestedName } = desk.data;
  const showForm = !boat || editing || boat.status !== 'verified';

  if (chatWith) {
    return (
      <ScrollView style={{ flex: 1, backgroundColor: color.bg }} keyboardShouldPersistTaps="handled">
        <PushHeader context={title} onBack={onBack} />
        <View style={{ paddingHorizontal: gutter, paddingTop: 8, paddingBottom: CLIPS_DOOR_CLEAR, width: '100%', maxWidth: 760, alignSelf: 'center' }}>
          <DeskThread
            travellerId={chatWith.travellerId}
            guestName={chatWith.guestName}
            onBack={() => setChatWith(null)}
            onToast={onToast}
          />
        </View>
      </ScrollView>
    );
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: color.bg }} keyboardShouldPersistTaps="handled">
      <PushHeader context={title} onBack={onBack} />
      <View style={{ paddingHorizontal: gutter, paddingTop: 16, paddingBottom: CLIPS_DOOR_CLEAR, width: '100%', maxWidth: 760, alignSelf: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Ship size={24} color={color.brand} strokeWidth={2.2} />
          <Heading size={24} tracking={-0.3} style={{ flex: 1 }}>{boat?.name ?? title}</Heading>
        </View>

        {boat ? <Status boat={boat} /> : (
          <Body size={14} colour={color.neutral700} style={{ marginTop: 8 }}>
            {t({
              en: 'Register your boat so travellers can book seats in ChivarGo. They pay you cash at the pier or by your own PromptPay, and your seller confirms with one tap.',
              th: 'ลงทะเบียนเรือ ให้นักท่องเที่ยวจองที่นั่งผ่าน ChivarGo ได้ จ่ายเงินสดที่ท่าหรือโอนพร้อมเพย์เข้าเรือโดยตรง แล้วคนขายตั๋วกดยืนยันครั้งเดียว',
              zh: '登记您的船，旅客即可在 ChivarGo 预订座位。他们在码头付现金或转入您自己的 PromptPay，售票员一键确认。',
            })}
          </Body>
        )}

        {boat?.status === 'verified' ? (
          <View style={{ marginTop: 22 }}>
            <Label>{t({ en: 'Bookings', th: 'การจอง', zh: '预订' })}</Label>
            <DeskBookings takesPromptPay={boat.promptPay !== null} onToast={onToast} />
          </View>
        ) : null}

        {/*
          Any registered boat: one sent back to the team still has people
          waiting, and hires to keep. It shows itself when there is something in it.
        */}
        {boat ? <CharterInbox checked={boat.status === 'verified'} onToast={onToast} /> : null}

        {/*
          Any registered boat, not only a checked one: a boat sent back to the
          team for a new name still has travellers waiting on an answer.
        */}
        {boat ? (
          <DeskChats onOpen={(c) => setChatWith({ travellerId: c.travellerId, guestName: c.guestName })} />
        ) : null}

        <View style={{ marginTop: 26 }}>
          {showForm ? (
            <>
              <Label>{boat ? t({ en: 'Boat details', th: 'ข้อมูลเรือ', zh: '船只信息' }) : t({ en: 'Register', th: 'ลงทะเบียน', zh: '登记' })}</Label>
              <BoatForm boat={boat} piers={piers} suggestedName={suggestedName} busy={saving} onSave={(f) => { void save(f); }} />
            </>
          ) : (
            <Button label="Edit boat details" thai="แก้ไขข้อมูลเรือ" chinese="编辑船只信息" variant="secondary" onPress={() => setEditing(true)} />
          )}
        </View>
      </View>
    </ScrollView>
  );
}

function Status({ boat }: { boat: RegisteredBoat }) {
  const verified = boat.status === 'verified';
  return (
    <View style={{
      marginTop: 12, borderRadius: 18, padding: 14, gap: 6,
      backgroundColor: verified ? color.brandSoft : boat.status === 'refused' ? color.coralSoft : color.goldSoft,
      ...shadow.sm,
    }}>
      <Body size={14} colour={verified ? color.brandDeep : color.neutral900}>{t(BOAT_STATUS_WORDS[boat.status])}</Body>
      {boat.status === 'refused' && boat.refusedBecause ? (
        <Body size={14} colour={color.coralDeep}>{boat.refusedBecause}</Body>
      ) : null}
      {verified ? (
        <Body size={13} colour={color.neutral700}>
          {t({
            en: `${boat.seats} seats · ฿${boat.fareThb} a person · ${boat.promptPay ? 'cash or PromptPay' : 'cash only'}`,
            th: `${boat.seats} ที่นั่ง · คนละ ${boat.fareThb} บาท · ${boat.promptPay ? 'เงินสดหรือพร้อมเพย์' : 'เงินสดเท่านั้น'}`,
            zh: `${boat.seats} 个座位 · 每人 ฿${boat.fareThb} · ${boat.promptPay ? '现金或 PromptPay' : '仅现金'}`,
          })}
        </Body>
      ) : null}
    </View>
  );
}
