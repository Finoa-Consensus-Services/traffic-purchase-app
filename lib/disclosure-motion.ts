/** Matches the dialog's 1rem inset from `max-height: calc(100dvh - 2rem)`. */
export const DISCLOSURE_VIEWPORT_MARGIN = 16;

export const DISCLOSURE_MOTION_MS = 450;

/** Same curve as the dialog entrance, long enough for a tall panel. */
export const DISCLOSURE_MOTION_EASE = "cubic-bezier(0.2, 0.7, 0.2, 1)";

/** Where a centered dialog sits after max-height clamps it into the viewport. */
export function restingDialogTop(
  height: number,
  viewport: number,
  margin = DISCLOSURE_VIEWPORT_MARGIN,
) {
  const fitted = Math.min(Math.max(0, height), Math.max(0, viewport - margin * 2));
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
  const maxTop = viewport - margin - expandedHeight;
  if (currentTop <= maxTop) return currentTop;
  return Math.max(margin, maxTop);
}
