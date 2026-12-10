/**
 * A campus-sized adaptation of the destination-and-time idea.
 *
 * The housing finder asks where somebody commutes to and how long they can
 * travel. CivicLink has a different job: a student is already on campus and
 * needs to know whether an office or building fits the time they have now.
 * This panel therefore chooses a campus building, compares a conservative
 * walking estimate with a time budget, and lets MapScreen focus the building.
 *
 * The estimate is deliberately straight-line and says so. Until the campus
 * has a verified footpath graph, presenting it as turn-by-turn time would be
 * more precise than the data deserves.
 */

import React from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { Clock3, MapPin, Search, X } from 'lucide-react-native';
import { buildingById, buildingsIn, UNNAMED_KIND, type AreaKey, type CampusBuilding } from '@chivago/core';
import { Body, Heading, Label } from '../../components/Type.tsx';
import { Button } from '../../components/Button.tsx';
import type { Here } from '../../state/here.ts';
import { t } from '../../i18n/locale.ts';
import { color, radius, shadow, space } from '../../theme/index.ts';

const EARTH_METRES = 6_371_000;
const WALK_METRES_PER_MINUTE = 75;
const BUDGETS = [5, 10, 15, 20] as const;

const radians = (degrees: number): number => degrees * Math.PI / 180;

