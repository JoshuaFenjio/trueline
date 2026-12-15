"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams, useRouter } from "next/navigation";

// Top-of-page progress bar for every route change. The App Router has no
// navigation events, so it starts on (a) any click on an internal link, (b)
// any form submit, and (c) navigations started in code via
// useProgressRouter(); it finishes when the pathname or query changes.
const START = "route-progress:start";
const STOP = "route-progress:stop";
/** Fired on window whenever the URL (path or query) changes. */
export const LANDED = "route-progress:landed";

export function startProgress() { if (typeof window !== "undefined") window.dispatchEvent(new Event(START)); }
export function stopProgress() { if (typeof window !== "undefined") window.dispatchEvent(new Event(STOP)); }

/** Drop-in for useRouter() whose push/replace show the progress bar. */
export function useProgressRouter() {
  const router = useRouter();
  return {
    ...router,
    push: (href: string, opts?: Parameters<typeof router.push>[1]) => { if (!sameUrl(href)) startProgress(); router.push(href, opts); },
    replace: (href: string, opts?: Parameters<typeof router.replace>[1]) => { if (!sameUrl(href)) startProgress(); router.replace(href, opts); },
  };
}

function sameUrl(href: string): boolean {
  try {
    const u = new URL(href, location.href);
    return u.pathname === location.pathname && u.search === location.search; // hash-only change: no route change
  } catch { return false; }
}

export function RouteProgress() {
  const path = usePathname();
  const search = useSearchParams();
  const [state, setState] = useState<"idle" | "running" | "done">("idle");
  const timer = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    const start = () => {
      clearTimeout(timer.current);
      setState("running");
      timer.current = setTimeout(() => setState("done"), 10000); // never hang forever
    };
    const stop = () => setState((s) => (s === "running" ? "done" : s));
    const onClick = (e: MouseEvent) => {
      // Capture phase: <Link> calls preventDefault() itself, so don't read it here.
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a");
      if (!a || !a.href || a.target === "_blank" || a.hasAttribute("download")) return;
      const u = new URL(a.href, location.href);
      if (u.origin !== location.origin || sameUrl(u.href)) return;
      start();
    };
    // Bubble phase (after React's handlers), so a form that handles itself
    // with preventDefault() doesn't start the bar.
    const onSubmit = (e: SubmitEvent) => { if (!e.defaultPrevented) start(); };
    document.addEventListener("click", onClick, true);
    document.addEventListener("submit", onSubmit);
    window.addEventListener(START, start);
    window.addEventListener(STOP, stop);
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("submit", onSubmit);
      window.removeEventListener(START, start);
      window.removeEventListener(STOP, stop);
    };
  }, []);

  // The URL changed: the new route is rendering — finish the bar.
  // With a loading.tsx the router commits the new URL at once and shows the
  // skeleton; the page itself is still on its way. So: finish only when no
  // skeleton is on screen (watch the DOM until it is replaced).
  useEffect(() => {
    window.dispatchEvent(new Event(LANDED));
    const finish = () => setState((s) => (s === "running" ? "done" : s));
    if (!document.querySelector("[data-skeleton]")) { finish(); return; }
    const mo = new MutationObserver(() => { if (!document.querySelector("[data-skeleton]")) { mo.disconnect(); finish(); } });
    mo.observe(document.body, { childList: true, subtree: true });
    return () => mo.disconnect();
  }, [path, search]);
  useEffect(() => {
    if (state !== "done") return;
    clearTimeout(timer.current);
    const t = setTimeout(() => setState("idle"), 350);
    return () => clearTimeout(t);
  }, [state]);

  return (
    <div aria-hidden="true" className="route-progress" data-state={state} data-route-progress={state}>
      <div className="route-progress-bar" />
    </div>
  );
}
