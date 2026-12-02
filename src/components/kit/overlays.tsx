import {
  createContext,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useBackToClose } from '@/lib/useBackToClose';
import { DestructiveButton, IconButton, PrimaryButton, SecondaryButton } from './actions';
import { isEditing, keyboardInset, viewportBaseline } from './keyboard';

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  /** Title (Title style) in the sticky header. Always given, for the accessible name. */
  title: ReactNode;
  /** Meta --text-2 line under the title. */
  subtitle?: ReactNode;
  /** No visible header or close button; the content shows its own title. Escape and the
   * backdrop still close it. */
  hideHeader?: boolean;
  children: ReactNode;
  /** Pinned footer: buttons 52 high, above the safe area. */
  footer?: ReactNode;
  /** Kept for older callers: every sheet is now a centred dialog. */
  presentation?: 'sheet' | 'dialog';
  /** Wider on desktop (672 instead of 480), for forms with columns. */
  wide?: boolean;
  /**
   * A fixed, tall panel (most of the screen) that does not change size as its content does:
   * for search and logging, so results have room and the panel never jumps while typing.
   */
  tall?: boolean;
  className?: string;
}

/**
 * Keeps the page behind an open sheet still. Fixing the body in place is the one way that also
 * stops touch scrolling on iPhone; the scroll position is put back when the last sheet closes.
 */
let locks = 0;
let lockedAt = 0;
function lockPageScroll() {
  locks += 1;
  if (locks > 1) return;
  lockedAt = window.scrollY;
  const body = document.body.style;
  body.position = 'fixed';
  body.top = `-${lockedAt}px`;
  body.left = '0';
  body.right = '0';
  body.width = '100%';
  document.documentElement.style.overscrollBehavior = 'none';
}
function unlockPageScroll() {
  locks = Math.max(0, locks - 1);
  if (locks > 0) return;
  const body = document.body.style;
  body.position = '';
  body.top = '';
  body.left = '';
  body.right = '';
  body.width = '';
  document.documentElement.style.overscrollBehavior = '';
  window.scrollTo(0, lockedAt);
}

/**
 * Follows the keyboard while a sheet is open, so the sheet can sit above it. Only counts while
 * a field has focus, and only what the keyboard adds beyond what the visual viewport already
 * missed when the sheet opened: on newer iPhones the browser's own toolbars make the visual
 * viewport shorter than the window, and reading that as a keyboard squashed every sheet.
 */
function useKeyboardInset(active: boolean): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const vv = typeof window !== 'undefined' ? window.visualViewport : null;
    if (!active || !vv) return;
    const baseline = viewportBaseline(window.innerHeight, vv);
    const update = () =>
      setInset(isEditing() ? keyboardInset(window.innerHeight, vv, baseline) : 0);
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    document.addEventListener('focusout', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
      document.removeEventListener('focusout', update);
      setInset(0);
    };
  }, [active]);
  return inset;
}

/**
 * A centred panel on every screen size (max 480, or 672 when `wide`), fading and scaling in.
 * It never slides up from the bottom: iPhones placed bottom-anchored dialogs partly below the
 * screen. Built on <dialog>: focus is trapped, Escape and a tap outside close it, and focus
 * returns to the control that opened it. With the keyboard up it moves above it.
 */
