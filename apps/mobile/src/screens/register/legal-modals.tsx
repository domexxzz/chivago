/**
 * The three sheets that open over the registration form.
 *
 * Terms of Service, Privacy Policy, and the notice explaining why a social
 * sign-up button did not do what it looked like it would. Together they were
 * about a hundred and ninety lines at the foot of `RegisterScreen.tsx`, after
 * the screen had already ended - three copies of the same backdrop, header,
 * close button and footer button, differing in their words.
 *
 * `ModalShell` is that chrome, once. The dialogs below are then only their
 * content, which is the part anybody ever edits. It also means the close
 * affordances stay in step: there is one X button and one `onRequestClose`,
 * so Android's back gesture cannot work on two of the three sheets and be
 * forgotten on the third.
 *
 * The PDPA text is not boilerplate - it is the consent a person is agreeing
 * to when they tick the box, recorded against `CONSENT_VERSION`. Treat edits
 * here as changes to an agreement, not to copy.
 */

import React from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { FileText, Shield, X } from 'lucide-react-native';

import type { Localised } from '@chivago/core';
import { GOOGLE_IN_APP_NOTICE, GOOGLE_WEB_ONLY_NOTICE } from '../../api/google-signin.ts';
import { color, font } from '../../theme/index.ts';
import { t } from '../../i18n/locale.ts';
import { GoogleIcon, LineIcon } from '../../components/brand-marks.tsx';
import { styles } from './styles.ts';

interface ModalShellProps {
  visible: boolean;
  onClose: () => void;
  mark: React.ReactNode;
  title: Localised;
  /** The dialog's own content, already laid out. */
  children: React.ReactNode;
  /** True for the long legal texts, which must scroll on a phone. */
  scrolls?: boolean;
  confirmLabel: Localised;
}

function ModalShell({
  visible, onClose, mark, title, children, scrolls = false, confirmLabel,
}: ModalShellProps) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalBackdrop}>
        <View style={styles.modalCard}>
          <View style={styles.modalHeader}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              {mark}
              <Text style={styles.modalTitle}>{t(title)}</Text>
            </View>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel={t({ en: 'Close', th: 'ปิด', zh: '关闭' })}
              style={styles.closeModalButton}
            >
              <X size={20} color={color.neutral600} />
            </Pressable>
          </View>

          {scrolls ? (
            <ScrollView style={styles.modalScrollView} showsVerticalScrollIndicator>
              {children}
            </ScrollView>
          ) : children}

          <Pressable onPress={onClose} style={styles.modalPrimaryButton}>
            <Text style={styles.modalPrimaryButtonText}>{t(confirmLabel)}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

/** A heading and its paragraph inside one of the legal sheets. */
function Clause({ heading, body }: { heading: Localised; body: Localised }) {
  return (
    <>
      <Text style={styles.modalSubheading}>{t(heading)}</Text>
      <Text style={styles.modalParagraph}>{t(body)}</Text>
    </>
  );
}

export function TermsModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  return (
    <ModalShell
      visible={visible}
      onClose={onClose}
      mark={<FileText size={22} color={color.brand} strokeWidth={2.2} />}
      title={{ en: 'Terms of Service', th: 'ข้อตกลงการให้บริการ', zh: '服务条款' }}
      scrolls
      confirmLabel={{ en: 'I understand and agree', th: 'เข้าใจและยอมรับ', zh: '我已了解并同意' }}
    >
      <Text style={styles.modalParagraph}>
        {t({ en: 'Welcome to ', th: 'ยินดีต้อนรับสู่ ', zh: '欢迎使用 ' })}
        <Text style={{ fontFamily: font.heading, color: color.brand }}>ChivarGo</Text>
        {t({ en: ', a travel and activities platform supporting wellness and local communities.', th: ' แพลตฟอร์มการเดินทางและกิจกรรมเพื่อการดูแลสุขภาวะและชุมชน', zh: '，这是一个支持健康生活与本地社区的旅行与活动平台。' })}
      </Text>
      <Clause
        heading={{ en: '1. Accounts and navigation', th: '1. การใช้งานบัญชีและระบบนำทาง', zh: '1. 账户与导航' }}
        body={{ en: 'You agree to provide accurate registration details and keep your device credentials secure. Participation in quests must follow safety rules and support constructive community engagement.', th: 'ผู้ใช้บริการตกลงให้ข้อมูลที่ถูกต้องในการลงทะเบียน และรักษาข้อมูลประจำเครื่องอย่างปลอดภัย การเข้าร่วมกิจกรรมภารกิจ (Quests) จะต้องปฏิบัติตามกฎความปลอดภัยและการมีส่วนร่วมอย่างสร้างสรรค์', zh: '您同意提供准确的注册信息，并妥善保管设备凭证。参与任务时必须遵守安全规则，并以建设性的方式参与社区。' }}
      />
      <Clause
        heading={{ en: '2. Wellness scores and safety', th: '2. คะแนนสุขภาพและความปลอดภัย', zh: '2. 健康评分与安全' }}
        body={{ en: 'Healthy Scores and air or environmental indicators are based on measured data to support travel decisions. Always assess your own condition and follow safety advisories.', th: 'คะแนน Healthy Score และดัชนีอากาศ/สิ่งแวดล้อมประมวลผลจากข้อมูลการตรวจวัดจริงเพื่อสนับสนุนการตัดสินใจในการเดินทาง ผู้ใช้งานควรประเมินสภาพร่างกายและปฏิบัติตามคำเตือนด้านความปลอดภัยเสมอ', zh: '健康评分以及空气或环境指标均基于实测数据，用于辅助您的出行决策。请始终评估自身状况，并遵守安全提示。' }}
      />
    </ModalShell>
  );
}

