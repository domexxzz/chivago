/** Settings: the Instagram account this traveller's clips go up on. Who is shown it, and why, is in api/instagram.ts. */

import React from 'react';
import { View } from 'react-native';
import { Check } from 'lucide-react-native';

import { api, type InstagramAccount } from '../api/client.ts';
import { INSTAGRAM_OUTCOME, startInstagramConnection, type InstagramOutcome } from '../api/instagram.ts';
import { t } from '../i18n/locale.ts';
import { color } from '../theme/index.ts';
import { Button } from './Button.tsx';
import { Body, Heading } from './Type.tsx';

interface Panel {
  account: InstagramAccount | null;
  /** How the round trip to Meta ended, when the traveller has just come back from it. */
  outcome: InstagramOutcome | null;
  onChanged: () => void;
  onToast: (message: string) => void;
}

export function InstagramPanel({ account, outcome, onChanged, onToast }: Panel) {
  const [busy, setBusy] = React.useState(false);

  const connect = async () => {
    if (busy) return;
    setBusy(true);
    const refused = await startInstagramConnection();
    setBusy(false);
    if (refused !== null) onToast(refused);
  };
  const disconnect = async () => {
    if (busy) return;
    setBusy(true);
    const res = await api.disconnectInstagram();
    setBusy(false);
    if (!res.ok) return onToast(res.error);
    onToast(t({ en: 'Instagram is disconnected.', th: 'ยกเลิกการเชื่อม Instagram แล้ว', zh: '已断开 Instagram。' }));
    onChanged();
  };

  if (account) {
    return (
      <View style={{ gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Check size={19} color={color.accent} />
          <Heading size={16}>{`@${account.username}`}</Heading>
        </View>
        <Body size={13} colour={color.neutral700}>{t({ en: 'Open a clip of your own, press Share, and it can go straight into this account’s story.', th: 'เปิดคลิปของตัวเอง กดแชร์ แล้วลงสตอรี่ของบัญชีนี้ได้เลย', zh: '打开你自己的短片，点按分享，即可直接发布到此账户的快拍。' })}</Body>
        <Button label="Disconnect" thai="ยกเลิกการเชื่อม" chinese="断开连接" variant="secondary" height={44} busy={busy} onPress={() => { void disconnect(); }} />
      </View>
    );
  }
  return (
    <View style={{ gap: 12 }}>
      {outcome && outcome !== 'ok' ? <Body size={13} colour={color.coralDeep}>{t(INSTAGRAM_OUTCOME[outcome])}</Body> : null}
      <Body size={13} colour={color.neutral700}>{t({ en: 'Connect an Instagram account, and your own clips can go into its story without opening Instagram. It has to be a professional account, set to Business.', th: 'เชื่อมบัญชี Instagram แล้วคลิปของคุณจะลงสตอรี่ได้โดยไม่ต้องเปิดแอป Instagram บัญชีต้องเป็นบัญชีมืออาชีพ แบบธุรกิจ', zh: '连接 Instagram 账户后，无需打开 Instagram 即可将你的短片发布到快拍。账户须为专业账户中的商家类型。' })}</Body>
      <Body size={13} colour={color.neutral700}>{t({ en: 'The next page is Meta’s. You can sign in there with Instagram, then choose your business portfolio and one Instagram account.', th: 'หน้าถัดไปเป็นของ Meta ล็อกอินด้วย Instagram ได้ แล้วเลือกพอร์ตโฟลิโอธุรกิจกับบัญชี Instagram หนึ่งบัญชี', zh: '下一页属于 Meta。你可以用 Instagram 登录，然后选择你的业务资产组合和一个 Instagram 账户。' })}</Body>
      {/* Meta puts messages in every connection of this kind (docs/104), so "it cannot read them" would not be true. */}
      <Body size={13} colour={color.neutral700}>{t({ en: 'ChivarGo sends only the clips you choose. Meta also asks about messages, because every connection like this includes them. ChivarGo does not read or keep them, and you can disconnect here at any time.', th: 'ChivarGo ส่งเฉพาะคลิปที่คุณกดเลือก หน้าของ Meta จะถามเรื่องข้อความด้วย เพราะการเชื่อมแบบนี้รวมมาให้เสมอ ChivarGo ไม่อ่านและไม่เก็บข้อความ และยกเลิกการเชื่อมที่นี่ได้ทุกเมื่อ', zh: 'ChivarGo 只发送你选择的短片。Meta 还会询问消息权限，因为此类连接都会包含它。ChivarGo 不会读取或保存你的消息，你可随时在此断开连接。' })}</Body>
      <Button label="Connect Instagram" thai="เชื่อม Instagram" chinese="连接 Instagram" busy={busy} onPress={() => { void connect(); }} />
    </View>
  );
}
