import React from 'react';
import type { ToastMessage } from '../../types';
import { MaterialIcon } from './MaterialIcon';

interface ToastProps {
  toast: ToastMessage | null;
  onDismiss: () => void;
}

export const Toast: React.FC<ToastProps> = ({ toast, onDismiss }) => {
  if (!toast) return null;

  const toneClasses =
    toast.type === 'warning'
      ? 'bg-error text-on-error border-error'
      : toast.type === 'info'
        ? 'bg-tertiary-container text-on-tertiary border-tertiary'
        : 'bg-primary text-on-primary border-primary-container';

  const iconName =
    toast.type === 'warning'
      ? 'warning'
      : toast.type === 'info'
        ? 'info'
        : 'check_circle';

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 md:bottom-6 right-4 left-4 md:left-auto md:max-w-md z-50 flex justify-center md:justify-end pointer-events-none"
    >
      <div
        className={`pointer-events-auto flex items-center gap-3 px-4 py-3 rounded-xl shadow-organic-md border ${toneClasses} transition-all`}
      >
        <MaterialIcon name={iconName} className="text-xl shrink-0" filled />
        <span className="text-body-sm font-medium">{toast.text}</span>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="ml-auto p-1 rounded-lg hover:bg-white/15 transition-colors"
        >
          <MaterialIcon name="close" className="text-lg" />
        </button>
      </div>
    </div>
  );
};
