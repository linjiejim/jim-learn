/*
 * jim-learn/kit/lib: the small helpers under the components: cn, appearance (light / dark / system), the
 * components' own words (configureStrings), the categorical data colours, edge fades, a delayed loading flag.
 */
export { cn } from "./utils.ts"
export { APPEARANCE_BOOT_SCRIPT, getAppearance, resolveAppearance, setAppearance, useAppearance, type Appearance } from "./appearance.ts"
export { configureStrings, en as stringsEn, s, zh as stringsZh, type Strings } from "./strings.ts"
export * from "./categorical.ts"
export { watchEdgeFades } from "./edge-fade.ts"
export { useDelayedFlag } from "./use-delayed-flag.ts"
