import { useCallback, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router';

/**
 * Makes the phone's back gesture (and the browser's back button) close a full-screen layer
 * instead of leaving the page under it. Call it from a component that is mounted only while
 * the layer is open. Opening adds one history entry (`#key`); Back removes it and calls
 * `onClose`. Use the returned `close` for the layer's own close button, so the entry is
 * removed too and Forward never reopens a closed layer.
 */
export function useBackToClose(onClose: () => void, key: string) {
  const navigate = useNavigate();
  const { hash } = useLocation();
  const pushed = useRef(false);
  const armed = useRef(false);
  const latest = useRef(onClose);
  useEffect(() => {
    latest.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (pushed.current) return;
    pushed.current = true;
    // A hash change is not a new page: AppShell keeps the scroll position for it.
    navigate({ hash: key }, { preventScrollReset: true });
  }, [navigate, key]);

  useEffect(() => {
    if (hash === `#${key}`) {
      armed.current = true;
      return;
    }
    if (armed.current) {
      armed.current = false;
      pushed.current = false;
      latest.current();
    }
  }, [hash, key]);

  return useCallback(() => {
    if (armed.current) navigate(-1);
    else latest.current();
  }, [navigate]);
}
