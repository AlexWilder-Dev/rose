export type Category = 'morning' | 'afternoon' | 'evening' | 'wrapup' | 'comeback' | 'pause' | 'weekly';

export interface Template {
  id: string;
  cat: Category;
  title: string;
  body: string;
}

// Placeholders: {name} → ", Sophie" (or ""), {habits} → "Morning daylight and Journal",
// {first} → first habit name, {first_l} → lower-cased, {emoji} → its emoji, {count} → number left.
// Tone: warm, specific, never guilt. Each one should be fine to receive on a bad day.
export const TEMPLATES: Template[] = [
  { id: 'm1', cat: 'morning', title: 'Good morning{name} ☀️', body: '{habits} — whenever you’re ready.' },
  { id: 'm2', cat: 'morning', title: 'A gentle start', body: '{emoji} {first}: one small thing to begin the day.' },
  { id: 'm3', cat: 'morning', title: 'Your rose is waking up 🌹', body: 'It opens a little with every habit. {habits} today?' },
  { id: 'm4', cat: 'morning', title: 'Hello{name}', body: 'A soft reminder: {habits}. No rush.' },
  { id: 'm5', cat: 'morning', title: 'Fresh petals today 🌸', body: 'Start with the easiest one: {first_l}.' },

  { id: 'a1', cat: 'afternoon', title: 'Afternoon check-in 🌿', body: '{habits}. Still plenty of day left.' },
  { id: 'a2', cat: 'afternoon', title: 'A little pause?', body: 'Stretch, sip some water, and maybe {first_l}.' },
  { id: 'a3', cat: 'afternoon', title: 'Your rose says hi 🌹', body: '{count} to tend this afternoon. Even one counts.' },
  { id: 'a4', cat: 'afternoon', title: 'Halfway through the day', body: '{emoji} {first} would make a lovely next step.' },

  { id: 'e1', cat: 'evening', title: 'Wind-down time 🌙', body: '{habits} before bed?' },
  { id: 'e2', cat: 'evening', title: 'Evening{name}', body: 'A calm few minutes for {first_l}. Your rose will feel it.' },
  { id: 'e3', cat: 'evening', title: 'Before the day closes ✨', body: '{habits}. Small and kind is plenty.' },
  { id: 'e4', cat: 'evening', title: 'Soft lights, slow evening', body: '{emoji} {first} is a lovely way to land the day.' },

  { id: 'w1', cat: 'wrapup', title: 'One small thing still counts', body: 'Even a tiny habit tonight keeps the roots growing.' },
  { id: 'w2', cat: 'wrapup', title: 'No pressure 🌱', body: 'If you have five minutes, {first_l} would make your rose smile.' },
  { id: 'w3', cat: 'wrapup', title: 'Still time{name}', body: 'Pick the easiest one. Done is better than perfect.' },

  { id: 'c1', cat: 'comeback', title: 'Your rose is still here 🌹', body: 'Whenever you’re ready, one small habit is enough to begin again.' },
  { id: 'c2', cat: 'comeback', title: 'Missed you{name}', body: 'A few days off doesn’t undo a habit. Come back gently.' },
  { id: 'c3', cat: 'comeback', title: 'A fresh petal?', body: 'Just the easiest habit today. That’s all it takes.' },
  { id: 'c4', cat: 'comeback', title: 'Rest is part of growing 🌿', body: 'When you’re ready, {first_l} is a lovely place to start.' },

  { id: 'p1', cat: 'pause', title: 'We’ll pause reminders for now', body: 'Your rose will wait for you. Open Rose any time and we’ll pick up gently.' },

  { id: 'wk1', cat: 'weekly', title: 'Your week’s bloom is ready 🌹', body: 'See how your rose grew this week and press it into your garden.' },
  { id: 'wk2', cat: 'weekly', title: 'Time to gather your week', body: 'Your weekly bloom is painted and waiting for you.' },
];

export interface Fill {
  name: string;
  habits: Array<{ name: string; emoji: string }>;
}

function list(names: string[]): string {
  if (names.length <= 1) return names[0] ?? 'Your habits';
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names[0]}, ${names[1]} and ${names.length - 2} more`;
}

export function render(t: Template, f: Fill): { title: string; body: string } {
  const first = f.habits[0];
  const firstName = first?.name ?? 'one small habit';
  const firstLower = firstName.charAt(0).toLowerCase() + firstName.slice(1);
  const map: Record<string, string> = {
    '{name}': f.name ? `, ${f.name}` : '',
    '{habits}': list(f.habits.map((h) => h.name)),
    '{first}': firstName,
    '{first_l}': firstLower,
    '{emoji}': first?.emoji ?? '🌱',
    '{count}': f.habits.length === 1 ? 'One habit' : `${f.habits.length} habits`,
  };
  const sub = (s: string) => s.replace(/\{[a-z_]+\}/g, (k) => map[k] ?? '');
  return { title: sub(t.title).trim(), body: sub(t.body).trim() };
}
