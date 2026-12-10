import React from 'react';
import { Text, View } from 'react-native';
import { isHighScore, type ScoredPlace } from '@chivago/core';
import { color, onFill } from '../theme/index.ts';
import { ChivarIcon, chivarIconUri, placeIconName, type ChivarIconName } from './ChivarIcon.tsx';

/** Category colours shared by every map implementation. */
const PLACE_COLOURS: Record<ChivarIconName, string> = {
  malePlayer: '#2E7BCB', femalePlayer: '#2E7BCB',
  quest: '#D99400', questNew: '#D99400', questInProgress: '#2E7BCB', questCompleted: '#16806D', questLocked: '#66788A', questNewClue: '#D99400',
  culture: '#B15D99', game: '#D65A6F', food: '#F47A1F', otop: '#8B5BCB', workshop: '#B86B32',
  eco: '#16806D', viewpoint: '#7657D5', pier: '#168DA8', transport: '#008F9C', hospital: '#2E7BCB',
  toilet: '#486581', info: '#486581', treasure: '#D99400',
};

export function placeMarkerVisual(place: Pick<ScoredPlace, 'id' | 'name' | 'layer'> & { meta?: string; tags?: readonly string[] }) {
  const icon = placeIconName(place);
  return { icon, colour: PLACE_COLOURS[icon] };
}

export function placeMarkerHtml(place: Pick<ScoredPlace, 'id' | 'name' | 'layer'> & { meta?: string; tags?: readonly string[] }): string {
  const { icon } = placeMarkerVisual(place);
  const uri = chivarIconUri(icon).replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  return `<img src="${uri}" alt="" aria-hidden="true">`;
}

/*
  THE PIN WEARS ITS SCORE. The category mark says what a place is; the badge
  on its shoulder says whether it is worth the trip, which used to be only in
  the pin's spoken label. Coloured by the one rule every score uses
  (`isHighScore`): the accent and its own ink at or over the line, the plain
  surface under it, so green on the map means what green means elsewhere.
*/
export function placeScoreVisual(score: number) {
  const high = isHighScore(score);
  return high
    ? { high, fill: color.accent, ink: onFill.accent }
    : { high, fill: color.surface, ink: color.text };
}

/** The score as the badge prints it: a whole number, or a dash when there is none. */
const scoreText = (score: number) => (Number.isFinite(score) ? String(Math.round(score)) : '–');

/** The browser maps' badge. Hidden from screen readers: the pin's label already says the score. */
export function placeScoreHtml(place: Pick<ScoredPlace, 'healthyScore'>): string {
  const text = scoreText(place.healthyScore);
  const high = Number.isFinite(place.healthyScore) && placeScoreVisual(Math.round(place.healthyScore)).high;
  return `<span class="cg-score${high ? ' cg-score-high' : ''}" aria-hidden="true">${text}</span>`;
}

/** The badge's rules, shared by both browser maps so they cannot drift apart. */
export const PLACE_SCORE_CSS = `
.cg-score{position:absolute;z-index:2;top:-5px;right:-9px;min-width:24px;height:18px;padding:0 5px;box-sizing:border-box;
  border-radius:9px;border:1.5px solid ${color.neutral300};background:${color.surface};color:${color.text};
  font:800 11px/15px system-ui,sans-serif;text-align:center;font-variant-numeric:tabular-nums;pointer-events:none;
  box-shadow:0 2px 4px rgba(8,26,48,.28)}
.cg-score.cg-score-high{border-color:${onFill.accent};background:${color.accent};color:${onFill.accent}}
`;

/** The category pin used by the native/SVG fallback map. */
export function PlaceMapMarker({ place }: { place: ScoredPlace }) {
  const visual = placeMarkerVisual(place);
  const badge = placeScoreVisual(Math.round(place.healthyScore));
  return (
    <View style={{ width: 46, height: 51, alignItems: 'center' }}>
      <View style={{
        position: 'absolute', top: 33, width: 14, height: 14,
        backgroundColor: visual.colour, borderRightWidth: 2.5, borderBottomWidth: 2.5,
        borderColor: '#FFFFFF', transform: [{ rotate: '45deg' }],
      }} />
      <View style={{
        width: 42, height: 42, borderRadius: 21, backgroundColor: visual.colour,
        borderWidth: 3, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center',
        shadowColor: '#082A46', shadowOpacity: 0.34, shadowRadius: 5, shadowOffset: { width: 0, height: 3 },
        elevation: 5,
      }}>
        <ChivarIcon name={visual.icon} size={28} />
      </View>
      <View
        testID="place-score"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={{
          position: 'absolute', top: -5, right: -9, minWidth: 24, height: 18, paddingHorizontal: 5,
          borderRadius: 9, borderWidth: 1.5, borderColor: badge.high ? badge.ink : color.neutral300,
          backgroundColor: badge.fill, alignItems: 'center', justifyContent: 'center',
        }}
      >
        <Text style={{ color: badge.ink, fontSize: 11, lineHeight: 14, fontWeight: '800' }}>{scoreText(place.healthyScore)}</Text>
      </View>
    </View>
  );
}
