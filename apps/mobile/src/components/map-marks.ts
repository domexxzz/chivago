/**
 * The marks both web maps hang on the ground: quests, bus stops, piers,
 * trash traps and a fair's lots.
 *
 * ONE PLACE, SO THE TWO MAPS CANNOT DRIFT APART. The 3D island map
 * (`TerrainMap`) drew these first; the flat satellite map (`FlatSatelliteMap`)
 * drew none of them, so switching from "Map 3D" to "Map 2D" lost every quest
 * and pier on Ko Sichang. Both now build each mark here - the same element,
 * the same label, the same tap - and only decide WHERE it goes themselves.
 *
 * Every builder returns a bare element and leaves the `Marker` to the map:
 * the anchor, the fan-out offset and the bookkeeping a map keeps on its marks
 * are the map's business, and differ between the two.
 */

import {
  pierName, sayCaught, strings,
  type Bilingual, type FairLot, type Quest, type QuestProgress, type piersIn, type trapsIn,
} from '@chivago/core';
import { color, onFill } from '../theme/index.ts';
import { t } from '../i18n/locale.ts';
import { chivarIconUri } from './ChivarIcon.tsx';
import { zoneTone } from './fair-tones.ts';
import { questMark } from './terrain-style.ts';

export type Pier = ReturnType<typeof piersIn>[number];
export type Trap = ReturnType<typeof trapsIn>[number];
export interface BusStop { id: string; name: Bilingual | null; lat: number; lng: number; route: string }

/**
 * Text on its way into innerHTML.
 *
 * The names are our own data, not a stranger's, so nothing here is expected
 * to bite. But a mark is assembled as a STRING and handed to innerHTML, and
 * a place called "Bo Phut & Fisherman's" would come out broken even without
 * anyone being clever. Escaping is four characters of work and removes the
 * whole question.
 */
