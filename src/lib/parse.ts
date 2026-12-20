/**
 * Turn what she types into a sensible habit, so creating one is a single line:
 *   "drink 2 litres of water"      → count, 2 L, +0.25 L taps
 *   "walk 8k steps on weekdays"   → count, 8,000 steps, Mon–Fri
 *   "gym 3 times a week"          → check, 3× a week
 *   "read 10 pages before bed"    → count, 10 pages, evening
 */
import type { HabitKind, Schedule, Slot } from './types';

export interface ParsedHabit {
  name: string;
  kind: HabitKind;
  target: number;
  unit?: string;
  step: number;
  schedule?: Schedule;
  slot?: Slot;
  emoji: string;
  color: string;
}

interface UnitRule {
  re: RegExp;
  unit: string;
  step: (target: number) => number;
  scale?: number;
}

const NUM = String.raw`(\d+(?:[.,]\d+)?)\s*(k)?`;

const UNIT_RULES: UnitRule[] = [
  { re: new RegExp(`${NUM}\\s*(?:steps?)\\b`, 'i'), unit: 'steps', step: (t) => (t >= 4000 ? 1000 : 500) },
  { re: new RegExp(`${NUM}\\s*(?:ml|millilit(?:re|er)s?)\\b`, 'i'), unit: 'L', step: () => 0.25, scale: 0.001 },
  { re: new RegExp(`${NUM}\\s*(?:l|lit(?:re|er)s?|ltrs?)\\b`, 'i'), unit: 'L', step: (t) => (t >= 1 ? 0.25 : 0.1) },
  { re: new RegExp(`${NUM}\\s*(?:glass(?:es)?|cups?)\\b`, 'i'), unit: 'glasses', step: () => 1 },
  { re: new RegExp(`${NUM}\\s*(?:pages?)\\b`, 'i'), unit: 'pages', step: (t) => (t >= 20 ? 10 : t >= 8 ? 5 : 1) },
  { re: new RegExp(`${NUM}\\s*(?:chapters?)\\b`, 'i'), unit: 'chapters', step: () => 1 },
  { re: new RegExp(`${NUM}\\s*(?:min(?:ute)?s?|mins)\\b`, 'i'), unit: 'min', step: (t) => (t >= 20 ? 10 : t >= 10 ? 5 : 1) },
  { re: new RegExp(`${NUM}\\s*(?:h|hrs?|hours?)\\b`, 'i'), unit: 'h', step: (t) => (t >= 2 ? 1 : 0.5) },
  { re: new RegExp(`${NUM}\\s*(?:km|kilomet(?:re|er)s?)\\b`, 'i'), unit: 'km', step: () => 1 },
  { re: new RegExp(`${NUM}\\s*(?:miles?|mi)\\b`, 'i'), unit: 'miles', step: () => 1 },
  { re: new RegExp(`${NUM}\\s*(?:portions?|servings?|fruits?|veg(?:etables?|gies)?)\\b`, 'i'), unit: 'portions', step: () => 1 },
  { re: /\b(\d+)\s*(k)?\s*a\s*day\b/i, unit: 'portions', step: () => 1 },
  { re: new RegExp(`${NUM}\\s*(?:reps?|push-?ups?|squats?|sit-?ups?)\\b`, 'i'), unit: 'reps', step: (t) => (t >= 30 ? 10 : 5) },
];

const DAY_WORDS: Array<[RegExp, number]> = [
  [/\bsun(day)?s?\b/i, 0],
  [/\bmon(day)?s?\b/i, 1],
  [/\btue(s|sday)?s?\b/i, 2],
  [/\bwed(nesday)?s?\b/i, 3],
  [/\bthu(r|rs|rsday)?s?\b/i, 4],
  [/\bfri(day)?s?\b/i, 5],
  [/\bsat(urday)?s?\b/i, 6],
];

const EMOJI_RULES: Array<[RegExp, string, string]> = [
  [/water|hydrat|drink(?! coffee)/i, '💧', 'sky'],
  [/coffee|caffeine/i, '☕️', 'butter'],
  [/tea\b/i, '🍵', 'sage'],
  [/step|walk/i, '👟', 'sage'],
  [/run|jog/i, '🏃‍♀️', 'sage'],
  [/read|book|page|chapter/i, '📖', 'lilac'],
  [/journal|write|diary/i, '✍️', 'rose'],
  [/gratitude|grateful|thank/i, '🌸', 'rose'],
  [/meditat|mindful|breath/i, '🪷', 'lilac'],
  [/yoga|stretch|pilates/i, '🧘‍♀️', 'sage'],
  [/gym|weights|strength|lift|push-?up|squat/i, '💪', 'rose'],
  [/swim/i, '🏊‍♀️', 'sky'],
  [/bike|cycl/i, '🚲', 'sage'],
  [/sleep|bed|night/i, '🌙', 'lilac'],
  [/sun|light|outside|outdoor/i, '☀️', 'apricot'],
  [/fruit|veg|salad|5 a day|five a day/i, '🥗', 'sage'],
  [/breakfast|protein|egg/i, '🍳', 'apricot'],
  [/cook|meal|lunch|dinner/i, '🍲', 'apricot'],
  [/vitamin|supplement|pill|medic/i, '💊', 'sky'],
  [/skin|spf|sunscreen|moistur/i, '🧴', 'butter'],
  [/teeth|floss|brush/i, '🪥', 'sky'],
  [/tidy|clean|declutter|laundry/i, '🧺', 'sage'],
  [/phone|screen|social media|scroll/i, '📵', 'lilac'],
  [/call|text|friend|family|mum|mom|dad/i, '💌', 'rose'],
  [/learn|study|language|duolingo|course/i, '🎓', 'lilac'],
  [/music|piano|guitar|sing/i, '🎵', 'lilac'],
  [/draw|paint|sketch|art/i, '🎨', 'rose'],
  [/plant|garden/i, '🪴', 'sage'],
  [/plan|todo|to-do|priorit|focus/i, '📝', 'lilac'],
  [/alcohol|wine|beer|sober/i, '🫖', 'sage'],
  [/money|budget|save|spend/i, '🪙', 'butter'],
  [/pet|dog|cat/i, '🐾', 'apricot'],
];

