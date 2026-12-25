/**
 * Three places to go in this area, nearest first once there is a position,
 * and "See all" to the map for the rest.
 *
 * THREE, NOT ALL OF THEM. This was a sideways rail of every place and every
 * service in the area - twenty-four cards on Ko Sichang - with a filter over
 * it, which made Home a contents page (UX review item 5). The map lists every
 * place and the Local Picks tab lists every service, so Home only has to
 * answer "where now?", and three answers fit on a phone without scrolling
 * sideways to find the fourth.
 *
 * NOT A HOSPITAL. A hospital is somewhere to be taken, not somewhere to go,
 * and on Ko Sichang it was second in the rail. It is left out by its own
 * kind - the word its meta line starts with, the one its row would wear -
 * and not by layer: the Safe layer also holds Chaweng beach and three
 * university libraries. It still counts in the area's average and it is
 * still on the map; it is only left out of the answer to "where now?".
 *
 * THE ORDER IS THE ONE THE HEAD NAMES. No opening hours, timetables or
 * weather go into it, because places carry none of the first two and a rule
 * that read the third would be a recommendation with no basis
 * (docs/73-a-placement-is-not-a-recommendation.md). Pinned first, then
 * nearest; with no position, the server's order, and the head says nothing.
 *
 * ABOVE THEM, ONE MORE: the place that has gone longest without a check-in
 * (`waiting-place.tsx`), under a head of its own because it is chosen by a
 * different rule. The list then leaves it out, so no place is offered twice.
 */

import React from 'react';
import { Image, Pressable, View } from 'react-native';
import { featuredFirst, hasFeatured, nearestFirst, placeToCallOn, strings, type ScoredPlace } from '@chivago/core';
import { photoUri } from '../../api/photos.ts';
import { useHere } from '../../state/here.ts';
import { color, gutter } from '../../theme/index.ts';
import { Body } from '../../components/Type.tsx';
import { t } from '../../i18n/locale.ts';
import { type Async } from './summary.ts';
import { PlaceRow, placeKind } from './cards.tsx';
import { SectionHead } from './sections.tsx';
import { WaitingPlace } from './waiting-place.tsx';

/** How many places Home offers. The map has the rest. */
export const PLACES_ON_HOME = 3;

/** Kinds of place that are somewhere to be taken rather than somewhere to go. */
const NOT_AN_OUTING = new Set(['Hospital']);

/**
 * What the list is actually ordered by, said plainly.
 *
 * A pinned place sits ahead of the distance order (featured.ts), so once one
 * is in the list the head must stop claiming it is simply nearest-first.
 * Without a position there is no distance order to name at all, so only the
 * pin is worth saying; with neither, the head says nothing rather than
 * naming an order it cannot vouch for.
 */
function noteForOrder(pinned: boolean, located: boolean): string | undefined {
  if (pinned) return t(located ? strings.place.featuredThenNearest : strings.place.featuredFirstOnly);
  return located ? t(strings.place.nearestFirst) : undefined;
}

/** The places Home offers, in the order it offers them. Pure, so it is tested without a screen. */
export function placesToGo(places: ScoredPlace[], here: Parameters<typeof nearestFirst>[1]): ScoredPlace[] {
  const goable = places.filter((p) => !NOT_AN_OUTING.has(placeKind(p)));
  return featuredFirst(nearestFirst(goable, here)).slice(0, PLACES_ON_HOME);
}

export function Places({
  places, now, mayInvite, onOpenMap, onOpenPlace,
}: {
  places: Async<ScoredPlace[]>;
  now: Date;
  /** False on a campus, and unless the weather warnings were checked and none is out: not the day to send people somewhere with few others. */
  mayInvite: boolean;
  onOpenMap: () => void; onOpenPlace: (id: string) => void;
}) {
  const served = places.data ?? [];
  // ONE position for the whole list. A row that asked for its own would take
  // a fix per place, and the list would answer the same question three times.
  const here = useHere();
  const waiting = mayInvite ? placeToCallOn(served, { now, here }) : null;
  const list = React.useMemo(() => placesToGo(served.filter((p) => p.id !== waiting?.id), here), [served, here, waiting?.id]);
  const pinned = React.useMemo(() => hasFeatured(list), [list]);

  // Warm the photographs of the places offered while there is signal: the
  // place screen opens off the cache, not off a stalled request.
  React.useEffect(() => {
    for (const p of list) if (p.photo) void Image.prefetch(photoUri(p.photo.url)).catch(() => {});
  }, [list]);

  return (
    <>
    {waiting ? <WaitingPlace place={waiting} here={here} onOpen={() => onOpenPlace(waiting.id)} /> : null}
    <View style={{ paddingTop: 26 }}>
      <SectionHead
        en="Places in this area"
        th="สถานที่ในพื้นที่นี้"
        zh="这一带的地点"
        note={noteForOrder(pinned, here !== null)}
        onSeeAll={onOpenMap}
      />
      {places.error ? (
        <Pressable onPress={places.reload} accessibilityRole="button" style={{ paddingHorizontal: gutter, minHeight: 44, justifyContent: 'center' }}>
          <Body size={13} colour={color.coral}>
            {t({ en: 'Could not load places. Try again.', th: 'โหลดสถานที่ไม่สำเร็จ · ลองใหม่', zh: '地点加载失败 · 请重试' })}
          </Body>
        </Pressable>
      ) : places.loading && list.length === 0 ? (
        <Body size={13} style={{ paddingHorizontal: gutter }}>{t({ en: 'Loading this area…', th: 'กำลังโหลดข้อมูลในพื้นที่...', zh: '正在加载这一带的信息…' })}</Body>
      ) : list.length === 0 ? (
        <Body colour={color.neutral700} style={{ padding: 24, marginHorizontal: gutter, borderRadius: 20, backgroundColor: color.surface, borderWidth: 1, borderColor: color.neutral200, textAlign: 'center' }}>
          {t({ en: 'No places in this area yet.', th: 'ยังไม่มีสถานที่ในพื้นที่นี้', zh: '这一带还没有地点。' })}
        </Body>
      ) : (
        <View style={{ paddingHorizontal: gutter, gap: 10 }}>
          {list.map((p) => <PlaceRow key={p.id} place={p} here={here} onPress={() => onOpenPlace(p.id)} />)}
        </View>
      )}
    </View>
    </>
  );
}
