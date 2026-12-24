/**
 * "End trip": how an owner closes their party.
 *
 * It asks on the page. The platform's own dialog is an empty function in the
 * browser build, so behind it this button did nothing at all there - and an
 * owner cannot leave instead, so one travelling alone was shut in.
 */

import React from 'react';
import { Modal, View } from 'react-native';
import { Navigation } from 'lucide-react-native';
import type { PartyTripSummary } from '@chivago/core';
import { api } from '../../api/client.ts';
import { stopPartyBackgroundLocation } from '../../location/party-background.ts';
import { t } from '../../i18n/locale.ts';
import { color, shadow } from '../../theme/index.ts';
import { Button } from '../Button.tsx';
import { Body, Heading } from '../Type.tsx';

const RED = '#B43B32';
/** Half the question's width. The shared button's own padding breaks "End trip" in two on a 320 screen. */
const HALF = { flex: 1, paddingHorizontal: 12 };

export function EndTrip({ onFinished }: { onFinished: (summary: PartyTripSummary) => void }) {
  const [asking, setAsking] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [refused, setRefused] = React.useState<string | null>(null);
  // Not `busy`: two presses in one frame both see it false.
  const inFlight = React.useRef(false);

  const ask = () => { setRefused(null); setAsking(true); };
  const close = () => { if (!inFlight.current) setAsking(false); };
  const end = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setRefused(null);
    const result = await api.finishPartyTrip();
    if (result.ok) {
      await stopPartyBackgroundLocation();
      setAsking(false);
      onFinished(result.data.summary);
    } else setRefused(result.error);
    inFlight.current = false;
    setBusy(false);
  };

  const question = t({ en: 'End this trip?', th: 'จบทริปนี้?', zh: '结束这次旅行？' });
  return (
    <>
      <Button label="End trip" thai="จบทริป" chinese="结束旅行" variant="secondary" height={44} style={{ marginTop: 12 }} onPress={ask} />

      <Modal visible={asking} transparent animationType="fade" onRequestClose={close} accessibilityLabel={question}>
        <View style={{ flex: 1, padding: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(2, 43, 66, 0.6)' }}>
          <View style={[shadow.card, { width: '100%', maxWidth: 360, padding: 24, borderRadius: 24, alignItems: 'center', backgroundColor: color.surface }]}>
            <View style={{ width: 56, height: 56, borderRadius: 28, marginBottom: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: color.brandSoft }}>
              <Navigation size={26} color={color.brandDeep} />
            </View>
            <Heading size={18} style={{ textAlign: 'center' }}>{question}</Heading>
            <Body size={13} colour={color.neutral700} style={{ marginTop: 8, textAlign: 'center' }}>
              {t({
                en: 'The party closes for everyone and cannot be reopened. Location sharing stops, and you get a summary of the trip.',
                th: 'ปาร์ตี้จะปิดสำหรับทุกคนและเปิดใหม่ไม่ได้ การแชร์ตำแหน่งจะหยุด แล้วคุณจะได้ดูสรุปทริป',
                zh: '队伍将对所有人关闭，且无法重新开启。位置共享会停止，随后显示旅行总结。',
              })}
            </Body>
            {refused ? (
              <View accessibilityRole="alert" style={{ marginTop: 12 }}>
                <Body size={13} colour={RED} style={{ textAlign: 'center' }}>{refused}</Body>
              </View>
            ) : null}
            <View style={{ flexDirection: 'row', gap: 12, width: '100%', marginTop: 20 }}>
              <Button label="Cancel" thai="ยกเลิก" chinese="取消" variant="secondary" style={HALF} disabled={busy} onPress={close} />
              <Button
                label="End trip"
                thai="จบทริป"
                chinese="结束旅行"
                icon={null}
                style={{ ...HALF, backgroundColor: RED }}
                busy={busy}
                busyLabel={t({ en: 'Ending…', th: 'กำลังจบทริป…', zh: '正在结束…' })}
                onPress={() => { void end(); }}
              />
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}