export function BottomSheet({
  open,
  onClose,
  title,
  subtitle,
  hideHeader,
  children,
  footer,
  wide,
  tall,
  className,
}: BottomSheetProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<Element | null>(null);
  const titleId = useId();
  const subtitleId = useId();
  const onCloseRef = useRef(onClose);
  useLayoutEffect(() => {
    onCloseRef.current = onClose;
  });
  const keyboard = useKeyboardInset(open);

  useEffect(() => {
    if (!open) return;
    lockPageScroll();
    return unlockPageScroll;
  }, [open]);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      opener.current = document.activeElement;
      dialog.showModal();
      // The browser focuses the first control; a sheet can name a better one.
      dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  // A sheet whose parent unmounts it while open (form sheets are mounted only while open)
  // never gets a close event: focus would fall to the page. Give it back to the opener once the
  // dialog has really left the page (a StrictMode re-run leaves it connected).
  useEffect(() => {
    const dialog = ref.current;
    return () => {
      window.setTimeout(() => {
        if (!dialog || dialog.isConnected) return;
        const el = opener.current;
        opener.current = null;
        const active = document.activeElement;
        if (active && active !== document.body) return;
        if (el instanceof HTMLElement && el.isConnected) el.focus({ preventScroll: true });
      }, 0);
    };
  }, []);

  const restoreFocus = () => {
    const el = opener.current;
    opener.current = null;
    if (el instanceof HTMLElement && el.isConnected) el.focus({ preventScroll: true });
  };

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={subtitle ? subtitleId : undefined}
      onClose={() => {
        restoreFocus();
        if (open) onCloseRef.current();
      }}
      onCancel={(e) => {
        e.preventDefault();
        onCloseRef.current();
      }}
      onClick={(e) => {
        // A click on the backdrop lands on the dialog element itself.
        if (e.target === e.currentTarget) onCloseRef.current();
      }}
      style={
        // Above the keyboard on iPhone, and never taller than the space left.
        keyboard
          ? {
              marginBottom: keyboard + 8,
              // Never squashed below a usable height, whatever the browser reports.
              maxHeight: `max(16rem, calc(100% - ${keyboard}px - 1.5rem))`,
              ...(tall ? { height: `max(16rem, calc(100% - ${keyboard}px - 1.5rem))` } : {}),
            }
          : undefined
      }
      data-tall={tall ? '' : undefined}
      className={cn(
        'kit-sheet hidden flex-col overflow-hidden rounded-panel bg-surface p-0 text-text-1 open:flex backdrop:bg-overlay',
        // Height rules live in index.css (.kit-sheet): they keep clear of the status bar and
        // the home indicator, which iOS Safari blurs.
        'm-auto w-[calc(100vw-1.5rem)]',
        wide ? 'max-w-2xl' : 'max-w-[30rem]',
        className,
      )}
    >
      {open ? (
        <>
          <div className="chrome shrink-0">
            {hideHeader ? (
              // The visible title is part of the content; this names the dialog.
              <h2 id={titleId} className="sr-only">
                {title}
              </h2>
            ) : (
              <header className="flex items-start justify-between gap-3 px-5 pt-5 pb-3">
                <div className="min-w-0">
                  <h2 id={titleId} className="type-title text-text-1">
                    {title}
                  </h2>
                  {subtitle ? (
                    <p id={subtitleId} className="type-meta mt-0.5 text-text-2">
                      {subtitle}
                    </p>
                  ) : null}
                </div>
                <IconButton
                  label="Close"
                  size={32}
                  icon={<X strokeWidth={2.25} />}
                  onClick={() => onCloseRef.current()}
                  className="text-text-2"
                />
              </header>
            )}
          </div>
          <div
            data-sheet-body
            className={cn(
              // Auto basis, not 0: a zero basis collapsed the content in a sheet with no fixed height
              // on newer iPhone Safari, leaving only the header.
              // Never sideways: a chip row scrolled past its end used to drag the whole form.
              'min-h-0 flex-auto overflow-x-hidden overflow-y-auto overscroll-contain px-5',
              footer ? 'pb-4' : 'pb-5',
            )}
          >
            {children}
          </div>
          {footer ? (
            <footer className="shrink-0 border-t-[0.5px] border-divider bg-surface px-5 pt-3 pb-4">
              {footer}
            </footer>
          ) : null}
        </>
      ) : null}
    </dialog>
  );
}

/** A centred dialog: the desktop presentation of a sheet, available on every width. */
export function Dialog(props: Omit<BottomSheetProps, 'presentation'>) {
  return <BottomSheet {...props} presentation="dialog" />;
}

