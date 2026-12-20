export interface HabitColor {
  id: string;
  base: string;
  deep: string;
  soft: string;
}

export const HABIT_COLORS: Record<string, HabitColor> = {
  rose: { id: 'rose', base: '#E7A1AE', deep: '#C2677C', soft: '#F8E1E5' },
  apricot: { id: 'apricot', base: '#F1B78E', deep: '#D2865A', soft: '#FBE8DA' },
  butter: { id: 'butter', base: '#EDD18A', deep: '#C9A646', soft: '#FAF1D6' },
  sage: { id: 'sage', base: '#A8C09F', deep: '#6B8C66', soft: '#E4EDDF' },
  sky: { id: 'sky', base: '#A7C4DD', deep: '#6A93B6', soft: '#E2EDF6' },
  lilac: { id: 'lilac', base: '#C3B1DA', deep: '#8B74B0', soft: '#EEE7F6' },
};

export const colorOf = (id: string | undefined): HabitColor => HABIT_COLORS[id ?? 'rose'] ?? HABIT_COLORS.rose;

export const EMOJI_CHOICES = [
  '🌱', '💧', '☀️', '🌙', '📖', '✍️', '🌸', '🪷', '🧘‍♀️', '👟',
  '🏃‍♀️', '💪', '🥗', '🍳', '🍎', '☕️', '🍵', '🛏️', '📵', '🧴',
  '🪥', '🧺', '💊', '🎯', '📝', '🎵', '🎨', '🪴', '💌', '🐾',
  '🚲', '🏊‍♀️', '🌿', '🕯️', '🎓', '🪙', '🫖', '🌬️', '🧠', '❤️',
];
