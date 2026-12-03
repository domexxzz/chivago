/**
 * Every rule about how the registration screen looks.
 *
 * Six hundred and fifty lines of `StyleSheet.create` sat at the foot of
 * `RegisterScreen.tsx`, below the component that used them, which meant the
 * file read as a short screen followed by a long appendix and measured as a
 * file twice the project's 800-line limit. Moving them out changes nothing
 * about what is drawn; it makes the screen file about the screen.
 *
 * The colours are tokens. That is the subject of the long note at the top of
 * `RegisterScreen.tsx` and of the ceiling in `test/register-screen.test.ts`:
 * this file used to open by declaring a brand palette of its own, none of
 * whose four values existed in `packages/tokens`.
 *
 * What is still a literal here: white, the drop shadow, and the colours of
 * the decorative illustration. Google's four marks and LINE's green live in
 * `components/brand-marks.tsx`, which is where those companies' own rules
 * belong.
 */

import { Platform, StyleSheet } from 'react-native';

import { color, font, radius, shadow } from '../../theme/index.ts';

export const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: color.bg,
  },
  scrollContent: {
    flexGrow: 1,
    paddingBottom: 24,
  },
  scrollContentDesktop: {
    flexDirection: 'row',
    alignItems: 'stretch',
    minHeight: '100%',
    backgroundColor: color.neutral100,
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
    color: color.brandSoft,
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
    color: color.text,
    letterSpacing: -0.45,
  },
  cardHeadingSubtitle: {
    fontFamily: font.thai,
    fontSize: 14.5,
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
    borderColor: color.neutral400,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: '8deg' }],
    backgroundColor: color.neutral100,
  },
  travelStampText: {
    fontFamily: font.mono,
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
    backgroundColor: color.brandSoft,
  },
  stepPillText: {
    fontFamily: font.heading,
    color: color.text,
    fontSize: 13,
  },
  progressTrack: {
    width: '100%',
    height: 8,
    borderRadius: 4,
    backgroundColor: color.neutral300,
    marginTop: 12,
    overflow: 'hidden',
  },
  progressFill: {
    width: '50%',
    height: '100%',
    borderRadius: 4,
    backgroundColor: color.brand,
  },
  errorNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: color.coralSoft,
    borderWidth: 1,
    borderColor: color.coral,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 16,
    gap: 8,
  },
  errorText: {
    fontFamily: font.thai,
    fontSize: 12.5,
    color: color.coralDeep,
    flex: 1,
  },
  /*
    The notice above the tabs. It was an inline style object in the screen -
    the only one left there - which is how its border came to be a different
    grey from every other border on the form.
  */
  roleNotice: {
    marginBottom: 10,
    padding: 10,
    borderRadius: 12,
    backgroundColor: color.brandSoft,
    borderWidth: 1,
    borderColor: color.neutral300,
  },
  roleNoticeTitle: {
    fontFamily: font.heading,
    fontSize: 11.5,
    color: color.brandDeep,
    fontWeight: '700',
    marginBottom: 2,
  },
  roleNoticeBody: {
    fontFamily: font.thai,
    fontSize: 11,
    color: color.neutral700,
    lineHeight: 16,
  },
  roleSelectorContainer: {
    marginBottom: 16,
  },
  roleSectionLabel: {
    fontFamily: font.thai,
    fontSize: 13,
    fontWeight: '700',
    color: color.text,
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
    backgroundColor: color.neutral100,
    borderWidth: 1.5,
    borderColor: color.neutral300,
  },
  roleTabActive: {
    backgroundColor: color.brandSoft,
    borderColor: color.brand,
    shadowColor: color.brand,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 4,
    elevation: 2,
  },
  roleTabText: {
    fontFamily: font.thai,
    fontSize: 13.5,
    fontWeight: '600',
    color: color.neutral600,
  },
  roleTabTextActive: {
    color: color.brandDeep,
    fontWeight: '700',
  },
  roleHintText: {
    fontFamily: font.thai,
    fontSize: 11.5,
    color: color.neutral600,
    marginTop: 6,
    lineHeight: 16,
    paddingHorizontal: 2,
  },
  fieldContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 68,
    backgroundColor: color.neutral100,
    borderWidth: 1,
    borderColor: color.neutral300,
    borderRadius: 22,
    paddingHorizontal: 15,
  },
  fieldContainerFocused: {
    borderColor: color.brand,
    backgroundColor: '#FFFFFF',
    shadowColor: color.brand,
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
    color: color.neutral800,
    marginBottom: 2,
  },
  textInput: {
    fontFamily: font.thai,
    fontSize: 14.5,
    color: color.text,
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
    borderColor: color.neutral600,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxCircleChecked: {
    backgroundColor: color.brand,
    borderColor: color.brand,
  },
  consentText: {
    flex: 1,
    fontFamily: font.thai,
    fontSize: 12.5,
    color: color.text,
    lineHeight: 19,
  },
  consentLink: {
    fontFamily: font.thaiSemi,
    color: color.brand,
    textDecorationLine: 'underline',
  },
  registerButton: {
    height: 52,
    borderRadius: 26,
    overflow: 'hidden',
    marginTop: 20,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: color.brand,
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
    backgroundColor: color.neutral300,
  },
  dividerText: {
    fontFamily: font.thai,
    fontSize: 12,
    color: color.neutral500,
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
    borderColor: color.neutral300,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 12,
  },
  socialButtonPressed: {
    backgroundColor: color.neutral100,
    borderColor: color.brand,
  },
  socialButtonText: {
    fontFamily: font.thaiSemi,
    fontSize: 12.5,
    color: color.text,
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
    color: color.neutral600,
  },
  loginLinkText: {
    fontFamily: font.heading,
    fontSize: 13.5,
    color: color.brand,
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
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  modalTitle: {
    fontFamily: font.heading,
    fontSize: 17,
    color: color.text,
  },
  closeModalButton: {
    padding: 6,
    borderRadius: 14,
    backgroundColor: color.neutral100,
  },
  modalScrollView: {
    maxHeight: 280,
    marginBottom: 16,
  },
  modalSubheading: {
    fontFamily: font.heading,
    fontSize: 13,
    color: color.text,
    marginTop: 10,
    marginBottom: 3,
  },
  modalParagraph: {
    fontFamily: font.thai,
    fontSize: 12.5,
    color: color.neutral700,
    lineHeight: 18,
  },
  modalPrimaryButton: {
    height: 44,
    borderRadius: 22,
    backgroundColor: color.brand,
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
