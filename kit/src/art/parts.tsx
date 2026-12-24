import * as React from "react"
import { catVar } from "../lib/categorical.ts"

/*
 * The parts every course's drawings share: greys, corners and line widths are settled here, so that drawings from
 * different courses look like one hand. One picture says one thing: it is drawn in greys, and a single colour, the one
 * the course already uses for that meaning (its lab/colors.ts), marks what the lesson is about. Everything is drawn
 * from theme colours, so the same drawing works in light and dark.
 *
 * The canvas is 320 × 180. Keep 16 clear on every side.
 */

export const INK = "var(--foreground)"

/** Four greys, all of them the text colour let through: how strongly a thing speaks. */
export const STRENGTH = { ink: 0.88, mid: 0.44, soft: 0.2, faint: 0.09 }
export type Tone = keyof typeof STRENGTH

/** Three line widths: what the drawing stands on, what joins things, and the line the lesson is about. */
export const STROKE = { thin: 1.25, join: 1.75, subject: 2.5 }

/** 0 … n − 1, for drawing the same thing a few times. */
export const range = (n: number) => Array.from({ length: n }, (_, i) => i)

const round = (n: number) => Math.round(n * 100) / 100

const fillOf = (tone: Tone, color?: string) => ({ fill: color ?? INK, fillOpacity: color ? (tone === "ink" ? 1 : STRENGTH[tone] * 1.4) : STRENGTH[tone] })
const lineOf = (tone: Tone, width: number, color: string, dash?: boolean) => ({
  fill: "none",
  stroke: color,
  strokeOpacity: color === INK ? STRENGTH[tone] : 1,
  strokeWidth: width,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  strokeDasharray: dash ? "3 4" : undefined,
})

/** A line of text, a block, a button's shape: a rounded box in one of the greys, or in a colour. */
export function Bar({ x, y, w, h = 6, r, tone = "soft", color, ...rest }: { x: number; y: number; w: number; h?: number; r?: number; tone?: Tone; color?: string } & Omit<React.SVGProps<SVGRectElement>, "x" | "y" | "r" | "color">) {
  return <rect x={x} y={y} width={w} height={h} rx={r ?? Math.min(h / 2, 3)} {...fillOf(tone, color)} {...rest} />
}

/** Lines of text under each other. */
export function Rows({ x, y, w, gap = 11, h = 5, tone = "soft", color, end }: { x: number; y: number; w: number[]; gap?: number; h?: number; tone?: Tone; color?: string; /** Set flush right: `x` is the right edge. */ end?: boolean }) {
  return w.map((width, i) => <Bar key={i} x={end ? x - width : x} y={y + i * gap} w={width} h={h} tone={tone} color={color} />)
}

/** A sheet lying on the stage: a page, a card, a phone, a panel. */
export function Paper({ x, y, w, h, r = 8, children }: { x: number; y: number; w: number; h: number; r?: number; children?: React.ReactNode }) {
  return (
    <>
      <rect x={x} y={y} width={w} height={h} rx={r} className="fill-popover" stroke={INK} strokeOpacity={0.16} />
      {children}
    </>
  )
}

/** A thing with a name on it: a machine, a layer, a step. A small sheet, or tinted when it is what the lesson is about. */
export function Box({ x, y, w, h = 28, r = 6, size = 12, color, mono, children }: { x: number; y: number; w: number; h?: number; r?: number; size?: number; color?: string; mono?: boolean; children?: React.ReactNode }) {
  return (
    <>
      <rect x={x} y={y} width={w} height={h} rx={r} className="fill-popover" stroke={color ?? INK} strokeOpacity={color ? 0.5 : 0.24} strokeWidth={STROKE.thin} />
      {color && <rect x={x} y={y} width={w} height={h} rx={r} fill={color} fillOpacity={0.14} />}
      {children != null && (
        <Word x={x + w / 2} y={y + h / 2} size={size} middle mono={mono} color={color}>
          {children}
        </Word>
      )}
    </>
  )
}

