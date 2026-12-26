import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { atMinute, dateKey, minutesOfDay } from './dates';
import type { LibraryHabit } from './library';
import type { DayEntry, Habit, Logs, PlannedNotification, PushRegistration, ReminderState, Settings, WeekReport } from './types';

export const DEFAULT_SETTINGS: Settings = {
  name: '',
  weekStartsOn: 1,
  palette: 'blush',
  sound: true,
  haptics: true,
  reminders: {
    style: 'balanced',
    smartTiming: true,
    times: { morning: 8 * 60, afternoon: 13 * 60, evening: 20 * 60 + 30 },
    quietStart: 22 * 60,
    quietEnd: 7 * 60 + 30,
    weeklyBloom: true,
  },
  onboarded: false,
};

export interface RoseData {
  habits: Habit[];
  logs: Logs;
  reports: Record<string, WeekReport>;
  settings: Settings;
  reminders: ReminderState;
  /** a seed per week so each week's rose is its own flower */
  weekSeeds: Record<string, number>;
}

interface Actions {
  addHabit: (h: Omit<Habit, 'id' | 'order' | 'createdAt'> & { createdAt?: string }) => string;
  addFromLibrary: (l: LibraryHabit) => string;
  updateHabit: (id: string, patch: Partial<Habit>) => void;
  archiveHabit: (id: string) => void;
  restoreHabit: (id: string) => void;
  deleteHabit: (id: string) => void;
  reorder: (ids: string[]) => void;
  setValue: (day: string, id: string, v: number, ticks?: string[]) => void;
  toggleSkip: (day: string, id: string) => void;
  /** correct when a habit was done (minutes after midnight on that day) */
  setDoneTime: (day: string, id: string, minutes: number) => void;
  saveReport: (r: WeekReport) => void;
  setNote: (week: string, note: string) => void;
  updateSettings: (patch: Partial<Settings>) => void;
  updateReminders: (patch: Partial<Settings['reminders']>) => void;
  recordOpen: (fromTemplate?: string) => void;
  setPlan: (plan: PlannedNotification[]) => void;
  setPush: (p: PushRegistration | undefined) => void;
  markArmSent: (arm: string, at: number) => void;
  importData: (d: RoseData) => void;
  resetAll: () => void;
}

export type Store = RoseData & Actions;

const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3);
export const stepId = () => Math.random().toString(36).slice(2, 8);

const initial = (): RoseData => ({
  habits: [],
  logs: {},
  reports: {},
  settings: DEFAULT_SETTINGS,
  reminders: { arms: {}, lastPlan: [] },
  weekSeeds: {},
});

