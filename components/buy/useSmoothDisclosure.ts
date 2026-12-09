"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type RefObject,
} from "react";
import {
  DISCLOSURE_MOTION_EASE,
  DISCLOSURE_MOTION_MS,
  grownDialogTop,
  restingDialogTop,
} from "@/lib/disclosure-motion";

const MOTION = `${DISCLOSURE_MOTION_MS}ms ${DISCLOSURE_MOTION_EASE}`;

type Phase = "closed" | "opening" | "open" | "closing";

function reducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function pinDialog(dialog: HTMLElement) {
  const top = dialog.getBoundingClientRect().top;
  dialog.dataset.smoothLock = "true";
  dialog.dataset.smoothPin = "true";
  // The entrance animation owns `translate` and would keep recentering the dialog.
  dialog.style.animation = "none";
  dialog.style.transition = "none";
  dialog.style.translate = "-50% 0px";
  dialog.style.top = `${top}px`;
  return top;
}

function clearMotionStyles(dialog: HTMLElement | null, body: HTMLElement | null) {
  if (body) {
    body.style.height = "";
    body.style.overflow = "";
    body.style.transition = "";
  }
  if (!dialog) return;
  dialog.style.height = "";
  dialog.style.top = "";
  dialog.style.translate = "";
  dialog.style.transition = "";
  dialog.style.overflow = "";
  delete dialog.dataset.smoothLock;
  delete dialog.dataset.smoothPin;
}

/**
 * Opens "Other connection methods" by growing the dialog downward.
 * A centered dialog would otherwise jump up by half the new height.
 */