/** Great-circle distance, used only for an honest rough walking estimate. */
export function campusDistanceMetres(
  from: Pick<Here, 'lat' | 'lng'>,
  to: Pick<CampusBuilding, 'lat' | 'lng'>,
): number {
  const dLat = radians(to.lat - from.lat);
  const dLng = radians(to.lng - from.lng);
  const lat1 = radians(from.lat);
  const lat2 = radians(to.lat);
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return EARTH_METRES * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** A rounded-up estimate: it never promises less time than the calculation. */
export function estimatedWalkMinutes(
  from: Pick<Here, 'lat' | 'lng'>,
  to: Pick<CampusBuilding, 'lat' | 'lng'>,
): number {
  return Math.max(1, Math.ceil(campusDistanceMetres(from, to) / WALK_METRES_PER_MINUTE));
}

const buildingName = (building: CampusBuilding): string =>
  t(building.name ?? UNNAMED_KIND[building.kind]);

const searchText = (building: CampusBuilding): string =>
  `${buildingName(building)} ${building.find ?? ''}`.toLocaleLowerCase();

/** Keeps campus-only map state out of the already size-ratcheted MapScreen. */
export function useCampusJourney({
  areaKey, externalFocus, here, way, onChoose, onClearExternal, onReport,
}: {
  areaKey: AreaKey;
  externalFocus: { id: string } | null;
  here: Here | null;
  way: [number, number][] | null;
  onChoose: () => void;
  onClearExternal?: () => void;
  onReport?: (location: string) => void;
}) {
  const buildings = React.useMemo(() => {
    const all = buildingsIn(areaKey);
    return all.length > 0 ? all : null;
  }, [areaKey]);
  const external = React.useMemo(() => {
    const building = externalFocus ? buildingById(externalFocus.id) : null;
    return building?.area === areaKey ? { ...building } : null;
  }, [externalFocus, areaKey]);
  const [target, setTarget] = React.useState<CampusBuilding | null>(null);
  React.useEffect(() => { setTarget(null); }, [areaKey]);
  const select = React.useCallback((building: CampusBuilding) => {
    onChoose();
    onClearExternal?.();
    setTarget({ ...building });
  }, [onChoose, onClearExternal]);
  const selected = external ?? target;
  const campusWay = React.useMemo<[number, number][] | null>(() => (
    here && selected && !way ? [[here.lng, here.lat], [selected.lng, selected.lat]] : null
  ), [here, selected, way]);
  return {
    buildings,
    focus: selected,
    way: way ?? campusWay,
    select,
    panel: buildings ? (
      <CampusJourney
        buildings={buildings}
        here={here}
        target={selected}
        onTarget={(building) => { onChoose(); onClearExternal?.(); setTarget(building); }}
        onReport={onReport}
      />
    ) : null,
  };
}

export function CampusJourney({
  buildings, here, target, onTarget, onReport,
}: {
  buildings: readonly CampusBuilding[];
  here: Here | null;
  target: CampusBuilding | null;
  onTarget: (building: CampusBuilding | null) => void;
  onReport?: (location: string) => void;
}) {
  const [query, setQuery] = React.useState('');
  const [budget, setBudget] = React.useState<(typeof BUDGETS)[number]>(10);
  const trimmed = query.trim().toLocaleLowerCase();
  const matches = trimmed
    ? buildings.filter((building) => searchText(building).includes(trimmed)).slice(0, 5)
    : [];
  const targetMinutes = target && here ? estimatedWalkMinutes(here, target) : null;

  return (
    <View
      style={{
        marginHorizontal: space.s4, marginTop: space.s3, marginBottom: space.s2,
        padding: space.s4, backgroundColor: color.surface, borderRadius: radius.lg,
        borderWidth: 1, borderColor: color.neutral300, ...shadow.card,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s2 }}>
        <View style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: color.brandSoft }}>
          <Clock3 size={18} color={color.brand} strokeWidth={2.4} />
        </View>
        <View style={{ flex: 1 }}>
          <Heading size={16}>
            {t({ en: 'Where can I go in the time I have?', th: 'ไปไหนในเวลาที่มี', zh: '在有限时间内能去哪里？' })}
          </Heading>
          <Body size={13} colour={color.neutral700}>
            {t({
              en: 'Choose a campus destination and compare an estimated walk.',
              th: 'เลือกจุดหมายในมหาวิทยาลัย แล้วเทียบเวลาเดินโดยประมาณ',
              zh: '选择校内目的地，并比较预计步行时间。',
            })}
          </Body>
        </View>
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s2, marginTop: space.s3, paddingHorizontal: space.s3, minHeight: 46, borderRadius: radius.md, borderWidth: 1, borderColor: color.neutral300, backgroundColor: color.bg }}>
        <Search size={18} color={color.neutral700} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          accessibilityLabel={t({ en: 'Search campus destination', th: 'ค้นหาจุดหมายในมหาวิทยาลัย', zh: '搜索校内目的地' })}
          placeholder={t({ en: 'Building, faculty or service', th: 'อาคาร คณะ หรือบริการ', zh: '建筑、学院或服务' })}
          placeholderTextColor={color.neutral500}
          style={{ flex: 1, color: color.text, paddingVertical: space.s2, fontSize: 14 }}
        />
        {query ? (
          <Pressable
            onPress={() => setQuery('')}
            accessibilityRole="button"
            accessibilityLabel={t({ en: 'Clear destination search', th: 'ล้างคำค้นหาจุดหมาย', zh: '清除目的地搜索' })}
            hitSlop={8}
          ><X size={18} color={color.neutral700} /></Pressable>
        ) : null}
      </View>

      {matches.length > 0 ? (
        <View style={{ marginTop: space.s2, borderWidth: 1, borderColor: color.neutral300, borderRadius: radius.md, overflow: 'hidden' }}>
          {matches.map((building, index) => {
            const minutes = here ? estimatedWalkMinutes(here, building) : null;
            return (
              <Pressable
                key={building.id}
                onPress={() => { onTarget({ ...building }); setQuery(''); }}
                accessibilityRole="button"
                accessibilityLabel={t({
                  en: `Show ${buildingName(building)} on the map`,
                  th: `แสดง ${buildingName(building)} บนแผนที่`,
                  zh: `在地图上显示${buildingName(building)}`,
                })}
                style={{
                  minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: space.s2, paddingHorizontal: space.s3,
                  borderTopWidth: index === 0 ? 0 : 1, borderTopColor: color.neutral300, backgroundColor: color.surface,
                }}
              >
                <MapPin size={17} color={color.brand} />
                <Body size={13} style={{ flex: 1, fontWeight: '700' }}>{buildingName(building)}</Body>
                {minutes !== null ? <Label size={10} tracking={0.04} colour={color.neutral700}>{t({ en: `~${minutes} min`, th: `~${minutes} นาที`, zh: `约${minutes}分钟` })}</Label> : null}
              </Pressable>
            );
          })}
        </View>
      ) : trimmed ? (
        <Body size={13} colour={color.neutral700} style={{ marginTop: space.s2 }}>
          {t({ en: 'No mapped campus destination matches that search.', th: 'ไม่พบจุดหมายที่มีข้อมูลบนแผนที่', zh: '没有匹配的校内地图目的地。' })}
        </Body>
      ) : null}

      <View style={{ marginTop: space.s3 }}>
        <Label size={10} tracking={0.08} colour={color.neutral700}>
          {t({ en: 'TIME AVAILABLE', th: 'เวลาที่มี', zh: '可用时间' })}
        </Label>
        <View style={{ flexDirection: 'row', gap: space.s2, marginTop: space.s2 }}>
          {BUDGETS.map((minutes) => {
            const active = budget === minutes;
            return (
              <Pressable
                key={minutes}
                onPress={() => setBudget(minutes)}
                accessibilityRole="radio"
                accessibilityState={{ checked: active }}
                accessibilityLabel={t({ en: `${minutes} minutes available`, th: `มีเวลา ${minutes} นาที`, zh: `可用${minutes}分钟` })}
                style={{ flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, borderWidth: 1, borderColor: active ? color.brand : color.neutral300, backgroundColor: active ? color.brand : color.bg }}
              >
                <Label size={11} tracking={0} colour={active ? color.surface : color.text}>{minutes}</Label>
              </Pressable>
            );
          })}
        </View>
      </View>

      {target ? (
        <View style={{ marginTop: space.s3, padding: space.s3, borderRadius: radius.md, backgroundColor: color.brandSoft }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s2 }}><MapPin size={19} color={color.brand} />
          <View style={{ flex: 1 }}><Body size={13} style={{ fontWeight: '800' }}>{buildingName(target)}</Body>
            <Body size={13} colour={targetMinutes !== null && targetMinutes <= budget ? color.accent700 : color.neutral700}>
              {targetMinutes === null
                ? t({ en: 'Open location to compare walking time.', th: 'เปิดตำแหน่งเพื่อเทียบเวลาเดิน', zh: '开启定位以比较步行时间。' })
                : targetMinutes <= budget
                  ? t({ en: `Estimated ${targetMinutes} min · within your ${budget}-min budget`, th: `ประมาณ ${targetMinutes} นาที · ทันในเวลา ${budget} นาที`, zh: `预计${targetMinutes}分钟 · 在${budget}分钟预算内` })
                  : t({ en: `Estimated ${targetMinutes} min · over your ${budget}-min budget`, th: `ประมาณ ${targetMinutes} นาที · เกินเวลา ${budget} นาที`, zh: `预计${targetMinutes}分钟 · 超出${budget}分钟预算` })}
            </Body></View>
          <Pressable
            onPress={() => onTarget(null)}
            accessibilityRole="button"
            accessibilityLabel={t({ en: 'Clear campus destination', th: 'ยกเลิกจุดหมายในมหาวิทยาลัย', zh: '清除校内目的地' })}
            hitSlop={8}
          ><X size={19} color={color.neutral700} /></Pressable></View>
          {onReport ? <Button label={t({ en: 'Report an issue here', th: 'แจ้งปัญหาที่นี่', zh: '报告此处问题' })} onPress={() => onReport(buildingName(target))} height={42} style={{ marginTop: space.s3 }} /> : null}
        </View>
      ) : !here ? (
        <Body size={13} colour={color.neutral700} style={{ marginTop: space.s3 }}>
          {t({
            en: 'The map still works without location. Walking time appears only when location was already allowed.',
            th: 'ยังใช้แผนที่ได้โดยไม่เปิดตำแหน่ง เวลาเดินจะแสดงเมื่อเคยอนุญาตตำแหน่งไว้แล้ว',
            zh: '无需定位也可使用地图；仅在已授权定位时显示步行时间。',
          })}
        </Body>
      ) : null}

      <Label size={10} tracking={0} colour={color.neutral600} style={{ marginTop: space.s2 }}>
        {t({
          en: 'Estimate uses straight-line distance at 75 m/min; paths, crossings and accessibility are not yet included.',
          th: 'ประมาณจากระยะเส้นตรงที่ 75 ม./นาที ยังไม่รวมทางเดิน จุดข้าม และเส้นทางสำหรับผู้ใช้รถเข็น',
          zh: '按每分钟75米的直线距离估算；尚未计入步道、过街点和无障碍路线。',
        })}
      </Label>
    </View>
  );
}
