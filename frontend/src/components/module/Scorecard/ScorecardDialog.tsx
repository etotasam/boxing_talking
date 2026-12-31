import { useEffect, useId, useRef } from 'react';
import type { ReactNode, RefObject } from 'react';
import { createPortal } from 'react-dom';
import { ClearFullScreenDiv } from '@/components/atomic/ClearFullScreenDiv';

type Props = {
  title: string;
  opener: HTMLButtonElement;
  fallbackFocus: RefObject<HTMLElement>;
  onClose: () => void;
  children: ReactNode;
};

export const ScorecardDialog = ({ title, opener, fallbackFocus, onClose, children }: Props) => {
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const titleId = useId();

  useEffect(() => {
    const containFocus = (event: FocusEvent) => {
      if (event.target instanceof Node && !dialogRef.current?.contains(event.target)) {
        titleRef.current?.focus();
      }
    };
    const previousOverflowY = document.body.style.overflowY;
    document.body.style.overflowY = 'hidden';
    titleRef.current?.focus();
    document.addEventListener('focusin', containFocus);
    return () => {
      document.removeEventListener('focusin', containFocus);
      document.body.style.overflowY = previousOverflowY;
      if (opener.isConnected && !opener.disabled) opener.focus();
      else fallbackFocus.current?.focus();
    };
  }, [opener, fallbackFocus]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      const dialog = dialogRef.current;
      if (event.key !== 'Tab' || !dialog) return;

      const buttons = dialog.querySelectorAll<HTMLButtonElement>('button:not(:disabled)');
      if (!buttons.length) return;

      const first = buttons[0];
      const last = buttons[buttons.length - 1];
      const focused = document.activeElement;
      const outside = !dialog.contains(focused);
      if (event.shiftKey && (focused === first || focused === titleRef.current || outside)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (focused === last || outside)) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return createPortal(
    <ClearFullScreenDiv className="z-50 flex items-center justify-center bg-black/75 p-3 supports-[height:100dvh]:h-[100dvh] pc:p-6">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="max-h-[calc(100vh-1.5rem)] w-full max-w-xl overflow-y-auto overscroll-contain rounded-xl border border-stone-600 bg-stone-900 p-3 text-stone-100 shadow-xl supports-[height:100dvh]:max-h-[calc(100dvh-1.5rem)] pc:p-6"
      >
        <h2
          id={titleId}
          ref={titleRef}
          tabIndex={-1}
          className="text-center text-xl font-bold text-yellow-400 focus:outline-none pc:text-2xl"
        >
          {title}
        </h2>
        {children}
      </div>
    </ClearFullScreenDiv>,
    document.body
  );
};
