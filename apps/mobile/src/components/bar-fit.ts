/**
 * WHO YIELDS WHEN THE TOP BAR DOES NOT FIT, AND IN WHAT ORDER.
 *
 * `TopBar.tsx` states the budget: four controls in one row, and only the area's
 * name has unbounded length, so without a rule the name silently absorbs every
 * pixel the row is over. That file fixed the 375pt case by taking width back
 * out of the other controls. It did not say what happens below 375 - and the
 * budget landed exactly on the floor there, so every narrower phone was over.
 * On a 360pt Android, which is the common size rather than an edge one, the
 * name was reading "Koh Sic…".
 *
 * A LADDER, NOT A SECOND NUMBER. One more breakpoint would move the cliff
 * rather than remove it. These are the rungs, cheapest first, each giving up
 * the thing whose absence costs the reader least at the width where it must:
 *
 *   below 375 (NARROW_PHONE)  the weather mark drops its temperature face
 *   below 344 (TIGHT_PHONE)   the language pill drops its word, and the gap
 *                             between controls gives up a point
 *
 * NOTHING ON THE LADDER TAKES INFORMATION AWAY, it only moves it one tap off
 * the bar: the temperature is in the sheet the mark opens, the language is
 * spelled out in the list the pill opens, and both spoken labels are unchanged
 * at every width. The band under the bar still draws itself for a warning or a
 * reading that could not be taken, so nothing that changes what somebody does
 * next depends on the face being there.
 *
 * THIS FILE IMPORTS NOTHING, on purpose. The mark lives in `WeatherAction.tsx`
 * and the row in `TopBar.tsx`; each has to know the rung it is on, and a rule
 * kept in either one of them would have the two files importing each other.
 */

/** The narrowest phone the full row is laid out for. */
export const NARROW_PHONE = 375;
/** Below this the row sheds a second rung. */
export const TIGHT_PHONE = 344;

/**
 * A WIDTH NOBODY HAS MEASURED YET IS NOT A NARROW PHONE.
 *
 * `useWindowDimensions` reports 0 before the first layout, and every rung
 * below is written as "narrower than", so a bare comparison puts an unmeasured
 * bar on the bottom rung: the language word would be absent for a frame on
 * every device and then appear, which reads as a glitch rather than as a
 * phone. Treating a missing measurement as the most extreme value it could
 * have is the same mistake as reading an unreadable date as "a long time ago".
 *
 * So the rungs are only ever applied to a width somebody has actually
 * measured. Unknown gets the roomy row, which is what nearly every phone
 * resolves to a frame later anyway.
 */
const measured = (width: number): boolean => Number.isFinite(width) && width > 0;

/** The gap between the bar's controls. They are bordered pills; 3 still reads. */
export const BAR_GAP = 4;
export const TIGHT_BAR_GAP = 3;
export const topBarGap = (width: number): number =>
  (measured(width) && width < TIGHT_PHONE ? TIGHT_BAR_GAP : BAR_GAP);

/**
 * Whether the weather mark wears a temperature beside its icon.
 *
 * The first rung, because this face is the one thing in the row that is purely
 * a readout. `WeatherPill` already gave up the word "Alert" here for the same
 * budget, on the same reasoning: the band says it in full sentences and the
 * spoken label still opens with it.
 */
export const topBarShowsMarkFace = (width: number): boolean =>
  !measured(width) || width >= NARROW_PHONE;

/**
 * Whether the language pill says which language it is in.
 *
 * The second rung, and the reluctant one. `TopBar.tsx` argues that the
 * language is a word and not a flag, because a flag names a country and a
 * language is not a country's. A globe names no country either, so dropping
 * the word does not reopen that: what is lost is a glance, not a claim, and
 * the list behind the pill spells all three out.
 */
export const topBarShowsLanguageWord = (width: number): boolean =>
  !measured(width) || width >= TIGHT_PHONE;
