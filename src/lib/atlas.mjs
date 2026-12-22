/**
 * The Avium Map's data files, read where they are. Working beside the map, from its checkout, so a change there shows
 * here at once; anywhere else, the deploy included, from the copy scripts/map-data.mjs fetches before the build.
 */
import fs from 'node:fs';
import path from 'node:path';

const SIBLING = path.resolve('../avium-atlas/src/data');
const FETCHED = path.resolve('.map-data');
export const FILES = ['nations.tsv', 'cities.tsv', 'areas.json', 'coordinates.tsv'];

export const atlasDir = () => (fs.existsSync(path.join(SIBLING, 'nations.tsv')) ? SIBLING : FETCHED);
export const hasAtlas = () => FILES.every((f) => fs.existsSync(path.join(atlasDir(), f)));

/** A TSV of the map's as rows keyed by its header. */
export function atlasTable(file) {
  const [head, ...lines] = fs.readFileSync(path.join(atlasDir(), file), 'utf8').replace(/\r/g, '').trim().split('\n');
  const keys = head.split('\t');
  return lines.map((l) => Object.fromEntries(l.split('\t').map((v, i) => [keys[i], v.trim()])));
}
