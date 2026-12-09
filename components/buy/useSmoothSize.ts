"use client";

import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { grownDialogTop } from "@/lib/disclosure-motion";

const EASE = "0.5s cubic-bezier(0.4, 0, 0.2, 1)";
const DURATION_MS = 500;

function release(el: HTMLElement) {
  el.style.height = "";
  el.style.overflow = "";
  el.style.transition = "";
}

/**
 * Height the element would have with height:auto.
 * Read from the children so an in-flight height lock is not cleared.
 * Writing height:auto to measure cancels the transition, and React strict
 * mode runs this effect twice before paint.
 */
function naturalHeight(el: HTMLElement) {
  const style = getComputedStyle(el);
  const padding = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
  const border = parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth);
  const children = el.children;
  if (children.length === 0) return padding + border;
  const first = children[0] as HTMLElement;
  const last = children[children.length - 1] as HTMLElement;
  const content =
    children.length === 1
      ? first.offsetHeight
      : last.offsetTop + last.offsetHeight - first.offsetTop;
  return content + padding + border;
}

/** Ease a window's height when its content changes size. Width stays put. */
export function useSmoothSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const size = useRef<number | null>(null);
  const target = useRef<number | null>(null);
  const animating = useRef(false);
  const fallback = useRef<number | null>(null);
  const generation = useRef(0);
  const onEnd = useRef<((event: TransitionEvent) => void) | null>(null);

  const sync = useCallback(() => {
    const el = ref.current;
    if (!el || animating.current) return;
    if (el.getClientRects().length === 0) return;
    size.current = el.offsetHeight;
  }, []);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || el.getClientRects().length === 0) return;
    el.style.overflowAnchor = "none";

    const next = naturalHeight(el);
    // The wallet disclosure animates its own height and pins the top.
    if (el.dataset.smoothLock === "true") {
      size.current = next;
      return;
    }
    if (size.current === null) {
      size.current = next;
      return;
    }

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      generation.current += 1;
      if (onEnd.current) {
        el.removeEventListener("transitionend", onEnd.current);
        onEnd.current = null;
      }
      if (fallback.current !== null) {
        window.clearTimeout(fallback.current);
        fallback.current = null;
      }
      animating.current = false;
      target.current = null;
      size.current = next;
      release(el);
      return;
    }

    // A second pass (strict mode, or a render whose height did not change)
    // must not rewrite height. That cancels the transition before it paints.
    if (animating.current && target.current !== null && Math.abs(target.current - next) <= 1) {
      size.current = next;
      return;
    }

    const from = animating.current ? el.getBoundingClientRect().height : size.current;
    size.current = next;
    if (Math.abs(from - next) <= 1) {
      if (!animating.current) return;
      generation.current += 1;
      if (onEnd.current) {
        el.removeEventListener("transitionend", onEnd.current);
        onEnd.current = null;
      }
      if (fallback.current !== null) {
        window.clearTimeout(fallback.current);
        fallback.current = null;
      }
      animating.current = false;
      target.current = null;
      release(el);
      size.current = el.offsetHeight;
      return;
    }

    const id = generation.current + 1;
    generation.current = id;
    target.current = next;
    animating.current = true;

    if (onEnd.current) {
      el.removeEventListener("transitionend", onEnd.current);
      onEnd.current = null;
    }
    if (fallback.current !== null) {
      window.clearTimeout(fallback.current);
      fallback.current = null;
    }

    const finish = () => {
      if (generation.current !== id || !el.isConnected) return;
      if (onEnd.current) {
        el.removeEventListener("transitionend", onEnd.current);
        onEnd.current = null;
      }
      if (fallback.current !== null) {
        window.clearTimeout(fallback.current);
        fallback.current = null;
      }
      animating.current = false;
      target.current = null;
      release(el);
      if (el.getClientRects().length > 0) {
        size.current = el.offsetHeight;
      }
    };

    el.style.overflow = "hidden";
    el.style.transition = "none";
    el.style.height = `${from}px`;
    // Commit the start height before the transition so the change interpolates.
    void el.offsetHeight;
    const pinnedTop =
      el.dataset.smoothPin === "true"
        ? grownDialogTop(el.getBoundingClientRect().top, next, window.innerHeight)
        : null;
    el.style.transition = pinnedTop === null ? `height ${EASE}` : `height ${EASE}, top ${EASE}`;
    el.style.height = `${next}px`;
    if (pinnedTop !== null) el.style.top = `${pinnedTop}px`;

    const clear = (event: TransitionEvent) => {
      if (event.target !== el || event.propertyName !== "height") return;
      finish();
    };
    onEnd.current = clear;
    el.addEventListener("transitionend", clear);
    fallback.current = window.setTimeout(finish, DURATION_MS + 80);
  });

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (animating.current) return;
      if (el.getClientRects().length === 0) return;
      size.current = el.offsetHeight;
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    return () => {
      const el = ref.current;
      // Strict mode re-runs this cleanup while the node is still mounted.
      // Releasing the height there snaps the box open before the first paint.
      if (el?.isConnected) return;
      generation.current += 1;
      if (fallback.current !== null) {
        window.clearTimeout(fallback.current);
        fallback.current = null;
      }
      if (el && onEnd.current) {
        el.removeEventListener("transitionend", onEnd.current);
        onEnd.current = null;
      }
      animating.current = false;
      target.current = null;
    };
  }, []);

  return { ref, sync };
}
