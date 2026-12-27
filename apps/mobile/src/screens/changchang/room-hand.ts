/** How a finger or a mouse moves the eye about in ChangChang's room. */

import { LOOK_YAW } from '../../components/greeter3d/performer.ts';

/** A finger that moved less than this was a tap. */
const TAP_PX = 8;
const LET_GO_MS = 1400;

/** Follows a finger or a mouse, and lets go gently. */
export function follow(el: HTMLElement, onTap: () => void) {
  const pull = { x: 0, y: 0 };
  let want = { x: 0, y: 0 };
  let watch = 0;
  let down: { x: number; y: number; from: { x: number; y: number } } | null = null;
  let moved = false;
  let letGoAt = 0;
  const share = (e: PointerEvent) => {
    const box = el.getBoundingClientRect();
    return { x: (e.clientX - box.left) / box.width - 0.5, y: (e.clientY - box.top) / box.height - 0.5 };
  };
  const listeners: [string, (e: PointerEvent) => void][] = [
    ['pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, from: { ...want } }; moved = false; }],
    ['pointermove', (e) => {
      const at = share(e);
      watch = Math.max(-LOOK_YAW, Math.min(LOOK_YAW, at.x * LOOK_YAW * 2));
      if (down) {
        const box = el.getBoundingClientRect();
        moved ||= Math.hypot(e.clientX - down.x, e.clientY - down.y) > TAP_PX;
        // The room comes with the finger, so the eye goes the other way.
        want = { x: down.from.x - ((e.clientX - down.x) / box.width) * 1.15, y: down.from.y + ((e.clientY - down.y) / box.height) * 0.3 };
      } else if (e.pointerType === 'mouse') {
        want = { x: at.x * 0.34, y: -at.y * 0.1 };
      }
    }],
    ['pointerup', () => { if (down && !moved) onTap(); down = null; letGoAt = performance.now(); }],
    ['pointercancel', () => { down = null; letGoAt = performance.now(); }],
    ['pointerleave', () => { down = null; watch = 0; letGoAt = performance.now(); }],
  ];
  for (const [name, on] of listeners) el.addEventListener(name, on as EventListener);
  return {
    step(now: number, seconds: number) {
      if (!down && letGoAt && now - letGoAt > LET_GO_MS) { want = { x: 0, y: 0 }; letGoAt = 0; }
      const k = 1 - Math.exp(-seconds * (down ? 14 : 4));
      pull.x += (want.x - pull.x) * k;
      pull.y += (want.y - pull.y) * k;
      return { x: pull.x, y: pull.y, watch };
    },
    stop() { for (const [name, on] of listeners) el.removeEventListener(name, on as EventListener); },
  };
}
