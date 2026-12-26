import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { useEffect } from 'react';
import { PaperBackground, TabBar, ToastHost } from './components/Chrome';
import { SvgDefs } from './components/Paint';
import { useAppBadge, useTimeOfDayTint } from './lib/hooks';
import { requestPersistence, useStore } from './lib/store';
import { useUI } from './lib/ui';
import { AddHabitSheet } from './screens/AddHabit';
import { HabitSheet } from './screens/HabitSheet';
import { Habits } from './screens/Habits';
import { Onboarding } from './screens/Onboarding';
import { Reflect } from './screens/Reflect';
import { SettingsSheet } from './screens/Settings';
import { ShareSheet } from './screens/Share';
import { Today } from './screens/Today';
import { InstallSheet } from './screens/Install';
import { useReminders } from './reminders/useReminders';

export function App() {
  useTimeOfDayTint();
  useReminders();
  useAppBadge();
  const onboarded = useStore((s) => s.settings.onboarded);
  const tab = useUI((s) => s.tab);
  const sheet = useUI((s) => s.sheet);
  const close = useUI((s) => s.close);

  useEffect(() => {
    void requestPersistence();
    const params = new URLSearchParams(location.search);
    const n = params.get('n');
    useStore.getState().recordOpen(n ?? undefined);
    const go = params.get('go');
    if (go === 'reflect' || go === 'habits' || go === 'today') useUI.getState().setTab(go);
    if (n || go) history.replaceState(null, '', location.pathname);
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <SvgDefs />
      <PaperBackground />
      <div className="app">
        {!onboarded ? (
          <Onboarding />
        ) : (
          <>
            <AnimatePresence mode="wait" initial={false}>
              <motion.main key={tab} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}>
                {tab === 'today' && <Today />}
                {tab === 'habits' && <Habits />}
                {tab === 'reflect' && <Reflect />}
              </motion.main>
            </AnimatePresence>
            <TabBar />
          </>
        )}
        <AddHabitSheet open={sheet?.type === 'add'} mode={sheet?.type === 'add' ? sheet.mode : undefined} prefill={sheet?.type === 'add' ? sheet.prefill : undefined} onClose={close} />
        <HabitSheet sheet={sheet?.type === 'habit' || sheet?.type === 'edit' ? sheet : null} onClose={close} />
        <SettingsSheet open={sheet?.type === 'settings'} onClose={close} />
        <ShareSheet week={sheet?.type === 'share' ? sheet.week : null} onClose={close} />
        <InstallSheet open={sheet?.type === 'install'} onClose={close} />
        <ToastHost />
      </div>
    </MotionConfig>
  );
}
