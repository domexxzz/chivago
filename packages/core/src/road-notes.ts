/**
 * WHAT A ROUTE ON THE ISLAND SAYS ABOUT ITSELF, in words a traveller reads
 * before setting off and while on the way.
 *
 * Every note says where its fact came from, because they are not equally
 * sure:
 *
 *   - sharp bends: measured from the road's shape in OpenStreetMap;
 *   - steepness: ESTIMATED from satellite elevation, so it is given as a
 *     band ("steep", "very steep"), never as a percentage that looks exact;
 *   - quiet stretches: ESTIMATED from where the map has buildings and shops,
 *     and said to be;
 *   - street lights and signposts: nobody has surveyed them yet, and the
 *     note says exactly that. It never says "no lights" for a road nobody
 *     has looked at, and never "lit" either.
 *
 * Words are written here rather than in `strings.ts` because each note is
 * built from numbers; the shape follows `maneuverInstruction` in
 * `navigation.ts`, which does the same for turns.
 */

import type { Localised } from './types.ts';
import type { IslandRoute } from './island-router.ts';
import type { RoadGraph } from './island-roads.ts';

export type NoteKind = 'bends' | 'steep' | 'quiet' | 'lights' | 'oneway';
/** ok: nothing to worry about. warn: worth knowing. unknown: not surveyed. */
export type NoteTone = 'ok' | 'warn' | 'unknown';

export interface RoadNote {
  kind: NoteKind;
  tone: NoteTone;
  text: Localised;
}

/** Steeper than this, the note calls the route steep; the router slows walkers here too. */
const STEEP_PCT = 12;
const VERY_STEEP_PCT = 20;
/** Quiet for this share of the route or more: "lonely nearly all the way". */
const MOSTLY_QUIET = 0.6;
/** The curve warning starts this far before the bend. */
export const WARN_AHEAD_M = 150;

const round = (n: number, to: number) => Math.round(n / to) * to;

/** A distance as people say it: 450 m, 1.2 km. */
function distance(m: number): Localised {
  if (m >= 1000) {
    const km = (Math.round(m / 100) / 10).toFixed(1);
    return { en: `${km} km`, th: `${km} กม.`, zh: `${km} 公里` };
  }
  const n = Math.max(10, round(m, m >= 200 ? 50 : 10));
  return { en: `${n} m`, th: `${n} ม.`, zh: `${n} 米` };
}

function bendsNote(r: IslandRoute): RoadNote {
  const n = r.facts.sharpBends.length;
  if (n === 0) {
    return { kind: 'bends', tone: 'ok', text: { en: 'No sharp bends', th: 'ไม่มีโค้งหักศอก', zh: '没有急弯' } };
  }
  const ride = r.mode === 'ride';
  return {
    kind: 'bends',
    tone: 'warn',
    text: {
      en: `${n} sharp ${n === 1 ? 'bend' : 'bends'}${ride ? ' - slow right down' : ' - watch for traffic you cannot see'}`,
      th: `โค้งหักศอก ${n} จุด${ride ? ' ชะลอให้ช้าก่อนเข้าโค้ง' : ' ระวังรถที่มองไม่เห็นจากหัวโค้ง'}`,
      zh: `${n} 处急弯${ride ? '，入弯前减速' : '，注意弯道后看不见的车辆'}`,
    },
  };
}

function steepNote(r: IslandRoute): RoadNote {
  const pct = r.facts.steepestPct;
  if (pct < STEEP_PCT && !r.facts.steepKnown) {
    return { kind: 'steep', tone: 'unknown', text: { en: 'Steepness: not known for part of this way', th: 'ความชัน: ไม่มีข้อมูลบางช่วงของทางนี้', zh: '坡度：此路线部分路段无资料' } };
  }
  if (pct < STEEP_PCT) {
    return { kind: 'steep', tone: 'ok', text: { en: 'No steep climbs (estimate)', th: 'ไม่มีทางชัน (ประมาณจากข้อมูลความสูง)', zh: '没有陡坡（根据高程估计）' } };
  }
  const very = pct >= VERY_STEEP_PCT;
  const ride = r.mode === 'ride';
  const advice: Localised = !very ? { en: '', th: '', zh: '' }
    : ride ? { en: ' - low gear, brakes ready', th: ' ใช้เกียร์ต่ำ เตรียมเบรก', zh: '，用低挡并准备刹车' }
      : { en: ' - take it slowly, slippery when wet', th: ' เดินช้า ๆ ระวังลื่นตอนเปียก', zh: '，慢行，雨天路滑' };
  const what: Localised = very
    ? { en: 'A very steep stretch (estimate)', th: 'มีช่วงชันมาก (ประมาณจากข้อมูลความสูง)', zh: '有很陡的路段（估计）' }
    : { en: 'A steep stretch (estimate)', th: 'มีช่วงทางชัน (ประมาณจากข้อมูลความสูง)', zh: '有陡坡路段（估计）' };
  return {
    kind: 'steep',
    tone: 'warn',
    text: { en: what.en + advice.en, th: what.th + advice.th, zh: (what.zh ?? '') + (advice.zh ?? '') },
  };
}

