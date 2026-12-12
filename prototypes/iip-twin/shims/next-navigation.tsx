import { useMemo } from "react";
import { back, navigate, useLocation } from "./router";

export class Redirect { constructor(public to: string) {} }
export function redirect(to: string): never { throw new Redirect(to); }
export const permanentRedirect = redirect;
export function notFound(): never { throw new Redirect("/app"); }

const router = {
  push: (to: string) => navigate(to),
  replace: (to: string) => navigate(to, true),
  back,
  forward: () => undefined,
  prefetch: () => undefined,
  refresh: () => undefined,
};
export const useRouter = () => router;
export const usePathname = () => useLocation().pathname;
export const useParams = <T,>() => useLocation().params as unknown as T;
export function useSearchParams() {
  const { search } = useLocation();
  return useMemo(() => new URLSearchParams(search), [search]);
}
export const useSelectedLayoutSegment = () => useLocation().pathname.split("/")[2] ?? null;
export const useSelectedLayoutSegments = () => useLocation().pathname.split("/").slice(2);
