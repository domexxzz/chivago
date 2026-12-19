/**
 * The deck, drawn, and a seat tapped on it. The plan and what a pick is worth
 * are in `packages/core/src/boat-seats.ts`.
 *
 * Closed until asked for: picking is optional, and 78 seats above the button
 * would push the thing most people came for off the screen.
 */
import React from 'react';
import { Pressable, View } from 'react-native';
import { Armchair, ChevronDown, ChevronUp } from 'lucide-react-native';
import { DECKS, SEAT_ROWS, SEAT_SIDES, saySeat, seatId, type Deck } from '@chivago/core';
import { Body, Label } from '../../components/Type.tsx';
import { color } from '../../theme/index.ts';
import { t } from '../../i18n/locale.ts';

const ROWS = Array.from({ length: SEAT_ROWS }, (_, i) => i + 1);
const SEAT_HEIGHT = 40;

/** Tapping a chosen seat drops it. One seat too many drops the earliest pick. */
export const togglePick = (picks: readonly string[], id: string, party: number): string[] =>
  picks.includes(id) ? picks.filter((p) => p !== id) : [...picks, id].slice(-party);

export function SeatPicker({ taken, picks, party, onPicks }: {
  taken: readonly string[]; picks: readonly string[]; party: number; onPicks: (ids: string[]) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const [deck, setDeck] = React.useState<Deck>('lower');
  const Chevron = open ? ChevronUp : ChevronDown;
  const title = t({ en: 'Pick the seats you would like', th: 'เลือกที่นั่งที่อยากได้', zh: '选择想要的座位' });

  return (
    <View style={{ marginTop: 14 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        style={({ pressed }) => ({
          flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, borderRadius: 16, paddingHorizontal: 14,
          paddingVertical: 8, backgroundColor: pressed ? color.brandSoft : color.bg, borderWidth: 1, borderColor: color.neutral300,
        })}
      >
        <Armchair size={18} color={color.brand} strokeWidth={2.2} />
        <View style={{ flex: 1 }}>
          <Body size={14} colour={color.text}>{title}</Body>
          <Body size={13} colour={color.neutral700}>
            {picks.length > 0
              ? picks.map((id) => t(saySeat(id))).join(' · ')
              : t({ en: 'Optional', th: 'ไม่เลือกก็ได้', zh: '可不选' })}
          </Body>
        </View>
        <Chevron size={18} color={color.neutral700} strokeWidth={2.2} />
      </Pressable>

      {open ? (
        <View style={{ marginTop: 12 }}>
          <Body size={13} colour={color.neutral700}>
            {t({
              en: 'The boat is not keeping these seats for you. If somebody is already sitting there, take a free one. Seat names are ours and are not painted on the boat.',
              th: 'เรือยังไม่ได้กันที่นั่งนี้ไว้ให้ ถ้ามีคนนั่งอยู่แล้วให้เลือกที่ว่างแทน ชื่อที่นั่งเป็นของแอป ไม่มีติดไว้บนเรือ',
              zh: '船方并未为您保留这些座位。如已有人就座，请另选空位。座位编号由本应用编写，船上没有标示。',
            })}
          </Body>
          <DeckTabs deck={deck} onDeck={setDeck} />
          <Label size={11} colour={color.neutral700} style={{ textAlign: 'center', marginTop: 12 }}>
            {t({ en: 'Front of the boat', th: 'หัวเรือ', zh: '船头' })}
          </Label>
          <View style={{ gap: 5, marginTop: 8, width: '100%', maxWidth: 360, alignSelf: 'center' }}>
            {ROWS.map((row) => (
              <View key={row} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                {SEAT_SIDES.map((side, i) => (
                  <React.Fragment key={side[0]}>
                    {/* The aisle, which is also the only place the row number fits. */}
                    {i > 0 ? <Body size={13} colour={color.neutral700} style={{ width: 24, textAlign: 'center' }}>{String(row)}</Body> : null}
                    {side.map((letter) => {
                      const id = seatId(deck, row, letter);
                      return (
                        <Seat
                          key={id} id={id} letter={letter} taken={taken.includes(id)} chosen={picks.includes(id)}
                          onPress={() => onPicks(togglePick(picks, id, party))}
                        />
                      );
                    })}
                  </React.Fragment>
                ))}
              </View>
            ))}
          </View>
          <Body size={13} colour={color.neutral700} style={{ marginTop: 10, textAlign: 'center' }}>
            {t({
              en: '✓ yours · ✕ picked by somebody in this app',
              th: '✓ ที่คุณเลือก · ✕ มีคนในแอปเลือกแล้ว',
              zh: '✓ 您选的 · ✕ 已被本应用其他用户选择',
            })}
          </Body>
        </View>
      ) : null}
    </View>
  );
}

function DeckTabs({ deck, onDeck }: { deck: Deck; onDeck: (d: Deck) => void }) {
  return (
    <View accessibilityRole="tablist" style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
      {DECKS.map((d) => {
        const on = d === deck;
        const name = d === 'lower'
          ? t({ en: 'Lower deck', th: 'ชั้นล่าง', zh: '下层' })
          : t({ en: 'Upper deck', th: 'ชั้นบน', zh: '上层' });
        return (
          <Pressable
            key={d} accessibilityRole="tab" accessibilityLabel={name} accessibilityState={{ selected: on }}
            onPress={() => onDeck(d)}
            style={{
              flex: 1, minHeight: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center',
              backgroundColor: on ? color.brand : color.bg, borderWidth: 1, borderColor: on ? color.brand : color.neutral300,
            }}
          >
            <Body size={14} colour={on ? color.surface : color.text}>{name}</Body>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A mark as well as a colour, so the state does not depend on seeing the colour. */
function Seat({ id, letter, taken, chosen, onPress }: {
  id: string; letter: string; taken: boolean; chosen: boolean; onPress: () => void;
}) {
  const name = saySeat(id);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={taken
        ? t({ en: `${name.en}, taken`, th: `${name.th} มีคนเลือกแล้ว`, zh: `${name.zh}，已被选` })
        : t(name)}
      accessibilityState={{ disabled: taken, selected: chosen }}
      disabled={taken}
      onPress={onPress}
      style={{
        flex: 1, height: SEAT_HEIGHT, borderRadius: 10, alignItems: 'center', justifyContent: 'center', borderWidth: 1,
        backgroundColor: chosen ? color.brand : taken ? color.neutral200 : color.bg,
        borderColor: chosen ? color.brand : color.neutral300,
      }}
    >
      <Body size={14} colour={chosen ? color.surface : taken ? color.neutral700 : color.text}>
        {chosen ? '✓' : taken ? '✕' : letter}
      </Body>
    </Pressable>
  );
}