/** A button: solid for the one that matters, outlined for the rest. With words, they are written on it. */
export function Press({ x, y, w, h = 20, r = 5, kind = "solid", color = INK, children }: { x: number; y: number; w: number; h?: number; r?: number; kind?: "solid" | "outline"; color?: string; children?: string }) {
  const solid = kind === "solid"
  return (
    <>
      <rect x={x} y={y} width={w} height={h} rx={r} fill={solid ? color : "none"} fillOpacity={color === INK ? 0.88 : 1} stroke={solid ? "none" : color} strokeOpacity={color === INK ? 0.34 : 1} strokeWidth={STROKE.thin} />
      {children && (
        <Word x={x + w / 2} y={y + h / 2} size={Math.max(11, Math.min(14, h * 0.52))} middle className={solid ? "fill-background" : undefined}>
          {children}
        </Word>
      )}
    </>
  )
}

/**
 * A word starting at `x`, or ending there with `end`, on its baseline at `y`. `middle` centres it on the point; beside
 * a thing, `middle start` or `middle end` centres it on `y` alone.
 */
export function Word({ x, y, size = 12, weight = 500, tone = "ink", color, start, end, middle, mono, className, children }: { x: number; y: number; size?: number; weight?: number; tone?: Tone; color?: string; start?: boolean; end?: boolean; middle?: boolean; mono?: boolean; className?: string; children: React.ReactNode }) {
  return (
    <text
      x={x}
      y={middle ? y + size * 0.36 : y}
      fontSize={size}
      fontWeight={weight}
      textAnchor={end ? "end" : middle && !start ? "middle" : "start"}
      fill={className ? undefined : (color ?? INK)}
      fillOpacity={className || color ? 1 : Math.min(1, STRENGTH[tone] * 1.35)}
      className={[mono && "font-mono", className].filter(Boolean).join(" ") || undefined}
    >
      {children}
    </text>
  )
}

/** A stretch that is being pointed at: a distance, a span of time, a safe range. */
export function Gap({ x, y, w, h, color }: { x: number; y: number; w: number; h: number; color: string }) {
  return <rect x={x} y={y} width={w} height={h} fill={color} fillOpacity={0.2} />
}

/** A thin line along a path: a baseline, an edge, a connection. */
export function Line({ d, color = INK, tone = "mid", width = STROKE.thin, dash }: { d: string; color?: string; tone?: Tone; width?: number; dash?: boolean }) {
  return <path d={d} {...lineOf(tone, width, color, dash)} />
}

/** An arrow: this becomes that, this goes there. `w` to the right, or `to` any point. */
export function Arrow({ x, y, w = 28, to, tone = "mid", color, width = STROKE.join, dash }: { x: number; y: number; w?: number; to?: [number, number]; tone?: Tone; color?: string; width?: number; dash?: boolean }) {
  const [x2, y2] = to ?? [x + w, y]
  const angle = Math.atan2(y2 - y, x2 - x)
  // one path, so the head doesn't darken where it meets the shaft
  const wing = (side: number) => `${round(x2 - 6 * Math.cos(angle) - 5 * side * Math.sin(angle))} ${round(y2 - 6 * Math.sin(angle) + 5 * side * Math.cos(angle))}`
  return <Line d={`M${x} ${y}L${x2} ${y2}M${wing(-1)}L${x2} ${y2}L${wing(1)}`} tone={tone} color={color} width={width} dash={dash} />
}

/** The two axes of a chart that fills the box: up the left side and along the bottom. */
export function Axes({ x, y, w, h, tone = "soft" }: { x: number; y: number; w: number; h: number; tone?: Tone }) {
  return <Line d={`M${x} ${y}V${y + h}H${x + w}`} tone={tone} width={STROKE.join} />
}

/** [how far along the box, the formula's value there] */
type Sample = [t: number, value: number]
const inBox = (v: number) => v >= 0 && v <= 1

/**
 * What to put between two samples that jump from under the box to over it, or back: a point inside, when the line
 * really passes through; a gap, when it doesn't (either side of a pole).
 */
