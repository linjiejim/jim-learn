/*
 * jim-learn/kit/tutor: the tutor's panel and everything behind it (markdown, formulas, the model client, the
 * encrypted key store). A course imports it lazily and hands it to defineCourse:
 *
 *   tutor: { load: () => import("jim-learn/kit/tutor"), subject: { zh: "电子电路", en: "electronics" } }
 *
 * so none of it is in the code a page needs to show. The small part every page carries (the sidebar entry, the
 * selection bar, the dock) is in the kit's shell. docs/tutor.md.
 */
export { TutorPanel } from "./Panel.tsx"
export { Markdown, TutorEnvContext, type TutorEnv } from "./Markdown.tsx"
export { mermaidBlock, parseQuiz, quizBlock } from "./blocks.tsx"
export { DEEPSEEK, PRESETS, ModelError, checkKey, costOf, streamChat, type ChatMessage, type ChatRequest, type Delta, type Preset, type Price, type Usage } from "./provider.ts"
export { TutorStore, memoryShelf, type ModelChoice, type ModelSetup, type Shelf, type TutorMessage, type TutorThread } from "./store.ts"
export type { Asking, PageContext, Quote, Section, Suggestion, TutorBlock, TutorModule, TutorOptions, TutorPanelProps } from "./types.ts"