interface ConfirmSheetProps {
  open: boolean;
  title: string;
  body?: ReactNode;
  confirmLabel: string;
  /** The neutral action below the primary one. */
  cancelLabel?: string;
  /** Destructive confirm: DestructiveButton instead of PrimaryButton. */
  destructive?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

/** Headline title, Body --text-2 body, the confirm on top and the neutral action below. */
export function ConfirmSheet({
  open,
  title,
  body,
  confirmLabel,
  cancelLabel = 'Cancel',
  destructive,
  busy,
  onConfirm,
  onClose,
}: ConfirmSheetProps) {
  const Confirm = destructive ? DestructiveButton : PrimaryButton;
  return (
    <BottomSheet open={open} onClose={onClose} title={title} hideHeader>
      <div className="pt-4">
        <p className="type-headline text-text-1" aria-hidden>
          {title}
        </p>
        {body ? <div className="type-body mt-2 text-text-2">{body}</div> : null}
        <div className="mt-6 flex flex-col gap-2">
          <Confirm block loading={busy} onClick={onConfirm}>
            {confirmLabel}
          </Confirm>
          {/* Focus starts on the safe choice, so Enter never confirms by default (X2). */}
          <SecondaryButton block onClick={onClose} data-autofocus>
            {cancelLabel}
          </SecondaryButton>
        </div>
      </div>
    </BottomSheet>
  );
}

/**
 * A full-screen layer (December 2026), for work that needs the whole screen: the story card
 * editor. Its own top bar holds Close and the title; the phone's back gesture and Escape close
 * it too (one history entry, `#full`), and the page behind stays still. Mount its content only
 * while open, like every sheet.
 */
export function FullScreenSheet({
  open,
  onClose,
  title,
  subtitle,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  if (!open) return null;
  return (
    <FullScreenLayer onClose={onClose} title={title} subtitle={subtitle}>
      {children}
    </FullScreenLayer>
  );
}

function FullScreenLayer({
  onClose,
  title,
  subtitle,
  children,
}: {
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const opener = useRef<Element | null>(null);
  const close = useBackToClose(onClose, 'full');
  const [footer, setFooter] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    lockPageScroll();
    return unlockPageScroll;
  }, []);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) {
      opener.current = document.activeElement;
      d.showModal();
    }
    return () => {
      const el = opener.current;
      window.setTimeout(() => {
        if (el instanceof HTMLElement && el.isConnected && document.activeElement === document.body)
          el.focus({ preventScroll: true });
      }, 0);
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      className="fixed inset-0 m-0 flex h-dvh max-h-none w-screen max-w-none flex-col bg-bg p-0 text-text-1 backdrop:bg-bg"
      data-fullscreen
    >
      <header
        className="chrome flex shrink-0 items-center gap-3 border-b-[0.5px] border-divider bg-bg/90 px-3 pb-2 backdrop-blur-xl"
        style={{
          paddingTop: 'calc(env(safe-area-inset-top, 0px) + 0.5rem)',
          paddingLeft: 'max(0.75rem, env(safe-area-inset-left, 0px))',
          paddingRight: 'max(0.75rem, env(safe-area-inset-right, 0px))',
        }}
      >
        <button
          type="button"
          onClick={close}
          aria-label="Close"
          className="pressable flex size-11 shrink-0 items-center justify-center rounded-full bg-fill text-text-1"
          data-fullscreen-close
        >
          <X className="size-5" aria-hidden />
        </button>
        <div className="min-w-0 flex-1 text-center">
          <h2 id={titleId} className="type-headline truncate text-text-1">
            {title}
          </h2>
          {subtitle ? <p className="type-caption truncate text-text-2">{subtitle}</p> : null}
        </div>
        {/* Balances the Close button so the title sits in the middle. */}
        <span aria-hidden className="size-11 shrink-0" />
      </header>
      <div
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
        style={{
          paddingLeft: 'max(1rem, env(safe-area-inset-left, 0px))',
          paddingRight: 'max(1rem, env(safe-area-inset-right, 0px))',
          paddingBottom: '1.25rem',
        }}
        data-fullscreen-body
      >
        <div className="mx-auto w-full max-w-5xl pt-4">
          <FullScreenFooterContext.Provider value={footer}>
            {children}
          </FullScreenFooterContext.Provider>
        </div>
      </div>
      {/* Actions the content puts here (FullScreenFooter) stay below the scrolling area, so they
          never cover what the person is editing. Empty, it takes no room. */}
      <div
        ref={setFooter}
        className="shrink-0 border-t-[0.5px] border-divider bg-bg empty:hidden"
        style={{
          paddingLeft: 'max(1rem, env(safe-area-inset-left, 0px))',
          paddingRight: 'max(1rem, env(safe-area-inset-right, 0px))',
          paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 0.75rem)',
        }}
        data-fullscreen-footer
      />
    </dialog>
  );
}

const FullScreenFooterContext = createContext<HTMLDivElement | null>(null);

/**
 * Puts its children in the full-screen layer's bottom bar (below the scrolling content). Outside
 * a full-screen layer they render where they are.
 */
export function FullScreenFooter({ children }: { children: ReactNode }) {
  const el = useContext(FullScreenFooterContext);
  return el ? createPortal(children, el) : <>{children}</>;
}
