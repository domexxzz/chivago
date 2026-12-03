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
  ActivityIndicator,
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
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import {
  AlertCircle,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronLeft,
  Compass,
  Lock,
  Mail,
  Smartphone,
  Store,
  UserRound,
} from 'lucide-react-native';

import chivagoColorLogo from '../../assets/chivago-color-logo.png';
import authTropicalFooter from '../../assets/auth-tropical-footer-v1.png';
import authIslandHero from '../../assets/auth-island-hero.png';
import { api } from '../api/client.ts';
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

type BusinessType = 'accommodation' | 'restaurant' | 'tour' | 'transport' | 'retail' | 'activity' | 'other';

const BUSINESS_TYPE_OPTIONS: { value: BusinessType; label: { en: string; th: string; zh: string } }[] = [
  { value: 'accommodation', label: { en: 'Accommodation / hotel', th: 'ที่พัก / โรงแรม', zh: '住宿 / 酒店' } },
  { value: 'restaurant', label: { en: 'Restaurant / cafe', th: 'ร้านอาหาร / คาเฟ่', zh: '餐厅 / 咖啡馆' } },
  { value: 'tour', label: { en: 'Tour operator', th: 'ทัวร์ / นำเที่ยว', zh: '旅游服务' } },
  { value: 'transport', label: { en: 'Transport / vehicle rental', th: 'ขนส่ง / รถเช่า / เรือ', zh: '交通 / 租车 / 船运' } },
  { value: 'retail', label: { en: 'Shop / local products', th: 'ร้านค้า / สินค้าท้องถิ่น', zh: '商店 / 本地商品' } },
  { value: 'activity', label: { en: 'Activity / attraction', th: 'กิจกรรม / สถานที่ท่องเที่ยว', zh: '活动 / 景点' } },
  { value: 'other', label: { en: 'Other services', th: 'บริการอื่น ๆ', zh: '其他服务' } },
];

// Official 4-color Google G mark
function GoogleIcon({ size = 20 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
      />
      <Path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.33 24 12 24z"
      />
      <Path
        fill="#FBBC05"
        d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.14-1.55.38-2.27V6.58H1.25C.45 8.18 0 10.03 0 12s.45 3.82 1.25 5.42l4.03-3.15z"
      />
      <Path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.33 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98z"
      />
    </Svg>
  );
}

// Official green LINE speech bubble mark
function LineIcon({ size = 22 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        fill="#06C755"
        d="M24 10.3c0-4.86-4.98-8.8-11.1-8.8S1.8 5.44 1.8 10.3c0 4.36 3.88 8 9.12 8.66.36.08.84.24.96.54.11.28.07.7-.04 1.1-.15.65-.65 2.53-.74 2.89-.12.48-.06.77.22.86.28.09.6-.04.99-.34.42-.32 4.67-3.17 6.46-5.46 3.42-1.9 5.23-4.57 5.23-7.25z"
      />
      <Path
        fill="#FFFFFF"
        d="M7.74 8.78h-.94c-.23 0-.42.19-.42.42v3.7c0 .23.19.42.42.42h.94c.23 0 .42-.19.42-.42V9.2c0-.23-.19-.42-.42-.42zm2.84 0h-.94c-.23 0-.42.19-.42.42v3.7c0 .23.19.42.42.42h.94c.23 0 .42-.19.42-.42V9.2c0-.23-.19-.42-.42-.42zm6.2 3.26h-1.88V9.2c0-.23-.19-.42-.42-.42h-.94c-.23 0-.42.19-.42.42v3.7c0 .23.19.42.42.42h3.24c.23 0 .42-.19.42-.42v-.44c0-.23-.19-.42-.42-.42zm-3.66-3.26h-.94c-.23 0-.42.19-.42.42v2.22l-1.94-2.48c-.08-.1-.2-.16-.33-.16h-.14c-.23 0-.42.19-.42.42v3.7c0 .23.19.42.42.42h.94c.23 0 .42-.19.42-.42v-2.22l1.94 2.48c.08.1.2.16.33.16h.14c.23 0 .42-.19.42-.42V9.2c0-.23-.19-.42-.42-.42z"
      />
    </Svg>
  );
}

export interface RegisterScreenProps {
  onRegisterSuccess?: (accountType?: AccountType) => void;
  onLogin?: (accountType?: AccountType) => void;
  onBack?: () => void;
  initialAccountType?: AccountType;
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
  const [businessType, setBusinessType] = React.useState<BusinessType | ''>('');
  const [businessTypePickerOpen, setBusinessTypePickerOpen] = React.useState(false);