export function useSmoothDisclosure(
  dialogRef: RefObject<HTMLDialogElement | null>,
  syncDialogSize: () => void,
  active: boolean,
) {
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const phase = useRef<Phase>("closed");
  const generation = useRef(0);
  const pendingExpand = useRef(false);
  const cancelMotion = useRef<(() => void) | null>(null);
  const animateOpenRef = useRef<() => void>(() => {});

  const finishMotion = useCallback(
    (body: HTMLElement, done: () => void) => {
      cancelMotion.current?.();
      const token = generation.current;
      let settled = false;
      const timer = window.setTimeout(finish, DISCLOSURE_MOTION_MS + 120);
      function finish() {
        if (settled || token !== generation.current) return;
        settled = true;
        body.removeEventListener("transitionend", onEnd);
        window.clearTimeout(timer);
        if (cancelMotion.current === cancel) cancelMotion.current = null;
        done();
      }
      function onEnd(event: TransitionEvent) {
        if (event.target !== body || event.propertyName !== "height") return;
        finish();
      }
      function cancel() {
        if (settled) return;
        settled = true;
        generation.current += 1;
        body.removeEventListener("transitionend", onEnd);
        window.clearTimeout(timer);
        if (cancelMotion.current === cancel) cancelMotion.current = null;
      }
      cancelMotion.current = cancel;
      body.addEventListener("transitionend", onEnd);
    },
    [],
  );

  const releaseOpen = useCallback(() => {
    const dialog = dialogRef.current;
    const body = bodyRef.current;
    if (body) {
      body.style.height = "";
      body.style.overflow = "";
      body.style.transition = "";
    }
    if (dialog) {
      dialog.style.height = "";
      dialog.style.transition = "";
      dialog.style.overflow = "";
      delete dialog.dataset.smoothLock;
    }
    phase.current = "open";
    syncDialogSize();
  }, [dialogRef, syncDialogSize]);

  const animateOpen = useCallback(() => {
    const dialog = dialogRef.current;
    const body = bodyRef.current;
    if (!dialog || !body) return;
    const startHeight = dialog.getBoundingClientRect().height;
    const startTop = dialog.getBoundingClientRect().top;
    const startBody = body.getBoundingClientRect().height;
    body.style.overflow = "hidden";
    body.style.transition = "none";
    dialog.style.transition = "none";
    body.style.height = "auto";
    dialog.style.height = "";
    const endHeight = dialog.offsetHeight;
    const contentHeight = body.scrollHeight;
    const targetTop = grownDialogTop(startTop, endHeight, window.innerHeight);
    body.style.height = `${startBody}px`;
    dialog.style.height = `${startHeight}px`;
    dialog.style.animation = "none";
    dialog.style.top = `${startTop}px`;
    dialog.style.translate = "-50% 0px";
    dialog.style.overflow = "hidden";
    dialog.dataset.smoothLock = "true";
    dialog.dataset.smoothPin = "true";
    void dialog.offsetHeight;
    body.style.transition = `height ${MOTION}`;
    dialog.style.transition = `height ${MOTION}, top ${MOTION}`;
    body.style.height = `${contentHeight}px`;
    dialog.style.height = `${endHeight}px`;
    dialog.style.top = `${targetTop}px`;
    phase.current = "opening";
    finishMotion(body, releaseOpen);
  }, [dialogRef, finishMotion, releaseOpen]);

  useLayoutEffect(() => {
    animateOpenRef.current = animateOpen;
  }, [animateOpen]);

  const animateClosed = useCallback(() => {
    const dialog = dialogRef.current;
    const body = bodyRef.current;
    if (!dialog || !body) return;
    const startHeight = dialog.getBoundingClientRect().height;
    const startBody = body.getBoundingClientRect().height;
    pinDialog(dialog);
    body.style.overflow = "hidden";
    body.style.transition = "none";
    body.style.height = `${startBody}px`;
    dialog.style.height = `${startHeight}px`;
    dialog.style.overflow = "hidden";
    const collapsedHeight = Math.max(0, startHeight - startBody);
    const targetTop = restingDialogTop(collapsedHeight, window.innerHeight);
    void dialog.offsetHeight;
    body.style.transition = `height ${MOTION}`;
    dialog.style.transition = `height ${MOTION}, top ${MOTION}`;
    body.style.height = "0px";
    dialog.style.height = `${collapsedHeight}px`;
    dialog.style.top = `${targetTop}px`;
    phase.current = "closing";
    finishMotion(body, () => {
      body.style.transition = "none";
      body.style.height = "0px";
      dialog.style.transition = "none";
      dialog.style.top = "";
      dialog.style.translate = "";
      delete dialog.dataset.smoothPin;
      phase.current = "closed";
      setExpanded(false);
    });
  }, [dialogRef, finishMotion]);

  useLayoutEffect(() => {
    if (!active) {
      pendingExpand.current = false;
      return;
    }
    if (pendingExpand.current) {
      pendingExpand.current = false;
      animateOpenRef.current();
      return;
    }
    if (expanded) return;
    const body = bodyRef.current;
    if (body) {
      body.style.height = "";
      body.style.overflow = "";
      body.style.transition = "";
    }
    const dialog = dialogRef.current;
    if (dialog && phase.current === "closed") {
      dialog.style.height = "";
      dialog.style.overflow = "";
      delete dialog.dataset.smoothLock;
      syncDialogSize();
    }
  }, [active, dialogRef, expanded, syncDialogSize]);

  useEffect(() => {
    return () => {
      cancelMotion.current?.();
    };
  }, []);

  const toggle = useCallback(
    (event: MouseEvent<HTMLElement>) => {
      event.preventDefault();
      const dialog = dialogRef.current;
      const body = bodyRef.current;
      if (!dialog || !body) return;
      if (reducedMotion()) {
        cancelMotion.current?.();
        const opening = phase.current === "closed" || phase.current === "closing";
        clearMotionStyles(dialog, body);
        phase.current = opening ? "open" : "closed";
        setExpanded(opening);
        return;
      }
      if (phase.current === "closed") {
        pinDialog(dialog);
        body.style.overflow = "hidden";
        body.style.transition = "none";
        body.style.height = "0px";
        phase.current = "opening";
        pendingExpand.current = true;
        setExpanded(true);
        return;
      }
      if (phase.current === "closing") {
        animateOpen();
        return;
      }
      animateClosed();
    },
    [animateClosed, animateOpen, dialogRef],
  );

  const closePanel = useCallback(() => {
    cancelMotion.current?.();
    pendingExpand.current = false;
    phase.current = "closed";
    setExpanded(false);
    clearMotionStyles(dialogRef.current, bodyRef.current);
  }, [dialogRef]);

  const reset = useCallback(() => {
    cancelMotion.current?.();
    pendingExpand.current = false;
    const dialog = dialogRef.current;
    const body = bodyRef.current;
    if (phase.current === "closing" || phase.current === "closed") {
      phase.current = "closed";
      setExpanded(false);
    } else {
      phase.current = "open";
      setExpanded(true);
    }
    clearMotionStyles(dialog, body);
    // Restore the entrance animation only while the dialog is closed, so it can play next time.
    if (dialog) dialog.style.animation = "";
  }, [dialogRef]);

  return { detailsRef, bodyRef, expanded, toggle, reset, closePanel };
}
