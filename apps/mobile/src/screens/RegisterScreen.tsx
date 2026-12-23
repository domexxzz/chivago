/**
 * ChivarGo registration.
 *
 * WHAT IS IN THIS FILE, since it used to be everything.
 *
 * This screen was 1,777 lines against a project limit of 800 that nobody had
 * ever enforced on it. It held the form's validation rules, six hand-copied
 * field rows, two hand-copied account-type tabs, three modal dialogs, two
 * companies' brand marks, and 650 lines of stylesheet - all below a component
 * that the test suite cannot mount, so none of it could be asked a question.
 *
 * It is now the screen and nothing else: what state there is, what happens on
 * submit, and how the pieces are arranged. The pieces live beside it:
 *
 *   register/form.ts            the rules - what a form must contain, and in
 *                               what order it complains. Pure, and the only
 *                               part with tests of its own.
 *   register/FormField.tsx      one field row, used six times. Owns its own
 *                               eye toggle, so the two password fields are
 *                               independent by construction.
 *   register/AccountTypeChooser the traveller/business tabs and their notice
 *   register/legal-modals.tsx   Terms, Privacy, and the social sign-up notice
 *   components/brand-marks.tsx  Google's four colours and LINE's green, now
 *                               shared with LoginScreen, which drew its own
 *                               byte-identical copy
 *   register/styles.ts          the stylesheet
 *
 * WHERE THE COLOURS COME FROM, since this file used to answer that itself.
 *
 * It opened by declaring a palette - "Deep teal, Primary teal, Cyan accent,
 * Action blue" - and not one of those four was a value in
 * `packages/tokens/src/index.ts`, whose own header says never to hard-code a
 * hex that a token already carries. A file that drifts can be pulled back; a
 * file that DOCUMENTS its drift teaches the next person to drift as well, and
 * this is the screen somebody opens to learn what a ChivarGo form looks like.
 *
 * The colours are tokens now, mapped by what each one was doing rather than
 * by which token it sat nearest to: field icons and the submit gradient to
 * `brand`/`brandDeep`, copy to `text` and the neutral ramp, borders to
 * `neutral300`, the error notice to the `coral` family. What stays literal is
 * white, the drop shadow, and the brand marks' own colours.
 *
 * `test/register-screen.test.ts` holds a ceiling on the hex count and on this
 * file's length, both of which may only go down.
 */

