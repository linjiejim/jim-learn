import * as React from "react"
import { useLocale, useOptionalCourse } from "../course.tsx"
import type { Locale } from "../locale.ts"

/*
 * The tutor's words, in both languages. They are here and not in the kit's text.ts so that they arrive with the
 * tutor (Stage.tsx and the panel) instead of with every page: a reader who never opens it downloads one word
 * of them, the entry's name (text.ts `nav.tutor`). A course changes any of them with defineCourse
 * `tutor.text`.
 *
 * `en` is typed from `zh`, so a key added to one and not the other fails the type check.
 */

const zh = {
  name: "助教",
  keywords: ["ai", "tutor", "提问", "问答"],
  close: "关闭助教",
  newChat: "新对话",
  history: "历史对话",
  historyEmpty: "还没有对话",
  deleteChat: (title: string) => `删除「${title}」`,
  settings: "模型设置",
  loadFailed: "助教没能加载出来",
  /** The bar over a selected passage. */
  ask: "问",
  explain: "解释",
  example: "举例",
  explainPrompt: "解释一下这段话。",
  examplePrompt: "给这段话举一个具体的例子。",
  tooManyQuotes: (n: number) => `一次最多引用 ${n} 段`,
  /** Before a key is there. */
  setupTitle: "学到哪，问到哪",
  setupBody: (provider: string) => `选中页面上的一句话就能提问。用你自己的 ${provider} key，费用由你和 ${provider} 结算。`,
  setupAction: "填 key",
  /** A conversation not started yet: what to ask, by where the reader is. */
  emptyTitle: "想问什么？",
  suggestions: (lesson: boolean, section?: string): { label: string; prompt: string }[] =>
    lesson
      ? [
          section ? { label: `讲讲「${section}」`, prompt: `用简单的话讲讲「${section}」这一节。` } : { label: "总结这一课", prompt: "用几句话总结这一课的要点。" },
          { label: "最容易错在哪", prompt: "这一课最容易弄错的地方是什么？" },
          { label: "考考我", prompt: "按这一课的内容出一道选择题考我。" },
        ]
      : [
          { label: "这一页讲什么", prompt: "用几句话说说这一页讲了什么。" },
          { label: "从哪开始学", prompt: "我是新手，这门课应该从哪里开始学？" },
        ],
  placeholder: "问点什么…",
  send: "发送",
  stop: "停止",
  think: "深入思考",
  pageOn: "提问时带上这一页",
  pageOff: "不带这一页",
  removeQuote: "移除引用",
  fromAnswer: "回答",
  thinking: "正在想…",
  /** With 深入思考 on: nothing shows until the thinking is done, so say that it takes a while. */
  thinkingHard: "正在深入思考，可能要半分钟…",
  stopped: "已停止",
  retry: "重试",
  emptyAnswer: "没有得到回答，再试一次。",
  cutOff: "回答太长，被截断了。",
  errorKey: "key 无效或没有权限。",
  errorBalance: (provider: string) => `${provider} 账户的余额不够了，充值后再试。`,
  errorBusy: "模型服务繁忙，稍后再试。",
  errorNetwork: "连不上模型服务，检查网络后重试。",
  errorOther: "模型服务出错了。",
  noKey: "还没有填 key。",
  /** The trial: a few questions a day on the account center's key, for a signed-in reader without a key. */
  trialSignIn: "登录试用",
  trialBody: (provider: string) => `登录后每天可以免费问几次：问题经本站服务器转给模型，不保存内容。也可以填自己的 ${provider} key，不限次数。`,
  trialLeft: (n: number) => `试用 · 今天还剩 ${n} 次`,
  errorQuota: "今天的试用次数用完了。明天再来，或者填自己的 key。",
  errorTrialUsed: "试用额度暂时用完了，可以填自己的 key 继续。",
  errorSignIn: "登录已过期，请重新登录。",
  signIn: "登录",
  checkKey: "检查 key",
  /** The settings dialog. */
  keyLabel: "API key",
  keySteps: (provider: string): [string, string, string] => [`打开 ${provider} 开放平台并登录`, "新建一把 API key", "粘贴到下面"],
  keySite: (provider: string) => `${provider} 开放平台`,
  keySaved: (tail: string) => `已保存，尾号 ${tail}`,
  keyReplace: "换一把",
  keyForget: "清除",
  keyPrivacy: (provider: string) => `key 加密存在这台设备的浏览器里。提问时直接发给 ${provider}，不经过本站，本站只匿名记次数。`,
  keyNotKept: "这个窗口存不了东西（比如无痕模式），key 只在关掉页面前有效。",
  keyOdd: (provider: string) => `这不像一把 ${provider} key，检查有没有粘全。`,
  keyRequired: "先粘贴 key",
  test: "测试",
  testOk: (balance: string | null) => (balance ? `可用，余额 ${balance}` : "可用"),
  saveKey: "保存",
  model: "模型",
  baseUrl: "接口地址",
  /** Blocks drawn inside an answer. */
  quizWriting: "正在出题…",
  formulaWriting: "正在写公式",
  diagramDrawing: "正在画图…",
  diagramFailed: "这张图没能画出来，下面是它的文字版。",
  diagram: "示意图",
  diagramZoom: "放大查看",
  image: (alt: string) => (alt ? `图片：${alt}` : "图片"),
  /** Notes: passages marked while reading, to come back to or to ask about together. */
  chat: "对话",
  notes: "笔记",
  mark: "记",
  remarkPlaceholder: "写一句备注，可不写",
  askAll: (n: number) => `一起问 ${n}`,
  askNote: "问",
  asked: "已问",
  orphan: "原文已修改",
  notesEmpty: "选中页面上的文字，点「记」。先存下来，之后可以一起问。",
  deleteNote: "删除笔记",
  copyNotes: "复制笔记",
  showInPage: "回到原文",
  remark: "备注",
  batchIntro: "这是我读这一页时划下的几处，请逐条回答，每条以「第 N 处」开头，两三句话。",
  batchItem: (n: number, remark: string) => `第 ${n} 处：${remark}`,
  batchDefault: "解释这一段。",
}