export function PrivacyModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  return (
    <ModalShell
      visible={visible}
      onClose={onClose}
      mark={<Shield size={22} color={color.brand} strokeWidth={2.2} />}
      title={{ en: 'Privacy Policy', th: 'นโยบายความเป็นส่วนตัว', zh: '隐私政策' }}
      scrolls
      confirmLabel={{ en: 'Got it', th: 'รับทราบ', zh: '知道了' }}
    >
      <Text style={styles.modalParagraph}>
        {t({ en: 'ChivarGo values your privacy and handles personal data in accordance with applicable data protection law (PDPA).', th: 'ChivarGo ให้ความสำคัญสูงสุดกับความเป็นส่วนตัวตามพระราชบัญญัติคุ้มครองข้อมูลส่วนบุคคล (PDPA)', zh: 'ChivarGo 重视您的隐私，并依照适用的个人资料保护法（PDPA）处理个人数据。' })}
      </Text>
      <Clause
        heading={{ en: 'Storage and security (SecureStore)', th: 'การจัดเก็บและรักษาความปลอดภัย (SecureStore)', zh: '存储与安全（SecureStore）' }}
        body={{ en: 'Credentials and device keys are stored securely in the device Keychain/Keystore. Passwords are not stored as plain text.', th: 'ข้อมูลประจำตัวและกุญแจอุปกรณ์ (Device Key) ถูกจัดเก็บอย่างปลอดภัยในฮาร์ดแวร์ Keychain/Keystore ของอุปกรณ์ ไม่มีการจัดเก็บรหัสผ่านในลักษณะข้อความธรรมดา (Plaintext)', zh: '凭证和设备密钥安全地存储在设备的 Keychain/Keystore 中。密码不会以明文形式保存。' }}
      />
      <Clause
        heading={{ en: 'Location use and your data rights', th: 'การใช้ตำแหน่งและสิทธิของเจ้าของข้อมูล', zh: '位置信息的使用与您的数据权利' }}
        body={{ en: 'Location data helps show nearby quests and wellness scores. You can request access, correction, or deletion of your account data under your PDPA rights.', th: 'ข้อมูลพิกัดถูกใช้เพื่อระบุตำแหน่งภารกิจและคะแนนสุขภาวะรอบตัวท่านเท่านั้น ท่านมีสิทธิในการเข้าถึง แก้ไข หรือขอลบข้อมูลบัญชีของตนเองได้ตลอดเวลาตามสิทธิ PDPA', zh: '位置数据用于显示附近的任务和健康评分。根据 PDPA 赋予您的权利，您可以随时要求访问、更正或删除您的账户数据。' }}
      />
    </ModalShell>
  );
}

export interface OAuthNoticeProps {
  visible: boolean;
  onClose: () => void;
  provider: 'Google' | 'LINE';
  accountType: 'traveller' | 'operator';
  /** Google inside another app's webview, where its sign-in refuses to run. */
  googleInApp: boolean;
}

/**
 * Why the Google or LINE button did not sign you up.
 *
 * There are three separate reasons and a person is owed the right one:
 * the account type cannot be created this way, the provider is not wired up
 * on this platform, or we are inside another app's browser, where Google
 * refuses the handshake. The last one is the one people retry forever,
 * because nothing on screen suggests the browser is the problem.
 */
export function OAuthNoticeModal({
  visible, onClose, provider, accountType, googleInApp,
}: OAuthNoticeProps) {
  const operatorOnly: Localised = provider === 'Google'
    ? { en: 'Google registration creates traveller accounts only. Use the form above to create a business account.', th: 'การสมัครด้วย Google รองรับบัญชีนักท่องเที่ยวเท่านั้น กรุณาใช้แบบฟอร์มด้านบนเพื่อสร้างบัญชีผู้ประกอบการ', zh: 'Google 注册仅支持旅行者账户。请使用上方表单创建商家账户。' }
    : { en: 'LINE registration currently creates traveller accounts only. Use the form above to create a business account.', th: 'การสมัครด้วย LINE รองรับบัญชีนักท่องเที่ยวเท่านั้น กรุณาใช้แบบฟอร์มด้านบนเพื่อสร้างบัญชีผู้ประกอบการ', zh: 'LINE 注册目前仅支持旅行者账户。请使用上方表单创建商家账户。' };

  const unavailable: Localised = provider === 'Google'
    ? (googleInApp ? GOOGLE_IN_APP_NOTICE : GOOGLE_WEB_ONLY_NOTICE)
    : { en: 'LINE registration is available on the web version when LINE OAuth is configured on the server.', th: 'การสมัครด้วย LINE ใช้งานได้บนเว็บเมื่อเซิร์ฟเวอร์ตั้งค่า LINE OAuth แล้ว', zh: '服务器配置 LINE OAuth 后，可在网页版使用 LINE 注册。' };

  return (
    <ModalShell
      visible={visible}
      onClose={onClose}
      mark={provider === 'Google' ? <GoogleIcon size={22} /> : <LineIcon size={24} />}
      title={{ en: `Sign up with ${provider}`, th: `สมัครด้วย ${provider}`, zh: `使用 ${provider} 注册` }}
      confirmLabel={{ en: 'OK', th: 'ตกลง', zh: '确定' }}
    >
      <Text style={styles.modalParagraph}>
        {t(accountType === 'operator' ? operatorOnly : unavailable)}
      </Text>
      <Text style={[styles.modalParagraph, { marginTop: 8 }]}>
        {t({ en: 'You can register securely using the form above.', th: 'ท่านสามารถสมัครสมาชิกได้อย่างปลอดภัยโดยใช้แบบฟอร์มลงทะเบียนด้านบนได้ทันที', zh: '您可以使用上方的表单安全地完成注册。' })}
      </Text>
    </ModalShell>
  );
}
