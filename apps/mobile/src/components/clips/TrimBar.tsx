/**
 * Choosing which part of a clip is kept.
 *
 * The film runs the width of the bar. The two handles sit OUTSIDE the part
 * they mark, so on a ten minute video, where a minute is a sliver, they still
 * do not cover each other, and the part between them can be dragged along
 * whole. Arrow keys move a handle by a tenth of a second, which is the only way to
 * be that exact on a small screen.
 */

import React from 'react';
import { Image, PanResponder, Platform, View, type ViewStyle } from 'react-native';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';

import type { Still } from '../../clips/prepare.ts';
import { MAX_CLIP_S, clock, moveEnd, moveStart, slideTrim, type Trim } from '../../clips/trim.ts';
import { t } from '../../i18n/locale.ts';
import { color } from '../../theme/index.ts';
import { Body, Label } from '../Type.tsx';

const GRIP = 20;
const HEIGHT = 58;
const BLUE = '#005BBB';

type Part = 'start' | 'end' | 'whole';

const moved = (part: Part, trim: Trim, to: number, duration: number): Trim => (part === 'start'
  ? moveStart(trim, to, duration)
  : part === 'end' ? moveEnd(trim, to, duration) : slideTrim(trim, to, duration));

export function TrimBar({
  trim, duration, film, onChange, onHold, onRelease,
}: {
  trim: Trim;
  duration: number;
  film: readonly Still[];
  onChange: (trim: Trim) => void;
  /** A handle is being moved: show this second, and stay on it. */
  onHold: (at: number) => void;
  onRelease: () => void;
}) {
  const [width, setWidth] = React.useState(0);
  const inner = Math.max(1, width - GRIP * 2);
  const x = (seconds: number) => GRIP + (seconds / duration) * inner;

  // The responders are made once and would keep the values they were born with.
  const now = React.useRef({ trim, duration, inner, onChange, onHold, onRelease });
  React.useEffect(() => { now.current = { trim, duration, inner, onChange, onHold, onRelease }; });

  const drag = (part: Part) => {
    let from = trim;
    const edge = (at: Trim) => (part === 'end' ? at.end : at.start);
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => { from = now.current.trim; now.current.onHold(edge(from)); },
      onPanResponderMove: (_event, gesture) => {
        const { duration: whole, inner: across } = now.current;
        const next = moved(part, from, edge(from) + (gesture.dx / across) * whole, whole);
        now.current.onChange(next);
        now.current.onHold(edge(next));
      },
      onPanResponderRelease: () => now.current.onRelease(),
      onPanResponderTerminate: () => now.current.onRelease(),
    }).panHandlers;
  };
  const [pans] = React.useState(() => ({ start: drag('start'), end: drag('end'), whole: drag('whole') }));

  const step = (part: 'start' | 'end', by: number) => onChange(moved(part, trim, trim[part] + by, duration));
  const length = trim.end - trim.start;

  return (
    <View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 8 }}>
        <Label size={11} tracking={0.04} colour={color.neutral700}>{t({ en: 'Keep this part', th: 'ช่วงที่จะลง', zh: '保留片段' })}</Label>
        <Body size={13} colour={color.text} style={{ fontVariant: ['tabular-nums'] }}>
          {`${clock(trim.start)} – ${clock(trim.end)} (${t({ en: `${Math.round(length)} s`, th: `${Math.round(length)} วิ`, zh: `${Math.round(length)} 秒` })})`}
        </Body>
      </View>
      <View
        onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
        style={[{ height: HEIGHT, borderRadius: 12, overflow: 'hidden', backgroundColor: '#0B3342' }, NO_SELECT]}
      >
        <View style={{ position: 'absolute', left: GRIP, right: GRIP, top: 0, bottom: 0, flexDirection: 'row' }}>
          {film.map((still) => (
            <Image key={still.at} accessible={false} source={{ uri: still.uri }} resizeMode="cover" style={{ flex: 1, height: HEIGHT }} />
          ))}
        </View>
        {width > 0 ? (
          <>
            <View style={{ position: 'absolute', left: 0, width: x(trim.start), top: 0, bottom: 0, backgroundColor: 'rgba(237,246,249,0.78)' }} />
            <View style={{ position: 'absolute', left: x(trim.end), right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(237,246,249,0.78)' }} />
            <View
              {...pans.whole}
              style={[{ position: 'absolute', left: x(trim.start), width: Math.max(4, x(trim.end) - x(trim.start)), top: 0, bottom: 0, borderTopWidth: 4, borderBottomWidth: 4, borderColor: BLUE }, GRAB]}
            />
            <Grip
              side="start" left={x(trim.start) - GRIP} pan={pans.start} value={trim.start} max={duration} onStep={(by) => step('start', by)}
              label={t({ en: 'Start of the clip', th: 'จุดเริ่มของคลิป', zh: '短片开始' })}
            />
            <Grip
              side="end" left={x(trim.end)} pan={pans.end} value={trim.end} max={duration} onStep={(by) => step('end', by)}
              label={t({ en: 'End of the clip', th: 'จุดจบของคลิป', zh: '短片结束' })}
            />
          </>
        ) : null}
      </View>
      {duration > MAX_CLIP_S ? (
        <Body size={13} colour={color.neutral600} style={{ marginTop: 6 }}>
          {t({ en: 'A clip is a minute at most. Drag the middle to choose which minute.', th: 'คลิปยาวได้ไม่เกิน 1 นาที ลากตรงกลางเพื่อเลือกช่วง', zh: '短片最长一分钟，拖动中间部分可选择片段。' })}
        </Body>
      ) : null}
    </View>
  );
}

const NO_SELECT = (Platform.OS === 'web' ? { userSelect: 'none', touchAction: 'none' } : {}) as object;
const GRAB = (Platform.OS === 'web' ? { cursor: 'grab', touchAction: 'none' } : {}) as object;
const PULL = (Platform.OS === 'web' ? { cursor: 'ew-resize', touchAction: 'none' } : {}) as object;

function Grip({
  side, left, pan, label, value, max, onStep,
}: {
  side: 'start' | 'end'; left: number; pan: object; label: string; value: number; max: number; onStep: (by: number) => void;
}) {
  const Arrow = side === 'start' ? ChevronLeft : ChevronRight;
  const corners: ViewStyle = side === 'start'
    ? { borderTopLeftRadius: 10, borderBottomLeftRadius: 10 }
    : { borderTopRightRadius: 10, borderBottomRightRadius: 10 };
  const keys = {
    tabIndex: 0,
    onKeyDown: (event: { key: string; shiftKey?: boolean; preventDefault: () => void }) => {
      const way = event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? -1 : event.key === 'ArrowRight' || event.key === 'ArrowUp' ? 1 : 0;
      if (way === 0) return;
      event.preventDefault();
      onStep(way * (event.shiftKey ? 1 : 0.1));
    },
  } as object;
  return (
    <View
      {...pan}
      {...(Platform.OS === 'web' ? keys : {})}
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      aria-valuemin={0}
      aria-valuemax={Math.round(max)}
      aria-valuenow={Math.round(value * 10) / 10}
      aria-valuetext={clock(value)}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={({ nativeEvent }) => onStep(nativeEvent.actionName === 'increment' ? 0.5 : -0.5)}
      hitSlop={{ left: 12, right: 12 }}
      style={[{ position: 'absolute', left, width: GRIP, top: 0, bottom: 0, backgroundColor: BLUE, alignItems: 'center', justifyContent: 'center' }, corners, PULL]}
    >
      <Arrow size={16} color="#FFFFFF" strokeWidth={3} />
    </View>
  );
}
