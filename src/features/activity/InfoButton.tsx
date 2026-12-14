import { useState, type ReactNode } from 'react';
import { Info } from 'lucide-react';
import { BottomSheet } from '@/components/kit';

/**
 * A small (i) that keeps explanations out of the way: the numbers stay on screen, the words
 * behind it open in a sheet.
 */
export function InfoButton({
  title,
  label,
  children,
  ...rest
}: {
  title: string;
  /** What the button explains, for screen readers ("About calories burned"). */
  label: string;
  children: ReactNode;
  [data: `data-${string}`]: unknown;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={label}
        className="pressable chrome tap-target inline-flex size-8 shrink-0 items-center justify-center rounded-full text-text-2"
        {...rest}
      >
        <Info className="size-[1.125rem]" aria-hidden />
      </button>
      <BottomSheet open={open} onClose={() => setOpen(false)} title={title}>
        {open ? <div className="flex flex-col gap-3 pb-2">{children}</div> : null}
      </BottomSheet>
    </>
  );
}