function quietNote(r: IslandRoute, night: boolean): RoadNote {
  const q = r.facts.quietM;
  if (q === 0) {
    return { kind: 'quiet', tone: 'ok', text: { en: 'No long stretch without houses (estimate from the map)', th: 'ไม่มีช่วงยาวที่ไม่มีบ้านคน (ประมาณจากแผนที่)', zh: '没有长距离无住家的路段（根据地图估计）' } };
  }
  const d = distance(q);
  const mostly = r.metres > 0 && q / r.metres >= MOSTLY_QUIET;
  const head: Localised = mostly
    ? { en: 'Lonely nearly all the way: ', th: 'เปลี่ยวเกือบทั้งทาง: ', zh: '几乎全程偏僻：' }
    : { en: '', th: '', zh: '' };
  const tail: Localised = night
    ? { en: ' At night, do not go alone, and tell someone your way.', th: ' กลางคืนไม่ควรไปคนเดียว และบอกคนรู้จักว่าไปทางไหน', zh: '夜间不要独行，并告诉他人你的路线。' }
    : { en: '', th: '', zh: '' };
  return {
    kind: 'quiet',
    tone: 'warn',
    text: {
      en: `${head.en}${mostly ? 'about' : 'About'} ${d.en} with few houses (estimate from the map).${tail.en}`,
      th: `${head.th}ช่วงที่มีบ้านคนน้อย ราว ${d.th} (ประมาณจากแผนที่)${tail.th}`,
      zh: `${head.zh}约 ${d.zh} 路段住家很少（根据地图估计）。${tail.zh}`,
    },
  };
}

function lightsNote(r: IslandRoute): RoadNote {
  const { surveyedM, unlitM, poorSignsM } = r.facts;
  if (surveyedM === 0) {
    return {
      kind: 'lights',
      tone: 'unknown',
      text: { en: 'Street lights and signposts: not surveyed yet', th: 'ไฟถนนและป้ายบอกทาง: ยังไม่ได้สำรวจ', zh: '路灯和路牌：尚未实地调查' },
    };
  }
  if (surveyedM < r.metres - 20) {
    return {
      kind: 'lights',
      tone: 'unknown',
      text: { en: 'Street lights and signposts: only part of this way is surveyed', th: 'ไฟถนนและป้ายบอกทาง: สำรวจแล้วเพียงบางส่วนของทางนี้', zh: '路灯和路牌：此路线只调查了一部分' },
    };
  }
  if (unlitM === 0 && poorSignsM === 0) {
    return { kind: 'lights', tone: 'ok', text: { en: 'Lit and signposted all the way (surveyed)', th: 'มีไฟถนนและป้ายบอกทางตลอดทาง (สำรวจแล้ว)', zh: '全程有路灯和路牌（已调查）' } };
  }
  const parts: Localised[] = [];
  if (unlitM > 0) { const d = distance(unlitM); parts.push({ en: `no street lights for about ${d.en}`, th: `ไม่มีไฟถนนราว ${d.th}`, zh: `约 ${d.zh} 没有路灯` }); }
  if (poorSignsM > 0) { const d = distance(poorSignsM); parts.push({ en: `few clear signs for about ${d.en}`, th: `ป้ายบอกทางไม่ชัดราว ${d.th}`, zh: `约 ${d.zh} 路牌不清楚` }); }
  return {
    kind: 'lights',
    tone: 'warn',
    text: {
      en: `Surveyed: ${parts.map((p) => p.en).join(', ')}`,
      th: `สำรวจแล้ว: ${parts.map((p) => p.th).join(' ')}`,
      zh: `已调查：${parts.map((p) => p.zh).join('，')}`,
    },
  };
}

function onewayNote(r: IslandRoute): RoadNote | null {
  if (r.mode !== 'ride' || r.facts.onewayKnown) return null;
  return {
    kind: 'oneway',
    tone: 'unknown',
    text: { en: 'One-way streets: not known yet - follow the signs on the road', th: 'ทางเดินรถทางเดียว: ยังไม่มีข้อมูล ให้ดูป้ายจริงบนถนน', zh: '单行道：尚无资料，请按路上标志行驶' },
  };
}

/** The notes for one route, worst news first within what is known. */
export function routeNotes(r: IslandRoute, options: { night: boolean }): RoadNote[] {
  const notes = [bendsNote(r), steepNote(r), quietNote(r, options.night), lightsNote(r), onewayNote(r)]
    .filter((n): n is RoadNote => n !== null);
  const order: Record<NoteTone, number> = { warn: 0, unknown: 1, ok: 2 };
  return notes.sort((a, b) => order[a.tone] - order[b.tone]);
}

