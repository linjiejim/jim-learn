/** Controls taller than this share of the screen stay in place: docked, they would hide the picture. */
const MAX_SHARE = 0.45
/** The top bar, in px: a card has the rest of the screen to fit in. */
const TOP_BAR = 56
/**
 * How far past the limits a docked block may drift before it lets go. Docking changes the block's own height (tighter
 * rows, room for the phone's home bar), and with it the card's: without this, a card within those few px of the limit
 * docks, fits, undocks, no longer fits, on every frame.
 */
const SLACK = 48

/**
 * Whether a controls block should stick to the bottom of the screen: on a narrow window, when its card is taller than
 * the screen (so the picture and the sliders can't both be seen) and the block itself is short enough to leave the
 * picture visible above it. `docked` is what it does now.
 */
export function shouldDock(docked: boolean, { narrow, screen, card, block }: { narrow: boolean; screen: number; card: number; block: number }): boolean {
  const slack = docked ? SLACK : 0
  return narrow && card + slack > screen - TOP_BAR && block - slack <= screen * MAX_SHARE
}
