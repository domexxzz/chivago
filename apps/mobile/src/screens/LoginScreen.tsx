/**
 * The first screen anybody sees.
 *
 * `App.tsx` starts at `login` (`useNav('login')`), so this is not a screen
 * people arrive at having decided to sign in - it is the front door, and most
 * of the people at it have never heard of ChivarGo. Somebody who has just
 * scanned a QR at the pier gets this before they get the island.
 *
 * SO THE CARD OPENS WITH THE WAY IN THAT COSTS NOTHING. Guest mode used to be
 * the sixth thing down - below the password field, the sign-in button, Google,
 * LINE and "create an account" - and on a 390pt phone that put it under the
 * fold, reachable only by scrolling past four ways of surrendering a password.
 * It is now the first control in the card and wears `cta`, which the palette
 * reserves for "start something".
 *
 * AND IT NO LONGER WELCOMES A NEWCOMER BACK. "Welcome back · Sign in to
 * continue your journey" is still here, and still correct - it heads the
 * SIGN-IN FORM, which is the part of this screen that is for somebody
 * returning. What it may not be is the first line, addressed to everyone.
 *
 * THE LANGUAGE CAN BE CHANGED HERE. It could previously be changed only from
 * a flag in the app's own header, which is on the other side of this screen:
 * a traveller who cannot read this screen could not reach the control that
 * would fix that. Three chips, each naming its language in itself.
 *
 * ON COLOUR. This file carried fifty distinct hard-coded hex values against a
 * single token import, including three near-identical blues (#0077B6 - which
 * IS the brand token - beside #0077CC and #0077D4) and two Tailwind slates.
 * The ones with a token now read through it; the Google and LINE marks stay
 * literal because those colours belong to other companies. `login-screen.
 * test.ts` holds a ceiling that may only go down.
 *
 * Still here and deliberately untouched: the photo hero, the organic curve,
 * the travel stamp, the responsible-travel badge and the footer illustration.
 *
 * WHAT IS NO LONGER IN THIS FILE. It was 1,306 lines, past the project's 800
 * limit, and among them were a byte-for-byte copy of Google's and LINE's
 * marks that `RegisterScreen.tsx` also carried - two copies of a drawing two
 * other companies specify, which is how an app ends up shipping two slightly
 * different Google logos. The pieces live beside it now:
 *
 *   login/credentials.ts   the three rules, pure, with tests of their own
 *   login/InputPill.tsx    one input row, used twice; owns its own eye
 *   login/notices.tsx      the recovery and OAuth sheets, on one shell
 *   login/styles.ts        the stylesheet
 *   components/brand-marks the Google and LINE marks, shared with Register
 */

