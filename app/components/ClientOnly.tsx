import { type ReactNode, Suspense, useSyncExternalStore } from "react";

const subscribe = () => () => {};

// Renders children only in the browser. The MDX editor touches browser-only
// globals when its module loads, so the server must never evaluate it.
export default function ClientOnly({ children }: { children: ReactNode }) {
  const mounted = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  if (!mounted) return null;
  return <Suspense fallback={null}>{children}</Suspense>;
}
