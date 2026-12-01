/**
 * jim-learn/kit/lab: the interactive toolkit every course's widgets share. A course's src/lab/index.ts re-exports
 * it next to its own pieces (Ohmwork's schematic, Headroom's flow map and simulator), and widgets import "@/lab".
 */
export * from "./colors.ts"
export * from "./format.ts"
export * from "./hooks.ts"
export * from "./Lab.tsx"
export * from "./math.ts"
export * from "./Plot.tsx"
export * from "./Quiz.tsx"
export * from "./Tex.tsx"
export * from "./Timing.tsx"
// controls from the design kit that widgets use directly
export { Segmented } from "../ui/segmented.tsx"
export { Button } from "../ui/button.tsx"
export { Select } from "../ui/select.tsx"
export { Input } from "../ui/input.tsx"
