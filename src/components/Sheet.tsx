import { AnimatePresence, motion, useDragControls, type PanInfo } from 'motion/react';
import { useEffect, useRef, type ReactNode } from 'react';
import { IconClose } from './Icons';

interface Props {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  children: ReactNode;
  /** full = nearly full height; auto = sized to content */
  height?: 'full' | 'auto';
  footer?: ReactNode;
  label?: string;
}

/** A bottom sheet that feels native: spring in, drag the handle (or the header) down to dismiss. */
export function Sheet({ open, onClose, title, children, height = 'auto', footer, label }: Props) {
  const controls = useDragControls();
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (info.offset.y > 110 || info.velocity.y > 600) onClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="sheet-layer">
          <motion.div className="sheet-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }} onClick={onClose} />
          <motion.div
            ref={panelRef}
            className={`sheet sheet--${height}`}
            role="dialog"
            aria-modal="true"
            aria-label={label ?? (typeof title === 'string' ? title : undefined)}
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', stiffness: 380, damping: 38, mass: 0.9 }}
            drag="y"
            dragListener={false}
            dragControls={controls}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0.02, bottom: 0.7 }}
            onDragEnd={onDragEnd}
          >
            <div className="sheet__grab" onPointerDown={(e) => controls.start(e)}>
              <span />
            </div>
            {title !== undefined && (
              <div className="sheet__head" onPointerDown={(e) => controls.start(e)}>
                <h2 className="sheet__title display">{title}</h2>
                <button className="icon-btn" onClick={onClose} aria-label="Close">
                  <IconClose />
                </button>
              </div>
            )}
            <div className="sheet__body">{children}</div>
            {footer && <div className="sheet__foot">{footer}</div>}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
