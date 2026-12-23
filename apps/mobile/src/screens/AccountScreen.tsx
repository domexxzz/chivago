/**
 * Your account, and the honest cost of having no password.
 *
 * There is nothing to sign in to. A phone holds a key, and moving the account
 * to a second phone means reading eight characters off the first. That buys a
 * traveller a great deal — no password to forget, no email to hand over, no
 * Thai phone number required — and it costs exactly one thing, which this
 * screen says out loud rather than burying:
 *
 *   LOSE THE ONLY PHONE AND THE ACCOUNT IS GONE.
 *
 * Every product that collects a recovery email is buying its way out of that
 * sentence with the traveller's personal data. This one does not, so the
 * sentence has to be on the screen — and it has to be on the screen BEFORE
 * anything goes wrong, next to the button that prevents it, rather than in a
 * help page somebody reads afterwards.
 */

import React from 'react';
import { Pressable, ScrollView, TextInput, View, type LayoutChangeEvent, type ScrollViewInstance } from 'react-native';
import { Bell, ChevronRight, Instagram, Languages, LogIn, ShieldCheck, Smartphone, UserRound } from 'lucide-react-native';
import { api } from '../api/client.ts';
import { adoptKey } from '../api/account.ts';
import type { InstagramLink } from '../api/instagram.ts';
import { useAsync } from '../state/store.tsx';
import { color, gutter, layout, onFill, radius, shadow } from '../theme/index.ts';
import { CLIPS_DOOR_CLEAR } from '../components/ClipsDoor.tsx';
import { Body, Heading, Label } from '../components/Type.tsx';
import { Button } from '../components/Button.tsx';
import { InstagramPanel } from '../components/InstagramPanel.tsx';
import { OceanBackdrop, PushHeader, TravelHeroBackdrop } from '../components/Shell.tsx';
import { ErrorState, LoadingState } from '../components/States.tsx';
import { LOCALES, LOCALE_NAMES, setLocale, t, useLocale } from '../i18n/locale.ts';

/** `RHW6FXT7` reads as two words. Eight unbroken characters do not. */
export const groupCode = (code: string): string =>
  code.length === 8 ? `${code.slice(0, 4)} ${code.slice(4)}` : code;

