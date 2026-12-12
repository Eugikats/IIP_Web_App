import { lazy, Suspense, type ComponentType } from "react";

export default function dynamic<P extends object>(loader: () => Promise<ComponentType<P> | { default: ComponentType<P> }>) {
  const Lazy = lazy(async () => {
    const mod = await loader();
    return "default" in (mod as object) ? (mod as { default: ComponentType<P> }) : { default: mod as ComponentType<P> };
  });
  return function Dynamic(props: P) {
    return <Suspense fallback={null}><Lazy {...(props as never)} /></Suspense>;
  };
}
