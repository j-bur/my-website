import type { ReactNode } from 'react';

interface SwitchProps {
  on: boolean;
  onToggle: () => void;
  className?: string;
  children: ReactNode;
}

/** A sliding on/off switch with its label. */
export function Switch({ on, onToggle, className = '', children }: SwitchProps) {
  return (
    <button type="button" role="switch" aria-checked={on} className={`switch ${className}`} onClick={onToggle}>
      <span className="switch-track" aria-hidden="true" />
      {children}
    </button>
  );
}
