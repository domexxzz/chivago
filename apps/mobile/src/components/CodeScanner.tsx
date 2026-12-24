/**
 * A camera that reads one QR code: a boat ticket at the desk, or a traveller's
 * voucher at a shop counter.
 *
 * It reads ONE code and stops: a camera keeps firing on the same QR many
 * times a second, and a desk should confirm a ticket once, not ten times.
 *
 * IT ONLY READS. What the text means is the caller's business - the boat desk
 * parses a ticket, the shop counter checks a voucher - and keeping that out of
 * here is why one scanner can serve both. It also means neither caller can
 * have a code marked used by the act of pointing a camera at it: this hands
 * the text over, and the panel still asks the person to confirm.
 *
 * ONE FILE, NOT TWO. It began as the boat desk's `TicketScanner`. The shop
 * counter needs the same camera with different words, and a second copy would
 * be the kind that drifts - one gets the fix for a cracked lens and the other
 * does not. So the words are a prop and the camera is shared.
 *
 * Both callers also take the code typed by hand, so a phone that will not open
 * its camera - a browser that says no, a cracked lens, a shop that never
 * granted the permission - still works. That is not a fallback bolted on; it
 * is the path this screen is allowed to fail to.
 */

import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { X } from 'lucide-react-native';
import { Body, Heading } from './Type.tsx';
import { Button } from './Button.tsx';
import { color } from '../theme/index.ts';
import { t } from '../i18n/locale.ts';

/** What is being pointed at. Only the words differ. */
export type ScanKind = 'ticket' | 'voucher';

const WORDS = {
  ticket: {
    title: { en: 'Scan the ticket', th: 'สแกนตั๋ว', zh: '扫描船票' },
    allow: {
      en: 'Allow the camera to scan tickets. You can also type the 6-letter code below.',
      th: 'อนุญาตกล้องเพื่อสแกนตั๋ว หรือพิมพ์รหัส 6 ตัวด้านล่างแทนได้',
      zh: '允许使用相机以扫描船票，也可以在下方输入 6 位代码。',
    },
  },
  /*
    No code length here. A voucher reads CG-XXXXXXXX, and a sentence that
    promises six letters sends somebody counting characters that are not there.
  */
  voucher: {
    title: { en: 'Scan the voucher', th: 'สแกนคูปอง', zh: '扫描兑换券' },
    allow: {
      en: 'Allow the camera to scan the traveller’s voucher. You can also type the code below.',
      th: 'อนุญาตกล้องเพื่อสแกนคูปองของลูกค้า หรือพิมพ์รหัสด้านล่างแทนได้',
      zh: '允许使用相机以扫描旅客的兑换券，也可以在下方输入兑换码。',
    },
  },
} as const satisfies Record<ScanKind, { title: object; allow: object }>;

export function CodeScanner({ kind = 'ticket', onCode, onClose }: {
  kind?: ScanKind;
  onCode: (text: string) => void;
  onClose: () => void;
}) {
  const [permission, requestPermission] = useCameraPermissions();
  const read = React.useRef(false);
  const words = WORDS[kind];

  const close = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t({ en: 'Close the camera', th: 'ปิดกล้อง', zh: '关闭相机' })}
      onPress={onClose}
      style={styles.round}
    >
      <X size={22} color="#fff" />
    </Pressable>
  );

  if (!permission || !permission.granted) {
    return (
      <View style={{ marginTop: 12, padding: 16, borderRadius: 20, backgroundColor: color.neutral100, gap: 10 }}>
        <Body size={14}>
          {permission
            ? t(words.allow)
            : t({ en: 'Opening the camera…', th: 'กำลังเปิดกล้อง…', zh: '正在打开相机…' })}
        </Body>
        {permission ? (
          <Button
            label="Allow camera" thai="อนุญาตกล้อง" chinese="允许相机"
            onPress={() => { void requestPermission(); }}
          />
        ) : null}
        <Button label="Close" thai="ปิด" chinese="关闭" variant="ghost" onPress={onClose} />
      </View>
    );
  }

  return (
    <View style={styles.frame}>
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={({ data }) => {
          if (read.current) return;
          read.current = true;
          onCode(data);
        }}
      />
      <View style={styles.shade}>
        <View style={styles.top}>
          <Heading size={17} colour="#fff">{t(words.title)}</Heading>
          {close}
        </View>
        <View style={styles.square} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { marginTop: 12, height: 320, borderRadius: 20, overflow: 'hidden', backgroundColor: '#000' },
  shade: { ...StyleSheet.absoluteFill, padding: 14, justifyContent: 'space-between', alignItems: 'center' },
  top: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.45)' },
  square: { width: 190, height: 190, borderRadius: 18, borderWidth: 3, borderColor: '#fff', marginBottom: 40 },
});
