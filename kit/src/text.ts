/*
 * The kit's own words, in both languages: the shell, the lesson / chapter / home pages, the lab kit every
 * widget shares, the film player and the account. A course overrides any of them (defineCourse `text`) and
 * brings the words that are its own (the home page's pitch, its reference pages, its widgets: useCopy).
 *
 * The account's words mean the same as jim-learn's docs/consistency.md, in every course.
 * `en` is typed from `zh`, so a key added to one and not the other fails the type check.
 *
 * Plain TypeScript with no React: the build (seo.ts) reads it in Node too.
 */
import type { Locale } from "./locale.ts"

const zh = {
  nav: {
    search: "搜索",
    home: "首页",
    glossary: "术语表",
    homeKeywords: ["home", "学习路线", "路线图"],
    glossaryKeywords: ["glossary", "名词", "缩写"],
    toDark: "切换到深色",
    toLight: "切换到浅色",
    signIn: "登录同步进度",
    /** The tutor's entry in the sidebar. Its other words are in kit/src/tutor/words.ts, fetched with it. */
    tutor: "助教",
    offline: "离线",
    language: "语言",
    /** Shown once, in Chinese, to a reader on an English page whose browser prefers Chinese. */
    alsoIn: "这门课有中文版",
    switchTo: "切换到中文",
  },
  search: { placeholder: "搜索课程和术语", label: "搜索", lessons: "课程", pages: "页面", terms: "术语" },
  lesson: {
    where: "位置",
    position: (n: number, total: number) => `第 ${n} 课，共 ${total} 课`,
    minutes: (n: number) => `约 ${n} 分钟`,
    done: "已学完",
    contents: "本页内容",
    loading: "正在加载这节课",
    loadFailed: "这节课没能加载出来",
    filmLoadFailed: "动画讲解没能加载出来",
    filmLoading: "正在加载动画讲解",
    checkNetwork: "检查网络后重试。",
    missingTitle: "没有这节课",
    missingBody: "它可能改了名字。",
    backHome: "回到首页",
    draftTitle: "这节课还在编写中",
    draftBody: (summary: string) => `${summary}写好之后会出现在这里。`,
    /** A lesson listed in the curriculum whose text isn't written yet: sidebar, chapter page, ⌘K. */
    draft: "编写中",
    untranslated: "",
    markDone: "完成本课",
    prev: "上一课",
    next: "下一课",
    signIn: "登录",
    share: "分享",
    copied: "链接已复制",
    copyFailed: (url: string) => `没能复制，链接是 ${url}`,
  },
  chapter: {
    missing: "没有这一章",
    progress: (done: number, total: number) => `已学 ${done} / ${total} 课`,
    minutes: (n: number) => `${n} 分钟`,
  },
  home: {
    start: "开始第一课",
    resume: (title: string) => `继续学习：${title}`,
    progressCount: (done: number, total: number) => `学完 ${done} / ${total} 节`,
    contents: "目录",
    /** Beside 目录. `written` < `lessons` while the course is being written. */
    size: (lessons: number, written: number, hours: number) => (written < lessons ? `已上线 ${written} 节，共 ${lessons} 节` : `${lessons} 节，约 ${hours} 小时`),
    /** Over a reference page's share card. */
    reference: "随手查",
  },
  /** The other courses in the series: as cards (MoreCourses), or one line at the end of the home page. */
  more: { title: "更多课程", building: "建设中", series: "同系列的课", comma: "，" },
  notFound: { title: "没有这个页面", backHome: "回到首页" },
  glossary: {
    title: "术语表",
    info: "课程里出现的名词和缩写，每个一两句话。点课程名可以跳到讲它的那一课。",
    placeholder: "搜索名词或缩写",
    search: "搜索术语",
    noMatch: "没有符合的术语",
  },
  kit: {
    reset: "恢复初始值",
    play: "播放动画",
    pause: "暂停动画",
    quizRight: "答对了。",
    quizWrong: "不对，再想想。",
    timeMs: "时间 (ms)",
    timingStart: "起始",
    timingLabel: (names: string[]) => `时序图：${names.join("、")}`,
  },
  film: {
    duration: (m: number, s: number) => (m ? `${m} 分 ${s} 秒` : `${s} 秒`),
    label: (title: string) => `动画讲解：${title}`,
    play: "播放动画讲解",
    replay: "重新播放",
    retry: "重试",
    audioFailed: "动画的声音没能加载出来，检查网络后重试。",
    loading: "正在加载",
    pauseButton: "暂停",
    playButton: "播放",
    seek: "播放进度",
    position: (now: string, total: string) => `${now}，共 ${total}`,
    captionsOff: "关闭字幕",
    captionsOn: "打开字幕",
    unmute: "打开声音",
    mute: "静音",
    exitFullscreen: "退出全屏",
    fullscreen: "全屏",
    transcript: "文字稿",
    jumpTo: (at: string) => `跳到 ${at}`,
  },
  account: {
    learner: "学习者",
    syncing: "正在同步…",
    offline: "暂时连不上，联网后自动补传",
    synced: "已与云端同步",
    title: "账号与进度同步",
    current: (name: string) => `当前账号：${name}`,
    storageBlocked: "浏览器禁止了本地存储，无法登录",
    signedInSynced: "已登录，学习进度已同步",
    signedInPending: "已登录，本地进度稍后自动上传",
    expiredSaved: "登录已过期，进度留在这台设备上",
    linkExpired: "这个登录链接已失效，请重新登录",
    signInFailed: "登录失败，请重新登录",
    unreachable: "连不上账号中心，检查网络后重试",
    progressSynced: "学习进度已同步",
    expired: "登录已过期，请重新登录",
    syncFailed: "同步失败，检查网络后重试",
    signedOut: "已退出登录，进度留在这台设备上",
    progress: (done: number, total: number) => `已学 ${done} / ${total} 课`,
    syncNow: "立即同步",
    changePassword: "修改密码请到账号中心。",
    accountCenter: "账号中心",
    signOut: "退出登录",
  },
  /** The build's words: page descriptions and share cards (seo.ts). */
  seo: {
    minutes: (n: number) => `约 ${n} 分钟`,
    chapterDescription: (summary: string, n: number) => `${summary}共 ${n} 节课。`,
    lessonCount: (n: number) => `${n} 节课`,
    lessonKicker: (chapter: string, n: number) => `${chapter} · 第 ${n} 课`,
    lessonDescription: (summary: string, chapter: string, level: string, minutes: number) => `${summary}「${chapter}」一章，${level}，约 ${minutes} 分钟。`,
    reference: "速查",
    glossary: "术语表",
    notFound: "没有这个页面",
  },
}

