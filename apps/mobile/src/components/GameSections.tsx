/**
 * The row at the top of the Game tab: games, quests, party and what has been
 * collected. The first three are parts of one page (`MissionsScreen`) and
 * Collect is a page of its own (`GameScreen`), so both pages wear this row and
 * each is one press from the other.
 */

import React from 'react';
import { Image, Pressable, View, useWindowDimensions, type ImageSourcePropType } from 'react-native';
import { strings } from '@chivago/core';

import collectTabIcon from '../../assets/menu/menu-my-backpack-v2.png';
import gamesTabIcon from '../../assets/party/05-game-controller.webp';
import questsTabIcon from '../../assets/party/03-quest-scroll.webp';
import partyTabIcon from '../../assets/party/04-party-group.webp';
import { areaWords } from '../i18n/area-words.ts';
import { t } from '../i18n/locale.ts';
import { useArea } from '../state/area.ts';
import { color, onFill, shadow } from '../theme/index.ts';
import { Heading } from './Type.tsx';

/** A part of the Game page itself. */
export type GameSection = 'games' | 'quests' | 'party';

/** Under this the icon stands over its word: four of them side by side do not fit a phone. */
const ROOMY = 600;

export function GameSections({
  value, onSection, onOpenCollect, expanded = false,
}: {
  value: GameSection | 'collect';
  onSection: (section: GameSection) => void;
  /** Left out, there is no Collect in the row. */
  onOpenCollect?: () => void;
  expanded?: boolean;
}) {
  const area = useArea();
  const { width } = useWindowDimensions();
  const roomy = width >= ROOMY;
  const options: { key: GameSection | 'collect'; label: string; hint: string; icon: ImageSourcePropType; open: () => void }[] = [
    {
      key: 'games',
      label: 'Games',
      hint: t({ en: 'Mini-games you can play anytime', th: 'มินิเกมที่เล่นได้ทุกเวลา', zh: '随时可玩的小游戏' }),
      icon: gamesTabIcon,
      open: () => onSection('games'),
    },
    {
      key: 'quests',
      label: 'Quests',
      hint: t(areaWords(area).questsHint),
      icon: questsTabIcon,
      open: () => onSection('quests'),
    },
    {
      key: 'party',
      label: 'Party',
      hint: t({ en: 'Travel and complete quests with friends', th: 'เดินทางและทำเควสกับเพื่อน', zh: '与朋友同行并完成任务' }),
      icon: partyTabIcon,
      open: () => onSection('party'),
    },
    ...(onOpenCollect ? [{
      key: 'collect' as const,
      label: t(strings.tabs.game),
      hint: t({ en: 'Your travel friends and collections', th: 'เพื่อนร่วมทางและคอลเลกชันของคุณ', zh: '你的旅伴与收藏' }),
      icon: collectTabIcon,
      open: onOpenCollect,
    }] : []),
  ];

  return (
    <View
      accessibilityRole="tablist"
      style={{
        width: '92%',
        maxWidth: expanded ? 1180 : 760,
        alignSelf: 'center',
        flexDirection: 'row',
        gap: roomy ? 10 : 8,
        paddingTop: 18,
        paddingBottom: 4,
      }}
    >
      {options.map((option) => {
        const active = option.key === value;
        return (
          <Pressable
            key={option.key}
            onPress={() => { if (!active) option.open(); }}
            accessibilityRole="tab"
            accessibilityLabel={option.label}
            accessibilityHint={option.hint}
            aria-selected={active}
            style={({ pressed }) => [
              shadow.card,
              {
                flex: 1,
                minWidth: 0,
                minHeight: 50,
                paddingHorizontal: roomy ? 16 : 4,
                paddingVertical: roomy ? 0 : 8,
                flexDirection: roomy ? 'row' : 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: roomy ? 8 : 3,
                borderRadius: 18,
                backgroundColor: active ? color.brand : color.surface,
                borderWidth: 1,
                borderColor: active ? color.brand : '#CBE7F0',
                opacity: pressed ? 0.86 : 1,
              },
            ]}
          >
            <Image source={option.icon} resizeMode="contain" style={{ width: 30, height: 30 }} />
            <Heading size={roomy ? 15 : 13} numberOfLines={1} colour={active ? onFill.brand : color.text}>{option.label}</Heading>
          </Pressable>
        );
      })}
    </View>
  );
}
