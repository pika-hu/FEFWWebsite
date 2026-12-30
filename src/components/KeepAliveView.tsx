import { useState, type ReactNode } from 'react';

interface KeepAliveViewProps {
  active: boolean;
  children: ReactNode;
}

/**
 * Lazily mounts a page or workspace tab on first visit and keeps its React
 * state, DOM nodes, canvases, and scroll positions alive while hidden.
 */
export function KeepAliveView({ active, children }: KeepAliveViewProps) {
  const [hasMounted, setHasMounted] = useState(active);

  if (active && !hasMounted) {
    setHasMounted(true);
  }

  if (!hasMounted) {
    return null;
  }

  return (
    <div
      hidden={!active}
      aria-hidden={!active}
      className={active ? 'flex-1 min-h-0 flex flex-col' : 'hidden'}
    >
      {children}
    </div>
  );
}
