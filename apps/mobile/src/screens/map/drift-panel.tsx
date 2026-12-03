/**
 * The wind-and-current view: what the run says and does not say, the side
 * of the island to look at, and why there may be nothing to show.
 */

import { Pressable, ScrollView, View } from 'react-native';
import { Waves } from 'lucide-react-native';
import { color, gutter } from '../../theme/index.ts';
import { Body, Heading } from '../../components/Type.tsx';
import { t } from '../../i18n/locale.ts';
import { formatDateTime, formatInteger } from '../../i18n/format.ts';
import type { CoastalDriftFile, CoastalDriftPoint, CoastalSide } from '../../components/coastal-drift.ts';

export function DriftPanel({
  driftMode, driftExpired, driftSide, setDriftSide, setSelectedDriftPoint,
  driftSnapshot, driftStaleHours, visibleDriftPoints,
}: {
  driftMode: boolean;
  driftExpired: boolean;
  driftSide: 'all' | CoastalSide;
  setDriftSide: (side: 'all' | CoastalSide) => void;
  setSelectedDriftPoint: (point: CoastalDriftPoint | null) => void;
  driftSnapshot: { loading: boolean; data?: CoastalDriftFile | null };
  driftStaleHours: number | null;
  visibleDriftPoints: CoastalDriftPoint[];
}) {
  return (
    <>
      {driftMode ? (
        <View style={{ marginHorizontal: gutter, marginBottom: 10, padding: 14, borderRadius: 18, backgroundColor: '#073E59', borderWidth: 1, borderColor: '#1B7089' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: '#0F6177' }}><Waves size={22} color="#8DE8EA" /></View>
            <View style={{ flex: 1 }}>
              <Heading size={18} colour={color.surface}>{t({ en: 'Where the current lands · Ko Sichang', th: 'ลมและกระแสน้ำพัดเข้าฝั่งไหน · เกาะสีชัง', zh: '风与洋流推向哪片海岸 · 锡昌岛' })}</Heading>
              <Body size={13} colour="#C9EEF2" style={{ marginTop: 3 }}>{driftExpired
                ? t({ en: 'No run is current for this island right now.', th: 'ยังไม่มีผลจำลองที่ยังไม่หมดอายุสำหรับเกาะนี้', zh: '目前该岛没有有效的模拟结果。' })
                : t({ en: 'Modelled from this window’s wind and current: the shorelines floating things drift toward. Tap a numbered point.', th: 'คำนวณจากลมและกระแสน้ำช่วงเวลานี้ ว่าของที่ลอยน้ำจะถูกพัดเข้าฝั่งไหน แตะจุดตัวเลขเพื่อดู', zh: '依据此时段的风与洋流推算漂浮物会被推向哪片海岸。点击编号查看。' })}</Body>
            </View>
          </View>
          {driftExpired ? null : (
            <Body size={13} colour="#D8F3F6" style={{ marginTop: 9 }}>{t({ en: 'Joining a cleanup? These shorelines are the ones worth walking first.', th: 'ถ้าจะไปเก็บขยะ ชายฝั่งพวกนี้คุ้มแรงเดินก่อน', zh: '要参加净滩？这些海岸最值得先走一趟。' })}</Body>
          )}
          <Body size={13} colour="#F9E5A9" style={{ marginTop: 10 }}>{t({ en: 'A model of wind and current only · not a report of rubbish seen, and not a count of it.', th: 'เป็นแบบจำลองลมและกระแสน้ำเท่านั้น · ไม่ใช่รายงานว่าพบขยะ และไม่ใช่จำนวนชิ้นขยะ', zh: '仅为风与洋流的模型 · 不是垃圾发现报告，也不是垃圾数量。' })}</Body>
          {driftExpired ? null : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 7, paddingTop: 10 }}>
            {([
              ['all', { en: 'Whole island', th: 'ทั้งเกาะ', zh: '全岛' }],
              ['north', { en: 'North', th: 'เหนือ', zh: '北' }],
              ['east', { en: 'East', th: 'ตะวันออก', zh: '东' }],
              ['south', { en: 'South', th: 'ใต้', zh: '南' }],
              ['west', { en: 'West', th: 'ตะวันตก', zh: '西' }],
            ] as const).map(([side, label]) => <Pressable key={side} onPress={() => { setDriftSide(side); setSelectedDriftPoint(null); }} style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, backgroundColor: driftSide === side ? color.surface : '#155D72', borderWidth: 1, borderColor: driftSide === side ? color.surface : '#4A8798' }}><Body size={13} colour={driftSide === side ? '#073E59' : '#E5F8FA'}>{t(label)}</Body></Pressable>)}
          </ScrollView>
          )}
        </View>
      ) : null}
      {driftMode && driftSnapshot.loading ? <View style={{ marginHorizontal: gutter, marginBottom: 10 }}><Body size={13}>{t({ en: 'Loading shoreline forecast…', th: 'กำลังโหลดพยากรณ์ชายฝั่ง...', zh: '正在加载海岸预报…' })}</Body></View> : null}
      {/*
        Two different silences, and they are not the same thing to say.
        An expired run means the sea has moved on since it was computed;
        no data for this view means there is nothing to show here. Both
        end in the same promise - no position gets guessed.
      */}
      {driftMode && !driftSnapshot.loading && driftExpired && driftSnapshot.data ? (
        <View style={{ marginHorizontal: gutter, marginBottom: 10, padding: 12, borderRadius: 14, backgroundColor: '#FFF3D6' }}>
          <Body size={13} colour="#684B12">{t({ en: 'This run has expired. It described a 6-hour window of wind and current, and both have since changed, so no shoreline is shown rather than an out-of-date one.', th: 'ผลจำลองชุดนี้หมดอายุแล้ว มันอธิบายลมและกระแสน้ำช่วง 6 ชั่วโมง ซึ่งเปลี่ยนไปแล้วทั้งคู่ ระบบจึงไม่แสดงชายฝั่งจุดใดเลย ดีกว่าแสดงของเก่า', zh: '此次模拟已过期。它描述的是 6 小时窗口的风与洋流，两者皆已改变，因此不显示任何海岸，而非显示过期结果。' })}</Body>
          {driftSnapshot.data.issued ? (
            <Body size={13} colour="#7A5B18" style={{ marginTop: 6 }}>
              {t({ en: 'Issued', th: 'ออกผล', zh: '发布' })}: {formatDateTime(driftSnapshot.data.issued)}
              {driftStaleHours === null ? '' : ` · ${formatInteger(driftStaleHours)} ${t({ en: 'hours past its window', th: 'ชั่วโมงหลังหมดอายุ', zh: '小时前已过期' })}`}
            </Body>
          ) : null}
        </View>
      ) : null}
      {driftMode && !driftSnapshot.loading && !driftExpired && visibleDriftPoints.length === 0 ? <View style={{ marginHorizontal: gutter, marginBottom: 10, padding: 12, borderRadius: 14, backgroundColor: '#FFF3D6' }}><Body size={13} colour="#684B12">{t({ en: 'No modelled shoreline for this view. No debris location will be guessed.', th: 'ไม่มีชายฝั่งที่แบบจำลองคำนวณไว้สำหรับมุมมองนี้ ระบบจะไม่คาดเดาตำแหน่งขยะ', zh: '当前视图没有模型计算的海岸。系统不会猜测垃圾位置。' })}</Body></View> : null}
    </>
  );
}
