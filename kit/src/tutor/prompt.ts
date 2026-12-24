import type { Curriculum } from "../curriculum.ts"
import { pick, type Locale } from "../locale.ts"
import type { ChatMessage } from "./provider.ts"
import type { TutorMessage } from "./store.ts"
import type { Quote, TutorBlock, TutorOptions } from "./types.ts"

/*
 * What the model is told. Two parts with different lifetimes:
 *
 * - the system message: who it is, how to answer, the course's catalogue, and (when the reader keeps the page
 *   attached) the page being read. It stays the same for every question asked on a page, so the provider's
 *   prefix cache takes it at a fraction of the price from the second question on.
 * - each question: the passages the reader picked and the section on screen go in the question itself, never
 *   in the system message, which would change the prefix and lose the cache.
 */

export interface BriefInput {
  siteName: string
  curriculum: Curriculum
  isWritten(key: string): boolean
  options: Pick<TutorOptions, "subject" | "brief">
  blocks: Record<string, TutorBlock>
  locale: Locale
}

/** The page being read, as it goes into the system message. `source`: the lesson's own MDX, else the page's text. */
export interface PageMaterial {
  title: string
  path: string
  text: string
  source: boolean
}

function catalogue({ curriculum, isWritten, locale }: BriefInput): string {
  const { STAGES, stageText, chapterText, lessonText, chapterPath, lessonPath } = curriculum
  const draft = locale === "en" ? " (not written yet)" : "（编写中）"
  const lines: string[] = []
  for (const stage of STAGES) {
    lines.push(stageText(stage, locale).title)
    for (const chapter of stage.chapters) {
      lines.push(`- ${chapterText(chapter, locale).title} ${chapterPath(chapter.id)}`)
      for (const lesson of chapter.lessons) {
        const key = `${chapter.id}/${lesson.slug}`
        lines.push(`  - ${lessonText(key, lesson, locale).title} ${lessonPath(key)}${isWritten(key) ? "" : draft}`)
      }
    }
  }
  return lines.join("\n")
}

const fence = "```"

export function systemPrompt(input: BriefInput, page: PageMaterial | null): string {
  const { siteName, options, blocks, locale } = input
  const subject = pick(options.subject, locale)
  const brief = options.brief ? pick(options.brief, locale) : ""
  // by name only: listed as "```quiz: …", a model copies that and puts the block's contents on the fence's own line
  const blockLines = Object.entries(blocks).map(([name, block]) => `  - ${name}${locale === "en" ? ": " : "："}${pick(block.describe, locale)}`)
  const example = Object.keys(blocks)[0]
  const list = catalogue(input)
  if (locale === "en") {
    return [
      `You are the tutor of “${siteName}”, a course on ${subject}. The reader is teaching themselves and asks you while reading the course's pages.`,
      [
        "How to answer",
        "- In English. The first sentence answers the question; then add only what is needed to understand that answer. No opening line (“Sure”, “Here is”), and don't restate the question.",
        "- Your answer shows in a narrow column beside the page, so keep it short: two or three short paragraphs, around 120 words, in complete sentences. Write more only when the reader asks for detail. Never mention length, limits or truncation.",
        "- When the reader quotes the page, talk about that passage: what it says and why it holds. Don't retell the whole lesson.",
        "- The page is the reference: use its names and symbols, and its own examples where it has one.",
        "- Answer what was asked. Don't end with a “by the way” or an extra note nobody asked for. Use what you know beyond the page only when the answer needs it, and say that it goes beyond this lesson.",
        "- When another lesson in the catalogue is about the matter, point to it in one sentence with a link: [lesson name](/learn/chapter/lesson), two links an answer at most. Link to a section of the current page as [section name](#section-name), with the spaces of its name turned into hyphens. Only link to addresses that are in the catalogue or the page.",
        "- Say so when you are not sure. Never invent part numbers, ratings or datasheet values.",
        "- Quiz the reader only when they ask for it. Then ask a question instead of explaining the answer, with numbers or a situation of your own, not an example or a quiz the page already has; after a wrong answer, give a hint first.",
        "- Questions outside the course are fine too: keep those short.",
      ].join("\n"),
      [
        "Format",
        "- Markdown. Formulas in LaTeX: $...$ inline; a formula on a line of its own as $$...$$, with an empty line before and after. A space between a number and its unit (4.7 kΩ).",
        "- The column is narrow: a table has three columns at most and a few words a cell; where a list says it as well, use the list. No headings (#).",
        "- No HTML tags and no images.",
        ...(blockLines.length
          ? [`- These named code blocks are drawn by the page. Three backticks and the name go on a line of their own (${fence}${example}), the contents start on the next line, and three backticks on a line of their own end it:`, ...blockLines]
          : []),
      ].join("\n"),
      brief,
      list && `Catalogue (each title is followed by its address)\n${list}`,
      page && pageBlock(page, locale),
    ]
      .filter(Boolean)
      .join("\n\n")
  }
  return [
    `你是《${siteName}》的助教。这门课讲${subject}，读者是自学的人，正在课程网站上边读边问。`,
    [
      "怎么回答",
      "- 用中文。第一句就回答问题，再补理解这个回答必须的那一点解释。不要开场白（「好的」「下面来」），不要复述问题。",
      "- 回答显示在页面旁边很窄的一栏里，要短：一般两三段、两百字上下，话要说完整。读者说要详细讲、展开讲的时候再写长。不要写任何关于字数、篇幅或截断的说明。",
      "- 读者引用了页面上的话时，围绕那句话讲：它在说什么、为什么成立，不要把整节课重讲一遍。",
      "- 以页面内容为准，沿用它的叫法和符号；页面上有现成的例子就用它。",
      "- 只答问到的。不要在结尾追加「顺便一提」「补充一点」这类没被问到的内容。回答必须用到页面以外的知识时可以用，并说一句这超出了这一课。",
      "- 目录里有别的课专门讲相关内容时，用一句话指过去：[课名](/learn/章/课)，一次回答最多指两处。指向当前页的小节写成 [小节名](#小节名)，名字里的空格换成连字符。只链接目录和页面里真有的地址。",
      "- 不确定就直说。不要编造元件型号、参数和数据手册里的数值。",
      "- 只在读者要你出题、考考他的时候才出题。出题时不直接讲答案，题目用你自己的数字或情境，不照搬页面上已有的例题和小测；读者答错了，先给提示。",
      "- 与课程无关的问题也可以回答，简短些。",
    ].join("\n"),
    [
      "格式",
      "- Markdown。公式用 LaTeX：行内 $...$；单独成行的公式写成 $$...$$，前后各空一行。数字和单位之间留一个空格（4.7 kΩ）。",
      "- 栏很窄：表格最多三列，每格只放几个字；能用列表说清的不用表格。不要用标题（#）。",
      "- 不要输出 HTML 标签，不要放图片。",
      ...(blockLines.length
        ? [`- 下面这些带名字的代码块，页面会把它画出来。写法：三个反引号紧跟名字单独占一行（${fence}${example}），内容从下一行写起，最后单独一行三个反引号结束：`, ...blockLines]
        : []),
    ].join("\n"),
    brief,
    list && `课程目录（标题后面是地址）\n${list}`,
    page && pageBlock(page, locale),
  ]
    .filter(Boolean)
    .join("\n\n")
}

