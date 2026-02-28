import { useEffect } from 'react';
import { useReducedMotion } from '../../hooks/useReducedMotion';

export interface ActivationToastData {
  featureName: string;
  epSpent: number;
  focusGained: number;
}

interface ActivationToastProps extends ActivationToastData {
  onDismiss: () => void;
}

const TOAST_DURATION_MS = 2500;

export function ActivationToast({ featureName, epSpent, focusGained, onDismiss }: ActivationToastProps) {
  const skipAnimations = useReducedMotion();

  useEffect(() => {
    const timer = setTimeout(onDismiss, skipAnimations ? 1500 : TOAST_DURATION_MS);
    return () => clearTimeout(timer);
  }, [onDismiss, skipAnimations]);

  return (
    <div
      className="absolute top-2 left-1/2 -translate-x-1/2 z-50 pointer-events-none"
      role="status"
      aria-live="polite"
    >
      <div
        className={`px-3 py-2 rounded-lg border border-siphon-accent/30 bg-siphon-bg/95 backdrop-blur-sm shadow-[0_0_12px_rgba(0,212,170,0.2)] text-center ${
          skipAnimations ? '' : 'activation-toast'
        }`}
      >
        <div className="text-xs font-medium text-siphon-accent mb-0.5">
          {featureName}
        </div>
        <div className="flex items-center justify-center gap-3 text-xs tabular-nums">
          {epSpent > 0 && (
            <span className="text-ep-negative">&minus;{epSpent} EP</span>
          )}
          {focusGained > 0 && (
            <span className="text-focus">+{focusGained} Focus</span>
          )}
        </div>
      </div>
    </div>
  );
}
