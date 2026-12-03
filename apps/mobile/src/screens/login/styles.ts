/**
 * Every rule about how the sign-in screen looks.
 *
 * Six hundred and twenty lines of `StyleSheet.create` sat below the component
 * that used them, which made the file read as a short screen followed by a
 * long appendix and measure as one 1,306 lines long - well past the project's
 * 800-line limit. Moving them changes nothing about what is drawn; it makes
 * the screen file about the screen.
 *
 * The colours are tokens. That is the subject of the ceiling in
 * `test/login-screen.test.ts`, which counts hard-coded hex across this whole
 * surface and may only go down. What stays literal here is white, the drop
 * shadow and the colours of the decorative illustration; Google's and LINE's
 * marks live in `components/brand-marks.tsx`, where those companies' own
 * specifications belong.
 */

import { Platform, StyleSheet } from 'react-native';

import { color, onFill, platformShadow, radius } from '../../theme/index.ts';

/**
 * The two greens of the responsible-travel leaf.
 *
 * They are props on a lucide icon rather than entries in the stylesheet, so
 * they used to sit as bare hex in the middle of the screen's JSX - the only
 * colours left there once the styles moved out. A colour that happens to be
 * passed as a prop is still an appearance decision and belongs with the
 * others.
 *
 * They stay literal because they are the illustration's own greens, picked to
 * sit against the footer artwork, and no token claims to be "leaf".
 */
export const LEAF = { stroke: '#4F9A48', fill: '#77B85D' } as const;