/** `9:47`. Seconds matter here — the whole window is ten minutes. */
export function countdown(msLeft: number): string {
  const total = Math.max(0, Math.ceil(msLeft / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

export function AccountScreen({
  onBack, onToast, onOpenLogin, instagramLink = null,
}: {
  onBack: () => void; onToast: (msg: string) => void; onOpenLogin?: () => void;
  /** Set when the address asked for the Instagram panel, or Instagram has just sent the browser back. */
  instagramLink?: InstagramLink | null;
}) {
  const account = useAsync(() => api.account(), []);
  const instagram = useAsync(() => api.instagram(), []);
  const [refresh, setRefresh] = React.useState(0);
  const [openSetting, setOpenSetting] = React.useState<SettingKey | null>(instagramLink ? 'instagram' : null);
  // Not a setting for everybody yet, so a traveller with nothing connected is not shown one. See api/instagram.ts.
  const hasInstagram = instagram.data?.available === true && (instagram.data.account !== null || instagramLink !== null);
  const reload = () => { account.reload(); setRefresh((n) => n + 1); };
  // Below the whole list, so on a small phone the link would otherwise open on a screen with nothing new in sight.
  const page = React.useRef<ScrollViewInstance>(null);
  const brought = React.useRef(false);
  const bringUp = (e: LayoutChangeEvent) => {
    if (!instagramLink || brought.current) return;
    brought.current = true;
    page.current?.scrollTo({ y: Math.max(0, e.nativeEvent.layout.y - 16), animated: false });
  };
  return (
    <ScrollView ref={page} style={{ flex: 1, backgroundColor: color.bg }} contentContainerStyle={{ width: '100%', maxWidth: 760, alignSelf: 'center', paddingBottom: CLIPS_DOOR_CLEAR }} showsVerticalScrollIndicator={false}>
      <PushHeader context={t({ en: 'Settings', th: 'การตั้งค่า', zh: '设置' })} onBack={onBack} />

      {account.error ? <ErrorState message={account.error} onRetry={account.reload} /> : null}
      {account.loading && !account.data ? <LoadingState /> : null}

      {/*
        THE WAY BACK, when the account cannot be read at all.

        A phone whose key was revoked - or wiped by a demo reset - gets 401 on
        every request, so `account.data` never arrives and the screen used to
        be an error and a Retry that could not succeed. The only door out of
        that state is entering a code from another phone, and it was rendered
        INSIDE the success branch, so the one screen that could rescue the
        device hid its rescue behind the thing that was broken.

        Claiming a code needs no key by design: the code IS the credential,
        which is why it lasts ten minutes and works once. So it belongs here,
        outside, where a signed-out phone can reach it. Seen twice on
        chivago.fly.dev on 8 September, once on a phone with no devtools to
        clear storage from.
      */}
      {!account.data && !account.loading && onOpenLogin ? <Section en="Sign in" th="เข้าสู่ระบบ" zh="登录"><Body size={13} colour={color.neutral700} style={{ marginBottom: 12 }}>{t({ en: 'Sign in again to manage your settings.', th: 'เข้าสู่ระบบอีกครั้งเพื่อจัดการการตั้งค่า', zh: '请重新登录以管理设置。' })}</Body><Button label={t({ en: 'Go to sign in', th: 'ไปหน้าเข้าสู่ระบบ', zh: '前往登录' })} onPress={onOpenLogin} height={48} /></Section> : null}

      {account.data ? (
        <>
          <View style={{ paddingHorizontal: gutter, paddingTop: 22, paddingBottom: 6 }}>
            <Heading size={22}>{t({ en: 'Settings', th: 'ตั้งค่า', zh: '设置' })}</Heading>
            <Body size={13} colour={color.neutral600} style={{ marginTop: 5 }}>{t({ en: 'Manage how ChivarGo works for you.', th: 'จัดการภาษา การแจ้งเตือน บัญชี และข้อมูลของคุณ', zh: '管理语言、通知、账户和您的数据。' })}</Body>
          </View>
          <SettingsMenu
            open={openSetting}
            onToggle={(key) => setOpenSetting((current) => current === key ? null : key)}
            deviceCount={account.data.devices.length}
            instagram={hasInstagram ? { username: instagram.data?.account?.username ?? null } : null}
          />
          {openSetting === 'language' ? <Language /> : null}
          {openSetting === 'notifications' ? <QuietHours onToast={onToast} /> : null}
          {openSetting === 'account' ? (
            <>
              {onOpenLogin ? (
                <Section en="Sign in" th="เข้าสู่ระบบ" zh="登录">
                  <Body size={13} colour={color.neutral700} style={{ marginBottom: 12 }}>{t({ en: 'Sign in with your email, phone, or ChivarGo account.', th: 'เข้าสู่ระบบด้วยอีเมล เบอร์โทรศัพท์ หรือบัญชี ChivarGo ของคุณ', zh: '使用您的邮箱、手机号或 ChivarGo 账户登录。' })}</Body>
                  <Button label={t({ en: 'Sign in to ChivarGo', th: 'เข้าสู่ระบบ ChivarGo', zh: '登录 ChivarGo' })} onPress={onOpenLogin} variant="secondary" height={44} />
                </Section>
              ) : null}
              <Phones devices={account.data.devices} onRevoked={reload} onToast={onToast} key={refresh} />
            </>
          ) : null}
          {openSetting === 'privacy' ? <PrivacyPanel account={account.data} /> : null}
          {openSetting === 'instagram' && hasInstagram ? (
            <View onLayout={bringUp}>
              <Section en="Instagram" th="Instagram" zh="Instagram">
                <InstagramPanel account={instagram.data?.account ?? null} outcome={instagramLink?.outcome ?? null} onChanged={instagram.reload} onToast={onToast} />
              </Section>
            </View>
          ) : null}
          {instagramLink && instagram.data?.available === false ? (
            <View onLayout={bringUp}>
              <Section en="Instagram" th="Instagram" zh="Instagram">
                <Body size={13} colour={color.neutral700}>{t({ en: 'Connecting Instagram is not switched on yet.', th: 'ยังไม่ได้เปิดใช้การเชื่อม Instagram', zh: '尚未开启 Instagram 连接。' })}</Body>
              </Section>
            </View>
          ) : null}
          {instagramLink && instagram.error ? <ErrorState message={instagram.error} onRetry={instagram.reload} /> : null}
        </>
      ) : null}
    </ScrollView>
  );
}

type SettingKey = 'language' | 'notifications' | 'account' | 'privacy' | 'instagram';

function SettingsMenu({ open, onToggle, deviceCount, instagram }: {
  open: SettingKey | null; onToggle: (key: SettingKey) => void; deviceCount: number; instagram: { username: string | null } | null;
}) {
  const locale = useLocale();
  const rows: Array<{ key: SettingKey; Mark: typeof Languages; title: string; note: string; value?: string }> = [
    { key: 'language', Mark: Languages, title: t({ en: 'Language', th: 'ภาษา', zh: '语言' }), note: t({ en: 'App display language', th: 'ภาษาที่ใช้แสดงในแอป', zh: '应用显示语言' }), value: LOCALE_NAMES[locale] },
    { key: 'notifications', Mark: Bell, title: t({ en: 'Notifications', th: 'การแจ้งเตือน', zh: '通知' }), note: t({ en: 'Quiet hours and notification timing', th: 'จัดการช่วงเวลาแจ้งเตือน', zh: '免打扰时段和通知时间' }) },
    { key: 'account', Mark: UserRound, title: t({ en: 'Account', th: 'บัญชี', zh: '账户' }), note: t({ en: `${deviceCount} ${deviceCount === 1 ? 'device' : 'devices'} connected`, th: `เชื่อมต่ออยู่ ${deviceCount} อุปกรณ์`, zh: `已连接 ${deviceCount} 台设备` }) },
    { key: 'privacy', Mark: ShieldCheck, title: t({ en: 'Privacy', th: 'ความเป็นส่วนตัว', zh: '隐私' }), note: t({ en: 'Review data stored on your account', th: 'ตรวจสอบข้อมูลที่จัดเก็บในบัญชี', zh: '查看账户中保存的数据' }) },
    ...(instagram ? [{ key: 'instagram' as const, Mark: Instagram, title: 'Instagram', note: instagram.username ? `@${instagram.username}` : t({ en: 'Put your own clips in your story', th: 'ลงคลิปของคุณในสตอรี่', zh: '将你的短片发布到快拍' }) }] : []),
  ];
  return (
    <View style={{ marginHorizontal: gutter, marginTop: 12, gap: 10 }}>
      {rows.map(({ key, Mark, title, note, value }) => {
        const selected = open === key;
        return (
          <Pressable
            key={key}
            onPress={() => onToggle(key)}
            accessibilityRole="button"
            accessibilityState={{ expanded: selected }}
            accessibilityLabel={title}
            style={[shadow.card, { minHeight: 76, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 18, borderWidth: 1.5, borderColor: selected ? color.brand : '#DCE8ED', backgroundColor: color.surface, flexDirection: 'row', alignItems: 'center', gap: 12 }]}
          >
            <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: selected ? color.brand : '#E8F5F8', alignItems: 'center', justifyContent: 'center' }}><Mark size={21} color={selected ? '#FFFFFF' : color.brand} strokeWidth={2} /></View>
            <View style={{ flex: 1 }}><Heading size={15}>{title}</Heading><Body size={13} colour={color.neutral600} style={{ marginTop: 2 }}>{note}</Body></View>
            {value ? <Label size={10} tracking={0.04} colour={color.neutral700} style={{ textTransform: 'none' }}>{value}</Label> : null}
            <ChevronRight size={19} color={color.neutral500} style={{ transform: [{ rotate: selected ? '90deg' : '0deg' }] }} />
          </Pressable>
        );
      })}
    </View>
  );
}

function PrivacyPanel({ account }: { account: { fullName?: string | null; email?: string | null; phone?: string | null; bio?: string | null; devices: Device[] } }) {
  const facts = [
    account.fullName ? t({ en: 'Profile name', th: 'ชื่อโปรไฟล์', zh: '个人资料名称' }) : null,
    account.email ? t({ en: 'Email address', th: 'อีเมล', zh: '邮箱地址' }) : null,
    account.phone ? t({ en: 'Phone number', th: 'เบอร์โทรศัพท์', zh: '电话号码' }) : null,
    account.bio ? t({ en: 'Profile description', th: 'รายละเอียดโปรไฟล์', zh: '个人简介' }) : null,
    t({ en: `${account.devices.length} connected ${account.devices.length === 1 ? 'device' : 'devices'}`, th: `อุปกรณ์ที่เชื่อมต่อ ${account.devices.length} เครื่อง`, zh: `${account.devices.length} 台已连接设备` }),
  ].filter((item): item is string => Boolean(item));
  return (
    <Section en="Privacy" th="ความเป็นส่วนตัว" zh="隐私">
      <Body size={13} colour={color.neutral700}>{t({ en: 'This account currently stores the following information for sign-in and profile features:', th: 'บัญชีนี้จัดเก็บข้อมูลต่อไปนี้เพื่อใช้เข้าสู่ระบบและแสดงโปรไฟล์:', zh: '此账户目前保存以下信息，用于登录和个人资料功能：' })}</Body>
      <View style={{ marginTop: 12, gap: 8 }}>{facts.map((fact) => <View key={fact} style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}><View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: color.brand }} /><Body size={13} colour={color.neutral800}>{fact}</Body></View>)}</View>
    </Section>
  );
}

