/**
 * The round button in the middle of the bar: the way to everybody's clips,
 * and once there, the way to post one.
 *
 * ONE BUTTON, TWO STATES, ONE PLACE. Pressed anywhere in the app it opens the
 * clips, ready to swipe. On the clips it stays where it was and turns into the
 * plus, so somebody who came to post presses the same spot twice and somebody
 * who came to watch is never asked what they want to upload.
 *
 * IT IS NOT A TAB: it opens a page over the one the reader is on, and no tab
 * is lit for it. `TabBar` draws the dip it stands in.
 */

import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Play, Plus } from 'lucide-react-native';

import { t } from '../i18n/locale.ts';
import type { ScreenKey } from '../state/store.tsx';
import { color, platformShadow } from '../theme/index.ts';
import { Label } from './Type.tsx';
import { DIP, DISC, RISE } from './tab-bar-shape.ts';

const BLUE = '#005BBB';
const PRESSED = '#004A99';
/** Across the button where it sits inside a straight bar, over its word. */
const SEATED = 38;

/** From the foot of the page, which runs on under the dip, to the top of the button standing in it. */
export const CLIPS_DOOR_RISE = RISE + DIP;
/** What a page under it leaves empty at its foot, so the last line can be scrolled clear. */
export const CLIPS_DOOR_CLEAR = CLIPS_DOOR_RISE + 16;

/**
 * The screens it stands up over. A list of where it does, not of where it does
 * not: a new screen with a Pay button at its foot must not find this on top.
 * The map is left out on purpose, because its sheet, and the card of the pin
 * that was tapped, are at exactly this height.
 */
const OVER: ReadonlySet<ScreenKey> = new Set<ScreenKey>(['home', 'quests', 'game', 'localPicks', 'community', 'creator', 'clips']);
export const raisesClipsDoor = (screen: ScreenKey): boolean => OVER.has(screen);

export interface ClipsWay {
  /** The clips are on screen, so the button is for posting one. */
  posting: boolean;
  onPress: () => void;
}

/*
  THE FEATURE IS CALLED SPARKS, and the name is Latin in all three languages.

  That follows Gashapon, the other door whose name is the product's own word
  rather than a description of it: translating it would make two names for one
  thing and the Thai or Chinese reader would not recognise what anybody else
  calls it. The verb around it stays in the reader's language - "ดู Sparks",
  "观看 Sparks" - because that part IS a description.
*/
const name = (posting: boolean) => (posting
  ? t({ en: 'Post a Spark', th: 'ลง Spark', zh: '发布 Spark' })
  : t({ en: 'Watch Sparks', th: 'ดู Sparks', zh: '观看 Sparks' }));
const word = (posting: boolean) => (posting
  ? t({ en: 'Post', th: 'ลง Spark', zh: '发布' })
  : t({ en: 'Sparks', th: 'Sparks', zh: 'Sparks' }));

const mark = (posting: boolean, size: number, ink: string) => (posting
  ? <Plus size={size} color={ink} strokeWidth={3} />
  : <Play size={size - 2} color={ink} fill={ink} strokeWidth={2} />);

/** Drawn by `TabBar`, in a column that starts `over` above the bar's straight edge. */
export function ClipsDoor({ posting, onPress, raised, over }: ClipsWay & { raised: boolean; over: number }) {
  const size = raised ? DISC : SEATED;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={name(posting)} style={[styles.door, { paddingTop: raised ? 0 : over + 5 }]}>
      {({ pressed }) => (
        <>
          <View style={[styles.disc, raised ? styles.standing : null, { width: size, height: size, borderRadius: size / 2, backgroundColor: pressed ? PRESSED : BLUE, transform: [{ scale: pressed ? 0.95 : 1 }] }]}>
            {mark(posting, raised ? 26 : 20, '#FFFFFF')}
          </View>
          <Label size={10} tracking={0.02} colour={BLUE} numberOfLines={1} style={styles.word}>{word(posting)}</Label>
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  door: { width: DISC + 8, height: '100%', alignItems: 'center' },
  disc: { alignItems: 'center', justifyContent: 'center' },
  standing: platformShadow('0 4px 12px rgba(0, 48, 99, 0.28)', { shadowColor: '#003063', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.28, shadowRadius: 12, elevation: 8 }),
  /** On the same line as the words under the tabs. */
  word: { position: 'absolute', bottom: 13, width: '100%', textAlign: 'center', fontWeight: '700', textTransform: 'none' },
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
        {/*
          THE SHORT WORD WHETHER THE RAIL IS OPEN OR SHUT.

          Expanded, this printed the whole phrase - "ดู Sparks", "Watch
          Sparks" - so the rail and the floating button called the same door
          two different things, and the Thai read as a sentence where every
          other rail entry is a name. The verb is still on
          `accessibilityLabel` above, which is where a screen reader wants it
          and where the width does not matter.
        */}
        {word(posting)}
      </Label>
    </Pressable>
  );
}
