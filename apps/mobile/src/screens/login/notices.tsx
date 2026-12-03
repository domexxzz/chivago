/**
 * The two sheets that open over the sign-in form.
 *
 * Both say the same kind of thing: something you expected to work does not
 * work yet, here is what to do instead. Neither is a dialog in the sense of
 * asking anything - there is one button and it closes.
 *
 * They were two copies of the same overlay, header, close button and footer
 * button at the foot of `LoginScreen.tsx`, differing in their words. `Notice`
 * is that chrome, once, so the close affordances stay in step: one X and one
 * `onRequestClose`, rather than Android's back gesture working on one sheet
 * and forgotten on the other.
 */

import React from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { X } from 'lucide-react-native';

import type { Localised } from '@chivago/core';
import { GOOGLE_IN_APP_NOTICE, GOOGLE_WEB_ONLY_NOTICE } from '../../api/google-signin.ts';
import { color } from '../../theme/index.ts';
import { t } from '../../i18n/locale.ts';
import { styles } from './styles.ts';

interface NoticeProps {
  visible: boolean;
  onClose: () => void;
  title: Localised;
  body: React.ReactNode;
  confirmLabel: Localised;
}

function Notice({ visible, onClose, title, body, confirmLabel }: NoticeProps) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <View style={styles.modalContent}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>{t(title)}</Text>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel={t({ en: 'Close', th: 'ปิด', zh: '关闭' })}
            >
              <X size={20} color={color.neutral700} />
            </Pressable>
          </View>
          <Text style={styles.modalBody}>{body}</Text>
          <Pressable onPress={onClose} style={styles.modalButton}>
            <Text style={styles.modalButtonText}>{t(confirmLabel)}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

/**
 * Forgot password.
 *
 * There is no reset flow yet, and this says so rather than pretending. The
 * line about never sharing a password is not filler: somebody who cannot get
 * in is precisely who a support scam finds easiest to talk to.
 */
export function RecoveryNotice({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  return (
    <Notice
      visible={visible}
      onClose={onClose}
      title={{ en: 'Account recovery', th: 'การกู้คืนบัญชี', zh: '账户找回' }}
      confirmLabel={{ en: 'Got it', th: 'เข้าใจแล้ว', zh: '知道了' }}
      body={t({ en: 'Enter your username, email or phone number to identify your account. Automatic password reset is not available yet, so contact the ChivarGo team for account verification. Never share your password with anyone.', th: 'แจ้งชื่อผู้ใช้ อีเมล หรือเบอร์โทรศัพท์ที่ใช้กับบัญชี ขณะนี้ยังไม่มีระบบรีเซ็ตรหัสผ่านอัตโนมัติ กรุณาติดต่อทีม ChivarGo เพื่อตรวจสอบบัญชี และอย่าส่งรหัสผ่านให้ผู้อื่น', zh: '请提供账户使用的用户名、邮箱或手机号。目前尚不支持自动重置密码，请联系 ChivarGo 团队核实账户。请勿向任何人透露密码。' })}
    />
  );
}

export interface OAuthNoticeProps {
  /** Null closes the sheet; the provider's name is also its title. */
  provider: 'Google' | 'LINE' | null;
  onClose: () => void;
  /** Google inside another app's webview, where its sign-in refuses to run. */
  googleInApp: boolean;
}

/**
 * Why the Google or LINE button did not sign you in.
 *
 * The in-app-browser case is the one worth keeping separate. Google refuses
 * the handshake inside another app's webview - which is where most people
 * arrive, having tapped a link in LINE - and says so in a way that reads as
 * the app being broken. Somebody who is told only "try again" will try again.
 */
export function OAuthNotice({ provider, onClose, googleInApp }: OAuthNoticeProps) {
  const why: Localised = provider === 'Google'
    ? (googleInApp ? GOOGLE_IN_APP_NOTICE : GOOGLE_WEB_ONLY_NOTICE)
    : { en: 'LINE sign-in is available on the web version when LINE OAuth is configured on the server.', th: 'การเข้าสู่ระบบด้วย LINE ใช้งานได้บนเว็บเมื่อเซิร์ฟเวอร์ตั้งค่า LINE OAuth แล้ว', zh: '服务器配置 LINE OAuth 后，可在网页版使用 LINE 登录。' };

  return (
    <Notice
      visible={provider !== null}
      onClose={onClose}
      title={{ en: `Sign in with ${provider}`, th: `เข้าสู่ระบบด้วย ${provider}`, zh: `使用 ${provider} 登录` }}
      confirmLabel={{ en: 'OK', th: 'ตกลง', zh: '确定' }}
      body={
        <>
          {t(why)}
          {'\n\n'}
          {t({ en: 'Sign in with your username, email or phone number and password.', th: 'เข้าสู่ระบบด้วยชื่อผู้ใช้ อีเมล หรือเบอร์โทรศัพท์และรหัสผ่าน', zh: '请使用用户名、邮箱或手机号和密码登录。' })}
        </>
      }
    />
  );
}
