export type Slot = 'morning' | 'afternoon' | 'evening' | 'anytime';
export const SLOTS: Slot[] = ['morning', 'afternoon', 'evening', 'anytime'];

export type Schedule =
  | { type: 'daily' }
  | { type: 'days'; days: number[] } // 0 = Sunday … 6 = Saturday
  | { type: 'weekly'; times: number };

export type HabitKind = 'check' | 'count' | 'steps';

/** one item of a checklist habit, e.g. "Vitamin C serum" */
export interface HabitStep {
  id: string;
  label: string;
}

export interface Habit {
  id: string;
  name: string;
  emoji: string;
  slot: Slot;
  kind: HabitKind;
  /** 1 for check habits */
  target: number;
  unit?: string;
  /** amount added by one tap of “+” */
  step: number;
  /** checklist items (kind 'steps'); target is their count */
  steps?: HabitStep[];
  schedule: Schedule;
  /** accent key from HABIT_COLORS */
  color: string;
  /** implementation intention: “After I …” */
  cue?: string;
  libraryId?: string;
  /** date key the habit started counting */
  createdAt: string;
  /** date key from which it no longer counts */
  archivedAt?: string;
  order: number;
}

export interface DayEntry {
  v: number;
  /** minute of day it was last progressed on the day itself (for learning reminder timing) */
  t?: number;
  /** when it was last progressed (epoch ms) */
  at?: number;
  /** when it reached its goal (epoch ms); unknown for things filled in later, and she can correct it */
  doneAt?: number;
  /** a planned rest — not expected that day */
  skip?: boolean;
  /** which checklist steps are ticked (kind 'steps') */
  ticks?: string[];
}

/** date key → habit id → entry */
export type Logs = Record<string, Record<string, DayEntry>>;

export interface WeekHabitSummary {
  id: string;
  name: string;
  emoji: string;
  color: string;
  done: number;
  expected: number;
  /** per-day state, week order */
  days: DayState[];
}

export type DayState = 'done' | 'partial' | 'missed' | 'skipped' | 'rest' | 'future' | 'open';

export interface WeekReport {
  week: string; // week-start date key
  score: number; // 0–100
  bloom: number;
  vitality: number;
  palette: string;
  seed: number;
  createdAt: number;
  note?: string;
  habits: WeekHabitSummary[];
  /** true when made after the week ended */
  final: boolean;
}

export type ReminderStyle = 'off' | 'gentle' | 'balanced';

export interface ReminderSettings {
  style: ReminderStyle;
  smartTiming: boolean;
  /** default nudge times, minutes after midnight */
  times: Record<Exclude<Slot, 'anytime'>, number>;
  quietStart: number;
  quietEnd: number;
  weeklyBloom: boolean;
}

export interface Settings {
  name: string;
  weekStartsOn: 0 | 1;
  palette: string;
  sound: boolean;
  haptics: boolean;
  reminders: ReminderSettings;
  onboarded: boolean;
  todayView?: 'list' | 'timeline';
  /** show how many habits are left today on the app icon */
  iconBadge?: boolean;
}

export interface BanditArm {
  sent: number;
  opened: number;
  lastSent?: number;
}

export interface PushRegistration {
  server: string;
  id: string;
  token: string;
  endpoint: string;
}

export interface PlannedNotification {
  id: string;
  at: number;
  title: string;
  body: string;
  tag?: string;
  url?: string;
  data?: Record<string, unknown>;
}

export interface ReminderState {
  arms: Record<string, BanditArm>;
  /** last plan uploaded (to reconcile what was probably delivered) */
  lastPlan: PlannedNotification[];
  lastPlanAt?: number;
  push?: PushRegistration;
  /** last time the app was opened */
  lastOpen?: number;
  lastOpenFromNotification?: number;
}
