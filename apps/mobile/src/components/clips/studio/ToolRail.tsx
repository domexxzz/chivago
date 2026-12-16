/**
 * The tools down the right side of the picture: the light, the timer, the
 * collage, the softener and the script, and two more behind the arrow.
 *
 * The arrow also writes each one's name beside it. Six icons with no words are
 * six guesses, and this is the only place to find out what they are.
 */

import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { ChevronDown, ChevronUp, Grid3x3, LayoutPanelLeft, ScrollText, Sparkles, Timer, UserRound, Volume1, Zap, ZapOff, ZoomIn } from 'lucide-react-native';

import { SOFTNESS } from '../../../clips/studio/effects.ts';
import { DELAYS, after } from '../../../clips/studio/modes.ts';
import type { Settings } from '../../../clips/studio/settings.ts';
import { t } from '../../../i18n/locale.ts';
import { Heading } from '../../Type.tsx';
import { LIFT } from '../layers.ts';
import { ICON_LIFT } from './parts.tsx';

const LIT = '#FFD54A';
/** A row of the rail, and the least it is squeezed to before the rail scrolls instead. */
const ROW = { full: 48, least: 40 };
const RULE = 8;

export interface ToolRailProps {
  settings: Settings;
  /** The camera in use has a lamp of its own. */
  lamp: boolean;
  /** A clip is stopped halfway: only what can change in the middle of one. */
  halfway: boolean;
  tallest: number;
  onSet: (change: Partial<Settings>) => void;
  onSay: (words: string) => void;
  onLayout: () => void;
  onScript: () => void;
}

interface Tool { key: string; name: string; state: string; on: boolean; mark: React.ReactNode; badge?: string; onPress: () => void }

const off = () => t({ en: 'off', th: 'ปิดอยู่', zh: '关' });
const lit = () => t({ en: 'on', th: 'เปิดอยู่', zh: '开' });
const softWords = (softness: number) => [
  off(), t({ en: 'a little', th: 'นิดหน่อย', zh: '轻微' }), t({ en: 'more', th: 'มากขึ้น', zh: '明显' }),
][SOFTNESS.indexOf(softness as never)] ?? off();

function toolsFor({ settings, lamp, halfway, onSet, onSay, onLayout, onScript }: ToolRailProps): { first: Tool[]; rest: Tool[] } {
  const { flash, delay, softness, layout, script, grid, zoom } = settings;
  const seconds = (n: number) => t({ en: `${n} s`, th: `${n} วิ`, zh: `${n} 秒` });
  const names = {
    flash: t({ en: 'Light', th: 'แฟลช', zh: '补光' }),
    timer: t({ en: 'Timer', th: 'ตั้งเวลา', zh: '定时' }),
    layout: t({ en: 'Collage', th: 'จัดหลายช่อง', zh: '拼图' }),
    soften: t({ en: 'Soften skin', th: 'แต่งผิว', zh: '柔肤' }),
    script: t({ en: 'Script', th: 'บทพูด', zh: '提词' }),
    grid: t({ en: 'Grid', th: 'เส้นตาราง', zh: '网格' }),
    zoom: t({ en: 'Zoom', th: 'ซูม', zh: '变焦' }),
  };
  const ink = (on: boolean) => ({ size: 27, strokeWidth: 2, color: on ? LIT : '#FFFFFF' });
  const FlashMark = flash ? Zap : ZapOff;
  const lightSays = () => (flash ? t({ en: 'Light off', th: 'ปิดไฟแล้ว', zh: '已关闭补光' })
    : lamp ? t({ en: 'Light on', th: 'เปิดไฟแล้ว', zh: '已开启补光' })
      : t({ en: 'This camera has no lamp. The screen lights up instead.', th: 'กล้องนี้ไม่มีไฟ ใช้แสงจากหน้าจอแทน', zh: '此摄像头没有补光灯，将用屏幕补光。' }));
  const all: Record<'flash' | 'timer' | 'layout' | 'soften' | 'script' | 'grid' | 'zoom', Tool> = {
    flash: { key: 'flash', name: names.flash, state: flash ? lit() : off(), on: flash, mark: <FlashMark {...ink(flash)} fill={flash ? LIT : '#FFFFFF'} />, onPress: () => { onSet({ flash: !flash }); onSay(lightSays()); } },
    timer: {
      key: 'timer', name: names.timer, state: delay ? seconds(delay) : off(), on: delay > 0, badge: delay ? String(delay) : undefined, mark: <Timer {...ink(delay > 0)} />,
      onPress: () => { const next = after(DELAYS, delay); onSet({ delay: next }); onSay(next ? t({ en: `Starts ${next} seconds after you press`, th: `กดแล้วเริ่มใน ${next} วินาที`, zh: `按下后 ${next} 秒开始` }) : t({ en: 'Timer off', th: 'ปิดตั้งเวลาแล้ว', zh: '已关闭定时' })); },
    },
    layout: { key: 'layout', name: names.layout, state: layout === 'one' ? off() : lit(), on: layout !== 'one', mark: <LayoutPanelLeft {...ink(layout !== 'one')} />, onPress: onLayout },
    soften: {
      key: 'soften', name: names.soften, state: softWords(softness), on: softness > 0, mark: <SoftenMark on={softness > 0} />,
      onPress: () => { const next = after(SOFTNESS, softness); onSet({ softness: next }); onSay(`${names.soften}: ${softWords(next)}`); },
    },
    script: { key: 'script', name: names.script, state: script ? lit() : off(), on: script !== '', mark: <ScriptMark on={script !== ''} />, onPress: onScript },
    grid: { key: 'grid', name: names.grid, state: grid ? lit() : off(), on: grid, mark: <Grid3x3 {...ink(grid)} />, onPress: () => onSet({ grid: !grid }) },
    zoom: { key: 'zoom', name: names.zoom, state: `${zoom}×`, on: zoom > 1, badge: zoom > 1 ? '2×' : undefined, mark: <ZoomIn {...ink(zoom > 1)} />, onPress: () => { onSet({ zoom: zoom === 1 ? 2 : 1 }); } },
  };
  return halfway
    ? { first: [all.flash, all.timer, all.soften], rest: [all.grid, all.zoom] }
    : { first: [all.flash, all.timer, all.layout, all.soften, all.script], rest: [all.grid, all.zoom] };
}