  // Form fields
  const [fullName, setFullName] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [phone, setPhone] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [confirmPassword, setConfirmPassword] = React.useState('');
  const [consentAgreed, setConsentAgreed] = React.useState(false);

  const [loading, setLoading] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [focusedField, setFocusedField] = React.useState<string | null>(null);

  const [termsModalOpen, setTermsModalOpen] = React.useState(false);
  const [privacyModalOpen, setPrivacyModalOpen] = React.useState(false);
  const [oauthModalOpen, setOauthModalOpen] = React.useState(false);
  const [oauthProvider, setOauthProvider] = React.useState<'Google' | 'LINE'>('Google');
  const [googleInApp, setGoogleInApp] = React.useState(false);

  const completionValues = accountType === 'operator'
    ? [businessName.trim(), businessType, email.trim(), phone.trim(), password]
    : [fullName.trim(), email.trim(), phone.trim(), password, confirmPassword, consentAgreed ? 'accepted' : ''];
  const completedFields = completionValues.filter(Boolean).length;
  const requiredFields = completionValues.length;
  const completionPercent = Math.round((completedFields / requiredFields) * 100);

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

  const validate = (): boolean => {
    if (accountType === 'operator') {
      const trimmedBusiness = businessName.trim();
      if (!trimmedBusiness) {
        setErrorMessage(t({ en: 'Enter your business name.', th: 'กรุณากรอกชื่อธุรกิจหรือสถานประกอบการ', zh: '请输入您的商家名称。' }));
        return false;
      }
      if (trimmedBusiness.length < 2) {
        setErrorMessage(t({ en: 'Business name must be at least 2 characters.', th: 'ชื่อธุรกิจหรือสถานประกอบการต้องมีความยาวอย่างน้อย 2 ตัวอักษร', zh: '商家名称至少需要 2 个字符。' }));
        return false;
      }
      if (!businessType) {
        setErrorMessage(t({ en: 'Choose your business type.', th: 'กรุณาเลือกประเภทสถานประกอบการ', zh: '请选择商家类型。' }));
        return false;
      }
    }

    if (accountType === 'traveller') {
      const trimmedName = fullName.trim();
      if (!trimmedName) {
        setErrorMessage(t({ en: 'Enter your full name.', th: 'กรุณากรอกชื่อ-นามสกุล', zh: '请输入您的姓名。' }));
        return false;
      }
      if (trimmedName.length < 2) {
        setErrorMessage(t({ en: 'Name must be at least 2 characters.', th: 'ชื่อ-นามสกุลต้องมีความยาวอย่างน้อย 2 ตัวอักษร', zh: '姓名至少需要 2 个字符。' }));
        return false;
      }
    }

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setErrorMessage(t({ en: 'Enter your email address.', th: 'กรุณากรอกอีเมล', zh: '请输入您的邮箱地址。' }));
      return false;
    }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(trimmedEmail)) {
      setErrorMessage(t({ en: 'Enter a valid email address.', th: 'รูปแบบอีเมลไม่ถูกต้อง', zh: '邮箱地址格式不正确。' }));
      return false;
    }

    const trimmedPhone = phone.trim().replace(/[-\s]/g, '');
    if (!trimmedPhone) {
      setErrorMessage(t({ en: 'Enter your phone number.', th: 'กรุณากรอกเบอร์โทรศัพท์', zh: '请输入您的手机号。' }));
      return false;
    }
    const phoneRegex = /^(\+?[0-9]{8,15})$/;
    if (!phoneRegex.test(trimmedPhone)) {
      setErrorMessage(t({ en: 'Enter a valid phone number.', th: 'รูปแบบเบอร์โทรศัพท์ไม่ถูกต้อง', zh: '手机号格式不正确。' }));
      return false;
    }

    if (!password) {
      setErrorMessage(t({ en: 'Enter a password.', th: 'กรุณากรอกรหัสผ่าน', zh: '请输入密码。' }));
      return false;
    }
    if (password.length < 8) {
      setErrorMessage(t({ en: 'Password must be at least 8 characters.', th: 'รหัสผ่านต้องมีความยาวอย่างน้อย 8 ตัวอักษร', zh: '密码至少需要 8 个字符。' }));
      return false;
    }

    if (accountType === 'traveller') {
      if (!confirmPassword) {
        setErrorMessage(t({ en: 'Confirm your password.', th: 'กรุณากรอกยืนยันรหัสผ่าน', zh: '请确认您的密码。' }));
        return false;
      }
      if (password !== confirmPassword) {
        setErrorMessage(t({ en: 'Passwords do not match.', th: 'รหัสผ่านและการยืนยันรหัสผ่านไม่ตรงกัน', zh: '两次输入的密码不一致。' }));
        return false;
      }

      if (!consentAgreed) {
        setErrorMessage(t({ en: 'Accept the Terms of Service and Privacy Policy to continue.', th: 'กรุณายอมรับข้อตกลงการให้บริการและนโยบายความเป็นส่วนตัว', zh: '请接受服务条款和隐私政策后继续。' }));
        return false;
      }
    }

    setErrorMessage(null);
    return true;
  };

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
        fullName: accountType === 'operator' ? businessName.trim() : fullName.trim(),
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
      if (accountType === 'traveller') {
        try {
          await api.saveProfile({ consentVersion: CONSENT_VERSION });
        } catch {
          // Non-fatal if offline/demo
        }
      }

      await setLoggedIn(true);
      setLoading(false);
      onRegisterSuccess?.(regRes.data.accountType);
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

            {accountType === 'operator' ? (
              <View style={styles.businessFieldsGroup}>
                <View
                  style={[
                    styles.fieldContainer,
                    isSmallMobile && styles.fieldContainerSmall,
                    isWide && styles.fieldContainerWide,
                    focusedField === 'businessName' && styles.fieldContainerFocused,
                  ]}
                >
                <View style={styles.leadingIconSlot}>
                  <Store size={20} color="#009DB7" strokeWidth={2} />
                </View>
                <View style={styles.inputStack}>
                  <Text style={[styles.fieldLabel, isSmallMobile && styles.fieldLabelSmall]}>
                    {t({ en: 'Business name', th: 'ชื่อธุรกิจ / สถานประกอบการ', zh: '商家名称' })}
                  </Text>
                  <TextInput
                    style={[styles.textInput, isSmallMobile && styles.textInputSmall]}
                    placeholder={t({ en: 'e.g. Baan Suan Sichang, Sichang Speedboat Tours', th: 'เช่น บ้านสวนสีชัง, สีชัง สปีดโบ๊ท ทัวร์', zh: '例如：Baan Suan Sichang、Sichang Speedboat Tours' })}
                    placeholderTextColor="#8AA3B5"
                    autoCapitalize="words"
                    autoCorrect={false}
                    value={businessName}
                    onChangeText={(text) => {
                      setBusinessName(text);
                      if (errorMessage) setErrorMessage(null);
                    }}
                    onFocus={() => setFocusedField('businessName')}
                    onBlur={() => setFocusedField(null)}
                    accessibilityLabel={t({ en: 'Business name', th: 'ชื่อธุรกิจหรือสถานประกอบการ', zh: '商家名称' })}
                  />
                </View>
                </View>

                <Pressable
                  onPress={() => setBusinessTypePickerOpen(true)}
                  accessibilityRole="button"
                  accessibilityLabel={t({ en: 'Business type', th: 'ประเภทสถานประกอบการ', zh: '商家类型' })}
                  accessibilityValue={{ text: businessType ? t(BUSINESS_TYPE_OPTIONS.find((item) => item.value === businessType)!.label) : t({ en: 'Not selected', th: 'ยังไม่ได้เลือก', zh: '尚未选择' }) }}
                  style={[
                    styles.fieldContainer,
                    styles.businessTypeField,
                    isSmallMobile && styles.fieldContainerSmall,
                    isWide && styles.fieldContainerWide,
                  ]}
                >
                  <View style={styles.leadingIconSlot}>
                    <Store size={20} color="#009DB7" strokeWidth={2} />
                  </View>
                  <View style={styles.inputStack}>
                    <Text style={[styles.fieldLabel, isSmallMobile && styles.fieldLabelSmall]}>
                      {t({ en: 'Business type', th: 'ประเภทสถานประกอบการ', zh: '商家类型' })}
                    </Text>
                    <Text style={[styles.businessTypeValue, !businessType && styles.businessTypePlaceholder]}>
                      {businessType
                        ? t(BUSINESS_TYPE_OPTIONS.find((item) => item.value === businessType)!.label)
                        : t({ en: 'Choose a business type', th: 'เลือกประเภทสถานประกอบการ', zh: '选择商家类型' })}
                    </Text>
                  </View>
                  <ChevronDown size={20} color="#66869D" strokeWidth={2} />
                </Pressable>

                <Modal visible={businessTypePickerOpen} transparent animationType="fade" onRequestClose={() => setBusinessTypePickerOpen(false)}>
                  <Pressable style={styles.modalBackdrop} onPress={() => setBusinessTypePickerOpen(false)}>
                    <Pressable style={styles.businessTypeModalCard} onPress={(event) => event.stopPropagation()}>
                      <View style={styles.modalHeader}>
                        <Text style={styles.modalTitle}>{t({ en: 'Choose a business type', th: 'เลือกประเภทสถานประกอบการ', zh: '选择商家类型' })}</Text>
                        <Pressable onPress={() => setBusinessTypePickerOpen(false)} accessibilityRole="button" accessibilityLabel={t({ en: 'Close', th: 'ปิด', zh: '关闭' })} style={styles.closeModalButton}>
                          <X size={19} color="#31536A" />
                        </Pressable>
                      </View>
                      {BUSINESS_TYPE_OPTIONS.map((item) => (
                        <Pressable
                          key={item.value}
                          onPress={() => {
                            setBusinessType(item.value);
                            setBusinessTypePickerOpen(false);
                            if (errorMessage) setErrorMessage(null);
                          }}
                          accessibilityRole="radio"
                          accessibilityLabel={t(item.label)}
                          accessibilityState={{ selected: businessType === item.value }}
                          style={[styles.businessTypeOption, businessType === item.value && styles.businessTypeOptionSelected]}
                        >
                          <Text style={[styles.businessTypeOptionText, businessType === item.value && styles.businessTypeOptionTextSelected]}>{t(item.label)}</Text>
                          {businessType === item.value ? <Check size={18} color="#087F7C" strokeWidth={2.6} /> : null}
                        </Pressable>
                      ))}
                    </Pressable>
                  </Pressable>
                </Modal>
              </View>
            ) : null}

            {/* Field 1: ชื่อ-นามสกุล */}
            {accountType === 'traveller' ? <View
              style={[
                styles.fieldContainer,
                isSmallMobile && styles.fieldContainerSmall,
                isWide && styles.fieldContainerWide,
                focusedField === 'fullName' && styles.fieldContainerFocused,
              ]}
            >
              <View style={styles.leadingIconSlot}>
                <UserRound size={20} color="#009DB7" strokeWidth={2} />
              </View>
              <View style={styles.inputStack}>
                <Text style={[styles.fieldLabel, isSmallMobile && styles.fieldLabelSmall]}>
                  {t({ en: 'Full name', th: 'ชื่อ-นามสกุล', zh: '姓名' })}
                </Text>
                <TextInput
                  style={[styles.textInput, isSmallMobile && styles.textInputSmall]}
                  placeholder={t({ en: 'Enter your full name', th: 'กรอกชื่อ-นามสกุลของคุณ', zh: '输入您的姓名' })}
                  placeholderTextColor="#8AA3B5"
                  autoCapitalize="words"
                  autoCorrect={false}
                  value={fullName}
                  onChangeText={(text) => {
                    setFullName(text);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  onFocus={() => setFocusedField('fullName')}
                  onBlur={() => setFocusedField(null)}
                  accessibilityLabel={t({ en: 'Full name', th: 'ชื่อ-นามสกุล', zh: '姓名' })}
                />
              </View>
            </View> : null}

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

            {/* Field 5: ยืนยันรหัสผ่าน */}
            {accountType === 'traveller' ? <View
              style={[
                styles.fieldContainer,
                isSmallMobile && styles.fieldContainerSmall,
                isWide && styles.fieldContainerWide,
                { marginTop: 12 },
                focusedField === 'confirmPassword' && styles.fieldContainerFocused,
              ]}
            >
              <View style={styles.leadingIconSlot}>
                <Lock size={20} color="#009DB7" strokeWidth={2} />
              </View>
              <View style={styles.inputStack}>
                <Text style={[styles.fieldLabel, isSmallMobile && styles.fieldLabelSmall]}>
                  {t({ en: 'Confirm password', th: 'ยืนยันรหัสผ่าน', zh: '确认密码' })}
                </Text>
                <TextInput
                  style={[styles.textInput, isSmallMobile && styles.textInputSmall]}
                  placeholder={t({ en: 'Enter your password again', th: 'กรอกยืนยันรหัสผ่านอีกครั้ง', zh: '再次输入您的密码' })}
                  placeholderTextColor="#8AA3B5"
                  secureTextEntry={!showConfirmPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                  value={confirmPassword}
                  onChangeText={(text) => {
                    setConfirmPassword(text);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  onFocus={() => setFocusedField('confirmPassword')}
                  onBlur={() => setFocusedField(null)}
                  accessibilityLabel={t({ en: 'Confirm password', th: 'ยืนยันรหัสผ่าน', zh: '确认密码' })}
                />
              </View>
              <Pressable
                onPress={() => setShowConfirmPassword((prev) => !prev)}
                accessibilityRole="button"
                accessibilityLabel={showConfirmPassword ? t({ en: 'Hide confirm password', th: 'ซ่อนยืนยันรหัสผ่าน', zh: '隐藏确认密码' }) : t({ en: 'Show confirm password', th: 'แสดงยืนยันรหัสผ่าน', zh: '显示确认密码' })}
                style={styles.eyeButton}
              >
                {showConfirmPassword ? (
                  <EyeOff size={19} color="#66869D" strokeWidth={2} />
                ) : (
                  <Eye size={19} color="#66869D" strokeWidth={2} />
                )}
              </Pressable>
            </View> : null}

            {/* Terms and Privacy Consent */}
            {accountType === 'traveller' ? <View style={styles.consentRow}>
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
            </View> : (
              <Text style={styles.operatorTermsNotice}>
                {t({
                  en: 'By registering, you agree to the Terms of Service and Privacy Policy.',
                  th: 'เมื่อสมัครสมาชิก ถือว่าคุณยอมรับข้อตกลงการให้บริการและนโยบายความเป็นส่วนตัว',
                  zh: '注册即表示您同意服务条款和隐私政策。',
                })}
              </Text>
            )}

            <Pressable
              onPress={handleRegister}
              disabled={loading}
              accessibilityRole="button"
              accessibilityLabel={t({ en: 'Create account', th: 'สมัครสมาชิก', zh: '创建账户' })}
              style={({ pressed }) => [
                styles.registerButton,
                pressed && { opacity: 0.9, transform: [{ scale: 0.99 }] },
                loading && { opacity: 0.75 },
              ]}
            >
              <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
                <Defs>
                  <LinearGradient id="btnGrad" x1="0" y1="0" x2="1" y2="0">
                    <Stop offset="0%" stopColor={color.brand} />
                    <Stop offset="100%" stopColor={color.brandDeep} />
                  </LinearGradient>
                </Defs>
                <Path d="M0 0 H1000 V100 H0 Z" fill="url(#btnGrad)" />
              </Svg>

              <View style={styles.registerButtonContent}>
                {loading ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <Text style={styles.registerButtonText}>
                      {accountType === 'operator'
                        ? t({ en: 'Register as a business', th: 'สมัครสมาชิกผู้ประกอบการ', zh: '注册为商家' })
                        : t({ en: 'Register as a traveller', th: 'สมัครสมาชิกนักท่องเที่ยว', zh: '注册为旅行者' })}
                    </Text>
                    <ArrowRight size={19} color="#FFFFFF" strokeWidth={2.4} />
                  </>
                )}
              </View>
            </Pressable>

            {/* Divider */}
            {accountType === 'traveller' ? <><View style={styles.dividerRow}>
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
            </> : null}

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

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#E6F4FA',
  },
  scrollContent: {
    flexGrow: 1,
    paddingBottom: 24,
  },
  scrollContentDesktop: {
    flexDirection: 'row',
    alignItems: 'stretch',
    minHeight: '100%',
    backgroundColor: '#F3F9FC',
  },
  topSection: {
    position: 'relative',
    paddingTop: Platform.OS === 'ios' ? 34 : 22,
    paddingBottom: 28,
    minHeight: 242,
    alignItems: 'center',
    overflow: 'hidden',
  },
  heroShade: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(1, 49, 72, 0.42)',
  },
  heroImage: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
  },
  topBar: {
    width: '100%',
    paddingHorizontal: 20,
    marginBottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
  },
  backButtonText: {
    fontFamily: font.thaiSemi,
    fontSize: 14,
    color: '#FFFFFF',
    marginLeft: 2,
  },
  brandingContainer: {
    alignItems: 'center',
    marginTop: 10,
  },
  logoImage: {
    width: 122,
    height: 64,
  },
  taglineText: {
    fontFamily: font.mono,
    fontSize: 10,
    letterSpacing: 2,
    color: 'rgba(255, 255, 255, 0.92)',
    marginTop: 4,
    fontWeight: '600',
  },
  headingContainer: {
    alignItems: 'center',
    marginTop: 8,
    paddingHorizontal: 24,
  },
  headingTitle: {
    fontFamily: font.heading,
    fontSize: 27,
    color: '#FFFFFF',
    textAlign: 'center',
    letterSpacing: -0.3,
  },
  headingSubtitle: {
    fontFamily: font.thai,
    fontSize: 13.5,
    color: '#C7EEF9',
    textAlign: 'center',
    marginTop: 4,
  },
  cardWrapper: {
    paddingHorizontal: 0,
    marginTop: 0,
    alignItems: 'center',
    zIndex: 10,
  },
  card: {
    width: '100%',
    maxWidth: 480,
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 0,
    borderTopRightRadius: 0,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
    paddingHorizontal: 30,
    paddingTop: 28,
    paddingBottom: 24,
    ...shadow.card,
  },
  organicCurve: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: -62,
  },
  cardHeadingContainer: {
    marginBottom: 18,
    alignItems: 'flex-start',
    position: 'relative',
    paddingRight: 90,
  },
  cardHeadingTitle: {
    fontFamily: font.heading,
    fontSize: 28,
    lineHeight: 36,
    color: '#123B64',
    letterSpacing: -0.45,
  },
  cardHeadingSubtitle: {
    fontFamily: font.thai,
    fontSize: 14.5,
    color: '#446476',
    marginTop: 2,
  },
  travelStamp: {
    position: 'absolute',
    right: -4,
    top: -16,
    width: 76,
    height: 76,
    borderWidth: 2,
    borderColor: '#70AEBB',
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: '8deg' }],
    backgroundColor: '#F8FFFF',
  },
  travelStampText: {
    fontFamily: font.mono,
    color: '#397A8D',
    fontSize: 8,
    lineHeight: 9,
    fontWeight: '800',
    textAlign: 'center',
    marginTop: 2,
  },
  coralSpark: {
    position: 'absolute',
    right: 72,
    top: -2,
    width: 30,
    height: 30,
  },
  coralRayTall: {
    position: 'absolute', width: 4, height: 14, borderRadius: 2,
    backgroundColor: '#FF7866', transform: [{ rotate: '-24deg' }], left: 12, top: 0,
  },
  coralRayShort: {
    position: 'absolute', width: 4, height: 10, borderRadius: 2,
    backgroundColor: '#FF7866', transform: [{ rotate: '44deg' }], left: 23, top: 8,
  },
  coralDot: {
    position: 'absolute', width: 5, height: 5, borderRadius: 3,
    backgroundColor: '#FF9A78', left: 3, top: 14,
  },
  stepPill: {
    alignSelf: 'center',
    marginTop: 14,
    paddingHorizontal: 18,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: '#E4F6F5',
  },
  stepPillText: {
    fontFamily: font.heading,
    color: '#123B64',
    fontSize: 13,
  },
  progressTrack: {
    width: '100%',
    height: 8,
    borderRadius: 4,
    backgroundColor: '#D8EEEF',
    marginTop: 12,
    overflow: 'hidden',
  },
  progressFill: {
    width: '50%',
    height: '100%',
    borderRadius: 4,
    backgroundColor: '#21ADA7',
  },
  errorNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 16,
    gap: 8,
  },
  errorText: {
    fontFamily: font.thai,
    fontSize: 12.5,
    color: '#B91C1C',
    flex: 1,
  },
  roleSelectorContainer: {
    marginBottom: 16,
  },
  roleSectionLabel: {
    fontFamily: font.thai,
    fontSize: 13,
    fontWeight: '700',
    color: '#183B56',
    marginBottom: 8,
    letterSpacing: 0.2,
  },
  roleTabs: {
    flexDirection: 'row',
    gap: 10,
  },
  roleTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 16,
    paddingHorizontal: 10,
    borderRadius: 20,
    backgroundColor: '#F5FBFC',
    borderWidth: 1.5,
    borderColor: '#D8EDF7',
  },
  roleTabActive: {
    backgroundColor: '#E5F8F6',
    borderColor: '#079B98',
    shadowColor: '#079B98',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 4,
    elevation: 2,
  },
  roleTabText: {
    fontFamily: font.thai,
    fontSize: 13.5,
    fontWeight: '600',
    color: '#66869D',
  },
  roleTabTextActive: {
    color: '#006A83',
    fontWeight: '700',
  },
  roleHintText: {
    fontFamily: font.thai,
    fontSize: 11.5,
    color: '#66869D',
    marginTop: 6,
    lineHeight: 16,
    paddingHorizontal: 2,
  },
  businessFieldsGroup: {
    gap: 12,
    marginBottom: 0,
  },
  fieldContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 68,
    backgroundColor: '#F5FBFC',
    borderWidth: 1,
    borderColor: '#D8EDF7',
    borderRadius: 22,
    paddingHorizontal: 15,
  },
  businessTypeField: {
    width: '100%',
  },
  businessTypeValue: {
    fontFamily: font.thai,
    fontSize: 14.5,
    color: '#183B56',
  },
  businessTypePlaceholder: {
    color: '#8AA3B5',
  },
  fieldContainerFocused: {
    borderColor: '#009DB7',
    backgroundColor: '#FFFFFF',
    shadowColor: '#009DB7',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.12,
    shadowRadius: 4,
    elevation: 2,
  },
  leadingIconSlot: {
    width: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inputStack: {
    flex: 1,
    marginLeft: 10,
    justifyContent: 'center',
  },
  fieldLabel: {
    fontFamily: font.heading,
    fontSize: 11,
    color: '#266282',
    marginBottom: 2,
  },
  textInput: {
    fontFamily: font.thai,
    fontSize: 14.5,
    color: '#183B56',
    padding: 0,
    margin: 0,
    height: 24,
  },
  eyeButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  consentRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginTop: 16,
    paddingHorizontal: 2,
  },
  checkboxTouch: {
    paddingTop: 1,
    paddingRight: 8,
  },
  checkboxCircle: {
    width: 19,
    height: 19,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#66869D',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxCircleChecked: {
    backgroundColor: '#009DB7',
    borderColor: '#009DB7',
  },
  consentText: {
    flex: 1,
    fontFamily: font.thai,
    fontSize: 12.5,
    color: '#183B56',
    lineHeight: 19,
  },
  consentLink: {
    fontFamily: font.thaiSemi,
    color: '#168BE0',
    textDecorationLine: 'underline',
  },
  operatorTermsNotice: {
    marginTop: 16,
    fontFamily: font.thai,
    fontSize: 11.5,
    lineHeight: 17,
    color: '#66869D',
    textAlign: 'center',
  },
  registerButton: {
    height: 52,
    borderRadius: 26,
    overflow: 'hidden',
    marginTop: 20,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#168BE0',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.28,
    shadowRadius: 8,
    elevation: 4,
  },
  registerButtonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  registerButtonText: {
    fontFamily: font.heading,
    fontSize: 16,
    color: '#FFFFFF',
    letterSpacing: 0.2,
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 18,
    paddingHorizontal: 8,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: '#D8EDF7',
  },
  dividerText: {
    fontFamily: font.thai,
    fontSize: 12,
    color: '#8AA3B5',
    marginHorizontal: 12,
  },
  socialButtonsContainer: {
    flexDirection: 'row',
    gap: 10,
    flexWrap: 'wrap',
  },
  socialButton: {
    flex: 1,
    minWidth: 140,
    height: 46,
    borderRadius: 23,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D8EDF7',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 12,
  },
  socialButtonPressed: {
    backgroundColor: '#F0F9FD',
    borderColor: '#009DB7',
  },
  socialButtonText: {
    fontFamily: font.thaiSemi,
    fontSize: 12.5,
    color: '#183B56',
  },
  loginRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 20,
  },
  loginNoticeText: {
    fontFamily: font.thai,
    fontSize: 13,
    color: '#66869D',
  },
  loginLinkText: {
    fontFamily: font.heading,
    fontSize: 13.5,
    color: '#168BE0',
  },
  footerSection: {
    width: '100%',
    height: 180,
    marginTop: 12,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  footerWaveImage: {
    width: '100%',
    height: 180,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 43, 66, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 22,
    ...shadow.card,
  },
  businessTypeModalCard: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 20,
    gap: 8,
    ...shadow.card,
  },
  businessTypeOption: {
    minHeight: 48,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: '#D8EDF7',
    borderRadius: 15,
    backgroundColor: '#F8FCFE',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  businessTypeOptionSelected: {
    borderColor: '#079B98',
    backgroundColor: '#E5F8F6',
  },
  businessTypeOptionText: {
    fontFamily: font.thai,
    fontSize: 14,
    color: '#31536A',
  },
  businessTypeOptionTextSelected: {
    fontFamily: font.thaiSemi,
    color: '#087F7C',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  modalTitle: {
    fontFamily: font.heading,
    fontSize: 17,
    color: '#183B56',
  },
  closeModalButton: {
    padding: 6,
    borderRadius: 14,
    backgroundColor: '#F0F9FD',
  },
  modalScrollView: {
    maxHeight: 280,
    marginBottom: 16,
  },
  modalSubheading: {
    fontFamily: font.heading,
    fontSize: 13,
    color: '#183B56',
    marginTop: 10,
    marginBottom: 3,
  },
  modalParagraph: {
    fontFamily: font.thai,
    fontSize: 12.5,
    color: '#486581',
    lineHeight: 18,
  },
  modalPrimaryButton: {
    height: 44,
    borderRadius: 22,
    backgroundColor: '#009DB7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalPrimaryButtonText: {
    fontFamily: font.heading,
    fontSize: 14,
    color: '#FFFFFF',
  },
  // Responsive screen variants
  topSectionWide: {
    paddingTop: 44,
    paddingBottom: 40,
    minHeight: 285,
  },
  topSectionDesktop: {
    width: '44%',
    minHeight: 980,
    paddingTop: 64,
    justifyContent: 'flex-start',
  },
  topSectionShort: {
    minHeight: 210,
    paddingTop: 18,
    paddingBottom: 22,
  },
  topSectionLandscape: {
    minHeight: 178,
    paddingTop: 12,
    paddingBottom: 16,
  },
  logoImageSmall: {
    width: 118,
    height: 60,
  },
  logoImageWide: {
    width: 165,
    height: 84,
  },
  logoImageShort: {
    width: 106,
    height: 56,
  },
  headingTitleSmall: {
    fontSize: 23,
  },
  headingTitleWide: {
    fontSize: 34,
  },
  headingSubtitleSmall: {
    fontSize: 12,
  },
  headingSubtitleWide: {
    fontSize: 15,
  },
  cardWrapperSmall: {
    paddingHorizontal: 0,
  },
  cardWrapperWide: {
    paddingHorizontal: 24,
  },
  cardWrapperDesktop: {
    width: '56%',
    maxWidth: 9999,
    paddingHorizontal: 52,
    paddingVertical: 44,
    justifyContent: 'center',
    alignSelf: 'stretch',
  },
  cardWrapperLandscape: {
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    paddingHorizontal: 20,
  },
  cardSmall: {
    paddingHorizontal: 24,
    paddingVertical: 18,
    borderTopLeftRadius: 0,
    borderTopRightRadius: 0,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
  },
  cardWide: {
    maxWidth: 520,
    paddingHorizontal: 28,
    paddingVertical: 28,
    borderRadius: 28,
  },
  cardDesktop: {
    width: '100%',
    maxWidth: 600,
    alignSelf: 'center',
    borderRadius: 30,
    paddingHorizontal: 40,
    paddingVertical: 34,
  },
  desktopDecorationHidden: {
    display: 'none',
  },
  cardShort: {
    paddingTop: 22,
    paddingBottom: 18,
  },
  roleTabSmall: {
    paddingVertical: 10,
    paddingHorizontal: 6,
    gap: 5,
  },
  roleTabTextSmall: {
    fontSize: 12,
  },
  fieldContainerSmall: {
    height: 60,
    paddingHorizontal: 11,
    borderRadius: 16,
  },
  fieldContainerWide: {
    height: 70,
    paddingHorizontal: 18,
    borderRadius: 20,
  },
  fieldLabelSmall: {
    fontSize: 10.5,
  },
  textInputSmall: {
    fontSize: 13,
  },
  socialButtonSmall: {
    height: 44,
  },
  footerSectionSmall: {
    height: 110,
  },
  footerSectionWide: {
    height: 170,
    maxWidth: 1600,
    alignSelf: 'center',
  },
  footerWaveImageSmall: {
    height: 110,
  },
  footerWaveImageWide: {
    height: 170,
  },
});
