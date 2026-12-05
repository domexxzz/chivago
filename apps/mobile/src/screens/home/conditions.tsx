/**
 * What is true here now: the area's average score, under the provenance of
 * the stalest reading that went into it, and - passed in as `children` - the
 * sea and sky folded to one line beneath it.
 *
 * THE SCORE SAYS WHAT IT IS OUT OF (UX review item 7). It was a bare 48pt
 * "69", which a reader cannot place: good, middling, out of ten? It is now
 * the number inside a ring filled to it, with "/100" under it, coloured the
 * way the map pins are - accent from `HIGH_SCORE_THRESHOLD`, brand blue
 * below it - so the two can never disagree.
 */

import React from 'react';
import Svg, { Circle, Defs, LinearGradient, Stop, Rect, Path } from 'react-native-svg';
import { Pressable, StyleSheet, View } from 'react-native';
import { ChevronRight, HeartPulse } from 'lucide-react-native';
import { isHighScore, strings, type ScoredPlace } from '@chivago/core';
import { color, gutter, platformShadow, shadow } from '../../theme/index.ts';
import { Body, Heading, Label } from '../../components/Type.tsx';
import { Button } from '../../components/Button.tsx';
import { t } from '../../i18n/locale.ts';
import { islandAverage, weakestProvenance, type Async } from './summary.ts';
import type { KeptClear } from './keep-clear-bands.ts';

/** Native SVG keeps the ocean gradient and waves identical on web and phones. */
function OceanBackdrop({ subtle = false }: { subtle?: boolean }) {
  return (
    <View accessible={false} style={[StyleSheet.absoluteFillObject, { pointerEvents: 'none' }]}>
      <Svg width="100%" height="100%" viewBox="0 0 480 340" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={subtle ? 'sand' : 'ocean'} x1="0%" y1="0%" x2="100%" y2="80%">
            <Stop offset="0" stopColor={subtle ? color.surface : '#00B4D8'} />
            <Stop offset="1" stopColor={subtle ? color.bg : color.brandDeep} />
          </LinearGradient>
        </Defs>
        <Rect width="480" height="340" fill={`url(#${subtle ? 'sand' : 'ocean'})`} />
        <Path d="M0 250 Q100 200 220 270 T480 240 V340 H0Z" fill="#48CAE4" opacity={subtle ? 0.1 : 0.3} />
        <Path d="M0 285 Q120 225 260 290 T480 270 V340 H0Z" fill={color.surface} opacity={subtle ? 0.6 : 0.55} />
        <Path d="M0 307 Q120 265 260 310 T480 296 V340 H0Z" fill={color.bg} opacity={subtle ? 0.8 : 1} />
      </Svg>
    </View>
  );
}

/** The ring's side, in points. */
const RING = 78;
const STROKE = 7;

/** The score in a ring filled to it, out of 100, and said that way aloud. */
function ScoreRing({ score }: { score: number }) {
  const r = (RING - STROKE) / 2;
  const around = 2 * Math.PI * r;
  const filled = (Math.max(0, Math.min(100, score)) / 100) * around;
  return (
    <View
      accessible
      accessibilityLabel={t({ en: `${score} out of 100`, th: `${score} จาก 100`, zh: `${score}（满分 100）` })}
      style={{ width: RING, height: RING, alignItems: 'center', justifyContent: 'center' }}
    >
      <View accessible={false} style={[StyleSheet.absoluteFillObject, { pointerEvents: 'none' }]}>
        <Svg width={RING} height={RING} viewBox={`0 0 ${RING} ${RING}`}>
          <Circle cx={RING / 2} cy={RING / 2} r={r} fill="none" stroke={color.neutral200} strokeWidth={STROKE} />
          <Circle
            cx={RING / 2} cy={RING / 2} r={r} fill="none"
            stroke={isHighScore(score) ? color.accent : color.brand}
            strokeWidth={STROKE} strokeLinecap="round"
            strokeDasharray={`${filled} ${around}`}
            transform={`rotate(-90 ${RING / 2} ${RING / 2})`}
          />
        </Svg>
      </View>
      <Heading size={26} tracking={-0.8} colour={color.text}>{score}</Heading>
      <Label size={9} tracking={0.04} colour={color.neutral600} style={{ marginTop: -2 }}>/100</Label>
    </View>
  );
}

