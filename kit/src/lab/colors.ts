import { catVar } from "../lib/categorical.ts"

/*
 * The colours the lab kit hands out when a widget names none. Colours carry meaning across a whole course
 * (Ohmwork: voltage orange, current blue; Headroom: requests blue, latency orange), so the meanings are the
 * course's own: its src/lab/colors.ts keeps a `trace` map and gives the kit its series order and the colour
 * <Timing> draws a signal in (defineCourse `colors`). Always theme tokens (catVar), never hex.
 */
let series: string[] = [catVar("blue"), catVar("orange"), catVar("purple"), catVar("teal"), catVar("pink"), catVar("green"), catVar("red")]
let signal: string = catVar("blue")

export interface LabColors {
  /** Series colours in the order <Plot> hands them out when a series names none. */
  series?: readonly string[]
  /** The colour <Timing> draws a signal in when it names none. */
  signal?: string
}

export function configureLabColors(colors: LabColors) {
  if (colors.series?.length) series = [...colors.series]
  if (colors.signal) signal = colors.signal
}

export const seriesColors = (): readonly string[] => series
export const defaultSignal = (): string => signal