export type TutorText = typeof zh

const en: TutorText = {
  name: "Tutor",
  keywords: ["ai", "ask", "question", "chat"],
  close: "Close tutor",
  newChat: "New chat",
  history: "Past chats",
  historyEmpty: "No chats yet",
  deleteChat: (title) => `Delete “${title}”`,
  settings: "Model settings",
  loadFailed: "The tutor didn't load",
  ask: "Ask",
  explain: "Explain",
  example: "Example",
  explainPrompt: "Explain this passage.",
  examplePrompt: "Give a concrete example of this passage.",
  tooManyQuotes: (n) => `At most ${n} passages per question`,
  setupTitle: "Ask as you learn",
  setupBody: (provider) => `Select a sentence on the page to ask about it. It runs on your own ${provider} key: you pay ${provider} for what you use.`,
  setupAction: "Add key",
  emptyTitle: "What would you like to ask?",
  suggestions: (lesson, section) =>
    lesson
      ? [
          section ? { label: `Explain “${section}”`, prompt: `Explain the section “${section}” in simple words.` } : { label: "Sum up this lesson", prompt: "Sum up the key points of this lesson in a few sentences." },
          { label: "Common mistakes", prompt: "What do people most often get wrong in this lesson?" },
          { label: "Quiz me", prompt: "Quiz me with one multiple-choice question on this lesson." },
        ]
      : [
          { label: "What is this page", prompt: "In a few sentences, what is this page about?" },
          { label: "Where to start", prompt: "I'm new to this. Where should I start in this course?" },
        ],
  placeholder: "Ask anything…",
  send: "Send",
  stop: "Stop",
  think: "Think harder",
  pageOn: "Send this page along",
  pageOff: "Leave this page out",
  removeQuote: "Remove passage",
  fromAnswer: "Answer",
  thinking: "Thinking…",
  thinkingHard: "Thinking hard. This can take half a minute…",
  stopped: "Stopped",
  retry: "Retry",
  emptyAnswer: "No answer came back. Try again.",
  cutOff: "The answer was too long and got cut off.",
  errorKey: "The key is invalid or not allowed.",
  errorBalance: (provider) => `Your ${provider} balance has run out. Top up and try again.`,
  errorBusy: "The model service is busy. Try again later.",
  errorNetwork: "Can't reach the model service. Check your connection and try again.",
  errorOther: "The model service failed.",
  noKey: "No key yet.",
  trialSignIn: "Sign in to try",
  trialBody: (provider) => `Signed in, you get a few free questions a day: they go through this site's server to the model and aren't kept. Or add your own ${provider} key for as many as you like.`,
  trialLeft: (n) => `Trial · ${n} left today`,
  errorQuota: "You've used today's trial questions. Come back tomorrow, or add your own key.",
  errorTrialUsed: "The trial is used up for now. Add your own key to carry on.",
  errorSignIn: "Your sign-in expired. Sign in again.",
  signIn: "Sign in",
  checkKey: "Check key",
  keyLabel: "API key",
  keySteps: (provider) => [`Open the ${provider} platform and sign in`, "Create an API key", "Paste it below"],
  keySite: (provider) => `${provider} platform`,
  keySaved: (tail) => `Saved, ending in ${tail}`,
  keyReplace: "Replace",
  keyForget: "Remove",
  keyPrivacy: (provider) => `The key is kept encrypted in this browser. Questions go straight to ${provider}, never through this site, which only counts them anonymously.`,
  keyNotKept: "This window can't keep anything (private mode?): the key lasts until you close the page.",
  keyOdd: (provider) => `This doesn't look like a ${provider} key. Check that all of it was pasted.`,
  keyRequired: "Paste a key first",
  test: "Test",
  testOk: (balance) => (balance ? `Works, balance ${balance}` : "Works"),
  saveKey: "Save",
  model: "Model",
  baseUrl: "API address",
  quizWriting: "Writing a question…",
  formulaWriting: "Writing a formula",
  diagramDrawing: "Drawing…",
  diagramFailed: "This diagram couldn't be drawn. Here it is as text.",
  diagram: "Diagram",
  diagramZoom: "View larger",
  image: (alt) => (alt ? `Image: ${alt}` : "Image"),
  chat: "Chat",
  notes: "Notes",
  mark: "Note",
  remarkPlaceholder: "Add a remark (optional)",
  askAll: (n) => `Ask all ${n}`,
  askNote: "Ask",
  asked: "Asked",
  orphan: "Text has changed",
  notesEmpty: "Select text on the page and choose Note. Keep passages for later, then ask about them together.",
  deleteNote: "Delete note",
  copyNotes: "Copy notes",
  showInPage: "Show in the page",
  remark: "Remark",
  batchIntro: "These are passages I marked while reading this page. Answer them one by one, each starting with “Passage N”, in two or three sentences.",
  batchItem: (n, remark) => `Passage ${n}: ${remark}`,
  batchDefault: "Explain this passage.",
}

export const TUTOR_TEXT: Record<Locale, TutorText> = { zh, en }

/** The tutor's words in the page's language, with the course's changes (defineCourse `tutor.text`) over them. */
export function useTutorText(): TutorText {
  const locale = useLocale()
  const over = useOptionalCourse()?.tutor?.options.text?.[locale]
  return React.useMemo(() => (over ? { ...TUTOR_TEXT[locale], ...over } : TUTOR_TEXT[locale]), [locale, over])
}
