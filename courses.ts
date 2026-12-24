/*
 * The course registry: every course in the series, once. Adding a course means adding an entry here and
 * running `npm run registry` (it rewrites the site registry in account/wrangler.toml; CI fails while the two
 * disagree). The course hub (hub/) lists these, the local account service (`jim-learn-account`) registers
 * their dev origins, and a course's "same series" links can import them from "jim-learn/courses".
 */

export type CourseStatus = "live" | "building"

export interface Course {
  /** The app id in the account center's registry: a lowercase letter, then 1–31 lowercase letters, digits or `-`. */
  id: string
  name: string
  /** What the course teaches, in a few Chinese words. */
  subtitle: string
  /** The same in English. */
  subtitleEn: string
  /** One sentence for the hub and the other courses' "more courses" section. */
  summary: string
  /** The same in English. */
  summaryEn: string
  /** Where a learner starts: the course's home page. */
  url: string
  /** The English version's home page, once it is published. English pages link here, else to url. */
  urlEn?: string
  status: CourseStatus
  /** Allowed to sign in through the account center and call /v1. Production origins only. */
  origins: string[]
  /** Registered only by the local account service, for `npm run dev` on this course. */
  devOrigins: string[]
}

export const COURSES: readonly Course[] = [
  {
    id: "ohmwork",
    name: "Ohmwork",
    subtitle: "电子电路",
    subtitleEn: "Electronics",
    summary: "用能动手拨弄的仿真和动画学电子电路，从电压电流到传感器、射频与 PCB。",
    summaryEn: "Learn electronics with simulations and animations you can play with, from voltage and current to sensors, RF and PCBs.",
    url: "https://ohmwork.linjiejim.com",
    urlEn: "https://ohmwork.linjiejim.com/en",
    status: "live",
    origins: ["https://ohmwork.linjiejim.com"],
    devOrigins: ["http://localhost:5273", "http://127.0.0.1:5273"],
  },
  {
    id: "turnery",
    name: "Turnery",
    subtitle: "工业建模",
    subtitleEn: "CAD modeling",
    summary: "讲概念、不绑定软件的 3D 工业建模课，每个概念配一个能亲手操作的 3D 场景，真实零件按特征树一步步重建。",
    summaryEn: "CAD modeling ideas that work in any software: every concept comes with a 3D scene to try, and real parts are rebuilt step by step from their feature trees.",
    url: "https://turnery.linjiejim.com/learn",
    urlEn: "https://turnery.linjiejim.com/en/learn",
    status: "live",
    origins: ["https://turnery.linjiejim.com"],
    devOrigins: ["http://localhost:5287", "http://127.0.0.1:5287"],
  },
  {
    id: "headroom",
    name: "Headroom",
    subtitle: "系统设计",
    subtitleEn: "System design",
    summary: "用能拖、能调、数值真算的小模型，讲排队、缓存、重试、复制、分片。",
    summaryEn: "Small models you can drag and tune, the numbers really computed, for queues, caches, retries, replication and sharding.",
    url: "https://headroom.linjiejim.com",
    status: "live",
    origins: ["https://headroom.linjiejim.com"],
    devOrigins: ["http://localhost:5283", "http://127.0.0.1:5283"],
  },
  {
    id: "descent",
    name: "Descent",
    subtitle: "AI 原理",
    subtitleEn: "How AI works",
    summary: "从梯度下降讲到大模型和 Agent，亲手训练一个小语言模型，再把它拆开看。",
    summaryEn: "From gradient descent to large models and agents: train a small language model yourself, then take it apart.",
    url: "https://descent.linjiejim.com",
    status: "building",
    origins: ["https://descent.linjiejim.com"],
    devOrigins: ["http://localhost:5291", "http://127.0.0.1:5291"],
  },
  {
    id: "whitespace",
    name: "Whitespace",
    subtitle: "界面设计",
    subtitleEn: "Interface design",
    summary: "把难看的界面一步步改好：间距、对齐、字号、颜色、交互和设计系统，每一步都能自己动手，读数当场量。",
    summaryEn: "Fix ugly screens one step at a time: spacing, alignment, type, color, interaction and design systems, with every number measured on the spot.",
    url: "https://whitespace.linjiejim.com",
    status: "live",
    origins: ["https://whitespace.linjiejim.com"],
    devOrigins: ["http://localhost:5297", "http://127.0.0.1:5297"],
  },
]

/** The account center's site registry for these courses: production origins, or the dev ones for the local service. */
export function accountApps(
  courses: readonly Course[] = COURSES,
  which: "origins" | "devOrigins" = "origins",
): Record<string, { name: string; origins: string[] }> {
  return Object.fromEntries(courses.map((c) => [c.id, { name: c.name, origins: [...c[which]] }]))
}