export const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#F3F9FC',
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'space-between',
  },
  scrollContentDesktop: {
    flexDirection: 'row',
    alignItems: 'stretch',
    minHeight: '100%',
    backgroundColor: '#F3F9FC',
  },
  topSection: {
    paddingTop: Platform.OS === 'ios' ? 34 : 22,
    paddingBottom: 28,
    minHeight: 242,
    alignItems: 'center',
    position: 'relative',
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
  backButton: {
    position: 'absolute',
    top: Platform.OS === 'ios' ? 48 : 28,
    left: 18,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  brandingContainer: {
    alignItems: 'center',
    marginTop: 20,
  },
  logoImage: {
    width: 122,
    height: 72,
  },
  taglineText: {
    color: '#FFFFFF',
    fontSize: 9.5,
    fontWeight: '700',
    letterSpacing: 2.6,
    textTransform: 'uppercase',
    marginTop: 2,
    opacity: 0.95,
  },
  headingContainer: {
    alignItems: 'center',
    marginTop: 24,
  },
  welcomeHeading: {
    fontSize: 30,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: -0.4,
  },
  welcomeSubtitle: {
    fontSize: 14,
    fontWeight: '500',
    color: '#E0F5FC',
    marginTop: 5,
  },
  cardWrapper: {
    width: '100%',
    maxWidth: 428,
    alignSelf: 'center',
    paddingHorizontal: 0,
    marginTop: 0,
    zIndex: 5,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 0,
    borderTopRightRadius: 0,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
    paddingHorizontal: 30,
    paddingTop: 28,
    paddingBottom: 18,
    borderWidth: 1,
    borderColor: 'rgba(210,235,242,0.9)',
    ...platformShadow('0 6px 16px rgba(0, 44, 72, 0.06)', { shadowColor: '#002C48', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.06, shadowRadius: 16, elevation: 4 }),
  },
  organicCurve: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: -62,
  },
  cardHeadingContainer: {
    marginBottom: 20,
    alignItems: 'flex-start',
    position: 'relative',
    paddingRight: 92,
  },
  cardWelcomeHeading: {
    fontSize: 30,
    lineHeight: 38,
    fontWeight: '800',
    color: color.text,
    letterSpacing: -0.5,
  },
  cardWelcomeSubtitle: {
    fontSize: 15,
    color: color.neutral700,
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
    color: color.brandDeep,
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
    position: 'absolute',
    width: 4,
    height: 14,
    borderRadius: 2,
    backgroundColor: '#FF7866',
    transform: [{ rotate: '-24deg' }],
    left: 12,
    top: 0,
  },
  coralRayShort: {
    position: 'absolute',
    width: 4,
    height: 10,
    borderRadius: 2,
    backgroundColor: '#FF7866',
    transform: [{ rotate: '44deg' }],
    left: 23,
    top: 8,
  },
  coralDot: {
    position: 'absolute',
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#FF9A78',
    left: 3,
    top: 14,
  },
  responsibleBadge: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginTop: 20,
    marginBottom: -24,
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: '#FFF1BD',
    transform: [{ rotate: '-1deg' }],
    zIndex: 2,
  },
  responsibleBadgeText: {
    color: color.text,
    fontSize: 14,
    fontWeight: '800',
  },
  badgeCoralSpark: {
    position: 'absolute',
    right: -22,
    top: -9,
    width: 32,
    height: 30,
  },
  errorNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: color.coralSoft,
    borderWidth: 1,
    borderColor: color.coral,
    borderRadius: 14,
    paddingVertical: 9,
    paddingHorizontal: 12,
    marginBottom: 14,
  },
  errorText: {
    color: color.coralDeep,
    fontSize: 12.5,
    fontWeight: '600',
    flex: 1,
  },
  inputPill: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 52,
    borderRadius: 26,
    backgroundColor: '#F5FBFC',
    borderWidth: 1,
    borderColor: color.neutral300,
    paddingHorizontal: 16,
  },
  inputPillFocused: {
    borderColor: color.brand,
    backgroundColor: '#FFFFFF',
    ...platformShadow('0 0 5px rgba(0, 119, 212, 0.18)', { shadowColor: color.brand, shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.18, shadowRadius: 5, elevation: 2 }),
  },
  textInput: {
    flex: 1,
    marginLeft: 10,
    fontSize: 14,
    color: color.text,
    height: '100%',
  },
  eyeButton: {
    padding: 6,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 14,
    paddingHorizontal: 4,
  },
  rememberMeContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 4,
  },
  checkboxCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: color.neutral500,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxCircleChecked: {
    borderColor: color.brand,
    backgroundColor: color.brand,
  },
  rememberMeText: {
    fontSize: 13,
    color: color.neutral700,
    fontWeight: '500',
  },
  forgotPasswordLink: {
    fontSize: 13,
    color: color.brand,
    fontWeight: '600',
  },
  primaryLoginButton: {
    marginTop: 20,
    height: 50,
    borderRadius: 25,
    backgroundColor: color.brand,
    alignItems: 'center',
    justifyContent: 'center',
    ...platformShadow('0 3px 8px rgba(7, 155, 152, 0.28)', { shadowColor: color.brand, shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.28, shadowRadius: 8, elevation: 3 }),
  },
  primaryLoginButtonPressed: {
    opacity: 0.9,
    transform: [{ scale: 0.99 }],
  },
  primaryLoginButtonDisabled: {
    opacity: 0.75,
  },
  buttonInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryLoginButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 18,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: color.divider,
  },
  dividerText: {
    color: color.neutral600,
    fontSize: 12.5,
    fontWeight: '500',
    marginHorizontal: 12,
  },
  oauthButton: {
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: color.neutral300,
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    ...platformShadow('0 1px 3px rgba(0, 44, 72, 0.04)', { shadowColor: '#002C48', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.04, shadowRadius: 3, elevation: 1 }),
  },
  oauthButtonPressed: {
    backgroundColor: color.neutral100,
    borderColor: color.neutral400,
  },
  oauthButtonText: {
    color: color.text,
    fontSize: 14,
    fontWeight: '600',
  },
  registerRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 18,
    marginBottom: 6,
  },
  registerPrompt: {
    color: color.neutral700,
    fontSize: 13.5,
    fontWeight: '500',
  },
  registerLink: {
    color: color.brand,
    fontSize: 13.5,
    fontWeight: '700',
  },
  localeRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 7,
    marginTop: 14,
  },
  localeChip: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.5)',
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  localeChipOn: {
    backgroundColor: color.surface,
    borderColor: color.surface,
  },
  localeChipText: {
    color: color.surface,
    fontSize: 12.5,
    fontWeight: '600',
  },
  localeChipTextOn: {
    color: color.brandDeep,
  },
  /*
    The primary control on the screen. The opaque bottom edge is the tokens
    file's own device for making a control look pressable: React Native has no
    box-shadow, so the edge is a real border.
  */
  guestButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    height: 54,
    borderRadius: radius.lg,
    backgroundColor: color.cta,
    borderBottomWidth: 4,
    borderBottomColor: color.ctaDeep,
  },
  guestButtonPressed: {
    opacity: 0.92,
    transform: [{ translateY: 2 }],
    borderBottomWidth: 2,
  },
  signInDivider: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 22,
    marginBottom: 14,
  },
  signInHeadingWrap: {
    marginBottom: 14,
  },
  signInHeading: {
    fontSize: 20,
    fontWeight: '800',
    color: color.text,
    letterSpacing: -0.3,
  },
  signInSubtitle: {
    fontSize: 13.5,
    color: color.neutral700,
    marginTop: 1,
  },
  accountPurpose: {
    marginTop: 18,
    textAlign: 'center',
    fontSize: 11.5,
    lineHeight: 17,
    color: color.neutral700,
  },
  guestButtonText: {
    color: onFill.cta,
    fontSize: 17,
    fontWeight: '700',
  },
  footerIllustrationWrapper: {
    width: '100%',
    marginTop: 2,
    alignItems: 'center',
  },
  footerIllustration: {
    width: '100%',
    height: 118,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 20, 35, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  modalContent: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 22,
    width: '100%',
    maxWidth: 380,
    ...platformShadow('0 8px 16px rgba(0, 0, 0, 0.20)', { shadowColor: '#000', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.2, shadowRadius: 16, elevation: 5 }),
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: color.text,
  },
  modalBody: {
    fontSize: 13.5,
    lineHeight: 20,
    color: color.neutral700,
    marginTop: 8,
    marginBottom: 18,
    textAlign: 'center',
  },
  modalButton: {
    backgroundColor: color.brand,
    borderRadius: 15,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  // Responsive screen variants
  topSectionWide: {
    paddingTop: 42,
    paddingBottom: 36,
    minHeight: 285,
  },
  topSectionDesktop: {
    width: '45%',
    minHeight: 760,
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
    width: 115,
    height: 76,
  },
  logoImageWide: {
    width: 155,
    height: 102,
  },
  logoImageShort: {
    width: 106,
    height: 62,
  },
  welcomeHeadingSmall: {
    fontSize: 24,
  },
  welcomeHeadingWide: {
    fontSize: 34,
  },
  welcomeSubtitleSmall: {
    fontSize: 12.5,
  },
  welcomeSubtitleWide: {
    fontSize: 15,
  },
  cardWrapperSmall: {
    paddingHorizontal: 0,
  },
  cardWrapperWide: {
    maxWidth: 460,
    paddingHorizontal: 24,
  },
  cardWrapperDesktop: {
    width: '55%',
    maxWidth: 9999,
    paddingHorizontal: 56,
    paddingVertical: 48,
    justifyContent: 'center',
    alignSelf: 'stretch',
  },
  cardWrapperLandscape: {
    maxWidth: 540,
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
    paddingHorizontal: 28,
    paddingVertical: 28,
    borderRadius: 28,
    ...platformShadow('0 8px 20px rgba(0, 44, 72, 0.12)', { shadowColor: '#002C48', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.12, shadowRadius: 20, elevation: 6 }),
  },
  cardDesktop: {
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    borderRadius: 30,
    paddingHorizontal: 38,
    paddingVertical: 34,
  },
  desktopDecorationHidden: {
    display: 'none',
  },
  cardShort: {
    paddingTop: 22,
    paddingBottom: 16,
  },
  inputPillSmall: {
    height: 48,
    paddingHorizontal: 13,
  },
  textInputSmall: {
    fontSize: 13,
  },
  primaryLoginButtonSmall: {
    height: 46,
  },
  oauthButtonSmall: {
    height: 44,
  },
  footerIllustrationSmall: {
    height: 104,
  },
  footerIllustrationShort: {
    height: 92,
  },
  footerIllustrationWide: {
    height: 210,
    maxWidth: 1600,
  },
});
