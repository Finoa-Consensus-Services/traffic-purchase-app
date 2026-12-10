"use client";

import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import {
  WINDOW_MOTION_EASE,
  WINDOW_MOTION_MS,
  nextDialogTop,
  restingDialogTop,
} from "@/lib/disclosure-motion";

const MOTION = `${WINDOW_MOTION_MS}ms ${WINDOW_MOTION_EASE}`;

type SmoothSizeOptions = {
  /** Coordinate fixed-dialog vertical position alongside height changes. */
  dialog?: boolean;
};

function release(el: HTMLElement) {
  el.style.height = "";
  el.style.overflow = "";
  el.style.transition = "";
}

/**
 * Layout top edge of `el`, subtracting any active CSS `transform` Y offset
 * (such as the dialog's entrance animation) without aborting that animation.
 */
export function layoutTop(el: HTMLElement) {
  const rectTop = el.getBoundingClientRect().top;
  const transform = getComputedStyle(el).transform;
  if (!transform || transform === "none") return rectTop;
  try {
    return rectTop - new DOMMatrixReadOnly(transform).m42;
  } catch {
    return rectTop;
  }
}

/**
 * Rendered height the element would have with `height: auto`, respecting CSS
 * `min-height` and `max-height`. Reads from children so an in-flight height
 * lock is not cleared during React Strict Mode double-invocations.
 */
function naturalHeight(el: HTMLElement) {
  const style = getComputedStyle(el);
  const padding = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
  const border = parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth);

  const visible: HTMLElement[] = [];
  for (let i = 0; i < el.children.length; i += 1) {
    const child = el.children[i] as HTMLElement;
    const childStyle = getComputedStyle(child);
    if (
      childStyle.display === "none" ||
      childStyle.position === "absolute" ||
      childStyle.position === "fixed"
    ) {
      continue;
    }
    visible.push(child);
  }

  let content = 0;
  if (visible.length > 0) {
    const isFlexColumn =
      (style.display === "flex" || style.display === "inline-flex") &&
      (style.flexDirection === "column" || style.flexDirection === "column-reverse");
    if (isFlexColumn) {
      const gap = parseFloat(style.rowGap) || 0;
      for (let i = 0; i < visible.length; i += 1) {
        const child = visible[i];
        const childStyle = getComputedStyle(child);
        const margins =
          (parseFloat(childStyle.marginTop) || 0) + (parseFloat(childStyle.marginBottom) || 0);
        const scrollable =
          childStyle.overflowY === "auto" || childStyle.overflowY === "scroll";
        const childHeight = scrollable
          ? child.scrollHeight +
            (parseFloat(childStyle.borderTopWidth) || 0) +
            (parseFloat(childStyle.borderBottomWidth) || 0)
          : child.getBoundingClientRect().height;
        content += childHeight + margins;
      }
      if (visible.length > 1) content += gap * (visible.length - 1);
    } else if (visible.length === 1) {
      content = visible[0].getBoundingClientRect().height;
    } else {
      const firstRect = visible[0].getBoundingClientRect();
      const lastRect = visible[visible.length - 1].getBoundingClientRect();
      content = Math.max(0, lastRect.bottom - firstRect.top);
    }
  }

  let height = content + padding + border;
  const maxHeight = parseFloat(style.maxHeight);
  const minHeight = parseFloat(style.minHeight);
  if (Number.isFinite(maxHeight) && maxHeight > 0) height = Math.min(height, maxHeight);
  if (Number.isFinite(minHeight) && minHeight > 0) height = Math.max(height, minHeight);
  return height;
}