function between(at: (t: number) => Sample, a: Sample, b: Sample): Sample[] {
  if (inBox(a[1]) || inBox(b[1]) || a[1] > 1 === b[1] > 1) return []
  for (let i = 0; i < 40; i++) {
    const mid = at((a[0] + b[0]) / 2)
    if (inBox(mid[1])) return [mid]
    if (mid[1] > 1 === a[1] > 1) a = mid
    else b = mid
  }
  return [[a[0], Number.NaN]]
}

/**
 * The stretches of a formula's line that lie between the bottom (0) and the top (1), each ending on the edge it
 * crosses. Where the formula has no value (a division by zero) the line breaks off.
 */
function visible(points: Sample[]) {
  const out: Sample[][] = []
  points.slice(1).forEach(([t1, v1], i) => {
    const [t0, v0] = points[i]
    if (!Number.isFinite(v0) || !Number.isFinite(v1) || Math.max(v0, v1) < 0 || Math.min(v0, v1) > 1) return
    const cut = ([t, v]: Sample): Sample => {
      const edge = Math.max(0, Math.min(1, v))
      return edge === v ? [t, v] : [t0 + ((t1 - t0) * (edge - v0)) / (v1 - v0), edge]
    }
    const [start, end] = [cut([t0, v0]), cut([t1, v1])]
    // it only touched the edge
    if (start[0] === end[0]) return
    const last = out.at(-1)
    // goes on from the sample before, unless that one was cut off
    if (last && last.at(-1)![0] === start[0] && start[0] === t0) last.push(end)
    else out.push([start, end])
  })
  return out
}

/**
 * A line drawn from its formula, so its shape is the real one: `f` over [from, to] gives a height from 0 (the bottom
 * of the box) to 1 (the top); what lies outside the box isn't drawn.
 */
export function Curve({ x, y, w, h, f, from = 0, to = 1, steps = 64, color = INK, tone = "ink", width = STROKE.subject, dash, area }: { x: number; y: number; w: number; h: number; f: (t: number) => number; from?: number; to?: number; steps?: number; color?: string; tone?: Tone; width?: number; dash?: boolean; /** Tint what is under it. */ area?: boolean }) {
  const at = (t: number): Sample => [t, f(from + (to - from) * t)]
  const samples = range(steps + 1).map((i) => at(i / steps))
  const lines = visible(samples.flatMap((p, i) => (i + 1 < samples.length ? [p, ...between(at, p, samples[i + 1])] : [p]))).map((run) => run.map(([t, v]) => [round(x + w * t), round(y + h * (1 - v))]))
  const d = lines.map((run) => `M${run.map((p) => p.join(" ")).join("L")}`).join("")
  return (
    <>
      {area && lines.map((run, i) => <path key={i} d={`M${run.map((p) => p.join(" ")).join("L")}V${y + h}H${run[0][0]}Z`} fill={color} fillOpacity={0.14} />)}
      <Line d={d} color={color} tone={tone} width={width} dash={dash} />
    </>
  )
}

export function Dot({ x, y, r, tone = "soft", color }: { x: number; y: number; r: number; tone?: Tone; color?: string }) {
  return <circle cx={x} cy={y} r={r} {...fillOf(tone, color)} />
}

/** Right or wrong, in a small disc. */
export function Mark({ x, y, ok, r = 7, color = catVar(ok ? "green" : "red") }: { x: number; y: number; ok?: boolean; r?: number; color?: string }) {
  const k = r / 7
  return (
    <>
      <circle cx={x} cy={y} r={r} fill={color} />
      <path d={ok ? `M${x - 3 * k} ${y + 0.2 * k}l${2.2 * k} ${2.3 * k}l${4 * k} ${-4.6 * k}` : `M${x - 2.4 * k} ${y - 2.4 * k}l${4.8 * k} ${4.8 * k}m0 ${-4.8 * k}l${-4.8 * k} ${4.8 * k}`} fill="none" className="stroke-background" strokeWidth={1.6 * k} strokeLinecap="round" strokeLinejoin="round" />
    </>
  )
}