export const useStore = create<Store>()(
  persist(
    (set, get) => ({
      ...initial(),

      addHabit: (h) => {
        const id = uid();
        const order = Math.max(0, ...get().habits.map((x) => x.order + 1));
        const habit: Habit = { ...h, id, order, createdAt: h.createdAt ?? dateKey() };
        set((s) => ({ habits: [...s.habits, habit] }));
        return id;
      },

      addFromLibrary: (l) => {
        // some ideas live in more than one part of the day (skincare: morning and evening)
        const ids = (l.slots ?? [l.slot]).map((slot) => {
          const labels = l.stepsBySlot?.[slot] ?? l.steps;
          const steps = labels?.map((label) => ({ id: stepId(), label }));
          return get().addHabit({
            name: l.name,
            emoji: l.emoji,
            slot,
            kind: l.kind,
            target: steps ? steps.length : l.target,
            unit: l.unit,
            step: l.step,
            steps,
            schedule: l.schedule,
            color: l.color,
            cue: l.cue,
            libraryId: l.id,
          });
        });
        return ids[0];
      },

      updateHabit: (id, patch) => set((s) => ({ habits: s.habits.map((h) => (h.id === id ? { ...h, ...patch } : h)) })),

      archiveHabit: (id) => set((s) => ({ habits: s.habits.map((h) => (h.id === id ? { ...h, archivedAt: dateKey() } : h)) })),

      restoreHabit: (id) =>
        set((s) => ({
          habits: s.habits.map((h) => {
            if (h.id !== id) return h;
            const { archivedAt: _drop, ...rest } = h;
            void _drop;
            return rest;
          }),
        })),

      deleteHabit: (id) =>
        set((s) => {
          const logs: Logs = {};
          for (const [day, entries] of Object.entries(s.logs)) {
            if (!(id in entries)) {
              logs[day] = entries;
              continue;
            }
            const { [id]: _gone, ...rest } = entries;
            void _gone;
            if (Object.keys(rest).length) logs[day] = rest;
          }
          return { habits: s.habits.filter((h) => h.id !== id), logs };
        }),

      reorder: (ids) =>
        set((s) => ({
          habits: s.habits.map((h) => {
            const i = ids.indexOf(h.id);
            return i >= 0 ? { ...h, order: i } : h;
          }),
        })),

      setValue: (day, id, v, ticks) =>
        set((s) => {
          const prev = s.logs[day]?.[id];
          const target = s.habits.find((h) => h.id === id)?.target ?? 1;
          const now = Date.now();
          const onTheDay = day === dateKey(new Date(now));
          const entry: DayEntry = { v: Math.max(0, Math.round(v * 1000) / 1000), at: now };
          if (ticks) entry.ticks = ticks;
          // only things ticked off on the day itself teach Rose her rhythm
          if (onTheDay) entry.t = minutesOfDay(new Date(now));
          else if (prev?.t !== undefined) entry.t = prev.t;
          if (entry.v >= target) {
            const wasDone = !!prev && !prev.skip && prev.v >= target;
            const doneAt = wasDone ? prev.doneAt : onTheDay ? now : undefined;
            if (doneAt !== undefined) entry.doneAt = doneAt;
          }
          const dayLogs = { ...(s.logs[day] ?? {}) };
          if (entry.v === 0) delete dayLogs[id];
          else dayLogs[id] = entry;
          return { logs: { ...s.logs, [day]: dayLogs } };
        }),

      setDoneTime: (day, id, minutes) =>
        set((s) => {
          const prev = s.logs[day]?.[id];
          if (!prev || prev.skip) return {};
          const entry: DayEntry = { ...prev, doneAt: atMinute(day, minutes), t: minutes };
          return { logs: { ...s.logs, [day]: { ...s.logs[day], [id]: entry } } };
        }),

      toggleSkip: (day, id) =>
        set((s) => {
          const prev = s.logs[day]?.[id];
          const dayLogs = { ...(s.logs[day] ?? {}) };
          if (prev?.skip) delete dayLogs[id];
          else dayLogs[id] = { v: 0, skip: true };
          return { logs: { ...s.logs, [day]: dayLogs } };
        }),

      saveReport: (r) => set((s) => ({ reports: { ...s.reports, [r.week]: { ...s.reports[r.week], ...r, note: r.note ?? s.reports[r.week]?.note } } })),

      setNote: (week, note) =>
        set((s) => (s.reports[week] ? { reports: { ...s.reports, [week]: { ...s.reports[week], note } } } : {})),

      updateSettings: (patch) => set((s) => ({ settings: { ...s.settings, ...patch } })),

      updateReminders: (patch) => set((s) => ({ settings: { ...s.settings, reminders: { ...s.settings.reminders, ...patch } } })),

      recordOpen: (fromTemplate) =>
        set((s) => {
          const now = Date.now();
          const arms = { ...s.reminders.arms };
          if (fromTemplate) {
            const a = arms[fromTemplate] ?? { sent: 1, opened: 0 };
            arms[fromTemplate] = { ...a, opened: a.opened + 1 };
          }
          return {
            reminders: {
              ...s.reminders,
              arms,
              lastOpen: now,
              lastOpenFromNotification: fromTemplate ? now : s.reminders.lastOpenFromNotification,
            },
          };
        }),

      setPlan: (plan) => set((s) => ({ reminders: { ...s.reminders, lastPlan: plan, lastPlanAt: Date.now() } })),

      setPush: (p) => set((s) => ({ reminders: { ...s.reminders, push: p } })),

      markArmSent: (arm, at) =>
        set((s) => {
          const a = s.reminders.arms[arm] ?? { sent: 0, opened: 0 };
          if (a.lastSent && a.lastSent >= at) return {};
          return { reminders: { ...s.reminders, arms: { ...s.reminders.arms, [arm]: { ...a, sent: a.sent + 1, lastSent: at } } } };
        }),

      importData: (d) =>
        set(() => ({
          habits: d.habits ?? [],
          logs: d.logs ?? {},
          reports: d.reports ?? {},
          settings: { ...DEFAULT_SETTINGS, ...(d.settings ?? {}), reminders: { ...DEFAULT_SETTINGS.reminders, ...(d.settings?.reminders ?? {}) } },
          reminders: { arms: d.reminders?.arms ?? {}, lastPlan: [] },
          weekSeeds: d.weekSeeds ?? {},
        })),

      resetAll: () => set(() => initial()),
    }),
    {
      name: 'rose:v1',
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (s): RoseData => ({
        habits: s.habits,
        logs: s.logs,
        reports: s.reports,
        settings: s.settings,
        reminders: s.reminders,
        weekSeeds: s.weekSeeds,
      }),
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<RoseData>;
        return {
          ...current,
          ...p,
          settings: { ...DEFAULT_SETTINGS, ...(p.settings ?? {}), reminders: { ...DEFAULT_SETTINGS.reminders, ...(p.settings?.reminders ?? {}) } },
          reminders: { arms: {}, lastPlan: [], ...(p.reminders ?? {}) },
        };
      },
    },
  ),
);

export function exportData(): RoseData {
  const s = useStore.getState();
  return { habits: s.habits, logs: s.logs, reports: s.reports, settings: s.settings, reminders: { arms: s.reminders.arms, lastPlan: [] }, weekSeeds: s.weekSeeds };
}

/** Ask the browser not to evict our data (helps on iOS). */
export async function requestPersistence() {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch {
    /* best effort */
  }
}
