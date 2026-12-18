/**
 * The seller's camera: point it at a traveller's ticket and it reads the code.
 *
 * It reads ONE code and stops: a camera keeps firing on the same QR many
 * times a second, and the desk should confirm a ticket once, not ten times.
 * The desk itself also accepts the code typed by hand, so a phone that will
 * not open its camera (a browser that says no, a cracked lens) still works.
 */

import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { X } from 'lucide-react-native';
import { Body, Heading } from '../../components/Type.tsx';
import { Button } from '../../components/Button.tsx';
import { color } from '../../theme/index.ts';
import { t } from '../../i18n/locale.ts';

export function TicketScanner({ onCode, onClose }: {
  onCode: (text: string) => void;
  onClose: () => void;
}) {
  const [permission, requestPermission] = useCameraPermissions();
  const read = React.useRef(false);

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
            ? t({
              en: 'Allow the camera to scan tickets. You can also type the 6-letter code below.',
              th: 'อนุญาตกล้องเพื่อสแกนตั๋ว หรือพิมพ์รหัส 6 ตัวด้านล่างแทนได้',
              zh: '允许使用相机以扫描船票，也可以在下方输入 6 位代码。',
            })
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
          <Heading size={17} colour="#fff">{t({ en: 'Scan the ticket', th: 'สแกนตั๋ว', zh: '扫描船票' })}</Heading>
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
