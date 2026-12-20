import { create } from 'zustand';

export type Tab = 'today' | 'habits' | 'reflect';

export type Sheet =
  | { type: 'add'; mode?: 'create' | 'ideas'; prefill?: string }
  | { type: 'habit'; id: string; day: string }
  | { type: 'edit'; id: string }
  | { type: 'settings' }
  | { type: 'share'; week: string }
  | { type: 'install' };

export interface Toast {
  id: number;
  text: string;
  action?: { label: string; run: () => void };
}

interface UI {
  tab: Tab;
  sheet: Sheet | null;
  toast: Toast | null;
  /** day being viewed on Today (null = today) */
  viewDay: string | null;
  /** bumps when a habit completes, so the rose can respond */
  celebrate: number;
  reflectWeek: string | null;
  setTab: (t: Tab) => void;
  open: (s: Sheet) => void;
  close: () => void;
  showToast: (text: string, action?: Toast['action']) => void;
  hideToast: () => void;
  setViewDay: (d: string | null) => void;
  bumpCelebrate: () => void;
  setReflectWeek: (w: string | null) => void;
}

export const useUI = create<UI>()((set) => ({
  tab: 'today',
  sheet: null,
  toast: null,
  viewDay: null,
  celebrate: 0,
  reflectWeek: null,
  setTab: (tab) => set({ tab }),
  open: (sheet) => set({ sheet }),
  close: () => set({ sheet: null }),
  showToast: (text, action) => set({ toast: { id: Date.now(), text, action } }),
  hideToast: () => set({ toast: null }),
  setViewDay: (viewDay) => set({ viewDay }),
  bumpCelebrate: () => set((s) => ({ celebrate: s.celebrate + 1 })),
  setReflectWeek: (reflectWeek) => set({ reflectWeek }),
}));