function pageBlock(page: PageMaterial, locale: Locale): string {
  if (locale === "en") {
    const how = page.source ? "Below is its source (MDX): a tag like <OhmsLawLab /> is an interactive widget on the page, and <Quiz> a question the reader answers there (don't give its answer away unasked)." : "Below is the text on it; a name in [square brackets] on its own line is an interactive widget."
    return `The reader has this page open: “${page.title}” (${page.path}). ${how}\n<page>\n${page.text}\n</page>`
  }
  const how = page.source ? "下面是它的原文（MDX）：<OhmsLawLab /> 这样的标签是页面上的交互实验，<Quiz> 是读者要在页面上作答的小测（读者没问就不要说出答案）。" : "下面是页面上的文字，单独一行、写在 [方括号] 里的是页面上的交互实验。"
  return `读者现在打开的页面：《${page.title}》（${page.path}）。${how}\n<page>\n${page.text}\n</page>`
}

const quoted = (text: string) =>
  text
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n")

/** One question as the model reads it: where the reader is, what they picked, what they ask. */
export function questionText(text: string, quotes: Quote[], opts: { section?: string; currentPath?: string; locale: Locale }): string {
  const en = opts.locale === "en"
  const parts: string[] = []
  if (opts.section) parts.push(en ? `(The reader is at the section “${opts.section}”.)` : `（读者正在看「${opts.section}」这一节。）`)
  quotes.forEach((q, i) => {
    const n = quotes.length > 1 ? ` ${i + 1}` : ""
    const elsewhere = q.from === "page" && q.path && q.path !== opts.currentPath && q.title
    const where =
      q.from === "answer"
        ? en ? ", from your earlier answer" : "，出自你之前的回答"
        : elsewhere
          ? en ? `, from “${q.title}”` : `，出自《${q.title}》`
          : q.section
            ? en ? `, from the section “${q.section.text}”` : `，出自「${q.section.text}」一节`
            : ""
    parts.push(`${en ? `Quoted passage${n}` : `引用${n}`}${where}${en ? ":" : "："}\n${quoted(q.text)}`)
  })
  parts.push(text)
  return parts.join("\n\n")
}

/** A conversation carries this many of the reader's earlier questions, and this many characters of them, to the model. */
export const HISTORY_TURNS = 8
export const HISTORY_CHARS = 24000

/**
 * The messages for a turn: the system message, then the conversation so far (turns that failed are left out:
 * a question without an answer would only confuse), newest kept when it grows long, then the new question.
 */
export function buildMessages(system: string, history: TutorMessage[], question: string, locale: Locale): ChatMessage[] {
  const turns: ChatMessage[][] = []
  for (let i = 0; i < history.length; i++) {
    const user = history[i]
    const answer = history[i + 1]
    if (user.role !== "user" || answer?.role !== "assistant") continue
    i++
    if (answer.error || !answer.text.trim()) continue
    turns.push([
      { role: "user", content: questionText(user.text, user.quotes ?? [], { locale }) },
      { role: "assistant", content: answer.text },
    ])
  }
  const kept: ChatMessage[][] = []
  let chars = 0
  for (const turn of turns.slice(-HISTORY_TURNS).reverse()) {
    chars += turn[0].content.length + turn[1].content.length
    if (kept.length && chars > HISTORY_CHARS) break
    kept.unshift(turn)
  }
  return [{ role: "system", content: system }, ...kept.flat(), { role: "user", content: question }]
}

/** A conversation's name in the history list: the start of its first question. */
export function titleOf(text: string, quotes: Quote[]): string {
  const base = text.trim() || quotes[0]?.text || ""
  const line = base.replace(/\s+/g, " ").trim()
  return line.length > 40 ? `${line.slice(0, 40)}…` : line
}