export function ToolRail(props: ToolRailProps) {
  const [more, setMore] = React.useState(false);
  const { first, rest } = toolsFor(props);
  const shown = [...first, ...(more ? rest : [])];
  const row = Math.max(ROW.least, Math.min(ROW.full, Math.floor((props.tallest - RULE) / (shown.length + 1))));
  const Arrow = more ? ChevronUp : ChevronDown;
  const arrowSays = more ? t({ en: 'Fewer tools', th: 'ย่อเครื่องมือ', zh: '收起工具' }) : t({ en: 'More tools and their names', th: 'ดูชื่อและเครื่องมือเพิ่ม', zh: '更多工具和名称' });
  return (
    <ScrollView style={{ maxHeight: props.tallest, flexGrow: 0 }} contentContainerStyle={{ alignItems: 'flex-end' }} showsVerticalScrollIndicator={false}>
      {shown.map((tool, i) => (
        <React.Fragment key={tool.key}>
          <ToolButton tool={tool} named={more} tall={row} />
          {i === 0 ? <View style={{ width: 20, height: 2, borderRadius: 1, marginRight: 14, marginVertical: 3, backgroundColor: 'rgba(255,255,255,0.8)' }} /> : null}
        </React.Fragment>
      ))}
      <Pressable onPress={() => setMore(!more)} accessibilityRole="button" accessibilityLabel={arrowSays} aria-expanded={more} style={[{ width: 48, height: Math.min(44, row), alignItems: 'center', justifyContent: 'center' }, ICON_LIFT]}>
        <Arrow size={28} color="#FFFFFF" strokeWidth={2.4} />
      </Pressable>
    </ScrollView>
  );
}

function ToolButton({ tool, named, tall }: { tool: Tool; named: boolean; tall: number }) {
  return (
    <Pressable
      onPress={tool.onPress} accessibilityRole="button" accessibilityLabel={`${tool.name}: ${tool.state}`}
      style={({ pressed }) => [{ height: tall, flexDirection: 'row', alignItems: 'center', opacity: pressed ? 0.6 : 1 }, ICON_LIFT]}
    >
      {named ? <Heading size={13} colour="#FFFFFF" style={LIFT}>{tool.name}</Heading> : null}
      <View style={{ width: 48, height: tall, alignItems: 'center', justifyContent: 'center' }}>
        {tool.mark}
        {tool.badge ? (
          <View style={{ position: 'absolute', right: 2, top: tall / 2 - 20, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center', backgroundColor: LIT }}>
            <Heading size={11} colour="#04141C" style={{ lineHeight: 14 }}>{tool.badge}</Heading>
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

/** Somebody, with a sparkle at their shoulder. */
const SoftenMark = ({ on }: { on: boolean }) => (
  <View>
    <UserRound size={27} strokeWidth={2} color={on ? LIT : '#FFFFFF'} />
    <View style={{ position: 'absolute', right: -8, top: -6 }}><Sparkles size={14} strokeWidth={2.4} color={on ? LIT : '#FFFFFF'} /></View>
  </View>
);

/** A page of words being said. */
const ScriptMark = ({ on }: { on: boolean }) => (
  <View>
    <ScrollText size={26} strokeWidth={2} color={on ? LIT : '#FFFFFF'} />
    <View style={{ position: 'absolute', right: -9, top: -6 }}><Volume1 size={14} strokeWidth={2.6} color={on ? LIT : '#FFFFFF'} /></View>
  </View>
);
