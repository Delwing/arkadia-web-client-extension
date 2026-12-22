import { useLayoutEffect, type RefObject } from "react";

/** The least room between a meter and the next vital, and how far the last one may reach past the block (into its margin). */
const CLEARANCE = 4;
const OVERHANG = 10;

/** Whether any vital runs into the next one on its line, or out of the block. */
function collides(grid: HTMLElement, columns: number): boolean {
  const box = grid.getBoundingClientRect();
  if (box.width === 0) return false; // not laid out
  // The footer may be zoomed (footerStatusScale): rects are scaled, the rest is not.
  const scale = box.width / grid.offsetWidth;
  const style = getComputedStyle(grid);
  const edge = box.right + (OVERHANG - parseFloat(style.paddingRight) - parseFloat(style.borderRightWidth)) * scale;
  const vitals = Array.from(grid.children);
  return vitals.some((vital, i) => {
    const meter = vital.lastElementChild;
    if (!meter) return false;
    const { left, right } = meter.getBoundingClientRect();
    const end = Math.max(right, left + meter.scrollWidth * scale);
    const next = (i + 1) % columns === 0 ? undefined : vitals[i + 1];
    return end > (next ? next.getBoundingClientRect().left - CLEARANCE * scale : edge);
  });
}

/** `perRow` columns if the vitals fit in them, else as many as do. */
function fit(grid: HTMLElement, perRow: number): void {
  for (let columns = perRow; columns >= 1; columns--) {
    grid.style.setProperty("--vitals-per-row", String(columns));
    // Even columns first; then each as wide as its own longest meter needs, so one
    // long bar (Postępy) widens its column rather than costing the block one.
    for (const fitted of [false, true]) {
      grid.toggleAttribute("data-fitted", fitted);
      if (!collides(grid, columns)) return;
    }
  }
}

/**
 * Keeps a vitals grid at the number of columns the player set while its vitals
 * have the room, and at fewer when they would run into one another or into what
 * is beside them. Follows the footer's width, its neighbours and the vitals.
 */
export function useFittedColumns(ref: RefObject<HTMLElement | null>, perRow: number | undefined): void {
  useLayoutEffect(() => {
    const grid = ref.current;
    if (!grid || !perRow) return;
    const refit = () => fit(grid, perRow);
    refit();

    // The room comes from the band and what shares it, at any depth of the layout.
    const resize = new ResizeObserver(refit);
    for (let at: HTMLElement = grid; at.parentElement && at.parentElement.id !== "footer-layout"; at = at.parentElement) {
      resize.observe(at.parentElement);
      for (const sibling of at.parentElement.children) if (sibling !== at) resize.observe(sibling);
    }
    // Vitals come and go, and a change of the mode or the labels redraws them.
    const mutation = new MutationObserver(refit);
    mutation.observe(grid, { childList: true, subtree: true, characterData: true });
    const fonts = grid.ownerDocument.fonts as FontFaceSet | undefined;
    fonts?.addEventListener("loadingdone", refit);
    return () => {
      resize.disconnect();
      mutation.disconnect();
      fonts?.removeEventListener("loadingdone", refit);
      grid.removeAttribute("data-fitted");
    };
  }, [ref, perRow]);
}
