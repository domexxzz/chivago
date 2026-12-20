/**
 * Business pages for an island, from a map that allows it.
 *
 *   node --experimental-strip-types scripts/seed-osm-listings.mjs --area koh-sichang
 *   node --experimental-strip-types scripts/seed-osm-listings.mjs --area koh-sichang --json out.json
 *
 * WHERE THE FACTS COME FROM, and why this source and not an easier one.
 * OpenStreetMap publishes under ODbL, which permits reuse with attribution -
 * so the attribution travels with every row this writes and appears wherever
 * the rows are shown. A social network's pages would be a richer source and
 * scraping one breaches its terms whatever the law says; the penalty is losing
 * the account, which on this island is the channel the whole plan runs on. So
 * this reads a map instead, and takes the thinner answer.
 *
 * WHAT IT TAKES: a name, what kind of business it is, where it is, and how to
 * reach it. WHAT IT LEAVES: photographs, descriptions, menus, opinions. Those
 * belong to whoever made them. `factsOnly` in core enforces it; this script
 * reports what it dropped so the two can be checked against each other.
 *
 * WHAT IT WRITES: nothing, by itself. It prints rows and a summary. Writing
 * them to a live database is a separate decision taken by somebody who has
 * read the lawful basis out loud - which is why `--json` exists and
 * `--write` does not.
 *
 * THE NUMBER IT WILL PRINT IS SMALL. Ko Sichang carries about four thousand
 * five hundred people and the municipality onboarded around a hundred and ten
 * premises to its own waste app; the map knows a fraction of that. A thin
 * answer honestly sourced beats a thick one taken from somebody's page, and
 * the gap between the two is itself worth reporting to whoever holds the
 * municipal register.
 */

import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    area: { type: 'string', default: 'koh-sichang' },
    json: { type: 'string' },
    endpoint: { type: 'string', default: 'https://overpass-api.de/api/interpreter' },
    tries: { type: 'string', default: '4' },
  },
});

const core = await import('../packages/core/src/index.ts');

const area = core.areaByKey(values.area);
if (!area) {
  console.error(`no area called ${values.area}; try ${core.AREAS.map((a) => a.key).join(', ')}`);
  process.exit(2);
}
const { minLat, minLng, maxLat, maxLng } = area.bbox;
const box = `${minLat},${minLng},${maxLat},${maxLng}`;

/*
  Only the kinds a traveller would call a business. `office=government` and
  the like come back from a broad query and are not anybody's shop, so the
  filter is a list rather than "everything with a name".
*/
const QUERY = `[out:json][timeout:90];
(
  nwr["shop"](${box});
  nwr["amenity"~"^(restaurant|cafe|fast_food|bar|pub|ice_cream|marketplace|pharmacy|car_rental|bicycle_rental|boat_rental|dive_centre)$"](${box});
  nwr["tourism"~"^(hotel|guest_house|hostel|motel|apartment|resort|chalet)$"](${box});
);
out center tags;`;

/*
  The public endpoint answers 502 when it is busy, often several times in a
  row, and the mirrors answer 200 with an error document inside. So: retry, and
  check that what came back is actually JSON rather than trusting the status.
*/
async function ask(endpoint, tries) {
  for (let attempt = 1; attempt <= tries; attempt += 1) {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': 'ChivarGo-listing-seed/1.0' },
      body: new URLSearchParams({ data: QUERY }),
    });
    const text = await response.text();
    if (response.ok && text.trimStart().startsWith('{')) return JSON.parse(text);
    console.error(`  attempt ${attempt}/${tries}: ${response.status}${text.includes('runtime error') ? ' (mirror has no data loaded)' : ''}`);
    if (attempt < tries) await new Promise((wake) => { setTimeout(wake, 2000 * attempt); });
  }
  throw new Error('the map would not answer; try again later or a different --endpoint');
}

function categoryOf(tags) {
  if (tags.tourism) return `tourism:${tags.tourism}`;
  if (tags.amenity) return `amenity:${tags.amenity}`;
  if (tags.shop) return `shop:${tags.shop}`;
  return 'other';
}

console.log(`\n  asking the map about ${area.name.en} (${box})`);
const answer = await ask(values.endpoint, Number(values.tries));

