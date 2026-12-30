import { cloneElement, useId, type ReactElement } from 'react';
import { AlertIcon } from '@/components/common/icons';
import { cx } from '@/components/common/Page';
import ui from '@/components/common/ui.module.css';

export function Field({
  label,
  hint,
  error,
  className,
  hideLabel = false,
  noteId,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  className?: string;
  hideLabel?: boolean;
  /** The id of a longer note elsewhere in the form that also describes the control. */
  noteId?: string;
  /** One control (input, select or textarea). */
  children: ReactElement<{ 'aria-labelledby'?: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean }>;
}) {
  const id = useId();
  const message = error ?? hint;
  // The label alone names the control; the error, or else the hint, describes it, so the error is read with the field
  // without being repeated in its name
  const control = cloneElement(children, {
    'aria-labelledby': `${id}-label`,
    'aria-describedby': [message && `${id}-message`, noteId].filter(Boolean).join(' ') || undefined,
    'aria-invalid': error ? true : undefined,
  });
  return (
    <label className={cx(ui.field, className)}>
      <span id={`${id}-label`} className={hideLabel ? ui.visuallyHidden : ui.label}>
        {label}
      </span>
      {control}
      {error && (
        <span id={`${id}-message`} className={ui.error}>
          <AlertIcon width={14} height={14} />
          {error}
        </span>
      )}
      {hint && !error && (
        <span id={`${id}-message`} className={ui.hint}>
          {hint}
        </span>
      )}
    </label>
  );
}