function SettingsHero({ count }: { count: number }) {
  return (
    <View
      style={[shadow.card, {
        margin: gutter, padding: 20,
        borderRadius: 22, backgroundColor: color.paper,
        overflow: 'hidden',
      }]}
    >
      <TravelHeroBackdrop compact focalPoint="right" />
      <Label size={10} tracking={0.16} colour={color.brandSoft}>
        {t({ en: 'ChivarGo settings', th: 'การตั้งค่า ChivarGo', zh: 'ChivarGo 设置' })}
      </Label>
      <Heading size={26} colour={color.surface} tracking={-0.4} style={{ marginTop: 10 }}>{t({ en: 'Make the app work your way', th: 'ปรับแอปให้เหมาะกับคุณ', zh: '按照您的方式使用应用' })}</Heading>
      <Body size={13} colour={color.brandSoft} style={{ marginTop: 7 }}>{t({ en: 'Language, notifications and account access in one place.', th: 'จัดการภาษา การแจ้งเตือน และการเข้าสู่ระบบได้ในที่เดียว', zh: '在一个地方管理语言、通知和账户访问。' })}</Body>
      <View style={{ alignSelf: 'flex-start', marginTop: 14, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.14)' }}><Body size={13} colour={color.surface}>{t({ en: `${count} ${count === 1 ? 'phone' : 'phones'} on this account`, th: `${count} เครื่องที่ใช้บัญชีนี้`, zh: `${count} 部手机使用此账户` })}</Body></View>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Phone one: show a code
// ---------------------------------------------------------------------------

function ShowCode({ onToast }: { onToast: (msg: string) => void }) {
  const [code, setCode] = React.useState<string | null>(null);
  const [expiresAt, setExpiresAt] = React.useState(0);
  const [left, setLeft] = React.useState(0);
  const [busy, setBusy] = React.useState(false);

  /*
    The countdown is not decoration. A code that looks live but expired two
    minutes ago sends somebody to type it and get an error they cannot explain;
    a visible clock turns that into "ask for a new one", which is the action
    they need. It ticks to zero and then clears the code itself.
  */
  React.useEffect(() => {
    if (code === null) return;
    const tick = () => {
      const remaining = expiresAt - Date.now();
      setLeft(remaining);
      if (remaining <= 0) setCode(null);
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [code, expiresAt]);

  const ask = async () => {
    // Guarded in the HANDLER, not only by the button's `disabled` prop. That
    // prop is presentation: a fast double-tap fires this twice before React
    // has re-rendered, and two codes in flight means the second silently kills
    // the first while somebody is still reading it off the screen.
    if (busy) return;
    setBusy(true);
    const res = await api.linkCode();
    setBusy(false);
    if (!res.ok) { onToast(res.error); return; }
    setExpiresAt(Date.now() + res.data.expiresInMs);
    setCode(res.data.code);
  };

  return (
    <Section en="Add another phone" th="เพิ่มเครื่องที่สอง" zh="添加另一部手机">
      {code === null ? (
        <>
          <Body size={13} colour={color.neutral700}>{t({ en: 'Your points, passport and companions move with you. The other phone keeps its own key — nothing is copied across.', th: 'แต้ม พาสปอร์ต และเพื่อนร่วมทางจะย้ายตามไปด้วย เครื่องอีกเครื่องจะมีกุญแจของตัวเอง ไม่มีการคัดลอกข้อมูลข้ามเครื่อง', zh: '您的积分、护照和伙伴都会一同转移。另一部手机会保有自己的密钥 — 不会把任何内容复制过去。' })}</Body>
          <Button
            label={busy ? 'Asking…' : 'Show a code'}
            thai="ขอรหัส"
            onPress={ask}
            disabled={busy}
            height={48}
            style={{ marginTop: 14 }}
          />
        </>
      ) : (
        <>
          <View
            style={{
              paddingVertical: 18, alignItems: 'center',
              borderWidth: layout.ruleStrong, borderColor: color.brand,
              borderRadius: radius.md, backgroundColor: color.surface,
            }}
          >
            {/*
              Mono and spaced out, because this is read aloud or copied by eye.
              The alphabet already excludes 0/O and 1/I/L; the tracking is the
              other half of the same job.
            */}
            <Heading size={34} colour={color.brandDeep} tracking={4}>
              {groupCode(code)}
            </Heading>
            <Label size={10} tracking={0.12} colour={color.neutral600} style={{ marginTop: 8 }}>
              {`${t({ en: 'EXPIRES IN', th: 'หมดอายุใน', zh: '有效期剩余' })} ${countdown(left)}`}
            </Label>
          </View>

          <Body size={13} colour={color.neutral700} style={{ marginTop: 12 }}>{t({ en: 'Type this on the other phone. It works once, and only for ten minutes.', th: 'พิมพ์รหัสนี้ในเครื่องอีกเครื่อง ใช้ได้ครั้งเดียว ภายในสิบนาที', zh: '在另一部手机上输入此代码。只能使用一次，且仅在十分钟内有效。' })}</Body>
          <Button
            label="Show a different code"
            thai="ขอรหัสใหม่"
            chinese="显示其他代码"
            variant="secondary"
            height={44}
            onPress={ask}
            style={{ marginTop: 12 }}
          />
        </>
      )}
    </Section>
  );
}

// ---------------------------------------------------------------------------
// Phone two: enter a code
// ---------------------------------------------------------------------------

function EnterCode({
  onLinked, onToast,
}: { onLinked: () => void; onToast: (msg: string) => void }) {
  const [value, setValue] = React.useState('');
  const [busy, setBusy] = React.useState(false);

  const join = async () => {
    // Same reason as above, plus the empty case: `disabled` stops the tap
    // being drawn as available, it does not stop the handler running. An
    // empty code reaching the server would come back "not one of ours", which
    // reads as though the traveller mistyped something they never typed.
    if (busy || value.trim().length === 0) return;
    setBusy(true);
    const res = await api.claimLink(value.trim());
    setBusy(false);
    if (!res.ok) {
      // The server distinguishes unknown / expired / used, and each one needs
      // a different action from the reader. Passing its sentence through is
      // more useful than one generic "that did not work".
      onToast(res.error);
      return;
    }
    // Adopt the new key BEFORE reloading: the next request has to carry it, or
    // the screen would refetch as the phone's old account and look unchanged.
    await adoptKey(res.data.deviceKey);
    setValue('');
    onToast(t({ en: 'This phone is now on that account.', th: 'เครื่องนี้เข้าร่วมบัญชีนั้นแล้ว', zh: '这部手机已加入该账户。' }));
    onLinked();
  };

  return (
    <Section en="Already have a code?" th="มีรหัสอยู่แล้ว?" zh="已经有代码了？">
      <Body size={13} colour={color.neutral700}>{t({ en: 'Enter the code from your other phone. This phone will join that account and leave whatever it had behind.', th: 'เครื่องนี้จะย้ายไปบัญชีนั้น และทิ้งข้อมูลเดิมของเครื่องนี้ไว้', zh: '输入另一部手机上的代码。这部手机将加入那个账户，并放弃它原有的数据。' })}</Body>

      <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
        <TextInput
          value={value}
          onChangeText={setValue}
          onSubmitEditing={join}
          returnKeyType="go"
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={12}
          placeholder="RHW6 FXT7"
          placeholderTextColor={color.neutral500}
          accessibilityLabel={t({ en: 'Code from your other phone', th: 'รหัสจากเครื่องอีกเครื่องของคุณ', zh: '来自另一部手机的代码' })}
          style={{
            // minWidth 0 lets the field yield width to a longer button label
            // (Thai's "เข้าร่วม" against English's "Join"); without it flex:1
            // holds its content width and the button overflows the row.
            flex: 1, minWidth: 0, minHeight: 48, paddingHorizontal: 14,
            borderWidth: 1, borderColor: color.neutral400, borderRadius: radius.sm,
            color: color.text, fontSize: 18, letterSpacing: 2,
          }}
        />
        <Pressable
          onPress={join}
          disabled={busy || value.trim().length === 0}
          accessibilityRole="button"
          accessibilityLabel={t({ en: 'Join that account', th: 'เข้าร่วมบัญชีนั้น', zh: '加入该账户' })}
          style={{
            minWidth: 76, minHeight: 48, flexShrink: 0, paddingHorizontal: 12,
            alignItems: 'center', justifyContent: 'center',
            borderRadius: radius.sm,
            backgroundColor: value.trim().length === 0 ? color.neutral300 : color.cta,
          }}
        >
          <Heading
            size={14}
            colour={value.trim().length === 0 ? color.neutral600 : onFill.cta}
          >
            {busy ? '…' : t({ en: 'Join', th: 'เข้าร่วม', zh: '加入' })}
          </Heading>
        </Pressable>
      </View>
    </Section>
  );
}

// ---------------------------------------------------------------------------
// The phones on this account
// ---------------------------------------------------------------------------

interface Device {
  label: string | null; createdAt: string; lastSeenAt: string | null; current: boolean;
}

/** A phone's name mid-sentence. Unnamed phones are "this phone", in either language. */
const phoneName = (d: Device): string => d.label ?? t({ en: 'this phone', th: 'เครื่องนี้', zh: '这部手机' });

function Phones({
  devices, onRevoked, onToast,
}: { devices: Device[]; onRevoked: () => void; onToast: (msg: string) => void }) {
  return (
    <Section en="Phones on this account" th="เครื่องที่ใช้บัญชีนี้" zh="使用此账户的手机">
      {devices.map((d, i) => (
        <View
          key={`${d.label ?? 'unnamed'}-${i}`}
          style={{
            flexDirection: 'row', alignItems: 'center', gap: 12,
            paddingVertical: 12,
            borderBottomWidth: i < devices.length - 1 ? 1 : 0,
            borderBottomColor: color.neutral300,
          }}
        >
          <View style={{ flex: 1 }}>
            <Heading size={15}>{d.label ?? t({ en: 'Unnamed phone', th: 'เครื่องที่ไม่มีชื่อ', zh: '未命名的手机' })}</Heading>
            <Label size={9} tracking={0.06} colour={color.neutral600} style={{ marginTop: 3, textTransform: 'none' }}>
              {d.current
                ? t({ en: 'This phone', th: 'เครื่องนี้', zh: '这部手机' })
                : d.lastSeenAt
                  ? `${t({ en: 'Last used', th: 'ใช้ครั้งล่าสุด', zh: '最近使用' })} ${d.lastSeenAt.slice(0, 10)}`
                  : `${t({ en: 'Added', th: 'เพิ่มเมื่อ', zh: '添加于' })} ${d.createdAt.slice(0, 10)}`}
            </Label>
          </View>

          {/*
            A phone cannot remove itself from this screen. Tapping Remove on the
            device you are holding logs you out of an account you may have no
            other way back into — which is the one irreversible action here, and
            not one to offer next to a list of other people's phones.
          */}
          {d.current ? (
            <Label size={9} tracking={0.1} colour={color.brand}>{t({ en: 'In use', th: 'ใช้อยู่', zh: '使用中' })}</Label>
          ) : (
            <Pressable
              onPress={async () => {
                const res = await api.revokeDevice(d.label ?? '');
                onToast(res.ok ? t({ en: 'That phone was removed.', th: 'นำเครื่องนั้นออกแล้ว', zh: '已移除那部手机。' }) : res.error);
                if (res.ok) onRevoked();
              }}
              accessibilityRole="button"
              accessibilityLabel={t({
                en: `Remove ${phoneName(d)} from the account`,
                th: `นำ ${phoneName(d)} ออกจากบัญชี`,
                zh: `将 ${phoneName(d)} 从账户中移除`,
              })}
              style={{
                minHeight: 44, paddingHorizontal: 12, justifyContent: 'center',
                borderWidth: 1, borderColor: color.accent2, borderRadius: radius.sm,
              }}
            >
              <Label size={10} tracking={0.08} colour={color.accent2}>{t({ en: 'Remove', th: 'นำออก', zh: '移除' })}</Label>
            </Pressable>
          )}
        </View>
      ))}
    </Section>
  );
}

// ---------------------------------------------------------------------------
// Language
// ---------------------------------------------------------------------------

/**
 * One language at a time - see i18n/locale.ts. Each language is named in
 * itself, because "Thai" is not how a Thai speaker looks for Thai.
 */
function Language() {
  const locale = useLocale();
  return (
    <Section en="Language" th="ภาษา" zh="语言">
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {LOCALES.map((l) => {
          const on = l === locale;
          return (
            <Pressable
              key={l}
              onPress={() => setLocale(l)}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              accessibilityLabel={LOCALE_NAMES[l]}
              style={{
                minHeight: 44, paddingHorizontal: 18, justifyContent: 'center',
                borderWidth: 2, borderRadius: radius.sm,
                borderColor: on ? color.brand : color.neutral400,
                backgroundColor: on ? color.brand : 'transparent',
              }}
            >
              <Heading size={14} colour={on ? onFill.brand : color.text}>{LOCALE_NAMES[l]}</Heading>
            </Pressable>
          );
        })}
      </View>
    </Section>
  );
}

// ---------------------------------------------------------------------------
// Quiet hours
// ---------------------------------------------------------------------------

const DEFAULT_FROM = 22;
const DEFAULT_UNTIL = 7;
const hh = (h: number) => `${String(h).padStart(2, '0')}:00`;

/**
 * When non-urgent pushes wait until morning.
 *
 * The API has had this since the accountability work; the app had no way to
 * reach it, so the island default (22:00–07:00) was the only setting anyone
 * ever had - wrong for a night-shift worker and wrong again for somebody who
 * would rather be woken than miss a quest result. Two steppers, not a time
 * picker: the setting is an hour, and a picker with minutes implies a
 * precision the server does not keep.
 *
 * SOS is exempt and the card says so. Nobody can mute an emergency,
 * including themselves.
 */
function QuietHours({ onToast }: { onToast: (msg: string) => void }) {
  const pref = useAsync(() => api.quietHours(), []);
  const [busy, setBusy] = React.useState(false);

  const enabled = pref.data?.enabled ?? true;
  const from = pref.data?.from ?? DEFAULT_FROM;
  const until = pref.data?.until ?? DEFAULT_UNTIL;

  const save = async (next: { enabled?: boolean; from?: number; until?: number }) => {
    if (busy) return;
    setBusy(true);
    const res = await api.setQuietHours({ enabled, from, until, ...next });
    setBusy(false);
    if (res.ok) pref.reload();
    else onToast(res.error);
  };

  const step = (which: 'from' | 'until', delta: number) => {
    const current = which === 'from' ? from : until;
    void save({ [which]: (current + delta + 24) % 24 });
  };

  return (
    <Section en="QUIET HOURS" th="ช่วงเวลาเงียบ" zh="免打扰时段">
      {pref.error ? <ErrorState message={pref.error} onRetry={pref.reload} /> : null}
      {pref.data ? (
        <View
          style={{
            padding: 16, borderRadius: radius.md, backgroundColor: color.surface,
            borderWidth: 1, borderColor: color.neutral300,
          }}
        >
          <Pressable
            onPress={() => void save({ enabled: !enabled })}
            accessibilityRole="switch"
            accessibilityState={{ checked: enabled }}
            accessibilityLabel={enabled
              ? t({ en: 'Quiet hours on. Turn off', th: 'ช่วงเวลาเงียบเปิดอยู่ แตะเพื่อปิด', zh: '免打扰时段已开启。点按关闭' })
              : t({ en: 'Quiet hours off. Turn on', th: 'ช่วงเวลาเงียบปิดอยู่ แตะเพื่อเปิด', zh: '免打扰时段已关闭。点按开启' })}
            style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 44 }}
          >
            <View style={{ flex: 1, paddingRight: 12 }}>
              <Heading size={15}>
                {t({
                  en: enabled ? `Held ${hh(from)} – ${hh(until)}` : 'Off — notify me any time',
                  th: enabled ? `พักการแจ้งเตือน ${hh(from)} – ${hh(until)} เวลาเกาะ` : 'ปิด แจ้งเตือนได้ทุกเวลา',
                  zh: enabled ? `${hh(from)} – ${hh(until)} 期间暂缓通知` : '已关闭 — 随时通知我',
                })}
              </Heading>
            </View>
            <View
              style={{
                width: 44, height: 26, borderRadius: radius.lg, padding: 3,
                backgroundColor: enabled ? color.brand : color.neutral300,
                alignItems: enabled ? 'flex-end' : 'flex-start',
              }}
            >
              <View style={{ width: 20, height: 20, borderRadius: radius.lg, backgroundColor: onFill.brand }} />
            </View>
          </Pressable>

          {enabled ? (
            <View style={{ flexDirection: 'row', gap: 12, marginTop: 14 }}>
              <HourStepper label={t({ en: 'From', th: 'ตั้งแต่', zh: '从' })} value={from} onStep={(d) => step('from', d)} name="start" />
              <HourStepper label={t({ en: 'Until', th: 'จนถึง', zh: '至' })} value={until} onStep={(d) => step('until', d)} name="end" />
            </View>
          ) : null}

          <Body size={13} colour={color.neutral700} style={{ marginTop: 14 }}>{t({ en: 'Island time. An SOS from a contact always comes through — nobody can mute an emergency, including you.', th: 'เวลาเกาะ · SOS จากผู้ติดต่อจะแจ้งเสมอ ไม่มีใครปิดเสียงเหตุฉุกเฉินได้', zh: '按海岛时间计算。联系人发出的 SOS 始终会送达 — 没有人能把紧急求助静音，包括您自己。' })}</Body>
        </View>
      ) : null}
    </Section>
  );
}

function HourStepper({
  label, value, onStep, name,
}: { label: string; value: number; onStep: (delta: number) => void; name: string }) {
  const btn = { width: 40, height: 40, alignItems: 'center' as const, justifyContent: 'center' as const, borderRadius: radius.sm, borderWidth: 1, borderColor: color.neutral300 };
  return (
    <View style={{ flex: 1 }}>
      <Label size={9} tracking={0.12} colour={color.neutral700}>{label}</Label>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 }}>
        <Pressable onPress={() => onStep(-1)} accessibilityRole="button" accessibilityLabel={`Earlier ${name}`} style={btn}>
          <Heading size={16}>−</Heading>
        </Pressable>
        <Heading size={18}>{hh(value)}</Heading>
        <Pressable onPress={() => onStep(1)} accessibilityRole="button" accessibilityLabel={`Later ${name}`} style={btn}>
          <Heading size={16}>+</Heading>
        </Pressable>
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------------
// The cost of collecting nothing
// ---------------------------------------------------------------------------

function NoRecovery() {
  return (
    <View
      style={[shadow.card, {
        marginHorizontal: gutter, marginTop: 14, padding: 16,
        borderRadius: radius.md, backgroundColor: color.surface,
        borderWidth: 1, borderColor: '#DCEFF5',
      }]}
    >
      <Label size={10} tracking={0.14} colour={color.neutral700}>{t({ en: 'WHAT WE DO NOT KEEP', th: 'สิ่งที่เราไม่เก็บ', zh: '我们不会保存的信息' })}</Label>
      <Body size={13} colour={color.neutral800} style={{ marginTop: 8 }}>{t({ en: 'No password, no email, no phone number. There is nothing about you here that could leak, because none of it was ever collected.', th: 'ไม่มีรหัสผ่าน ไม่มีอีเมล ไม่มีเบอร์โทร ไม่มีข้อมูลของคุณที่นี่ให้รั่วไหล เพราะเราไม่เคยเก็บมาตั้งแต่ต้น', zh: '没有密码，没有邮箱，没有手机号。这里没有任何关于您的信息会泄露，因为我们从未收集过。' })}</Body>

      {/*
        The consequence, said plainly and on the same card as the benefit. A
        product that collects a recovery email is buying its way out of this
        sentence with the reader's data; this one does not, so the reader is
        owed the sentence — beside the button that prevents it, not in a help
        page they reach afterwards.
      */}
      <Body size={13} colour={color.coralDeep} style={{ marginTop: 12 }}>{t({ en: 'The trade: if this is your only phone and you lose it, the account goes with it. Add a second phone before that matters.', th: 'ข้อแลกเปลี่ยน: ถ้ามีเครื่องเดียวแล้วหาย บัญชีจะหายไปด้วย เพิ่มเครื่องที่สองไว้ก่อนจะถึงตอนนั้น', zh: '代价是：如果这是您唯一的手机而它丢失了，账户也会随之消失。请在那之前添加第二部手机。' })}</Body>
    </View>
  );
}

function Section({
  en, th, zh, children,
}: { en: string; th: string; zh?: string; children: React.ReactNode }) {
  return (
    <View
      style={[shadow.card, {
        marginHorizontal: gutter, marginTop: 14, padding: 16,
        backgroundColor: color.surface, borderRadius: 20,
        borderWidth: 1, borderColor: '#DCEFF5',
      }]}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 14 }}><View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: '#DDF4FA', alignItems: 'center', justifyContent: 'center' }}>{en.toLowerCase().includes('language') ? <Languages size={19} color={color.brand} /> : en.toLowerCase().includes('quiet') ? <Bell size={19} color={color.brand} /> : en.toLowerCase().includes('phone') ? <Smartphone size={19} color={color.brand} /> : en === 'Instagram' ? <Instagram size={19} color={color.brand} /> : <LogIn size={19} color={color.brand} />}</View><Label size={11} tracking={0.12} colour={color.brand} style={{ flex: 1 }}>{t({ en, th, zh })}</Label></View>
      {children}
    </View>
  );
}