export function esc(text: string): string {
  return text.replace(/[&<>"]/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] ?? c));
}

/** The approved quest artwork, with the state still owned by server progress. */
export const questGlyph = (mark: 'open' | 'active' | 'done'): string => {
  const icon = mark === 'done' ? 'questCompleted' : mark === 'active' ? 'questInProgress' : 'questNew';
  return `<span class="cg-x" aria-hidden="true"><img src="${esc(chivarIconUri(icon))}" alt=""></span>`;
};

/**
 * A bus stop: small, quiet, and deliberately not a pin.
 *
 * The place pins carry a score and the quest marks carry a reward - both are
 * things to go and do. A stop is a fact about the pavement, so it is drawn
 * smaller than either and never competes for the eye. It is also not a
 * button: there is nothing behind it to open, and a control that does
 * nothing when pressed is worse than a mark that never invited the press.
 */
export const STOP_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true">
<rect x="4.5" y="3.5" width="15" height="13" rx="2.6" fill="none" stroke="#ffffff" stroke-width="2.1"/>
<path d="M4.5 10.2h15" stroke="#ffffff" stroke-width="2.1"/>
<circle cx="8.6" cy="19.4" r="1.7" fill="#ffffff"/>
<circle cx="15.4" cy="19.4" r="1.7" fill="#ffffff"/>
</svg>`;

/**
 * A pier (CHV-30). An anchor, drawn exactly as small as a bus stop.
 *
 * Same size and same weight as `STOP_SVG` above because it is the same KIND
 * of thing - a fact about the shore, not somewhere to go and do something -
 * and the paragraph above that one applies here word for word: it is a mark
 * and not a button, because there is nothing behind an individual pier to
 * open. The brand blue rather than the stop's deep teal is the only
 * difference, so that a pier is not mistaken for a bus stop at the water's
 * edge, which on a working pier is exactly where one would be.
 */
export const PIER_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true">
<circle cx="12" cy="5" r="2.4" fill="none" stroke="#ffffff" stroke-width="2"/>
<path d="M12 7.4V21" stroke="#ffffff" stroke-width="2.1" stroke-linecap="round"/>
<path d="M6.5 11.5h11" stroke="#ffffff" stroke-width="2.1" stroke-linecap="round"/>
<path d="M4 15.5a8 8 0 0 0 16 0" fill="none" stroke="#ffffff" stroke-width="2.1" stroke-linecap="round"/>
</svg>`;

/*
  A floating trash trap: a square net on the water line.

  Deliberately unlike PIER_SVG. The two sit on the same map a few hundred
  metres apart and a traveller who mistakes one for the other walks to the
  wrong side of a beach.
*/
export const TRAP_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true">
<rect x="4.5" y="4.5" width="15" height="12" rx="1.6" fill="none" stroke="#ffffff" stroke-width="2"/>
<path d="M4.5 10.5h15M12 4.5v12" stroke="#ffffff" stroke-width="1.4"/>
<path d="M3 20.2c1.8 0 1.8-1.5 3.6-1.5s1.8 1.5 3.6 1.5 1.8-1.5 3.6-1.5 1.8 1.5 3.6 1.5 1.8-1.5 3.6-1.5" fill="none" stroke="#ffffff" stroke-width="1.9" stroke-linecap="round"/>
</svg>`;

/**
 * The look of every mark above. Both maps put it in the page; the 3D map
 * adds its night glow and its full-screen rules on top, which is why those
 * stay in its own file.
 */
export const MAP_MARKS_CSS = `
.cg-approx-badge{position:absolute;z-index:2;top:-4px;right:-2px;width:18px;height:18px;border-radius:50%;
  background:${color.gold};color:#3b2a10;border:2px solid #fff;font:800 11px/14px system-ui,sans-serif;text-align:center}
.cg-quest{display:flex;flex-direction:column;align-items:center;cursor:pointer;border:0;background:none;padding:0;width:56px;font-family:'Noto Sans Thai','Leelawadee UI',system-ui,sans-serif}
.cg-ring{position:absolute;top:2px;left:50%;width:34px;height:34px;margin-left:-17px;border-radius:50%;
  border:3px solid #f2b531;opacity:.8;animation:cg-pulse 2.4s ease-out infinite;will-change:transform,opacity}
.cg-quest.cg-active .cg-ring{border-color:${color.brand};animation-duration:1.6s}
.cg-quest.cg-done .cg-ring{border-color:${color.accent};animation:none;opacity:.55;transform:scale(.9)}
.cg-x{width:38px;height:38px;overflow:hidden;display:flex;align-items:center;justify-content:center;filter:drop-shadow(0 3px 4px rgba(8,26,48,.45))}
.cg-x img{width:128px;height:128px;max-width:none;display:block;object-fit:contain}
.cg-tag{margin-top:-2px;padding:2px 6px;border-radius:8px;font-size:9.5px;font-weight:700;letter-spacing:.08em;white-space:nowrap;
  background:#3b2a10;color:#ffe9b3;box-shadow:0 2px 6px rgba(8,26,48,.35)}
.cg-quest.cg-active .cg-tag{background:${color.brand};color:${onFill.brand}}
.cg-quest.cg-done .cg-tag{background:${color.accent};color:${onFill.accent}}
.cg-quest.cg-untagged .cg-tag{display:none}
.cg-stop{display:flex;align-items:center;justify-content:center;width:22px;height:22px;border-radius:50%;
  background:${color.ctaDeep};border:2px solid #ffffff;box-shadow:0 2px 6px rgba(8,26,48,.4)}
.cg-stop svg{width:13px;height:13px;display:block}
.cg-pier{display:flex;align-items:center;justify-content:center;width:22px;height:22px;border-radius:50%;
  background:${color.brand};border:2px solid #ffffff;box-shadow:0 2px 6px rgba(8,26,48,.4)}
.cg-pier svg{width:13px;height:13px;display:block}
/* A trap is not a pier and must not read as one. They sit on the same map a
   few hundred metres apart: a square net in the accent green, against the
   round anchor in the brand blue the piers wear. */
.cg-trap{display:flex;align-items:center;justify-content:center;width:22px;height:22px;border-radius:6px;
  background:${color.accent};border:2px solid #ffffff;box-shadow:0 2px 6px rgba(8,26,48,.4)}
.cg-trap svg{width:13px;height:13px;display:block}
/*
  A fair's lots (docs/66): a dot per lot in its zone's colour, a hollow one for
  a free lot, and on the lot asked for, a label above. The label is a CHILD
  placed against the mark: the mark itself is MapLibre's to position.
*/
.cg-lot{pointer-events:none;font-family:'Noto Sans Thai','Leelawadee UI',system-ui,sans-serif}
.cg-lot i{display:block;width:12px;height:12px;border-radius:3px;background:var(--lot);border:2px solid #ffffff;box-shadow:0 1px 4px rgba(8,26,48,.45)}
.cg-lot.cg-lot-free i{background:#ffffff;border-color:var(--lot)}
.cg-lot.cg-lot-on i{width:20px;height:20px;border-radius:6px;box-shadow:0 0 0 3px ${color.brand},0 3px 10px rgba(8,26,48,.5)}
.cg-lot-tag{position:absolute;left:50%;bottom:calc(100% + 8px);transform:translateX(-50%);display:flex;align-items:center;gap:6px;
  padding:5px 9px;border-radius:10px;background:${color.surface};color:${color.text};font-size:13px;font-weight:700;white-space:nowrap;
  box-shadow:0 0 0 2px ${color.brand},0 3px 10px rgba(8,26,48,.4)}
.cg-lot-tag b{padding:1px 6px;border-radius:6px;background:var(--lot);color:#ffffff}
@keyframes cg-pulse{0%{transform:scale(.7);opacity:.9}100%{transform:scale(2.1);opacity:0}}
@media (prefers-reduced-motion: reduce){.cg-ring{animation:none}}
`;

/**
 * X marks the spot. A quest stands where the work is, with what it pays; the
 * ring pulses gold until you join it, blue while it is yours, and goes quiet
 * green once a host has verified - the only one of the three that has earned
 * the colour.
 */
export function questMarkEl(
  quest: Quest,
  progress: QuestProgress | undefined,
  onOpen?: (id: string) => void,
): HTMLButtonElement {
  const mark = questMark(progress);
  const el = document.createElement('button');
  el.type = 'button';
  el.className = `cg-quest cg-${mark}`;
  const reward = quest.rewardExp != null ? `${quest.rewardExp} XP` : t(strings.map.questPin(quest.rewardPoints));
  el.setAttribute('aria-label', `${t(quest.name)}, ${t(quest.where)}. ${reward}`);
  el.innerHTML = `<span class="cg-ring"></span>${questGlyph(mark)}<span class="cg-tag">${esc(quest.code)} · +${quest.rewardExp ?? quest.rewardPoints}${quest.rewardExp != null ? ' XP' : ''}</span>`;
  if (onOpen) el.addEventListener('click', () => onOpen(quest.id));
  return el;
}

/**
 * A mark that is a fact about the ground and not a control: `role="img"`
 * with what it is in the label, because a screen reader reading "button"
 * here would promise something to press.
 */
function factMark(className: string, label: string, svg: string): HTMLDivElement {
  const el = document.createElement('div');
  el.className = className;
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', label);
  el.innerHTML = svg;
  return el;
}

export function stopMarkEl(stop: BusStop): HTMLDivElement {
  const named = stop.name ? t(stop.name) : t({ en: 'Unnamed stop', th: 'ป้ายที่ยังไม่มีชื่อบนแผนที่', zh: '未命名站点' });
  return factMark('cg-stop', `${t({ en: 'Bus stop', th: 'ป้ายรถ', zh: '公交站' })}: ${named} · ${stop.route}`, STOP_SVG);
}

/**
 * A pier may be known only by its Thai name, so the label falls back to it
 * rather than inventing an English one - the same rule the boat screen
 * follows for the same field.
 */
export function pierMarkEl(pier: Pier): HTMLDivElement {
  return factMark('cg-pier', `${t({ en: 'Pier', th: 'ท่าเรือ', zh: '码头' })}: ${t(pierName(pier))}`, PIER_SVG);
}

/**
 * The label carries the catch, because a pin that says only "trap" says
 * nothing a sponsor or a traveller wanted to know - and `sayCaught` already
 * refuses to turn an unweighed trap into a zero.
 */
export function trapMarkEl(trap: Trap): HTMLDivElement {
  return factMark(
    'cg-trap',
    `${t({ en: 'Trash trap', th: 'ตะแกรงดักขยะ', zh: '垃圾拦截网' })}: ${t(trap.name)}. ${t(sayCaught(trap))}`,
    TRAP_SVG,
  );
}

/**
 * A fair's lot (docs/66). Small and silent - a dot is not a button, the list
 * on the fair screen is where a lot is chosen - except the lot asked for,
 * which wears its code and its stall's name on a label and sits over its
 * neighbours.
 */
export function lotMarkEl(lot: FairLot, on: boolean): HTMLDivElement {
  const el = document.createElement('div');
  el.className = `cg-lot${on ? ' cg-lot-on' : ''}${lot.stall ? '' : ' cg-lot-free'}`;
  el.style.setProperty('--lot', zoneTone(lot.zone.code));
  el.innerHTML = on
    ? `<span class="cg-lot-tag"><b>${esc(lot.code)}</b>${esc(lot.stall?.name ?? t(strings.fair.free))}</span><i></i>`
    : '<i></i>';
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', lot.stall ? t(strings.fair.onMap(lot.code, lot.stall.name)) : t(strings.fair.onMapFree(lot.code)));
  if (on) el.style.zIndex = '4';
  return el;
}

/** A rectangle on screen, as `getBoundingClientRect` gives it. */
export interface ScreenRect { left: number; right: number; top: number; bottom: number }

/**
 * Which quest tags to keep, given their rectangles in the order they should
 * win - the best-paying first, as on the island map.
 *
 * TEXT BLOCKS TEXT. A tag is kept when it is inside the frame and overlaps no
 * tag already kept; a tag that would sit on another loses its words and keeps
 * its X (`cg-untagged`), so two codes never print over each other as one
 * smear. Zooming in moves them apart, and the next pass gives them back.
 */
export function tagsToKeep(rects: readonly ScreenRect[], frame: ScreenRect): boolean[] {
  const kept: ScreenRect[] = [];
  return rects.map((r) => {
    const inside = r.left >= frame.left && r.right <= frame.right && r.top >= frame.top && r.bottom <= frame.bottom;
    const free = !kept.some((k) => r.right > k.left && r.left < k.right && r.bottom > k.top && r.top < k.bottom);
    if (inside && free) kept.push(r);
    return inside && free;
  });
}
