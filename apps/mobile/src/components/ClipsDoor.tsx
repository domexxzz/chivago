/**
 * The round button in the middle, over the bar: the way to everybody's clips,
 * and once there, the way to post one.
 *
 * ONE BUTTON, TWO STATES, ONE PLACE. Pressed anywhere in the app it opens the
 * clips, ready to swipe. On the clips it stays where it was and turns into the
 * plus, so somebody who came to post presses the same spot twice and somebody
 * who came to watch is never asked what they want to upload.
 *
 * IT IS NOT A TAB and is not in the bar: it stands over the Game cell with its
 * foot on the bar's edge, and the bar is the five destinations it always was.
 */

import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Play, Plus } from 'lucide-react-native';

import { t } from '../i18n/locale.ts';
import type { ScreenKey } from '../state/store.tsx';
import { color, platformShadow } from '../theme/index.ts';
import { Label } from './Type.tsx';

const BLUE = '#005BBB';
const PRESSED = '#004A99';
const SIZE = 60;
/** How much of it rests on the bar. The icon below starts 13 down, so this leaves it alone. */
const ON_THE_BAR = 8;

/** How far up the page it reaches. */
export const CLIPS_DOOR_RISE = SIZE - ON_THE_BAR;
/** What a page under it leaves empty at its foot, so the last line can be scrolled clear. */
export const CLIPS_DOOR_CLEAR = CLIPS_DOOR_RISE + 16;

/**
 * The screens it stands over. A list of where it goes, not of where it does
 * not: a new screen with a Pay button at its foot must not find this on top.
 * The map is left out on purpose, because its sheet, and the card of the pin
 * that was tapped, are at exactly this height.
 */
const OVER: ReadonlySet<ScreenKey> = new Set<ScreenKey>(['home', 'quests', 'game', 'localPicks', 'community', 'creator', 'clips']);
export const hasClipsDoor = (screen: ScreenKey): boolean => OVER.has(screen);

export interface ClipsWay {
  /** The clips are on screen, so the button is for posting one. */
  posting: boolean;
  onPress: () => void;
}

const name = (posting: boolean) => (posting
  ? t({ en: 'Post a clip', th: 'ลงคลิป', zh: '发布短片' })
  : t({ en: 'Watch clips', th: 'ดูคลิป', zh: '观看短片' }));
const word = (posting: boolean) => (posting
  ? t({ en: 'Post', th: 'ลงคลิป', zh: '发布' })
  : t({ en: 'Clips', th: 'ดูคลิป', zh: '短片' }));

const mark = (posting: boolean, size: number, ink: string) => (posting
  ? <Plus size={size} color={ink} strokeWidth={3} />
  : <Play size={size - 2} color={ink} fill={ink} strokeWidth={2} />);

export function ClipsDoor({ posting, onPress }: ClipsWay) {
  return (
    <View style={styles.strip}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={name(posting)}
        style={({ pressed }) => [styles.disc, { backgroundColor: pressed ? PRESSED : BLUE, transform: [{ scale: pressed ? 0.95 : 1 }] }]}
      >
        {mark(posting, 22, '#FFFFFF')}
        <Label size={10} tracking={0} colour="#FFFFFF" numberOfLines={1} style={{ fontWeight: '700', textTransform: 'none' }}>{word(posting)}</Label>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  /*
    As tall as the button and taking up no room: the margins give back all of
    it. Not `position: absolute` inside the bar, because Android hears no press
    outside the bounds of the parent.
  */
  strip: { height: SIZE, marginTop: -CLIPS_DOOR_RISE, marginBottom: -ON_THE_BAR, alignItems: 'center', zIndex: 2, pointerEvents: 'box-none' },
  disc: {
    width: SIZE, height: SIZE, borderRadius: SIZE / 2, borderWidth: 3, borderColor: '#FFFFFF',
    alignItems: 'center', justifyContent: 'center', gap: 1,
    ...platformShadow('0 4px 14px rgba(0, 48, 99, 0.3)', { shadowColor: '#003063', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 14, elevation: 9 }),
  },
});

/** The same thing on a wide screen, at the head of the rail. */
export function ClipsOnRail({ expanded, posting, onPress }: ClipsWay & { expanded: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={name(posting)}
      style={({ pressed }) => ({
        minHeight: 48, marginBottom: 14, borderRadius: 18, paddingHorizontal: expanded ? 14 : 0,
        flexDirection: expanded ? 'row' : 'column', alignItems: 'center', justifyContent: 'center', gap: expanded ? 8 : 2,
        borderWidth: 1.5, borderColor: BLUE, backgroundColor: pressed ? color.brandSoft : '#FFFFFF',
      })}
    >
      {mark(posting, 20, BLUE)}
      <Label size={expanded ? 11 : 10} tracking={0.02} colour={BLUE} style={{ fontWeight: '700' }}>
        {expanded ? name(posting) : word(posting)}
      </Label>
    </Pressable>
  );
}
