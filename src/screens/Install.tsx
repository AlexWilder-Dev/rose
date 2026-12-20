import { Sheet } from '../components/Sheet';
import { isIOS } from '../reminders/push';

export function InstallSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ios = isIOS();
  return (
    <Sheet open={open} onClose={onClose} title="Add Rose to your Home Screen">
      <div className="install">
        <p className="muted">Rose works best as an app on your Home Screen. It opens full screen, works offline and can send gentle reminders.</p>
        {ios ? (
          <ol className="install__steps">
            <li>
              <span className="install__n">1</span>
              <span>
                Open this page in <strong>Safari</strong> and tap the <strong>Share</strong> button <ShareGlyph />
              </span>
            </li>
            <li>
              <span className="install__n">2</span>
              <span>
                Scroll down and tap <strong>Add to Home Screen</strong>
              </span>
            </li>
            <li>
              <span className="install__n">3</span>
              <span>
                Tap <strong>Add</strong>, then open Rose from your Home Screen
              </span>
            </li>
          </ol>
        ) : (
          <ol className="install__steps">
            <li>
              <span className="install__n">1</span>
              <span>
                Open the browser menu <strong>⋮</strong>
              </span>
            </li>
            <li>
              <span className="install__n">2</span>
              <span>
                Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>
              </span>
            </li>
          </ol>
        )}
        <p className="hint">Your habits stay private on your phone either way.</p>
        <button className="btn btn--soft btn--block" onClick={onClose}>
          Got it
        </button>
      </div>
    </Sheet>
  );
}

function ShareGlyph() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" style={{ verticalAlign: '-3px', marginLeft: 2 }} fill="none" stroke="#3478f6" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-label="Share">
      <path d="M12 3.8v11.4M8 7.6l4-3.9 4 3.9" />
      <path d="M7.4 10.4H6.2a1.8 1.8 0 0 0-1.8 1.8v6.3a1.8 1.8 0 0 0 1.8 1.8h11.6a1.8 1.8 0 0 0 1.8-1.8v-6.3a1.8 1.8 0 0 0-1.8-1.8h-1.2" />
    </svg>
  );
}
