/**
 * The note that the map is working from saved data, and the panel behind
 * it for seeing and clearing what is saved.
 */

import React from 'react';
import { Pressable, Text, View } from 'react-native';
import type { AreaKey } from '@chivago/core';
import { color, gutter } from '../../theme/index.ts';
import { t } from '../../i18n/locale.ts';
import { formatDate, formatDateTime, formatInteger } from '../../i18n/format.ts';
import { clearPublicCache, deleteAreaCache, inspectAreaCache, storageInfo } from '../../offline/public-cache.ts';
import { clearCachedImages } from '../../offline/image-cache.ts';

/**
 * What is saved for this area, read again whenever it may have changed.
 *
 * Held by the screen, not by the banner: the banner comes and goes with the
 * signal, and the panel stays as it was left.
 */
export function useCachePanel(area: { key: AreaKey }, offlineStamp: string | null, shopOfflineStamp: string | null) {
  const [cachePanel, setCachePanel] = React.useState(false);
  const [cacheRevision, setCacheRevision] = React.useState(0);
  const [confirmClear, setConfirmClear] = React.useState(false);
  const [storageSummary, setStorageSummary] = React.useState<Awaited<ReturnType<typeof storageInfo>> | null>(null);
  const [cacheInfo, setCacheInfo] = React.useState<Awaited<ReturnType<typeof inspectAreaCache>> | null>(null);
  React.useEffect(() => { void inspectAreaCache(area.key).then(setCacheInfo).catch(() => setCacheInfo(null)); }, [area.key, cacheRevision, offlineStamp, shopOfflineStamp, cachePanel]);
  React.useEffect(() => { if (cachePanel) void storageInfo().then(setStorageSummary).catch(() => setStorageSummary(null)); }, [cachePanel, cacheRevision]);
  return { cachePanel, setCachePanel, setCacheRevision, confirmClear, setConfirmClear, storageSummary, cacheInfo };
}

export function OfflineBanner({
  area, online, offlineStamp, shopOfflineStamp, offlineMap, places, shops, onToast, cache,
}: {
  area: { key: AreaKey };
  online: boolean;
  offlineStamp: string | null;
  shopOfflineStamp: string | null;
  offlineMap: boolean;
  places: { reload: () => void };
  shops: { reload: () => void };
  onToast: (msg: string) => void;
  cache: ReturnType<typeof useCachePanel>;
}) {
  const { cachePanel, setCachePanel, setCacheRevision, confirmClear, setConfirmClear, storageSummary, cacheInfo } = cache;
  return (
    (offlineStamp || shopOfflineStamp || !online) ? <View style={{ marginHorizontal: gutter, marginTop: 8, padding: 10, borderRadius: 12, backgroundColor: '#FFF3D6' }}>
      <Pressable onPress={() => setCachePanel(!cachePanel)} accessibilityRole="button" accessibilityLabel={t({ en: 'Offline data settings', th: 'จัดการข้อมูลออฟไลน์', zh: '离线数据设置' })}>
        <Text style={{ color: '#123B64', fontWeight: '700' }}>{offlineStamp || shopOfflineStamp ? t({ en: 'Using cached data · information may have changed', th: 'กำลังใช้ข้อมูลที่บันทึกไว้ · ข้อมูลอาจเปลี่ยนแล้ว', zh: '正在使用缓存数据 · 信息可能已变化' }) : t({ en: 'No network · showing what was already loaded', th: 'ไม่มีสัญญาณ · แสดงข้อมูลที่โหลดไว้แล้ว', zh: '无网络 · 显示已加载的数据' })}  ▾</Text>
        {offlineMap ? <Text style={{ color: '#684B12', fontSize: 12, marginTop: 3 }}>{t({ en: 'Map from saved tiles · only areas you have opened', th: 'แผนที่จากข้อมูลที่บันทึกไว้ · เฉพาะบริเวณที่เคยเปิด', zh: '地图来自已保存的瓦片 · 仅限你打开过的区域' })}</Text> : null}
      </Pressable>
      {offlineStamp || shopOfflineStamp ? <Text style={{ color: '#684B12', fontSize: 12, marginTop: 3 }}>{t({ en: 'Last successful update: ', th: 'อัปเดตสำเร็จล่าสุด: ', zh: '上次成功更新：' })}{formatDateTime(offlineStamp ?? shopOfflineStamp!)} · {formatInteger(Math.max(0, Math.floor((Date.now() - Date.parse(offlineStamp ?? shopOfflineStamp!)) / 3600_000)))} {t({ en: 'hours old', th: 'ชั่วโมงที่ผ่านมา', zh: '小时前' })}</Text> : null}
      {cachePanel ? <View style={{ marginTop: 8, gap: 5 }}>
        {storageSummary ? <Text style={{ color: '#435E70', fontSize: 12 }}>{t({ en: 'Saved data', th: 'ข้อมูลที่บันทึก', zh: '已保存数据' })}: {storageSummary.records.length} · {storageSummary.areas.length} {t({ en: 'areas', th: 'พื้นที่', zh: '区域' })} · {(storageSummary.totalBytes / 1024).toFixed(1)} KB</Text> : null}
        {(['places', 'shops'] as const).map((kind) => <Text key={kind} style={{ color: '#435E70', fontSize: 12 }}>{kind === 'places' ? t({ en: 'Places', th: 'สถานที่', zh: '地点' }) : t({ en: 'Services', th: 'สถานบริการ', zh: '服务' })}: {cacheInfo?.[kind] ? `${formatInteger(cacheInfo[kind].data.length)} · ${t({ en: 'saved', th: 'บันทึก', zh: '保存' })} ${formatDateTime(cacheInfo[kind].downloadedAt)} · ${t({ en: 'expires', th: 'หมดอายุ', zh: '过期' })} ${formatDate(cacheInfo[kind].expiresAt)}` : t({ en: 'No saved data', th: 'ไม่มีข้อมูลที่บันทึก', zh: '无缓存数据' })}</Text>)}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16, marginTop: 5 }}>
          <Pressable onPress={() => { places.reload(); shops.reload(); }} accessibilityRole="button"><Text style={{ color: color.brand }}>{t({ en: 'Refresh area', th: 'อัปเดตพื้นที่นี้', zh: '刷新区域' })}</Text></Pressable>
          <Pressable onPress={() => { void deleteAreaCache(area.key).then(() => setCacheRevision((v) => v + 1)).catch(() => onToast(t({ en: 'Could not delete saved data', th: 'ลบข้อมูลที่บันทึกไม่สำเร็จ', zh: '无法删除缓存数据' }))); }} accessibilityRole="button"><Text style={{ color: '#B91C1C' }}>{t({ en: 'Delete area cache', th: 'ลบแคชพื้นที่นี้', zh: '删除区域缓存' })}</Text></Pressable>
          <Pressable onPress={() => { if (!confirmClear) { setConfirmClear(true); return; } void Promise.all([clearPublicCache(), clearCachedImages()]).then(() => { setConfirmClear(false); setCacheRevision((v) => v + 1); }).catch(() => onToast(t({ en: 'Could not delete saved data', th: 'ลบข้อมูลที่บันทึกไม่สำเร็จ', zh: '无法删除缓存数据' }))); }} accessibilityRole="button"><Text style={{ color: '#B91C1C' }}>{confirmClear ? t({ en: 'Confirm delete all', th: 'ยืนยันลบทั้งหมด', zh: '确认全部删除' }) : t({ en: 'Delete all saved data', th: 'ลบข้อมูลทั้งหมด', zh: '删除全部缓存' })}</Text></Pressable>
        </View>
      </View> : null}
    </View> : null
  );
}