export function guessEmoji(text: string): { emoji: string; color: string } {
  for (const [re, emoji, color] of EMOJI_RULES) if (re.test(text)) return { emoji, color };
  return { emoji: '🌱', color: 'rose' };
}

function toNumber(raw: string, k?: string): number {
  const n = parseFloat(raw.replace(',', '.'));
  return k ? n * 1000 : n;
}

function detectSlot(text: string): Slot | undefined {
  if (/\b(morning|wake|waking|breakfast|sunrise|a\.?m\.?)\b/i.test(text)) return 'morning';
  if (/\b(evening|night|bed(time)?|before sleep|dinner|p\.?m\.?)\b/i.test(text)) return 'evening';
  if (/\b(afternoon|lunch|midday|noon)\b/i.test(text)) return 'afternoon';
  return undefined;
}

function detectSchedule(text: string): Schedule | undefined {
  const t = text.toLowerCase();
  const times = t.match(/\b(\d|one|two|three|four|five|six)\s*(?:x|times?)\s*(?:a|per|each)?\s*week\b/);
  if (times) {
    const words: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
    const n = words[times[1]] ?? parseInt(times[1], 10);
    if (n >= 1 && n <= 6) return { type: 'weekly', times: n };
  }
  if (/\b(once|weekly)\s*(a\s*)?week\b/.test(t) || /\bonce a week\b/.test(t)) return { type: 'weekly', times: 1 };
  if (/\btwice\s*(a|per)?\s*week\b/.test(t)) return { type: 'weekly', times: 2 };
  if (/\bweekdays?\b/.test(t)) return { type: 'days', days: [1, 2, 3, 4, 5] };
  if (/\bweekends?\b/.test(t)) return { type: 'days', days: [0, 6] };
  if (/\b(every ?day|daily|each day)\b/.test(t)) return { type: 'daily' };
  const days: number[] = [];
  // only treat day words as a schedule when they read like one ("on mon wed fri", "mondays")
  if (/\b(on|every)\s+(sun|mon|tue|wed|thu|fri|sat)/i.test(t) || /\b(sun|mon|tue|wed|thu|fri|sat)[a-z]*days\b/i.test(t) || /\b(mon|tue|wed|thu|fri|sat|sun)\b.*\b(mon|tue|wed|thu|fri|sat|sun)\b/i.test(t)) {
    for (const [re, d] of DAY_WORDS) if (re.test(t)) days.push(d);
  }
  if (days.length && days.length < 7) return { type: 'days', days: days.sort() };
  return undefined;
}

/** Remove scheduling phrases from the visible name, keep the intent. */
function tidyName(text: string): string {
  let s = text
    .replace(/\b(\d|one|two|three|four|five|six)\s*(?:x|times?)\s*(?:a|per|each)?\s*week\b/gi, '')
    .replace(/\b(once|twice)\s*(a|per)?\s*week\b/gi, '')
    .replace(/\b(every ?day|daily|each day|on weekdays|weekdays|on weekends|weekends)\b/gi, '')
    .replace(/\b(on|every)\s+((sun|mon|tue|wed|thu|fri|sat)[a-z]*[\s,&and]*)+/gi, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([,.!])/g, '$1')
    .trim()
    .replace(/[,.;:\-–]+$/, '')
    .trim();
  if (!s) s = text.trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function parseHabit(input: string): ParsedHabit {
  const text = input.trim();
  const { emoji, color } = guessEmoji(text);
  let kind: HabitKind = 'check';
  let target = 1;
  let unit: string | undefined;
  let step = 1;

  for (const rule of UNIT_RULES) {
    const m = text.match(rule.re);
    if (!m) continue;
    let n = toNumber(m[1], m[2]);
    if (rule.scale) n = n * rule.scale;
    if (!(n > 0)) continue;
    kind = 'count';
    target = Math.round(n * 100) / 100;
    unit = rule.unit;
    step = rule.step(target);
    if (step > target) step = target;
    break;
  }

  // things you accumulate through the day belong to "any time" unless said otherwise
  const slot = detectSlot(text) ?? (unit && ['L', 'glasses', 'portions', 'steps'].includes(unit) ? 'anytime' : undefined);
  return {
    name: tidyName(text),
    kind,
    target,
    unit,
    step,
    schedule: detectSchedule(text),
    slot,
    emoji,
    color,
  };
}

export function formatAmount(v: number, unit?: string): string {
  const rounded = Math.round(v * 100) / 100;
  const s = rounded >= 1000 ? rounded.toLocaleString('en-GB') : String(rounded);
  return unit ? `${s} ${unit}` : s;
}