export type KitText = typeof zh

const en: KitText = {
  nav: {
    search: "Search",
    home: "Home",
    glossary: "Glossary",
    homeKeywords: ["home", "roadmap", "course"],
    glossaryKeywords: ["glossary", "terms", "abbreviations"],
    toDark: "Switch to dark",
    toLight: "Switch to light",
    signIn: "Sign in to sync progress",
    tutor: "Tutor",
    offline: "Offline",
    language: "Language",
    alsoIn: "This course is also in English",
    switchTo: "Switch to English",
  },
  search: { placeholder: "Search lessons and terms", label: "Search", lessons: "Lessons", pages: "Pages", terms: "Terms" },
  lesson: {
    where: "Location",
    position: (n, total) => `Lesson ${n} of ${total}`,
    minutes: (n) => `About ${n} min`,
    done: "Done",
    contents: "On this page",
    loading: "Loading this lesson",
    loadFailed: "This lesson didn't load",
    filmLoadFailed: "The animated intro didn't load",
    filmLoading: "Loading the animated intro",
    checkNetwork: "Check your connection and try again.",
    missingTitle: "No such lesson",
    missingBody: "It may have been renamed.",
    backHome: "Back to home",
    draftTitle: "This lesson is still being written",
    draftBody: (summary) => `${summary} It will appear here once it's written.`,
    draft: "Soon",
    untranslated: "This lesson hasn't been translated yet, so it's shown in Chinese.",
    markDone: "Mark as done",
    prev: "Previous",
    next: "Next",
    signIn: "Sign in",
    share: "Share",
    copied: "Link copied",
    copyFailed: (url) => `Couldn't copy. The link is ${url}`,
  },
  chapter: {
    missing: "No such chapter",
    progress: (done, total) => `${done} of ${total} lessons done`,
    minutes: (n) => `${n} min`,
  },
  home: {
    start: "Start the first lesson",
    resume: (title) => `Continue: ${title}`,
    progressCount: (done, total) => `${done} of ${total} lessons done`,
    contents: "Contents",
    size: (lessons, written, hours) => (written < lessons ? `${written} of ${lessons} lessons out` : `${lessons} lessons, about ${hours} hours`),
    reference: "Quick reference",
  },
  more: { title: "More courses", building: "Coming soon", series: "In the same series", comma: ", " },
  notFound: { title: "No such page", backHome: "Back to home" },
  glossary: {
    title: "Glossary",
    info: "The terms and abbreviations used in the course, a sentence or two each. Click a lesson name to go to the lesson that teaches it.",
    placeholder: "Search a term or an abbreviation",
    search: "Search terms",
    noMatch: "No matching terms",
  },
  kit: {
    reset: "Reset",
    play: "Play animation",
    pause: "Pause animation",
    quizRight: "Right.",
    quizWrong: "Not quite. Think again.",
    timeMs: "Time (ms)",
    timingStart: "Start",
    timingLabel: (names) => `Timing diagram: ${names.join(", ")}`,
  },
  film: {
    duration: (m, s) => (m ? `${m} min ${s} s` : `${s} s`),
    label: (title) => `Animated intro: ${title}`,
    play: "Play the animated intro",
    replay: "Play again",
    retry: "Retry",
    audioFailed: "The sound didn't load. Check your connection and try again.",
    loading: "Loading",
    pauseButton: "Pause",
    playButton: "Play",
    seek: "Playback position",
    position: (now, total) => `${now} of ${total}`,
    captionsOff: "Turn captions off",
    captionsOn: "Turn captions on",
    unmute: "Unmute",
    mute: "Mute",
    exitFullscreen: "Exit full screen",
    fullscreen: "Full screen",
    transcript: "Transcript",
    jumpTo: (at) => `Jump to ${at}`,
  },
  account: {
    learner: "Learner",
    syncing: "Syncing…",
    offline: "Offline for now. Changes upload when you're back online.",
    synced: "Synced",
    title: "Account and progress sync",
    current: (name) => `Signed in as ${name}`,
    storageBlocked: "Your browser blocks local storage, so you can't sign in.",
    signedInSynced: "Signed in. Your progress is synced.",
    signedInPending: "Signed in. Progress on this device will upload shortly.",
    expiredSaved: "Your sign-in expired. Progress stays on this device.",
    linkExpired: "This sign-in link has expired. Sign in again.",
    signInFailed: "Sign-in failed. Try again.",
    unreachable: "Can't reach the account center. Check your connection and try again.",
    progressSynced: "Progress synced",
    expired: "Your sign-in expired. Sign in again.",
    syncFailed: "Sync failed. Check your connection and try again.",
    signedOut: "Signed out. Progress stays on this device.",
    progress: (done, total) => `${done} of ${total} lessons done`,
    syncNow: "Sync now",
    changePassword: "Change your password in the account center.",
    accountCenter: "Account center",
    signOut: "Sign out",
  },
  seo: {
    minutes: (n) => `About ${n} min`,
    chapterDescription: (summary, n) => `${summary} ${n} lessons.`,
    lessonCount: (n) => `${n} lessons`,
    lessonKicker: (chapter, n) => `${chapter} · Lesson ${n}`,
    lessonDescription: (summary, chapter, level, minutes) => `${summary} From “${chapter}”, ${level.toLowerCase()}, about ${minutes} minutes.`,
    reference: "Reference",
    glossary: "Glossary",
    notFound: "No such page",
  },
}

export const KIT_TEXT: Record<Locale, KitText> = { zh, en }

/** A course's changes to the kit's words: any section, any key. */
export type TextOverrides = { [S in keyof KitText]?: Partial<KitText[S]> }

/** The kit's words in a language with a course's overrides laid over them, section by section. */
export function mergeText(base: KitText, over: TextOverrides | undefined): KitText {
  if (!over) return base
  const out = { ...base } as Record<string, unknown>
  for (const [section, words] of Object.entries(over)) {
    out[section] = { ...(base as Record<string, object>)[section], ...words }
  }
  return out as KitText
}