const readOn = new Date().toISOString();
const taken = [];
const skipped = { noName: 0, noPoint: 0, outsideArea: 0 };

for (const element of answer.elements ?? []) {
  const tags = element.tags ?? {};
  const name = tags['name:th'] ?? tags.name;
  if (!name) { skipped.noName += 1; continue; }
  const lat = element.lat ?? element.center?.lat;
  const lng = element.lon ?? element.center?.lon;
  if (typeof lat !== 'number' || typeof lng !== 'number') { skipped.noPoint += 1; continue; }
  if (!core.inArea(area, { lat, lng })) { skipped.outsideArea += 1; continue; }

  /*
    Everything the map offered goes in, then core drops what may not be kept.
    Passing the whole tag bag on purpose: `refusedFields` then reports what was
    on offer and refused, which is the audit this script exists to leave behind.
  */
  const offered = {
    name: tags.name ?? name,
    nameTh: tags['name:th'] ?? null,
    category: categoryOf(tags),
    lat,
    lng,
    addressLine: [tags['addr:housenumber'], tags['addr:street'], tags['addr:subdistrict']]
      .filter(Boolean).join(' ') || null,
    phone: tags.phone ?? tags['contact:phone'] ?? null,
    openingHours: tags.opening_hours ?? null,
    website: tags.website ?? tags['contact:website'] ?? null,
    // offered and refused on purpose, so the refusal is visible in the output
    description: tags.description ?? undefined,
    image: tags.image ?? undefined,
  };
  for (const key of Object.keys(offered)) if (offered[key] === undefined) delete offered[key];

  taken.push({
    areaKey: area.key,
    facts: core.factsOnly(offered),
    refused: core.refusedFields(offered),
    source: {
      ...core.SOURCE_PRESETS.osm,
      ref: `${element.type}/${element.id}`,
      readOn,
    },
    /*
      THE SENTENCE SOMEBODY HAS TO DEFEND. Written here once rather than per
      row, and deliberately long enough that nobody can mistake it for a
      checkbox. Whoever writes these rows to a database owns this sentence.
    */
    lawfulBasis:
      'Facts about a business that is open to the public, taken from OpenStreetMap under ODbL '
      + 'with attribution kept beside each row, published in the state "the owner has not confirmed '
      + 'this" with a removal path the owner may use at any time and without giving a reason. '
      + 'No photograph or description is taken. Where a phone number identifies a natural person, '
      + 'the basis relied on is legitimate interest, to be reviewed by counsel before publication.',
  });
}

const byCategory = {};
for (const row of taken) byCategory[row.facts.category] = (byCategory[row.facts.category] ?? 0) + 1;
const withPhone = taken.filter((row) => row.facts.phone).length;
const refusedAny = taken.filter((row) => row.refused.length > 0);

console.log(`\n  ${taken.length} businesses the map names inside the area\n`);
for (const row of taken) {
  console.log(`   ${row.facts.category.padEnd(22)} ${(row.facts.nameTh ?? row.facts.name).slice(0, 38).padEnd(38)} ${row.facts.phone ? 'phone' : '     '}  ${row.source.ref}`);
}
console.log(`\n  by kind: ${Object.entries(byCategory).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}=${v}`).join('  ')}`);
console.log(`  with a phone number: ${withPhone} of ${taken.length}`);
console.log(`  skipped: ${skipped.noName} unnamed · ${skipped.noPoint} with no point · ${skipped.outsideArea} outside the area`);
console.log(`  fields offered and refused: ${refusedAny.length ? refusedAny.map((r) => r.refused.join(',')).join(' · ') : 'none offered'}`);
console.log(`\n  attribution that must travel with these rows: ${core.SOURCE_PRESETS.osm.attribution} (${core.SOURCE_PRESETS.osm.licence})`);
console.log('  every row would go up as "the owner has not confirmed this".');
console.log('  nothing was written to any database. Pass --json to keep the rows.\n');

if (values.json) {
  writeFileSync(values.json, `${JSON.stringify({ area: area.key, readOn, rows: taken }, null, 2)}\n`);
  console.log(`  wrote ${taken.length} rows to ${values.json}\n`);
}