import React from 'react';
import {
  Animated,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { CLEAR_BUTTON, ShrinkFace, useShrink } from '../components/motion/ShrinkFace.tsx';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import {
  AlertCircle,
  ArrowRight,
  Check,
  ChevronLeft,
  Compass,
  Lock,
  Mail,
  Smartphone,
  Store,
  UserRound,
} from 'lucide-react-native';

import chivagoColorLogo from '../../assets/chivago-color-logo.webp';
import authTropicalFooter from '../../assets/auth-tropical-footer-v1.webp';
import authIslandHero from '../../assets/auth-island-hero.webp';
import { api, type OperatorBusinessType } from '../api/client.ts';
import { finishLineSignIn, lineSignInAvailable, startLineSignIn } from '../api/line-signin.ts';
import {
  finishGoogleSignIn, googleFailureMessage, googleSignInAvailable, insideAppBrowser,
  startGoogleSignIn,
} from '../api/google-signin.ts';
import { adoptKey } from '../api/account.ts';
import { setLoggedIn } from '../state/auth.ts';
import { CONSENT_VERSION } from '../state/store.tsx';
import { color } from '../theme/index.ts';
import { t } from '../i18n/locale.ts';
import { AccountTypeChooser } from './register/AccountTypeChooser.tsx';
import { GoogleIcon, LineIcon } from '../components/brand-marks.tsx';
import { FormField } from './register/FormField.tsx';
import { guessBusinessType } from './register/business-type.ts';
import { completionOf, firstComplaint } from './register/form.ts';
import type { AccountType, RegisterForm } from './register/form.ts';
import { OAuthNoticeModal, PrivacyModal, TermsModal } from './register/legal-modals.tsx';
import { styles } from './register/styles.ts';

const BUSINESS_TYPES: readonly { value: OperatorBusinessType; label: { en: string; th: string; zh: string } }[] = [
  { value: 'accommodation', label: { en: 'Accommodation / hotel', th: 'ที่พัก / โรงแรม', zh: '住宿 / 酒店' } },
  { value: 'restaurant', label: { en: 'Restaurant / cafe', th: 'ร้านอาหาร / คาเฟ่', zh: '餐厅 / 咖啡馆' } },
  { value: 'tour', label: { en: 'Tour operator', th: 'ทัวร์ / นำเที่ยว', zh: '旅游服务' } },
  { value: 'transport', label: { en: 'Transport / rental', th: 'ขนส่ง / รถเช่า / เรือ', zh: '交通 / 租赁' } },
  { value: 'retail', label: { en: 'Shop / local products', th: 'ร้านค้า / สินค้าท้องถิ่น', zh: '商店 / 本地商品' } },
  { value: 'activity', label: { en: 'Activity / attraction', th: 'กิจกรรม / สถานที่ท่องเที่ยว', zh: '活动 / 景点' } },
  { value: 'other', label: { en: 'Other services', th: 'บริการอื่น ๆ', zh: '其他服务' } },
];

export interface RegisterScreenProps {
  onRegisterSuccess?: (accountType?: AccountType, businessType?: OperatorBusinessType | null, businessName?: string | null) => void;
  onLogin?: (accountType?: AccountType) => void;
  onBack?: () => void;
  initialAccountType?: AccountType;
}

/** The register button's own paint, full width or drawn into a circle. */
function RegisterGradient() {
  return (
    <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
      <Defs>
        <LinearGradient id="btnGrad" x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0%" stopColor={color.brand} />
          <Stop offset="100%" stopColor={color.brandDeep} />
        </LinearGradient>
      </Defs>
      <Path d="M0 0 H1000 V100 H0 Z" fill="url(#btnGrad)" />
    </Svg>
  );
}

export function RegisterScreen({
  onRegisterSuccess,
  onLogin,
  onBack,
  initialAccountType = 'traveller',
}: RegisterScreenProps) {
  const { width, height } = useWindowDimensions();
  const isNarrow = width < 380;
  const isSmallMobile = width < 360;
  const isShort = height < 700;
  const isLandscape = width > height && height < 600;
  const isWide = width >= 768 && !isLandscape;
  const isDesktop = width >= 1024;

  const [accountType, setAccountType] = React.useState<AccountType>(initialAccountType);
  React.useEffect(() => {
    if (initialAccountType) setAccountType(initialAccountType);
  }, [initialAccountType]);

  const [businessName, setBusinessName] = React.useState('');
  const [businessType, setBusinessType] = React.useState<OperatorBusinessType | ''>('');
  const [fullName, setFullName] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [phone, setPhone] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [confirmPassword, setConfirmPassword] = React.useState('');
  const [consentAgreed, setConsentAgreed] = React.useState(false);
  /*
    Set the moment somebody taps a chip themselves. From then on the guesser
    keeps quiet, even if they go back and edit the name: a person who has
    said what their business is has out-ranked anything a keyword list reads
    into their sign.
  */
  const [typeChosenByHand, setTypeChosenByHand] = React.useState(false);

  /* Read the type out of the name until somebody picks one for themselves. */
  React.useEffect(() => {
    if (accountType !== 'operator' || typeChosenByHand) return;
    const guess = guessBusinessType(businessName);
    setBusinessType(guess ?? '');
  }, [accountType, businessName, typeChosenByHand]);

  const typeWasGuessed = Boolean(businessType) && !typeChosenByHand;
  /*
    A name is typed and nothing lit up. Some names genuinely say nothing -
    "Novotel" sells no category - and without a word here that reads as the
    form being broken rather than as a question being asked.
  */
  const typeNotGuessed = Boolean(businessName.trim()) && !businessType && !typeChosenByHand;

  const [loading, setLoading] = React.useState(false);
  const shrink = useShrink(loading);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [focusedField, setFocusedField] = React.useState<string | null>(null);

  const [termsModalOpen, setTermsModalOpen] = React.useState(false);
  const [privacyModalOpen, setPrivacyModalOpen] = React.useState(false);
  const [oauthModalOpen, setOauthModalOpen] = React.useState(false);
  const [oauthProvider, setOauthProvider] = React.useState<'Google' | 'LINE'>('Google');
  const [googleInApp, setGoogleInApp] = React.useState(false);

  /** Everything the rules in `register/form.ts` need, and nothing else. */
  const isOperator = accountType === 'operator';
  /*
    An operator agrees by pressing the button, under a line that says so, so
    there is no box of theirs to read. The consent recorded is the same one.
  */
  const form: RegisterForm = {
    accountType, businessName, businessType, fullName, email, phone, password, confirmPassword,
    consentAgreed: isOperator ? true : consentAgreed,
  };
  const { completed, required, percent } = completionOf(form);

  /** Typing anything clears the complaint it may have caused. */
  const clearError = () => { if (errorMessage) setErrorMessage(null); };
  const edit = (set: (next: string) => void) => (next: string) => { set(next); clearError(); };

  const fieldProps = { isSmallMobile, isWide } as const;
  const focus = (name: string) => ({
    focused: focusedField === name,
    onFocus: () => setFocusedField(name),
    onBlur: () => setFocusedField(null),
  });

  React.useEffect(() => {
    let live = true;
    void finishLineSignIn().then(async (result) => {
      if (!live || result.kind === 'none') return;
      if (result.kind === 'signed-in') {
        await setLoggedIn(true);
        onRegisterSuccess?.('traveller');
        return;
      }
      setErrorMessage(t(result.kind === 'cancelled'
        ? { en: 'LINE registration was cancelled.', th: 'ยกเลิกการสมัครด้วย LINE แล้ว', zh: '已取消使用 LINE 注册。' }
        : { en: 'LINE registration could not be completed.', th: 'สมัครสมาชิกด้วย LINE ไม่สำเร็จ กรุณาลองใหม่', zh: '无法完成 LINE 注册。' }));
    });
    return () => { live = false; };
  }, [onRegisterSuccess]);

  /* Coming back from Google: the same as LINE, its own fragment. */
  React.useEffect(() => {
    let live = true;
    void finishGoogleSignIn().then(async (result) => {
      if (!live || result.kind === 'none') return;
      if (result.kind === 'signed-in') {
        await setLoggedIn(true);
        onRegisterSuccess?.('traveller');
        return;
      }
      setErrorMessage(t(googleFailureMessage(result.kind)));
    });
    return () => { live = false; };
  }, [onRegisterSuccess]);

  const registerLock = React.useRef(false);
  const handleRegister = async () => {
    if (registerLock.current || loading) return;

    const complaint = firstComplaint(form);
    if (complaint) { setErrorMessage(t(complaint)); return; }

    registerLock.current = true;
    setLoading(true);
    setErrorMessage(null);

    try {
      const regRes = await api.registerAccount({
        fullName: fullName.trim(),
        email: email.trim(),
        phone: phone.trim(),
        password,
        accountType,
        businessName: accountType === 'operator' ? businessName.trim() : undefined,
        businessType: accountType === 'operator' ? businessType || undefined : undefined,
      });

      if (!regRes.ok) {
        // The server's own words first, the generic line only as a fallback -
        // the same order LoginScreen uses. "This email is already in use" is
        // the difference between fixing the form and retrying it unchanged.
        setErrorMessage(regRes.error || t({ en: 'Registration failed. Please try again.', th: 'การลงทะเบียนไม่สำเร็จ กรุณาลองใหม่อีกครั้ง', zh: '注册失败。请重试。' }));
        setLoading(false);
        return;
      }

      await adoptKey(regRes.data.deviceKey);

      // Record PDPA consent version
      try {
        await api.saveProfile({ consentVersion: CONSENT_VERSION });
      } catch {
        // Non-fatal if offline/demo
      }

      await setLoggedIn(true);
      setLoading(false);
      onRegisterSuccess?.(regRes.data.accountType, regRes.data.businessType, regRes.data.businessName);
    } catch {
      setErrorMessage(t({ en: 'Registration failed. Check your details and try again.', th: 'การลงทะเบียนไม่สำเร็จ กรุณาตรวจสอบข้อมูลและลองใหม่อีกครั้ง', zh: '注册失败。请检查您的信息后重试。' }));
      setLoading(false);
    } finally { registerLock.current = false; }
  };

  /** Google and LINE create traveller accounts only, and not inside a webview. */
  const startSocial = (provider: 'Google' | 'LINE') => {
    if (accountType === 'traveller') {
      if (provider === 'LINE' && lineSignInAvailable()) { startLineSignIn(); return; }
      if (provider === 'Google' && googleSignInAvailable() && !insideAppBrowser()) {
        startGoogleSignIn();
        return;
      }
    }
    setGoogleInApp(provider === 'Google' && googleSignInAvailable() && insideAppBrowser());
    setOauthProvider(provider);
    setOauthModalOpen(true);
  };

  const signInLabel = accountType === 'operator'
    ? { en: 'Sign in as a business', th: 'เข้าสู่ระบบผู้ประกอบการ', zh: '以商家身份登录' }
    : { en: 'Sign in as a traveller', th: 'เข้าสู่ระบบนักท่องเที่ยว', zh: '以旅行者身份登录' };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.root}
    >
      <ScrollView
        contentContainerStyle={[styles.scrollContent, isDesktop && styles.scrollContentDesktop]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Photo hero shared by authentication screens. */}
        <View style={[styles.topSection, isShort && styles.topSectionShort, isLandscape && styles.topSectionLandscape, isWide && styles.topSectionWide, isDesktop && styles.topSectionDesktop]}>
          <Image source={authIslandHero} resizeMode="cover" style={styles.heroImage} />
          <View style={styles.heroShade} />

          <View style={styles.topBar}>
            {onBack ? (
              <Pressable
                onPress={onBack}
                accessibilityRole="button"
                accessibilityLabel={t({ en: 'Go back', th: 'กลับไปยังหน้าก่อนหน้า', zh: '返回上一页' })}
                style={styles.backButton}
              >
                <ChevronLeft size={22} color="#FFFFFF" strokeWidth={2.5} />
                <Text style={styles.backButtonText}>{t({ en: 'Back', th: 'กลับ', zh: '返回' })}</Text>
              </Pressable>
            ) : (
              <View style={{ width: 60 }} />
            )}
          </View>

          <View style={styles.brandingContainer}>
            <Image
              source={chivagoColorLogo}
              style={[
                styles.logoImage,
                isSmallMobile && styles.logoImageSmall,
                isShort && styles.logoImageShort,
                isWide && styles.logoImageWide,
              ]}
              resizeMode="contain"
              accessibilityLabel="ChivarGo"
            />
            <Text style={styles.taglineText}>{t({ en: 'GO FURTHER TOGETHER', th: 'เดินทางไปด้วยกันให้ไกลกว่าเดิม', zh: '同行致远' })}</Text>
          </View>
        </View>

        <View
          style={[
            styles.cardWrapper,
            isSmallMobile && styles.cardWrapperSmall,
            isLandscape && styles.cardWrapperLandscape,
            isWide && styles.cardWrapperWide,
            isDesktop && styles.cardWrapperDesktop,
          ]}
        >
          <View
            style={[
              styles.card,
              isSmallMobile && styles.cardSmall,
              isShort && styles.cardShort,
              isWide && styles.cardWide,
              isDesktop && styles.cardDesktop,
            ]}
          >
            {!isDesktop ? (
              <Svg style={styles.organicCurve} width="100%" height="64" viewBox="0 0 400 64" preserveAspectRatio="none" pointerEvents="none">
                <Path d="M0 43 C72 67 252 5 400 17 L400 64 L0 64 Z" fill="#FFFFFF" />
              </Svg>
            ) : null}

            <View style={styles.cardHeadingContainer}>
              <Text style={[styles.cardHeadingTitle, isSmallMobile && styles.headingTitleSmall]}>
                {t({ en: 'Create a ChivarGo account', th: 'สร้างบัญชี ChivarGo', zh: '创建 ChivarGo 账户' })}
              </Text>
              <Text style={[styles.cardHeadingSubtitle, isSmallMobile && styles.headingSubtitleSmall]}>
                {t({ en: 'Start collecting experiences across Thailand', th: 'เริ่มสะสมประสบการณ์ทั่วไทย', zh: '开始收集泰国各地的体验' })}
              </Text>
              <View style={styles.travelStamp} pointerEvents="none">
                <Compass size={24} color={color.brandDeep} strokeWidth={1.8} />
                <Text style={styles.travelStampText}>{t({ en: 'THAILAND\nTRAVEL', th: 'เที่ยว\nไทย', zh: '泰国\n旅行' })}</Text>
              </View>
              <View style={styles.coralSpark} pointerEvents="none"><View style={styles.coralRayTall} /><View style={styles.coralRayShort} /><View style={styles.coralDot} /></View>
              <View style={styles.stepPill}><Text style={styles.stepPillText}>{`${completed} / ${required}`}</Text></View>
              <View style={styles.progressTrack}><View style={[styles.progressFill, { width: `${percent}%` }]} /></View>
            </View>

            {errorMessage ? (
              <View style={styles.errorNotice} accessibilityLiveRegion="polite">
                <AlertCircle size={16} color={color.coral} strokeWidth={2.2} />
                <Text style={styles.errorText}>{errorMessage}</Text>
              </View>
            ) : null}

            <AccountTypeChooser
              value={accountType}
              onChange={(next) => { setAccountType(next); clearError(); }}
              isSmallMobile={isSmallMobile}
            />

            {/*
              THE NAME COMES BEFORE THE TYPE, because the name answers the
              type. Ask for the type first and seven chips meet somebody who
              has told us nothing yet; ask for the name first and the right
              chip is usually already lit by the time they look down.
            */}
            {isOperator ? (
              <FormField
                {...fieldProps}
                {...focus('businessName')}
                icon={Store}
                label={{ en: 'Business name', th: 'ชื่อธุรกิจ / สถานประกอบการ', zh: '商家名称' }}
                accessibilityLabel={{ en: 'Business name', th: 'ชื่อธุรกิจหรือสถานประกอบการ', zh: '商家名称' }}
                placeholder={{ en: 'e.g. Baan Suan Sichang, Sichang Speedboat Tours', th: 'เช่น บ้านสวนสีชัง, สีชัง สปีดโบ๊ท ทัวร์', zh: '例如：Baan Suan Sichang、Sichang Speedboat Tours' }}
                value={businessName}
                onChangeText={edit(setBusinessName)}
                autoCapitalize="words"
                marginBottom={12}
              />
            ) : null}

            {isOperator ? (
              <View style={{ marginBottom: 16 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <Text style={styles.roleSectionLabel}>{t({ en: 'Business type', th: 'ประเภทธุรกิจ', zh: '商家类型' })}</Text>
                  {typeWasGuessed ? (
                    <Text style={styles.loginNoticeText}>
                      {t({
                        en: 'picked from the name - tap to change',
                        th: 'เลือกให้จากชื่อธุรกิจ แตะเพื่อเปลี่ยน',
                        zh: '根据名称自动选择 — 点击可更改',
                      })}
                    </Text>
                  ) : typeNotGuessed ? (
                    <Text style={styles.loginNoticeText}>
                      {t({
                        en: 'we could not tell from the name - please pick one',
                        th: 'ดูจากชื่อแล้วไม่แน่ใจ เลือกเองได้เลย',
                        zh: '无法从名称判断 — 请自行选择',
                      })}
                    </Text>
                  ) : null}
                </View>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }} accessibilityRole="radiogroup">
                  {BUSINESS_TYPES.map((item) => {
                    const active = businessType === item.value;
                    return (
                      <Pressable
                        key={item.value}
                        onPress={() => { setBusinessType(item.value); setTypeChosenByHand(true); clearError(); }}
                        accessibilityRole="radio"
                        accessibilityLabel={t(item.label)}
                        accessibilityState={{ selected: active }}
                        style={[styles.roleTab, { minWidth: 150, flexGrow: 1 }, active && styles.roleTabActive]}
                      >
                        <Text style={active ? styles.loginLinkText : styles.loginNoticeText}>{t(item.label)}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ) : null}

            <FormField
              {...fieldProps}
              {...focus('fullName')}
              icon={UserRound}
              label={isOperator
                ? { en: 'Contact name', th: 'ชื่อสำหรับติดต่อ', zh: '联系人姓名' }
                : { en: 'Full name', th: 'ชื่อ-นามสกุล', zh: '姓名' }}
              accessibilityLabel={isOperator
                ? { en: 'Contact name', th: 'ชื่อสำหรับติดต่อ', zh: '联系人姓名' }
                : { en: 'Full name', th: 'ชื่อ-นามสกุล', zh: '姓名' }}
              placeholder={isOperator
                ? { en: 'Who should we ask for?', th: 'ให้เราติดต่อใคร', zh: '我们该找谁' }
                : { en: 'Enter your full name', th: 'กรอกชื่อ-นามสกุลของคุณ', zh: '输入您的姓名' }}
              value={fullName}
              onChangeText={edit(setFullName)}
              autoCapitalize="words"
            />

            {/* An operator signs in with the phone number instead. */}
            {isOperator ? null : (
              <FormField
                {...fieldProps}
                {...focus('email')}
                icon={Mail}
                label={{ en: 'Email', th: 'อีเมล', zh: '邮箱' }}
                placeholder={{ en: 'Enter your email address', th: 'กรอกอีเมลของคุณ', zh: '输入您的邮箱地址' }}
                value={email}
                onChangeText={edit(setEmail)}
                keyboardType="email-address"
                marginTop={12}
              />
            )}

            <FormField
              {...fieldProps}
              {...focus('phone')}
              icon={Smartphone}
              label={{ en: 'Phone number', th: 'เบอร์โทรศัพท์', zh: '手机号' }}
              placeholder={{ en: 'Enter your phone number', th: 'กรอกเบอร์โทรศัพท์ของคุณ', zh: '输入您的手机号' }}
              value={phone}
              onChangeText={edit(setPhone)}
              keyboardType="phone-pad"
              marginTop={12}
            />

            <FormField
              {...fieldProps}
              {...focus('password')}
              icon={Lock}
              label={{ en: 'Password', th: 'รหัสผ่าน', zh: '密码' }}
              placeholder={{ en: 'At least 8 characters', th: 'อย่างน้อย 8 ตัวอักษร', zh: '至少 8 个字符' }}
              value={password}
              onChangeText={edit(setPassword)}
              secure
              marginTop={12}
            />

            {/* The eye on the field above already shows what was typed. */}
            {isOperator ? null : (
              <FormField
                {...fieldProps}
                {...focus('confirmPassword')}
                icon={Lock}
                label={{ en: 'Confirm password', th: 'ยืนยันรหัสผ่าน', zh: '确认密码' }}
                placeholder={{ en: 'Enter your password again', th: 'กรอกยืนยันรหัสผ่านอีกครั้ง', zh: '再次输入您的密码' }}
                value={confirmPassword}
                onChangeText={edit(setConfirmPassword)}
                secure
                marginTop={12}
              />
            )}

            {isOperator ? (
              /*
                The same two documents, the same two links, agreed by the
                press below rather than by a box above it. Nothing is hidden
                - it is said right where the decision is made.
              */
              <Text style={[styles.consentText, { marginTop: 16 }]}>
                {t({ en: 'By creating an account you accept the ', th: 'การสมัครสมาชิกถือว่าคุณยอมรับ ', zh: '创建账户即表示您接受' })}
                <Text style={styles.consentLink} onPress={() => setTermsModalOpen(true)} accessibilityRole="link">
                  {t({ en: 'Terms of Service', th: 'ข้อตกลงการให้บริการ', zh: '服务条款' })}
                </Text>
                {t({ en: ' and ', th: ' และ ', zh: '和' })}
                <Text style={styles.consentLink} onPress={() => setPrivacyModalOpen(true)} accessibilityRole="link">
                  {t({ en: 'Privacy Policy', th: 'นโยบายความเป็นส่วนตัว', zh: '隐私政策' })}
                </Text>
              </Text>
            ) : (
            <View style={styles.consentRow}>
              <Pressable
                onPress={() => { setConsentAgreed((prev) => !prev); clearError(); }}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: consentAgreed }}
                accessibilityLabel={t({ en: 'I accept the Terms of Service and Privacy Policy', th: 'ฉันยอมรับ ข้อตกลงการให้บริการ และ นโยบายความเป็นส่วนตัว', zh: '我接受服务条款和隐私政策' })}
                style={styles.checkboxTouch}
              >
                <View style={[styles.checkboxCircle, consentAgreed && styles.checkboxCircleChecked]}>
                  {consentAgreed ? <Check size={11} color="#FFFFFF" strokeWidth={3} /> : null}
                </View>
              </Pressable>
              <Text style={styles.consentText}>
                {t({ en: 'I accept the ', th: 'ฉันยอมรับ ', zh: '我接受' })}
                <Text
                  style={styles.consentLink}
                  onPress={() => setTermsModalOpen(true)}
                  accessibilityRole="link"
                >
                  {t({ en: 'Terms of Service', th: 'ข้อตกลงการให้บริการ', zh: '服务条款' })}
                </Text>
                {t({ en: ' and ', th: ' และ ', zh: '和' })}
                <Text
                  style={styles.consentLink}
                  onPress={() => setPrivacyModalOpen(true)}
                  accessibilityRole="link"
                >
                  {t({ en: 'Privacy Policy', th: 'นโยบายความเป็นส่วนตัว', zh: '隐私政策' })}
                </Text>
              </Text>
            </View>
            )}

            <Pressable
              onPress={handleRegister}
              disabled={loading}
              accessibilityRole="button"
              accessibilityLabel={t({ en: 'Create account', th: 'สมัครสมาชิก', zh: '创建账户' })}
              style={({ pressed }) => [
                styles.registerButton,
                pressed && { opacity: 0.9, transform: [{ scale: 0.99 }] },
                shrink.drawn && CLEAR_BUTTON,
              ]}
              onLayout={shrink.onLayout}
            >
              {shrink.drawn ? null : <RegisterGradient />}
              <ShrinkFace shrink={shrink} face={{ backgroundColor: color.brand }} wheel="#FFFFFF" backdrop={<RegisterGradient />} />

              <Animated.View style={[styles.registerButtonContent, { opacity: shrink.wordsOpacity }]}>
                    <Text style={styles.registerButtonText}>
                      {accountType === 'operator'
                        ? t({ en: 'Register as a business', th: 'สมัครสมาชิกผู้ประกอบการ', zh: '注册为商家' })
                        : t({ en: 'Register as a traveller', th: 'สมัครสมาชิกนักท่องเที่ยว', zh: '注册为旅行者' })}
                    </Text>
                    <ArrowRight size={19} color="#FFFFFF" strokeWidth={2.4} />
              </Animated.View>
            </Pressable>

            <View style={styles.dividerRow}>
              <View style={styles.dividerLine} />
              <Text style={styles.dividerText}>{t({ en: 'or sign up with', th: 'หรือสมัครด้วย', zh: '或使用以下方式注册' })}</Text>
              <View style={styles.dividerLine} />
            </View>

            <View style={[styles.socialButtonsContainer, isNarrow && { flexDirection: 'column' }]}>
              {([
                { provider: 'Google' as const, mark: <GoogleIcon size={19} />, label: { en: 'Sign up with Google', th: 'สมัครด้วย Google', zh: '使用 Google 注册' } },
                { provider: 'LINE' as const, mark: <LineIcon size={20} />, label: { en: 'Sign up with LINE', th: 'สมัครด้วย LINE', zh: '使用 LINE 注册' } },
              ]).map(({ provider, mark, label }) => (
                <Pressable
                  key={provider}
                  onPress={() => startSocial(provider)}
                  accessibilityRole="button"
                  accessibilityLabel={t(label)}
                  style={({ pressed }) => [
                    styles.socialButton,
                    isNarrow && { minWidth: '100%' },
                    isSmallMobile && styles.socialButtonSmall,
                    pressed && styles.socialButtonPressed,
                  ]}
                >
                  {mark}
                  <Text style={[styles.socialButtonText, isSmallMobile && { fontSize: 12 }]}>
                    {t(label)}
                  </Text>
                </Pressable>
              ))}
            </View>

            <View style={styles.loginRow}>
              <Text style={styles.loginNoticeText}>{t({ en: 'Already have an account? ', th: 'มีบัญชีอยู่แล้ว? ', zh: '已有账户？' })}</Text>
              <Pressable
                onPress={() => onLogin?.(accountType)}
                accessibilityRole="link"
                accessibilityLabel={t(signInLabel)}
                hitSlop={10}
              >
                <Text style={styles.loginLinkText}>{t(signInLabel)}</Text>
              </Pressable>
            </View>
          </View>
        </View>

        <View
          style={[
            styles.footerSection,
            isSmallMobile && styles.footerSectionSmall,
            isWide && styles.footerSectionWide,
            isDesktop && styles.desktopDecorationHidden,
          ]}
          pointerEvents="none"
          aria-hidden={true}
        >
          <Image
            source={authTropicalFooter}
            style={[
              styles.footerWaveImage,
              isSmallMobile && styles.footerWaveImageSmall,
              isWide && styles.footerWaveImageWide,
            ]}
            resizeMode="contain"
          />
        </View>
      </ScrollView>

      <TermsModal visible={termsModalOpen} onClose={() => setTermsModalOpen(false)} />
      <PrivacyModal visible={privacyModalOpen} onClose={() => setPrivacyModalOpen(false)} />
      <OAuthNoticeModal
        visible={oauthModalOpen}
        onClose={() => setOauthModalOpen(false)}
        provider={oauthProvider}
        accountType={accountType}
        googleInApp={googleInApp}
      />
    </KeyboardAvoidingView>
  );
}
