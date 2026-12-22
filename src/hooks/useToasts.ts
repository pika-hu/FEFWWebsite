import { useCallback, useEffect, useRef, useState } from 'react';
import type { ToastItem, ToastTone } from '../types/unit';

export interface ActiveToast extends ToastItem {
  leaving: boolean;
}

export function useToasts() {
  const [toasts, setToasts] = useState<ActiveToast[]>([]);
  const nextIdRef = useRef(1);
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    return () => {
      timersRef.current.forEach((id) => window.clearTimeout(id));
      timersRef.current = [];
    };
  }, []);

  const showToast = useCallback((message: string, tone: ToastTone = 'info') => {
    const id = nextIdRef.current++;
    setToasts((prev) => [...prev, { id, message, tone, leaving: false }]);

    const fadeTimer = window.setTimeout(() => {
      setToasts((prev) =>
        prev.map((t) => (t.id === id ? { ...t, leaving: true } : t)),
      );
      const removeTimer = window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 300);
      timersRef.current.push(removeTimer);
    }, 2800);

    timersRef.current.push(fadeTimer);
  }, []);

  return { toasts, showToast };
}