/**
 * Why the first route is the one recommended, or null when there is no
 * other to compare it with. When it is also the shortest, that is the
 * reason; when it is longer, the reason is the fact that made it win.
 */
export function whyFirst(routes: readonly IslandRoute[], night: boolean): Localised | null {
  if (routes.length < 2) return null;
  const first = routes[0]!;
  const shortest = routes.reduce((a, b) => (b.metres < a.metres ? b : a));
  if (shortest === first || first.metres - shortest.metres < 30) {
    return { en: 'The shortest and quickest way', th: 'ทางนี้สั้นและเร็วที่สุด', zh: '最短最快的路线' };
  }
  const d = distance(first.metres - shortest.metres);
  const longer: Localised = { en: `${d.en} longer, but `, th: `ไกลกว่า ${d.th} แต่`, zh: `多走 ${d.zh}，但` };
  const but = (reason: Localised): Localised => ({
    en: longer.en + reason.en, th: longer.th + reason.th, zh: (longer.zh ?? '') + (reason.zh ?? ''),
  });
  if (first.facts.quietM + 50 < shortest.facts.quietM) {
    return but(night
      ? { en: 'it passes houses most of the way - better after dark', th: 'ผ่านบ้านคนมากกว่า เหมาะกับตอนกลางคืน', zh: '沿途住家较多，夜间更合适' }
      : { en: 'it passes more houses', th: 'ผ่านบ้านคนมากกว่า', zh: '沿途住家较多' });
  }
  if (first.facts.sharpBends.length < shortest.facts.sharpBends.length) {
    return but({ en: 'it has fewer sharp bends', th: 'โค้งหักศอกน้อยกว่า', zh: '急弯较少' });
  }
  if (first.facts.steepestPct + 3 < shortest.facts.steepestPct) {
    return but({ en: 'it is less steep', th: 'ชันน้อยกว่า', zh: '坡度较缓' });
  }
  // Riding, a road is faster than a lane or track, so a longer way on roads can arrive first.
  if (first.mode === 'ride' && first.seconds <= shortest.seconds) {
    return but({ en: 'it keeps to proper roads and gets there sooner', th: 'ใช้ถนนหลัก จึงถึงเร็วกว่า', zh: '走正规道路，反而更快到达' });
  }
  return but({ en: 'it is the easier way overall for this time of day', th: 'โดยรวมเป็นทางที่สะดวกกว่าสำหรับช่วงเวลานี้', zh: '综合来看，这个时段这条路更好走' });
}

/**
 * What to call a route: after the named road it follows furthest, or by its
 * number when it uses no named road. Names are OSM's own; none is invented.
 */
export function routeLabel(r: IslandRoute, graph: RoadGraph, index: number): Localised {
  const along = new Map<string, { metres: number; en: string | null }>();
  for (const id of r.edgeIds) {
    const e = graph.edges[id];
    if (!e?.name) continue;
    const seen = along.get(e.name);
    along.set(e.name, { metres: (seen?.metres ?? 0) + e.metres, en: seen?.en ?? e.nameEn });
  }
  const best = [...along.entries()].sort((a, b) => b[1].metres - a[1].metres)[0];
  if (!best) return { en: `Route ${index + 1}`, th: `ทางที่ ${index + 1}`, zh: `路线 ${index + 1}` };
  const [name, { en }] = best;
  return { en: `Via ${en ?? name}`, th: `ทาง${name}`, zh: `经由${en ?? name}` };
}

/** Labels for a set of routes; two that would share a name go by number instead. */
export function routeLabels(routes: readonly IslandRoute[], graph: RoadGraph): Localised[] {
  const labels = routes.map((r, i) => routeLabel(r, graph, i));
  return labels.map((l, i) => (labels.filter((o) => o.th === l.th).length > 1
    ? { en: `Route ${i + 1}`, th: `ทางที่ ${i + 1}`, zh: `路线 ${i + 1}` }
    : l));
}

export interface HazardWarning {
  /** Metres to the bend, rounded to ten. */
  inM: number;
  text: Localised;
}

/**
 * The warning to show while navigating, `alongM` metres into the route: the
 * next sharp bend, once it is within `WARN_AHEAD_M`. Null when none is near.
 */
export function hazardAhead(r: IslandRoute, alongM: number): HazardWarning | null {
  const next = r.facts.sharpBends.find((b) => b.along > alongM);
  if (!next || next.along - alongM > WARN_AHEAD_M) return null;
  const inM = Math.max(10, round(next.along - alongM, 10));
  const ride = r.mode === 'ride';
  return {
    inM,
    text: ride
      ? { en: `Sharp bend in ${inM} m - slow down`, th: `โค้งหักศอกข้างหน้า ${inM} ม. ชะลอ`, zh: `前方 ${inM} 米急弯，请减速` }
      : { en: `Sharp bend in ${inM} m - watch for traffic`, th: `โค้งหักศอกข้างหน้า ${inM} ม. ระวังรถ`, zh: `前方 ${inM} 米急弯，注意来车` },
  };
}
