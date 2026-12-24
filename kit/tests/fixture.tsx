/*
 * A small course for the kit's own tests: two stages, three chapters, a lesson not written yet, a glossary,
 * English words for one chapter, drawings for two chapters. Lesson "text" is a plain component standing in for
 * compiled MDX.
 */
import type * as React from "react"
import { useMDXComponents } from "@mdx-js/react"
import { BookOpen, Cpu, Waves } from "lucide-react"
import { createSeo, defineCourse, defineCurriculum, type CourseOptions, type SiteConfig, type Stage } from "../src/index.ts"
import { Axes, Curve } from "../src/art/index.ts"
import type { TutorOptions } from "../src/tutor/types.ts"

export const SITE: SiteConfig = {
  name: "Testwork",
  origin: "https://testwork.example",
  title: "Testwork · 测试课",
  description: "用来测试 kit 的一门小课。",
  en: { title: "Testwork · a test course", description: "A small course to test the kit." },
  image: "/og.png",
  imageEn: "/og-en.png",
  storageKey: "testwork",
  accountApp: "testwork",
  repo: "https://github.com/example/testwork",
  author: { name: "Tester", url: "https://example.com" },
  mark: "M4 12H20",
  devPort: 5999,
  published: { en: false },
}

export const STAGES: Stage[] = [
  {
    id: "one",
    title: "第一阶段 · 基础",
    summary: "从这里开始。",
    chapters: [
      {
        id: "basics",
        title: "基础",
        summary: "最基本的东西。",
        icon: BookOpen,
        terms: ["电压", "电流", "电阻", "接地", "回路"],
        lessons: [
          { slug: "first", title: "第一课", summary: "第一课讲什么。", level: "入门", minutes: 10, keywords: ["first"] },
          { slug: "second", title: "第二课", summary: "第二课讲什么。", level: "基础", minutes: 12 },
        ],
      },
      { id: "waves", title: "波", summary: "会动的东西。", icon: Waves, lessons: [{ slug: "sine", title: "正弦", summary: "正弦是什么。", level: "进阶", minutes: 8 }] },
    ],
  },
  {
    id: "two",
    title: "第二阶段 · 系统",
    summary: "拼起来。",
    chapters: [{ id: "chips", title: "芯片", summary: "芯片里有什么。", icon: Cpu, lessons: [{ slug: "gates", title: "门电路", summary: "与或非。", level: "入门", minutes: 9 }] }],
  },
]

export const curriculum = defineCurriculum(STAGES, { chapters: { basics: { title: "Basics", summary: "The very basics.", terms: ["Voltage", "Current", "Ground", "Loop"] } }, lessons: { "basics/first": { title: "Lesson one", summary: "What lesson one is about." } } })

export const seo = createSeo({
  site: SITE,
  curriculum,
  text: { zh: { seo: { chapterDescription: (s, n) => `${s}共 ${n} 节。` } } },
  pages: ({ at, t, site }) => [{ path: at("/glossary"), title: `${t.seo.glossary} · ${site.name}`, description: "课程里的名词，每个一两句话。", card: { kicker: t.seo.reference, title: t.seo.glossary } }],
})

function lesson(title: string): () => Promise<{ default: React.ComponentType }> {
  // what compiled MDX does: "## …" renders the provider's h2
  const Content = () => {
    const H2 = (useMDXComponents().h2 ?? "h2") as React.ElementType
    return (
      <>
        <H2>开头</H2>
        <p>{title}的正文。</p>
        <H2>小结</H2>
      </>
    )
  }
  return () => Promise.resolve({ default: Content })
}

/** Every written lesson of 基础 and 波 has a drawing; 芯片 has no file yet. */
export const ART: NonNullable<CourseOptions["art"]> = {
  "/src/art/basics.tsx": () => Promise.resolve({ default: { first: <circle cx={160} cy={90} r={40} data-testid="first-drawing" /> } }),
  "/src/art/waves.tsx": () =>
    Promise.resolve({
      default: {
        sine: (
          <>
            <Axes x={24} y={24} w={272} h={132} />
            <Curve x={24} y={24} w={272} h={132} to={2 * Math.PI} f={(t) => 0.5 + 0.4 * Math.sin(t)} />
          </>
        ),
      },
    }),
}

export function makeCourse(opts: { accountBase?: string; published?: SiteConfig["published"]; preview?: boolean; art?: CourseOptions["art"]; tutor?: TutorOptions; curriculum?: CourseOptions["curriculum"]; glossary?: CourseOptions["glossary"] } = {}) {
  return defineCourse({
    site: opts.published ? { ...SITE, published: opts.published } : SITE,
    curriculum: opts.curriculum ?? curriculum,
    seo,
    // basics/second is listed but not written; basics/first has English too
    content: {
      "/src/content/basics/first.mdx": lesson("第一课"),
      "/src/content/basics/first.en.mdx": lesson("Lesson one"),
      "/src/content/waves/sine.mdx": lesson("正弦"),
      "/src/content/chips/gates.mdx": lesson("门电路"),
    },
    art: opts.art ?? ART,
    accountBase: opts.accountBase,
    preview: opts.preview,
    tutor: opts.tutor,
    text: { zh: { search: { placeholder: "搜索测试课" } } },
    glossary: opts.glossary ?? [
      { term: "电压", en: "Voltage", text: "推动电荷的压力。", textEn: "The push behind charge.", lesson: "basics/first" },
      { term: "正弦", en: "Sine", text: "最平滑的周期波形。", lesson: "waves/sine" },
    ],
  })
}