export function Conditions({
  places, onOpenMap, overHero = true, keptClear, children,
}: {
  places: Async<ScoredPlace[]>;
  onOpenMap: () => void;
  overHero?: boolean;
  /** Measures "See every place" for the floating Chivar Bot to keep off. See `keep-clear-bands.ts`. */
  keptClear?: KeptClear;
  /** Drawn under the score, inside the card: on Home, the folded sea and sky. */
  children?: React.ReactNode;
}) {
  const list = places.data ?? [];
  const avg = islandAverage(list);
  const provenance = weakestProvenance(list);

  return (
    <View
      style={[shadow.card, {
        marginHorizontal: gutter,
        marginTop: overHero ? -38 : 16,
        padding: 18,
        overflow: 'hidden',
        borderRadius: 24,
        backgroundColor: color.surface,
        borderWidth: 1,
        borderColor: color.surface,
        ...platformShadow('0 3px 10px rgba(0, 119, 182, 0.06)', { shadowColor: color.brand, shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.06, shadowRadius: 10, elevation: 2 }),
      }]}
    >
      <OceanBackdrop subtle />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <HeartPulse size={16} color={color.brand} strokeWidth={2} />
          <Label size={10} tracking={0.14} colour={color.neutral700}>
            {`${t(strings.place.healthyScore)} · ${t({ en: 'area average', th: 'เฉลี่ยพื้นที่', zh: '区域平均' })}`}
          </Label>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: color.brandSoft, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 12 }}>
          <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: color.brand }} />
          <Label size={9} tracking={0.08} colour={color.brand}>
            {t(strings.place.provenance[provenance])}
          </Label>
        </View>
      </View>

      {places.error ? (
        // The block fails alone and says what is missing. It does not fall back
        // to a plausible number, which is the failure this whole app is about.
        <View style={{ marginTop: 10 }}>
          <Body size={13} colour={color.neutral800}>{t({ en: 'Conditions are unavailable right now.', th: 'ยังดึงข้อมูลสภาพพื้นที่ไม่ได้', zh: '暂时无法获取这里的状况。' })}</Body>
          <Button label={t(strings.common.retry)} onPress={places.reload} variant="secondary" height={40} style={{ marginTop: 10 }} />
        </View>
      ) : avg === null ? (
        <Body size={13} colour={color.neutral700} style={{ marginTop: 10 }}>
          {places.loading ? t({ en: 'Loading places…', th: 'กำลังโหลดสถานที่…', zh: '正在加载地点…' }) : t({ en: 'No places here yet.', th: 'ยังไม่มีสถานที่ในพื้นที่นี้', zh: '这里还没有地点。' })}
        </Body>
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 12 }}>
          <ScoreRing score={avg} />
          <View style={{ flex: 1 }}>
            <Body size={13} colour={color.neutral800}>
              {t({
                en: `Average score across ${list.length} place${list.length === 1 ? '' : 's'}`,
                th: `คะแนนเฉลี่ยจาก ${list.length} สถานที่`,
                zh: `${list.length} 个地点的平均评分`,
              })}
            </Body>
            <Label size={9} tracking={0.1} colour={color.neutral600} style={{ marginTop: 2 }}>
              {t(strings.place.provenance[provenance])}
            </Label>
            {/*
              The average is a summary; the numbers with a breakdown behind
              them are the per-place ones. Saying so, and pointing at them, is
              cheaper than defending an aggregate nobody can interrogate.
            */}
            <Pressable
              ref={keptClear?.ref}
              onLayout={keptClear?.onLayout}
              onPress={onOpenMap}
              accessibilityRole="button"
              accessibilityLabel={t({
                en: 'See every place and how its score is calculated',
                th: 'ดูทุกสถานที่และวิธีคำนวณคะแนน',
                zh: '查看每个地点及其评分的计算方式',
              })}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 6, minHeight: 44 }}
            >
              <Label size={10} tracking={0.1} colour={color.brand}>{t({ en: 'See every place', th: 'ดูทุกสถานที่', zh: '查看全部地点' })}</Label>
              <ChevronRight size={14} color={color.brand} strokeWidth={2} />
            </Pressable>
          </View>
        </View>
      )}
      {children}
    </View>
  );
}
