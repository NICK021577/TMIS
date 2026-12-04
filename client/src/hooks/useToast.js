import { useState, useCallback, useRef } from 'react';

/**
 * useToast — lightweight toast notification hook
 *
 * Usage:
 *   const { toast, notify } = useToast();
 *   notify('Activity created!');
 *   notify('Cannot reach the server.', 'error');
 *   // then render <Toast {...toast} /> somewhere at the root
 */
export function useToast(duration = 2800) {
  const [toast, setToast] = useState({ message: '', tone: 'success' });
  const timer = useRef();

  const notify = useCallback((message, tone = 'success') => {
    // a new message restarts the clock, so an older timer cannot cut it short
    clearTimeout(timer.current);
    setToast({ message, tone });
    // errors stay longer so there is time to read them
    timer.current = setTimeout(() => setToast({ message: '', tone }), tone === 'error' ? duration * 2 : duration);
  }, [duration]);

  return { toast, notify };
}
