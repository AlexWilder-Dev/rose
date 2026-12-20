import { useStore } from './store';

let switchLabel: HTMLLabelElement | null = null;

/** iOS Safari has no Vibration API, but toggling a native switch gives a real haptic tick (iOS 18+). */
function iosTick() {
  if (!switchLabel) {
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.setAttribute('switch', '');
    input.id = 'rose-haptic';
    input.style.display = 'none';
    switchLabel = document.createElement('label');
    switchLabel.htmlFor = 'rose-haptic';
    switchLabel.style.display = 'none';
    document.body.append(input, switchLabel);
  }
  switchLabel.click();
}

export function haptic(kind: 'light' | 'success' | 'soft' = 'light') {
  if (!useStore.getState().settings.haptics) return;
  try {
    if ('vibrate' in navigator && typeof navigator.vibrate === 'function') {
      navigator.vibrate(kind === 'success' ? [12, 60, 18] : kind === 'soft' ? 6 : 10);
      return;
    }
    iosTick();
    if (kind === 'success') setTimeout(iosTick, 110);
  } catch {
    /* decoration only */
  }
}
