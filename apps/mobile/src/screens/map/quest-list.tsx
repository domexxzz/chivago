/** Quests as rows to press: all of them in the sheet, or the ones at the pin that was tapped. */

import { Pressable, View } from 'react-native';
import { ChevronRight } from 'lucide-react-native';
import type { Quest } from '@chivago/core';
import { color, gutter } from '../../theme/index.ts';
import { Body } from '../../components/Type.tsx';
import { t } from '../../i18n/locale.ts';
import { ErrorState, LoadingState } from '../../components/States.tsx';

const reward = (quest: Quest): string => (quest.rewardExp != null
  ? `+${quest.rewardExp} XP`
  : `+${quest.rewardPoints} ${quest.rewardCurrency === 'green' ? 'G' : 'T'}`);

export function QuestList({ quests, onOpen }: { quests: readonly Quest[]; onOpen: (id: string) => void }) {
  return (
    <View style={{ paddingHorizontal: gutter }}>
      {quests.map((quest) => (
        <Pressable
          key={quest.id}
          onPress={() => onOpen(quest.id)}
          accessibilityRole="button"
          accessibilityLabel={`${t(quest.name)}, ${reward(quest)}`}
          style={({ pressed }) => ({
            minHeight: 60, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 12,
            borderTopWidth: 1, borderTopColor: color.neutral300, opacity: pressed ? 0.7 : 1,
          })}
        >
          <View style={{ flex: 1, minWidth: 0 }}>
            <Body size={14} style={{ fontWeight: '700' }}>{t(quest.name)}</Body>
            <Body size={13} colour={color.neutral700}>{`${t(quest.where)} · ${t(quest.duration)}`}</Body>
          </View>
          <Body size={13} colour={color.neutral800} style={{ fontWeight: '700' }}>{reward(quest)}</Body>
          <ChevronRight size={20} color={color.brand} />
        </Pressable>
      ))}
    </View>
  );
}

/**
 * The quests tab of the sheet: the list, with whatever the fetch is doing.
 *
 * It sits here rather than in `MapScreen` because it is three lines that
 * always travel together - a spinner, a retry, and the rows - and because
 * the screen's own file is held to a line count that may only fall.
 */
export function MapQuestBody({ quests, questsHere, onOpen }: {
  quests: { loading: boolean; error: string | null; reload: () => void };
  questsHere: readonly Quest[];
  onOpen: (id: string) => void;
}) {
  return (
    <>
      {quests.loading ? <LoadingState /> : null}
      {quests.error ? <ErrorState message={quests.error} onRetry={quests.reload} /> : null}
      <QuestList quests={questsHere} onOpen={onOpen} />
    </>
  );
}
