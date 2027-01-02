import { HIGH_RISK, WEIGHTS, type TrustPart, type TrustScores } from '../../server/lib/trustScore.js';

export { HIGH_RISK };
export type Points = Record<TrustPart, number>;

/**
 * The four parts of the trust score, in the order of the formula. Each keeps one
 * colour wherever it appears; the 3D weights and `--part-*` in tokens.css match.
 */
export const PARTS: Array<{ key: TrustPart; label: string; most: number; colour: string; ink: string; swatch: string }> = [
  { key: 'identity', label: 'Identity', most: WEIGHTS.identity * 100, colour: '#c8452c', ink: '#ffffff', swatch: 'bg-part-identity' },
  { key: 'device', label: 'Device', most: WEIGHTS.device * 100, colour: '#f2b632', ink: '#12203a', swatch: 'bg-part-device' },
  { key: 'behavior', label: 'Behaviour', most: WEIGHTS.behavior * 100, colour: '#2f5bd7', ink: '#ffffff', swatch: 'bg-part-behaviour' },
  { key: 'network', label: 'Network', most: WEIGHTS.network * 100, colour: '#fbfaf5', ink: '#12203a', swatch: 'bg-part-network' },
];

/** What each part adds to the score: its 0–100 value times its share, to one decimal. */
export function pointsOf(scores: TrustScores): Points {
  return Object.fromEntries(PARTS.map(({ key, most }) => [key, Math.round(scores[key] * most / 10) / 10])) as Points;
}

/** " (82.5 rounded)" when the parts add up to a fraction, so that the sum can be checked; else nothing. */
export function roundingNote(points: Points): string {
  const sum = Math.round(PARTS.reduce((all, { key }) => all + points[key], 0) * 10) / 10;
  return Number.isInteger(sum) ? '' : ` (${sum} rounded)`;
}
