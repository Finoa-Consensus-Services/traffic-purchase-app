/** Matches the dialog's 1rem inset from `max-height: calc(100dvh - 2rem)`. */
export const DISCLOSURE_VIEWPORT_MARGIN = 16;

/** Unified duration and easing for all resizing windows and dialogs. */
export const WINDOW_MOTION_MS = 380;
export const WINDOW_MOTION_EASE = "cubic-bezier(0.4, 0, 0.2, 1)";

export const DISCLOSURE_MOTION_MS = WINDOW_MOTION_MS;
export const DISCLOSURE_MOTION_EASE = WINDOW_MOTION_EASE;

/** Clamp a dialog height to the available viewport minus top and bottom margins. */
export function clampedDialogHeight(
  height: number,
  viewport: number,
  margin = DISCLOSURE_VIEWPORT_MARGIN,
) {
  const maxHeight = Math.max(0, viewport - margin * 2);
  return Math.min(Math.max(0, height), maxHeight);
}

/** Where a centered dialog sits after max-height clamps it into the viewport. */
export function restingDialogTop(
  height: number,
  viewport: number,
  margin = DISCLOSURE_VIEWPORT_MARGIN,
) {
  const fitted = clampedDialogHeight(height, viewport, margin);
  return (viewport - fitted) / 2;
}

/**
 * Keep the dialog's top edge where it is while the panel grows.
 * Move it up only enough to keep the bottom inside the viewport margin.
 */
export function grownDialogTop(
  currentTop: number,
  expandedHeight: number,
  viewport: number,
  margin = DISCLOSURE_VIEWPORT_MARGIN,
) {
  const fitted = clampedDialogHeight(expandedHeight, viewport, margin);
  const maxTop = Math.max(margin, viewport - margin - fitted);
  if (currentTop <= maxTop) return Math.max(margin, currentTop);
  return maxTop;
}

/**
 * Target top edge when an open dialog changes height or the viewport resizes.
 * - Keeps the top edge steady when the dialog fits below it and is at or below vertical center.
 * - Eases up just enough to keep the bottom inside the viewport margin.
 * - Eases back down toward vertical center if it was previously pushed above center and now shrinks.
 */
export function nextDialogTop(
  currentTop: number,
  nextHeight: number,
  viewport: number,
  margin = DISCLOSURE_VIEWPORT_MARGIN,
) {
  const fitted = clampedDialogHeight(nextHeight, viewport, margin);
  const maxTop = Math.max(margin, viewport - margin - fitted);
  const restTop = restingDialogTop(fitted, viewport, margin);
  if (currentTop > maxTop) return maxTop;
  if (currentTop < restTop) return Math.min(restTop, maxTop);
  return currentTop;
}
