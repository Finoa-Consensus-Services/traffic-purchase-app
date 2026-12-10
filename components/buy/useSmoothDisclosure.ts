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
  clampedDialogHeight,
  nextDialogTop,
  restingDialogTop,
} from "@/lib/disclosure-motion";
import { layoutTop } from "@/components/buy/useSmoothSize";

const MOTION = `${DISCLOSURE_MOTION_MS}ms ${DISCLOSURE_MOTION_EASE}`;

type Phase = "closed" | "opening" | "open" | "closing";

type DialogMotionControls = {
  sync: () => void;
  cancel: () => void;
};

function reducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function pinDialog(dialog: HTMLElement) {
  dialog.style.transition = "none";
  const top = layoutTop(dialog);
  dialog.dataset.smoothLock = "true";
  dialog.dataset.smoothPin = "true";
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
 * Opens "Other connection methods" by growing the dialog downward and easing it
 * up only as far as needed to stay inside the viewport. Coordinates with
 * `useSmoothSize` so the two never fight over the dialog's height or position.
 */
export function useSmoothDisclosure(
  dialogRef: RefObject<HTMLDialogElement | null>,
  detailsRef: RefObject<HTMLDetailsElement | null>,
  bodyRef: RefObject<HTMLDivElement | null>,
  dialogMotion: DialogMotionControls,
  active: boolean,
) {
  const { sync: syncDialogSize, cancel: cancelDialogSize } = dialogMotion;
  const [expanded, setExpanded] = useState(false);
  const phase = useRef<Phase>("closed");
  const generation = useRef(0);
  const pendingExpand = useRef(false);
  const pendingCloseCleanup = useRef(false);
  const cancelMotion = useRef<(() => void) | null>(null);
  const animateOpenRef = useRef<() => void>(() => {});

  const finishMotion = useCallback(
    (target: HTMLElement, done: () => void) => {
      cancelMotion.current?.();
      const token = generation.current;
      let settled = false;
      const timer = window.setTimeout(finish, DISCLOSURE_MOTION_MS + 100);
      function finish() {
        if (settled || token !== generation.current) return;
        settled = true;
        target.removeEventListener("transitionend", onEnd);
        window.clearTimeout(timer);
        if (cancelMotion.current === cancel) cancelMotion.current = null;
        done();
      }
      function onEnd(event: TransitionEvent) {
        if (event.target !== target || event.propertyName !== "height") return;
        finish();
      }
      function cancel() {
        if (settled) return;
        settled = true;
        generation.current += 1;
        target.removeEventListener("transitionend", onEnd);
        window.clearTimeout(timer);
        if (cancelMotion.current === cancel) cancelMotion.current = null;
      }
      cancelMotion.current = cancel;
      target.addEventListener("transitionend", onEnd);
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
  }, [bodyRef, dialogRef, syncDialogSize]);

  const animateOpen = useCallback(() => {
    const dialog = dialogRef.current;
    const body = bodyRef.current;
    if (!dialog || !body) return;
    cancelDialogSize();
    cancelMotion.current?.();
    const startHeight = dialog.getBoundingClientRect().height;
    const startTop = layoutTop(dialog);
    const startBody = body.getBoundingClientRect().height;

    body.style.overflow = "hidden";
    body.style.transition = "none";
    dialog.style.transition = "none";
    body.style.height = "auto";
    dialog.style.height = "";
    const endHeight = clampedDialogHeight(
      dialog.getBoundingClientRect().height,
      window.innerHeight,
    );
    const contentHeight = body.scrollHeight;
    const targetTop = nextDialogTop(startTop, endHeight, window.innerHeight);

    body.style.height = `${startBody}px`;
    dialog.style.height = `${startHeight}px`;
    dialog.style.top = `${startTop}px`;
    dialog.style.translate = "-50% 0px";
    dialog.style.overflow = "hidden";
    dialog.dataset.smoothLock = "true";
    dialog.dataset.smoothPin = "true";

    if (
      Math.abs(contentHeight - startBody) <= 1 &&
      Math.abs(endHeight - startHeight) <= 1 &&
      Math.abs(targetTop - startTop) <= 1
    ) {
      dialog.style.top = `${targetTop}px`;
      releaseOpen();
      return;
    }

    void dialog.offsetHeight;
    body.style.transition = `height ${MOTION}`;
    dialog.style.transition = `height ${MOTION}, top ${MOTION}`;
    body.style.height = `${contentHeight}px`;
    dialog.style.height = `${endHeight}px`;
    dialog.style.top = `${targetTop}px`;
    phase.current = "opening";
    const listenTarget = Math.abs(contentHeight - startBody) > 1 ? body : dialog;
    finishMotion(listenTarget, releaseOpen);
  }, [bodyRef, cancelDialogSize, dialogRef, finishMotion, releaseOpen]);

  useLayoutEffect(() => {
    animateOpenRef.current = animateOpen;
  }, [animateOpen]);

  const animateClosed = useCallback(() => {
    const dialog = dialogRef.current;
    const body = bodyRef.current;
    if (!dialog || !body) return;
    cancelDialogSize();
    cancelMotion.current?.();
    const startTop = pinDialog(dialog);
    const startHeight = dialog.getBoundingClientRect().height;
    const startBody = body.getBoundingClientRect().height;

    // Measure the true collapsed height directly rather than subtracting
    // `startBody` from `startHeight` (which fails when max-height clamps the dialog).
    body.style.overflow = "hidden";
    body.style.transition = "none";
    body.style.height = "0px";
    dialog.style.transition = "none";
    dialog.style.height = "";
    const collapsedHeight = clampedDialogHeight(
      dialog.getBoundingClientRect().height,
      window.innerHeight,
    );
    const targetTop = restingDialogTop(collapsedHeight, window.innerHeight);

    body.style.height = `${startBody}px`;
    dialog.style.height = `${startHeight}px`;
    dialog.style.top = `${startTop}px`;
    dialog.style.overflow = "hidden";
    dialog.scrollTop = 0;

    const completeClose = () => {
      body.style.transition = "none";
      body.style.height = "0px";
      dialog.style.transition = "none";
      dialog.style.height = `${collapsedHeight}px`;
      dialog.style.top = `${targetTop}px`;
      phase.current = "closed";
      pendingCloseCleanup.current = true;
      setExpanded(false);
    };

    if (
      startBody <= 1 &&
      Math.abs(startHeight - collapsedHeight) <= 1 &&
      Math.abs(startTop - targetTop) <= 1
    ) {
      completeClose();
      return;
    }

    void dialog.offsetHeight;
    body.style.transition = `height ${MOTION}`;
    dialog.style.transition = `height ${MOTION}, top ${MOTION}`;
    body.style.height = "0px";
    dialog.style.height = `${collapsedHeight}px`;
    dialog.style.top = `${targetTop}px`;
    phase.current = "closing";
    const listenTarget = startBody > 1 ? body : dialog;
    finishMotion(listenTarget, completeClose);
  }, [bodyRef, cancelDialogSize, dialogRef, finishMotion]);

  useLayoutEffect(() => {
    if (!active) {
      pendingExpand.current = false;
      pendingCloseCleanup.current = false;
      return;
    }
    if (pendingExpand.current) {
      pendingExpand.current = false;
      animateOpenRef.current();
      return;
    }
    if (expanded) return;
    if (pendingCloseCleanup.current || phase.current === "closed") {
      pendingCloseCleanup.current = false;
      clearMotionStyles(dialogRef.current, bodyRef.current);
      syncDialogSize();
    }
  }, [active, bodyRef, dialogRef, expanded, syncDialogSize]);

  useEffect(() => {
    if (!active) return;
    const onResize = () => {
      const dialog = dialogRef.current;
      const body = bodyRef.current;
      if (!dialog || !body) return;
      if (phase.current === "opening") {
        cancelMotion.current?.();
        releaseOpen();
        const fitted = clampedDialogHeight(
          dialog.getBoundingClientRect().height,
          window.innerHeight,
        );
        const currentTop = parseFloat(dialog.style.top);
        const startTop = Number.isFinite(currentTop) ? currentTop : layoutTop(dialog);
        dialog.style.transition = "none";
        dialog.style.top = `${nextDialogTop(startTop, fitted, window.innerHeight)}px`;
        syncDialogSize();
      } else if (phase.current === "closing") {
        cancelMotion.current?.();
        phase.current = "closed";
        pendingCloseCleanup.current = true;
        clearMotionStyles(dialog, body);
        setExpanded(false);
        syncDialogSize();
      }
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [active, bodyRef, dialogRef, releaseOpen, syncDialogSize]);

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
        cancelDialogSize();
        cancelMotion.current?.();
        const opening = phase.current === "closed" || phase.current === "closing";
        clearMotionStyles(dialog, body);
        phase.current = opening ? "open" : "closed";
        setExpanded(opening);
        return;
      }
      if (pendingExpand.current) {
        pendingExpand.current = false;
        clearMotionStyles(dialog, body);
        phase.current = "closed";
        setExpanded(false);
        syncDialogSize();
        return;
      }
      if (phase.current === "closed") {
        cancelDialogSize();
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
    [animateClosed, animateOpen, bodyRef, cancelDialogSize, dialogRef, syncDialogSize],
  );

  const closePanel = useCallback(() => {
    cancelMotion.current?.();
    pendingExpand.current = false;
    pendingCloseCleanup.current = false;
    phase.current = "closed";
    setExpanded(false);
    clearMotionStyles(dialogRef.current, bodyRef.current);
  }, [bodyRef, dialogRef]);

  const reset = useCallback(() => {
    cancelMotion.current?.();
    pendingExpand.current = false;
    pendingCloseCleanup.current = false;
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
  }, [bodyRef, dialogRef]);

  return { expanded, toggle, reset, closePanel };
}
