import { describe, expect, it } from "vitest"
import { shouldDock } from "../src/lab/dock.ts"

const phone = { narrow: true, screen: 812 }

/** Feeds the rule its own effect, the way the ResizeObserver does: a docked block (and its card) is `shift` px taller. */
function settle(card: number, block: number, shift: number) {
  const seen: boolean[] = [false]
  for (let i = 0; i < 12; i++) {
    const docked = seen.at(-1)!
    seen.push(shouldDock(docked, { ...phone, card: card + (docked ? shift : 0), block: block + (docked ? shift : 0) }))
  }
  return seen
}

describe("shouldDock", () => {
  it("docks a short block of a card taller than the screen, on a narrow window only", () => {
    expect(shouldDock(false, { ...phone, card: 900, block: 200 })).toBe(true)
    expect(shouldDock(false, { ...phone, card: 700, block: 200 })).toBe(false)
    expect(shouldDock(false, { ...phone, card: 900, block: 500 })).toBe(false)
    expect(shouldDock(false, { ...phone, narrow: false, card: 900, block: 200 })).toBe(false)
  })

  it("lets go once the card clearly fits, or the block clearly covers the picture", () => {
    expect(shouldDock(true, { ...phone, card: 600, block: 200 })).toBe(false)
    expect(shouldDock(true, { ...phone, card: 900, block: 500 })).toBe(false)
  })

  it("never flips back and forth, whatever docking does to the height", () => {
    for (const shift of [-24, -12, -4, 4, 22])
      for (let card = 700; card <= 820; card++)
        for (const block of [200, 360, 365, 366, 380]) {
          const flips = settle(card, block, shift).filter((d, i, all) => i > 0 && d !== all[i - 1]).length
          expect(flips, `card ${card}, block ${block}, shift ${shift}`).toBeLessThanOrEqual(1)
        }
  })
})
