import "./storage";
import "./mobile";
import { Component, createElement, useEffect, useMemo, useState, type ComponentType, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { Toaster } from "sonner";
import { routes } from "virtual:routes";
import LovableVisualParityGate from "@/components/iip/LovableVisualParityGate";
import { ThemeProvider } from "@/components/ThemeProvider";
import { install, navigate, setParams, useLocation } from "../shims/router";
import { Redirect } from "../shims/next-navigation";
import { startBackend, useVersion } from "./backend";
import Dock from "./Dock";
import ClaimPage from "./flow/ClaimPage";
import HowPage from "./flow/HowPage";
import PricingPage from "./flow/PricingPage";
import QuotesPage from "./flow/QuotesPage";
import SetupPage from "./flow/SetupPage";
import TodayPage from "./flow/TodayPage";
import WorkflowMapPage from "./flow/WorkflowMapPage";

// The screens the twin adds, and the claim page it replaces.
const NEW: Record<string, ComponentType> = { "/app/today": TodayPage, "/app/quotes": QuotesPage, "/app/pricing": PricingPage, "/app/how": HowPage, "/app/workflow-map": WorkflowMapPage };

function match(segments: string[], parts: string[]) {
  const params: Record<string, string | string[]> = {};
  let i = 0;
  for (const s of segments) {
    if (s.startsWith("[[...")) { if (parts.length > i) params[s.slice(5, -2)] = parts.slice(i); i = parts.length; }
    else if (s.startsWith("[...")) { if (parts.length <= i) return null; params[s.slice(4, -1)] = parts.slice(i); i = parts.length; }
    else if (s.startsWith("[")) { if (parts.length <= i) return null; params[s.slice(1, -1)] = decodeURIComponent(parts[i++]); }
    else if (parts[i++] !== s) return null;
  }
  return i === parts.length ? params : null;
}

function resolve(pathname: string, search = ""): { route: { page: ComponentType<any>; layouts: ComponentType<any>[] }; params: Record<string, string | string[]> } | null {
  const Own = NEW[pathname] ?? (/^\/app\/claims\/[0-9a-f-]{36}$/.test(pathname) && !search.includes("old=1") ? ClaimPage : null);
  // Set-up has the whole screen to itself.
  if (pathname === "/app/setup") return { route: { page: SetupPage, layouts: [] }, params: {} };
  // New screens sit inside the same shell as the portal's own.
  if (Own) return { route: { page: Own as ComponentType<any>, layouts: resolve("/app/claims")!.route.layouts }, params: {} };
  const parts = pathname.split("/").filter(Boolean);
  for (const route of routes) {
    const params = match(route.segments, parts);
    if (params) return { route, params };
  }
  return null;
}

// Some pages are server components (async functions). They are awaited here, then shown.
function Page({ page, params, search }: { page: ComponentType<any>; params: Record<string, unknown>; search: string }) {
  const props = useMemo(() => ({ params: Promise.resolve(params), searchParams: Promise.resolve(Object.fromEntries(new URLSearchParams(search))) }), [params, search]);
  const [element, setElement] = useState<ReactNode>(null);
  const isAsync = page.constructor.name === "AsyncFunction";
  useEffect(() => {
    if (!isAsync) return;
    let live = true;
    (page as unknown as (p: unknown) => Promise<ReactNode>)(props)
      .then((el) => live && setElement(el))
      .catch((error) => { if (error instanceof Redirect) navigate(error.to, true); else console.error(error); });
    return () => { live = false; };
  }, [isAsync, page, props]);
  return isAsync ? <>{element}</> : createElement(page, props);
}

class Boundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error) {
    if (error instanceof Redirect) { this.setState({ error: null }); navigate((error as Redirect).to, true); }
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div style={{ padding: 32 }}>
        <p style={{ fontWeight: 600 }}>This screen could not be shown in the twin.</p>
        <p style={{ color: "#6b7280" }}>{this.state.error.message}</p>
        <button type="button" onClick={() => { this.setState({ error: null }); navigate("/app"); }}>Go to the workspace</button>
      </div>
    );
  }
}

function App() {
  const location = useLocation();
  const version = useVersion();
  const found = useMemo(() => resolve(location.pathname, location.search), [location.pathname, location.search]);
  useEffect(() => { window.scrollTo(0, 0); }, [location.pathname]);
  if (found) setParams(found.params);

  let content: ReactNode = <div style={{ padding: 32 }}>There is no screen at {location.pathname}. <button type="button" onClick={() => navigate("/app")}>Go to the workspace</button></div>;
  if (found) {
    // The key reloads the screen when the WhatsApp chat or a reset changes the records underneath it.
    content = <Boundary key={location.pathname}><Page key={`${location.pathname}${location.search}:${version}`} page={found.route.page} params={found.params} search={location.search} /></Boundary>;
    for (const Layout of [...found.route.layouts].reverse()) content = <Layout>{content}</Layout>;
  }
  return (
    <ThemeProvider>
      <div id="portal"><LovableVisualParityGate>{content}</LovableVisualParityGate></div>
      <Toaster position="top-right" richColors closeButton />
      <Dock />
    </ThemeProvider>
  );
}

install("/app/today");
window.print = () => undefined;
window.confirm = () => true;
window.prompt = (message?: string) => { void message; return "Reason given in the twin"; };
startBackend().then(() => createRoot(document.getElementById("root")!).render(<App />));
