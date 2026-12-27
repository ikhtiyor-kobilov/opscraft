import { useEffect, useRef, type KeyboardEvent } from "react";

const STEPS: Record<string, [x: number, y: number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/**
 * Arrows go to the card next to this one on the screen, whatever the list or
 * the grid is made of; with Shift they take the card along. A card is any
 * element with `data-card`, and the value says which record it is.
 */
export function cardKeys(event: KeyboardEvent<HTMLElement>, move: ((x: number, y: number) => void) | null) {
  const step = STEPS[event.key];
  if (!step || event.ctrlKey || event.metaKey || event.altKey) return;
  const [x, y] = step;
  event.preventDefault();
  if (event.shiftKey) return move?.(x, y);
  const here = event.currentTarget.getBoundingClientRect();
  let best: { card: HTMLElement; distance: number } | null = null;
  for (const card of document.querySelectorAll<HTMLElement>("[data-card]")) {
    const box = card.getBoundingClientRect();
    const ahead = x ? (box.left - here.left) * x : (box.top - here.top) * y;
    if (card === event.currentTarget || box.width === 0 || ahead < 4) continue;
    // Straight ahead counts for more than near.
    const distance = ahead + 3 * Math.abs(x ? box.top - here.top : box.left - here.left);
    if (!best || distance < best.distance) best = { card, distance };
  }
  best?.card.focus();
}

/** A card moved to another column or week is a new element there. This keeps the focus on it. */
export function useFollow() {
  const moved = useRef<string | null>(null);
  useEffect(() => {
    if (moved.current && document.activeElement === document.body) document.querySelector<HTMLElement>(`[data-card="${moved.current}"]`)?.focus();
  });
  return (card: string) => {
    moved.current = card;
    window.addEventListener("pointerdown", () => (moved.current = null), { once: true, capture: true });
  };
}