/** Ease a window's height when its content changes size. Width stays put. */
export function useSmoothSize<T extends HTMLElement>(options?: SmoothSizeOptions) {
  const isDialog = options?.dialog === true;
  const ref = useRef<T>(null);
  const size = useRef<number | null>(null);
  const target = useRef<number | null>(null);
  const animating = useRef(false);
  const fallback = useRef<number | null>(null);
  const generation = useRef(0);
  const onEnd = useRef<((event: TransitionEvent) => void) | null>(null);

  const clearPending = useCallback(() => {
    const el = ref.current;
    generation.current += 1;
    if (el && onEnd.current) {
      el.removeEventListener("transitionend", onEnd.current);
      onEnd.current = null;
    }
    if (fallback.current !== null) {
      window.clearTimeout(fallback.current);
      fallback.current = null;
    }
    animating.current = false;
    target.current = null;
  }, []);

  const sync = useCallback(() => {
    const el = ref.current;
    if (!el || animating.current) return;
    if (el.getClientRects().length === 0) {
      size.current = null;
      return;
    }
    size.current = el.getBoundingClientRect().height;
  }, []);

  const cancel = useCallback(() => {
    clearPending();
  }, [clearPending]);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.getClientRects().length === 0) {
      if (animating.current) {
        clearPending();
        release(el);
      }
      size.current = null;
      return;
    }
    el.style.overflowAnchor = "none";

    // The wallet disclosure animates its own height and dialog position.
    if (el.dataset.smoothLock === "true") {
      size.current = el.getBoundingClientRect().height;
      return;
    }

    const next = naturalHeight(el);
    if (size.current === null) {
      size.current = next;
      return;
    }

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      clearPending();
      size.current = next;
      release(el);
      if (isDialog && el.dataset.smoothPin === "true") {
        const clampedTop = nextDialogTop(layoutTop(el), next, window.innerHeight);
        el.style.top = `${clampedTop}px`;
      }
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
      clearPending();
      release(el);
      if (el.getClientRects().length > 0) {
        size.current = el.getBoundingClientRect().height;
      }
      return;
    }

    clearPending();
    const id = generation.current;
    target.current = next;
    animating.current = true;

    let targetTop: number | null = null;
    const wasPinned = el.dataset.smoothPin === "true";
    if (isDialog) {
      const currentTop = layoutTop(el);
      targetTop = nextDialogTop(currentTop, next, window.innerHeight);
      el.style.transition = "none";
      el.style.translate = "-50% 0px";
      el.style.top = `${currentTop}px`;
    } else {
      el.style.transition = "none";
    }

    const finish = () => {
      if (generation.current !== id || !el.isConnected) return;
      clearPending();
      release(el);
      if (isDialog && targetTop !== null) {
        const restTop = restingDialogTop(next, window.innerHeight);
        if (!wasPinned && Math.abs(targetTop - restTop) <= 1) {
          el.style.top = "";
          el.style.translate = "";
          delete el.dataset.smoothPin;
        } else {
          el.style.top = `${targetTop}px`;
          el.style.translate = "-50% 0px";
          el.dataset.smoothPin = "true";
        }
      }
      if (el.getClientRects().length > 0) {
        size.current = el.getBoundingClientRect().height;
      }
    };

    el.style.overflow = "hidden";
    el.style.height = `${from}px`;
    // Commit the start geometry before the transition so the change interpolates.
    void el.offsetHeight;
    el.style.transition = targetTop === null ? `height ${MOTION}` : `height ${MOTION}, top ${MOTION}`;
    el.style.height = `${next}px`;
    if (targetTop !== null) el.style.top = `${targetTop}px`;

    const clear = (event: TransitionEvent) => {
      if (event.target !== el || event.propertyName !== "height") return;
      finish();
    };
    onEnd.current = clear;
    el.addEventListener("transitionend", clear);
    fallback.current = window.setTimeout(finish, WINDOW_MOTION_MS + 80);
  });

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (animating.current || el.dataset.smoothLock === "true") return;
      if (el.getClientRects().length === 0) {
        size.current = null;
        return;
      }
      size.current = el.getBoundingClientRect().height;
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!isDialog) return;
    const onResize = () => {
      const el = ref.current;
      if (!el || el.getClientRects().length === 0) return;
      if (el.dataset.smoothLock === "true") return;
      if (animating.current) {
        clearPending();
        release(el);
      }
      const fitted = naturalHeight(el);
      if (el.dataset.smoothPin === "true") {
        const currentTop = parseFloat(el.style.top);
        const startTop = Number.isFinite(currentTop) ? currentTop : layoutTop(el);
        const clampedTop = nextDialogTop(startTop, fitted, window.innerHeight);
        el.style.transition = "none";
        el.style.top = `${clampedTop}px`;
        el.style.translate = "-50% 0px";
      }
      size.current = el.getBoundingClientRect().height;
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [clearPending, isDialog]);

  useEffect(() => {
    return () => {
      const el = ref.current;
      // Strict mode re-runs this cleanup while the node is still mounted.
      // Releasing the height there snaps the box open before the first paint.
      if (el?.isConnected) return;
      clearPending();
    };
  }, [clearPending]);

  return { ref, sync, cancel };
}
