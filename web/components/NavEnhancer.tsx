"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

// Progressive enhancement over the <details>-based nav menus: opening one closes
// the others, a click outside closes all, Escape closes all. Without JS the
// <details> menus still open/close on click (no-JS fallback intact).
export function NavEnhancer() {
  const router = useRouter();
  // Prefetch the menu links in the header once the browser is idle (links
  // that are always visible are prefetched by <Link> already).
  // <Link> only prefetches links it sees in the viewport, and the menu links
  // live inside closed <details>, so the first click on "Salaries → Roles"
  // used to wait on the server.
  useEffect(() => {
    const go = () => {
      const hrefs = new Set(Array.from(document.querySelectorAll<HTMLAnchorElement>("header details[data-navmenu] a[href^='/']")).map((a) => a.getAttribute("href")!));
      hrefs.forEach((h) => router.prefetch(h));
    };
    const w = window as any;
    const id = w.requestIdleCallback ? w.requestIdleCallback(go, { timeout: 3000 }) : setTimeout(go, 1500);
    return () => (w.cancelIdleCallback ? w.cancelIdleCallback(id) : clearTimeout(id));
  }, [router]);
  useEffect(() => {
    const menus = () => Array.from(document.querySelectorAll("details[data-navmenu]")) as HTMLDetailsElement[];
    const onToggle = (e: Event) => {
      const t = e.target as HTMLDetailsElement;
      if (t.open) menus().forEach((m) => { if (m !== t) m.open = false; });
    };
    const onDocClick = (e: MouseEvent) => {
      menus().forEach((m) => { if (m.open && !m.contains(e.target as Node)) m.open = false; });
    };
    const onEsc = (e: KeyboardEvent) => { if (e.key === "Escape") menus().forEach((m) => (m.open = false)); };
    const list = menus();
    list.forEach((m) => m.addEventListener("toggle", onToggle));
    document.addEventListener("click", onDocClick);
    document.addEventListener("keydown", onEsc);
    return () => {
      list.forEach((m) => m.removeEventListener("toggle", onToggle));
      document.removeEventListener("click", onDocClick);
      document.removeEventListener("keydown", onEsc);
    };
  }, []);
  return null;
}