import React from 'react';
import {
  Animated,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { CLEAR_BUTTON, ShrinkFace, useShrink } from '../components/motion/ShrinkFace.tsx';
import Svg, { Path } from 'react-native-svg';
import { AlertCircle, ArrowRight, ChevronLeft, Compass, Leaf, Lock, Mail } from 'lucide-react-native';

import { finishLineSignIn, lineSignInAvailable, startLineSignIn } from '../api/line-signin.ts';
import {
  finishGoogleSignIn, googleFailureMessage, googleSignInAvailable, insideAppBrowser,
  startGoogleSignIn,
} from '../api/google-signin.ts';
import chivagoColorLogo from '../../assets/chivago-color-logo.webp';
import authTropicalFooter from '../../assets/auth-tropical-footer-v1.webp';
import authIslandHero from '../../assets/auth-island-hero.webp';
import { api, type OperatorBusinessType } from '../api/client.ts';
import { looksLikeOperatorCredentials, openOperatorConsole } from '../api/operator-console.ts';
import { adoptKey } from '../api/account.ts';
import { setLoggedIn } from '../state/auth.ts';
import { color, onFill } from '../theme/index.ts';
import { LOCALES, LOCALE_NAMES, setLocale, t, useLocale } from '../i18n/locale.ts';
import { wholeWords } from '../i18n/thai-words.ts';
import { GoogleIcon, LineIcon } from '../components/brand-marks.tsx';
import { firstComplaint } from './login/credentials.ts';
import { InputPill } from './login/InputPill.tsx';
import { OAuthNotice, RecoveryNotice } from './login/notices.tsx';
import { ConsoleArrival } from './login/console-arrival.tsx';
import { InviteArrival } from './login/invite-arrival.tsx';
import { LEAF, styles } from './login/styles.ts';
import { NEAR_SWELL, SWELLS, WAVE_BOX } from '../components/opening/waves.ts';


export interface LoginScreenProps {
  onLoginSuccess?: (accountType?: 'traveller' | 'operator', businessType?: OperatorBusinessType | null, businessName?: string | null) => void;
  onRegister?: () => void;
  onBack?: () => void;
  /** Look around without an account. The link is hidden when absent. */
  onGuest?: () => void;
  /**
   * Set when a console page sent this visitor here to sign in. It shows where
   * they were going, and the team's way to their access-key form.
   */
  consoleArrival?: { onUseKey: () => void } | null;
  /** The code of the party a friend invited them to, when that is what brought them here. */
  partyInvite?: string | null;
}

export function LoginScreen({
  onLoginSuccess,
  onRegister,
  onBack,
  onGuest,
  consoleArrival,
  partyInvite,
}: LoginScreenProps) {
  const { width, height } = useWindowDimensions();
  // Subscribes the screen to the language, so the chips below re-render it.
  const locale = useLocale();
  const isNarrow = width < 380;
  const isSmallMobile = width < 360;
  const isShort = height < 700;
  const isLandscape = width > height && height < 600;
  const isWide = width >= 768 && !isLandscape;
  const isDesktop = width >= 1024;

  const [identifier, setIdentifier] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [loading, setLoading] = React.useState(false);
  const shrink = useShrink(loading);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [focusedField, setFocusedField] = React.useState<'identifier' | 'password' | null>(null);

  /** Typing anything clears the complaint it may have caused. */
  const clearError = () => { if (errorMessage) setErrorMessage(null); };
  const edit = (set: (next: string) => void) => (next: string) => { set(next); clearError(); };
  const focus = (name: 'identifier' | 'password') => ({
    focused: focusedField === name,
    onFocus: () => setFocusedField(name),
    onBlur: () => setFocusedField(null),
  });

  // Dialog states for informational notices
  const [recoveryModalVisible, setRecoveryModalVisible] = React.useState(false);
  const [oauthNoticeProvider, setOauthNoticeProvider] = React.useState<'Google' | 'LINE' | null>(null);
  /** The Google notice is about an in-app browser, not about the native app. */
  const [googleInApp, setGoogleInApp] = React.useState(false);

  /*
    Coming back from LINE. The callback left a single-use link code in the URL
    fragment; this claims it, stores the device key and lets the screen move
    on. A clash is the one case that cannot be resolved here: two travellers
    both have a history, and merging wallets is not something a login screen
    may decide, so it says so and leaves both accounts alone.
  */
  React.useEffect(() => {
    let live = true;
    void finishLineSignIn().then((r) => {
      if (!live || r.kind === 'none') return;
      if (r.kind === 'signed-in') { onLoginSuccess?.('traveller'); return; }
      setErrorMessage(t(
        r.kind === 'clash'
          ? {
            en: 'That LINE account already belongs to another ChivarGo account, and this phone has points of its own. Signing in would have to merge them, which is not possible yet — so nothing was changed.',
            th: 'บัญชี LINE นี้ผูกกับบัญชี ChivarGo อื่นอยู่แล้ว และเครื่องนี้ก็มีแต้มของตัวเอง การเข้าสู่ระบบจะต้องรวมสองบัญชี ซึ่งยังทำไม่ได้ — จึงยังไม่มีอะไรเปลี่ยน',
            zh: '该 LINE 账户已绑定另一个 ChivarGo 账户，而本机也有自己的积分。登录需要合并两个账户，目前尚不支持，因此未做任何更改。',
          }
          : r.kind === 'cancelled'
            ? { en: 'LINE sign-in was cancelled.', th: 'ยกเลิกการเข้าสู่ระบบด้วย LINE แล้ว', zh: '已取消 LINE 登录。' }
            : { en: 'LINE sign-in did not finish. Please try again.', th: 'เข้าสู่ระบบด้วย LINE ไม่สำเร็จ กรุณาลองใหม่', zh: 'LINE 登录未完成，请重试。' },
      ));
    });
    return () => { live = false; };
  }, []);

  /* Coming back from Google: the same round trip as LINE, its own fragment. */
  React.useEffect(() => {
    let live = true;
    void finishGoogleSignIn().then((r) => {
      if (!live || r.kind === 'none') return;
      if (r.kind === 'signed-in') { onLoginSuccess?.('traveller'); return; }
      setErrorMessage(t(googleFailureMessage(r.kind)));
    });
    return () => { live = false; };
  }, []);

  const loginLock = React.useRef(false);
  const handleLogin = async () => {
    if (loginLock.current || loading) return;

    // Partner access keys (and the local 1 / 1 walkthrough) go to the console,
    // which checks the stored key itself; the traveller password floor is not theirs.
    const complaint = looksLikeOperatorCredentials(identifier.trim(), password)
      ? null
      : firstComplaint({ identifier, password });
    if (complaint) { setErrorMessage(t(complaint)); return; }

    loginLock.current = true;

    setLoading(true);
    setErrorMessage(null);

    try {
      const trimmedId = identifier.trim();
      // Partner credentials use the existing host access-key system. Submit
      // them to the console as a browser form so its session remains HttpOnly;
      // never turn an organisation key into a traveller device key.
      if (looksLikeOperatorCredentials(trimmedId, password)) {
        if (openOperatorConsole(trimmedId, password)) return;
        setErrorMessage(t({
          en: 'Partner access keys open in the web Partner Console. Please sign in from ChivarGo on the web.',
          th: 'Access Key ของผู้ประกอบการใช้ผ่าน Partner Console บนเว็บ กรุณาเข้าสู่ระบบจาก ChivarGo เวอร์ชันเว็บ',
          zh: '合作伙伴访问密钥需通过网页版合作伙伴控制台登录。',
        }));
        setLoading(false);
        return;
      }
      // The server identifies the account role from the credentials.
      const loginRes = await api.loginAccount({
        identifier: trimmedId,
        password,
      });
      if (loginRes.ok) {
        await adoptKey(loginRes.data.deviceKey);
        await setLoggedIn(true);
        setLoading(false);
        onLoginSuccess?.(loginRes.data.accountType, loginRes.data.businessType, loginRes.data.businessName);
        return;
      } else {
        setErrorMessage(loginRes.error || t({ en: 'Sign in failed. Check your details and try again.', th: 'เข้าสู่ระบบไม่สำเร็จ กรุณาตรวจสอบข้อมูลและลองใหม่อีกครั้ง', zh: '登录失败。请检查您的信息后重试。' }));
        setLoading(false);
        return;
      }
    } catch {
      setErrorMessage(t({ en: 'Sign in failed. Check your details and try again.', th: 'เข้าสู่ระบบไม่สำเร็จ กรุณาตรวจสอบข้อมูลและลองใหม่อีกครั้ง', zh: '登录失败。请检查您的信息后重试。' }));
      setLoading(false);
    } finally { loginLock.current = false; }
  };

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

          {/* Optional Back Button */}
          {onBack ? (
            <Pressable
              onPress={onBack}
              accessibilityRole="button"
              accessibilityLabel={t({ en: 'Back', th: 'ย้อนกลับ', zh: '返回' })}
              style={styles.backButton}
            >
              <ChevronLeft size={24} color="#FFFFFF" strokeWidth={2.4} />
            </Pressable>
          ) : null}

          {/* Brand Logo & Tagline */}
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

          {/*
            The language, choosable before anything else on the screen can be
            read. Each option names itself - "ไทย", never "Thai" - because a
            switcher written in English is useful to everyone except the
            people it is for.
          */}
          <View
            style={styles.localeRow}
            accessibilityRole="radiogroup"
            accessibilityLabel={t({ en: 'Language', th: 'ภาษา', zh: '语言' })}
          >
            {LOCALES.map((l) => {
              const on = l === locale;
              return (
                <Pressable
                  key={l}
                  onPress={() => setLocale(l)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={LOCALE_NAMES[l]}
                  style={({ pressed }) => [
                    styles.localeChip,
                    on && styles.localeChipOn,
                    pressed && { opacity: 0.75 },
                  ]}
                >
                  <Text style={[styles.localeChipText, on && styles.localeChipTextOn]}>
                    {LOCALE_NAMES[l]}
                  </Text>
                </Pressable>
              );
            })}
          </View>

        </View>

        {/* Center Login Form Card */}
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
            {/* The sea the opening curtain carried off, still lapping at the card. See components/opening/waves.ts. */}
            {!isDesktop ? <Svg style={styles.organicCurve} width="100%" height="64" viewBox={`0 0 ${WAVE_BOX.width} ${WAVE_BOX.height}`} preserveAspectRatio="none" pointerEvents="none">
              {SWELLS.map((swell) => <Path key={swell.d} d={swell.d} fill={swell.fill} fillOpacity={swell.opacity} />)}
              <Path d={NEAR_SWELL} fill="#FFFFFF" />
            </Svg> : null}
            <View style={styles.cardHeadingContainer}>
              <Text style={[styles.cardWelcomeHeading, isSmallMobile && styles.welcomeHeadingSmall]}>
                {t({ en: 'Start by looking around', th: 'เริ่มจากดูเกาะก่อนก็ได้', zh: '先四处看看' })}
              </Text>
              <Text style={[styles.cardWelcomeSubtitle, isSmallMobile && styles.welcomeSubtitleSmall]}>
                {wholeWords(t({ en: 'Traveller and business sign-in', th: 'เข้าสู่ระบบสำหรับนักท่องเที่ยวและผู้ประกอบการ', zh: '旅行者与商家登录' }))}
              </Text>
              <View style={styles.travelStamp} pointerEvents="none">
                <Compass size={24} color={color.brandDeep} strokeWidth={1.8} />
                <Text style={styles.travelStampText}>{t({ en: 'THAILAND\nTRAVEL', th: 'เที่ยว\nไทย', zh: '泰国\n旅行' })}</Text>
              </View>
              <View style={styles.coralSpark} pointerEvents="none"><View style={styles.coralRayTall} /><View style={styles.coralRayShort} /><View style={styles.coralDot} /></View>
            </View>

            {partyInvite ? <InviteArrival code={partyInvite} /> : null}

            {/*
              Guest mode, as the first control in the card.

              `cta` with an ink label and an opaque bottom edge: the palette
              reserves that orange for starting something, and this is the only
              thing on the screen that starts anything without a password.
              White on `cta` is 3.16:1 and fails, which is why `onFill` maps it
              to ink - see the tokens file.

              No `accessibilityLabel`, on purpose: the screen reader reads the
              words on the button. It used to carry its own label, written
              separately, and in English and Chinese the two had drifted apart -
              the button said "Continue as a guest" and was spoken as "Browse
              as a guest", so a voice-control user saying what they could see
              got nothing. One set of words cannot disagree with itself.
            */}
            {onGuest ? (
              <Pressable
                onPress={onGuest}
                accessibilityRole="button"
                style={({ pressed }) => [styles.guestButton, pressed && styles.guestButtonPressed]}
              >
                <Text style={styles.guestButtonText}>
                  {t({ en: 'Continue as a guest', th: 'เข้าชมแบบผู้เยี่ยมชม', zh: '以访客身份继续' })}
                </Text>
                <ArrowRight size={19} color={onFill.cta} strokeWidth={2.4} />
              </Pressable>
            ) : null}

            {/*
              The sign-in form keeps the welcome it always had, because down
              here it is true: this half of the screen is for somebody coming
              back.
            */}
            <View style={styles.signInDivider}>
              <View style={styles.dividerLine} />
              <Text style={styles.dividerText}>
                {t({ en: 'Already have an account?', th: 'มีบัญชีอยู่แล้ว?', zh: '已有账户？' })}
              </Text>
              <View style={styles.dividerLine} />
            </View>
            <View style={styles.signInHeadingWrap}>
              <Text style={styles.signInHeading}>
                {t({ en: 'Welcome back', th: 'ยินดีต้อนรับกลับ', zh: '欢迎回来' })}
              </Text>
              <Text style={styles.signInSubtitle}>
                {t({ en: 'Sign in to continue your journey', th: 'เข้าสู่ระบบเพื่อเดินทางต่อ', zh: '登录以继续旅程' })}
              </Text>
            </View>
            {consoleArrival ? <ConsoleArrival onUseKey={consoleArrival.onUseKey} /> : null}
            {/* Error Message Notice */}
            {errorMessage ? (
              <View style={styles.errorNotice} accessibilityLiveRegion="polite">
                <AlertCircle size={16} color={color.coral} strokeWidth={2.2} />
                <Text style={styles.errorText}>{errorMessage}</Text>
              </View>
            ) : null}

            <InputPill
              icon={Mail}
              placeholder={{ en: 'Email or phone number', th: 'อีเมลหรือเบอร์โทรศัพท์', zh: '邮箱或手机号' }}
              value={identifier}
              onChangeText={edit(setIdentifier)}
              isSmallMobile={isSmallMobile}
              {...focus('identifier')}
            />

            <InputPill
              icon={Lock}
              placeholder={{ en: 'Password', th: 'รหัสผ่าน', zh: '密码' }}
              value={password}
              onChangeText={edit(setPassword)}
              secure
              marginTop={14}
              isSmallMobile={isSmallMobile}
              {...focus('password')}
            />

            <View style={[styles.actionRow, { justifyContent: 'flex-end' }]}>
              <Pressable
                onPress={() => setRecoveryModalVisible(true)}
                accessibilityRole="button"
                accessibilityLabel={t({ en: 'Forgot password?', th: 'ลืมรหัสผ่าน?', zh: '忘记密码？' })}
              >
                <Text style={[styles.forgotPasswordLink, isSmallMobile && { fontSize: 12 }]}>
                  {t({ en: 'Forgot password?', th: 'ลืมรหัสผ่าน?', zh: '忘记密码？' })}
                </Text>
              </Pressable>
            </View>

            {/* Primary Login Button */}
            <Pressable
              onPress={handleLogin}
              disabled={loading}
              accessibilityRole="button"
              accessibilityLabel={t({ en: 'Sign in', th: 'เข้าสู่ระบบ', zh: '登录' })}
              style={({ pressed }) => [
                styles.primaryLoginButton,
                isSmallMobile && styles.primaryLoginButtonSmall,
                pressed && styles.primaryLoginButtonPressed,
                shrink.drawn && CLEAR_BUTTON,
              ]}
              onLayout={shrink.onLayout}
            >
              <ShrinkFace shrink={shrink} face={{ backgroundColor: color.brand }} wheel="#FFFFFF" />
              <Animated.View style={{ opacity: shrink.wordsOpacity }}>
              {loading ? (
                <View style={styles.buttonInner}>
                  <Text style={styles.primaryLoginButtonText}>{t({ en: 'Signing in…', th: 'กำลังเข้าสู่ระบบ...', zh: '正在登录…' })}</Text>
                </View>
              ) : (
                <View style={styles.buttonInner}>
                  <Text style={styles.primaryLoginButtonText}>
                    {t({ en: 'Sign in', th: 'เข้าสู่ระบบ', zh: '登录' })}
                  </Text>
                  <ArrowRight size={18} color="#FFFFFF" strokeWidth={2.4} />
                </View>
              )}
              </Animated.View>
            </Pressable>

            {/* Divider "หรือ" */}
            <View style={styles.dividerRow}>
              <View style={styles.dividerLine} />
              <Text style={styles.dividerText}>{t({ en: 'or', th: 'หรือ', zh: '或' })}</Text>
              <View style={styles.dividerLine} />
            </View>

            {/* Alternative Authentication: Google */}
            <Pressable
              onPress={() => {
                // Web: a real sign-in, unless this is LINE's (or another app's)
                // built-in browser, where Google refuses and says so badly.
                if (googleSignInAvailable() && !insideAppBrowser()) { startGoogleSignIn(); return; }
                setGoogleInApp(googleSignInAvailable());
                setOauthNoticeProvider('Google');
              }}
              accessibilityRole="button"
              accessibilityLabel={t({ en: 'Sign in with Google', th: 'เข้าสู่ระบบด้วย Google', zh: '使用 Google 登录' })}
              style={({ pressed }) => [
                styles.oauthButton,
                isSmallMobile && styles.oauthButtonSmall,
                pressed && styles.oauthButtonPressed,
              ]}
            >
              <GoogleIcon size={19} />
              <Text style={styles.oauthButtonText}>{t({ en: 'Sign in with Google', th: 'เข้าสู่ระบบด้วย Google', zh: '使用 Google 登录' })}</Text>
            </Pressable>

            {/* Alternative Authentication: LINE */}
            <Pressable
              onPress={() => {
                // On the web build this is a real sign-in; on native the
                // redirect flow is not wired, so the notice still stands.
                if (lineSignInAvailable()) startLineSignIn();
                else setOauthNoticeProvider('LINE');
              }}
              accessibilityRole="button"
              accessibilityLabel={t({ en: 'Sign in with LINE', th: 'เข้าสู่ระบบด้วย LINE', zh: '使用 LINE 登录' })}
              style={({ pressed }) => [
                styles.oauthButton,
                { marginTop: 12 },
                isSmallMobile && styles.oauthButtonSmall,
                pressed && styles.oauthButtonPressed,
              ]}
            >
              <LineIcon size={21} />
              <Text style={styles.oauthButtonText}>{t({ en: 'Sign in with LINE', th: 'เข้าสู่ระบบด้วย LINE', zh: '使用 LINE 登录' })}</Text>
            </Pressable>
          </View>

          {/* Registration Link Footer */}
          <Text style={styles.accountPurpose}>
            {t({
              en: 'An account is for keeping points and messaging stays and shops.',
              th: 'สมัครเมื่ออยากเก็บแต้ม หรือทักหาที่พักและร้าน',
              zh: '注册用于累积积分，以及联系住宿与店家。',
            })}
          </Text>
          <View style={styles.registerRow}>
            <Text style={styles.registerPrompt}>{t({ en: 'New to ChivarGo? ', th: 'ยังไม่มีบัญชี? ', zh: '还没有 ChivarGo 账户？' })}</Text>
            <Pressable
              onPress={() => onRegister?.()}
              accessibilityRole="button"
              accessibilityLabel={t({ en: 'Create an account', th: 'สมัครสมาชิก', zh: '创建账户' })}
            >
              <Text style={styles.registerLink}>{t({ en: 'Create an account', th: 'สมัครสมาชิก', zh: '创建账户' })}</Text>
            </Pressable>
          </View>
        </View>

        <View style={[styles.responsibleBadge, isDesktop && styles.desktopDecorationHidden]} pointerEvents="none">
          <Leaf size={21} color={LEAF.stroke} fill={LEAF.fill} strokeWidth={1.8} />
          <Text style={styles.responsibleBadgeText}>{t({ en: 'Travel Thailand responsibly', th: 'เที่ยวไทยอย่างรับผิดชอบ', zh: '负责任地畅游泰国' })}</Text>
          <View style={styles.badgeCoralSpark}><View style={styles.coralRayTall} /><View style={styles.coralRayShort} /></View>
        </View>

        {/* Scenic Landscape Waves Footer Illustration */}
        <View style={[styles.footerIllustrationWrapper, isDesktop && styles.desktopDecorationHidden]} pointerEvents="none">
          <Image
            source={authTropicalFooter}
            style={[
              styles.footerIllustration,
              isSmallMobile && styles.footerIllustrationSmall,
              isShort && styles.footerIllustrationShort,
              isWide && styles.footerIllustrationWide,
            ]}
            resizeMode="contain"
            accessible={false}
          />
        </View>
      </ScrollView>

      <RecoveryNotice
        visible={recoveryModalVisible}
        onClose={() => setRecoveryModalVisible(false)}
      />
      <OAuthNotice
        provider={oauthNoticeProvider}
        onClose={() => setOauthNoticeProvider(null)}
        googleInApp={googleInApp}
      />
    </KeyboardAvoidingView>
  );
}
