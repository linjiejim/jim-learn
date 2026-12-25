# kit：各门课共用的底座

`jim-learn/kit` 是 Ohmwork、Headroom 这类交互式课程站点共用的那一层：外壳、课程页、实验工具包、配音动画播放器、可选登录的界面、每页一份 HTML 和分享卡、版面检查、配音管线。课程自己只留正文、交互组件、颜色含义、专属页面和文案。目的只有一个：**以后改设计，改这里一处，各门课升级版本就一起变**，不再一门一门复制。

和其他入口一样从 GitHub Release 的 tarball 安装（[分发](distribution.md)），从 0.2.0 起包里带着它。

## 有什么

| 入口 | 内容 | 能在 Node 里用 |
| --- | --- | --- |
| `jim-learn/kit` | `defineCourse` / `CourseProvider`；外壳 `Shell`；页面 `LessonPage`、`ChapterPage`、`HomePage`、`GlossaryPage`、`NotFoundPage`；章节页的卡片 `LessonCards`、`LessonCard`、`useChapterArt`；同系列的其他课 `MoreCourses`；`ShareButton`、本页目录（`useToc`、`TocAside`、`TocButton`）、MDX 组件（`Note`、`Tip`、`Warn`、`Figure`、`Quiz`、`TocContext`、`HeadingIdContext`）；进度和账号的 store、`AccountDialog`；`useLocale`、`useLocalePath`、`useCopy`、`useKitText`；以及下面 `config` 的全部 | 否 |
| `jim-learn/kit/shell` | 只要外壳的课用（Turnery 的学习栏目）：`defineCourse`、`CourseProvider`、`Shell`、`SidebarToggle`、`useShellLayout`、语言 hooks、`NotFoundPage`、`MoreCourses`、章节页的卡片（`LessonCards`、`LessonCard`、`useChapterArt`），不带课程页，也就不需要装 MDX 和 KaTeX | 否 |
| `jim-learn/kit/config` | 不依赖 React 的部分：`defineSite`、`defineCurriculum`、`createSeo`、语言和路径（`withLocale` 等）、kit 的中英文案 `KIT_TEXT`、`glossaryText` | 是 |
| `jim-learn/kit/ui` | kit 用到的 jim-uiux 组件，一份（见下文「jim-uiux 组件」） | 否 |
| `jim-learn/kit/lib` | `cn`、外观切换、组件自己的文案（`configureStrings`）、分类色 `catVar`、横向滚动的边缘渐隐、延迟出现的加载标记 | 否 |
| `jim-learn/kit/lab` | 实验工具包：`Lab` 外框（手机上控件停靠在底部）、`Plot`、`Timing`、`Tex`、`Quiz`、动画钟和 hooks、`format`（含 `formatCount` / `formatBytes` / `formatDuration`）、通用数学、控件 | 否 |
| `jim-learn/kit/films` | 配音动画：`FilmPlayer`、画面工具（`Scene`、`T`、`Draw`、`enter`、`glide`…）、开发用的帧表 `FilmSheet` | 否 |
| `jim-learn/kit/art` | 章节页示意图的画图零件：纸、字行、方框、线、箭头、坐标轴、按公式画的曲线……（见下文「示意图」）。单独一个入口，只跟着图一起加载 | 否 |
| `jim-learn/kit/tutor` | 助教的面板和它背后的一切（Markdown 和公式、模型客户端、加密存 key），课程按需加载后交给 `defineCourse({ tutor })`，见 [助教](tutor.md) | 否 |
| `jim-learn/kit/vite` | Vite 插件 `sitePages`：每页一份 HTML、404、sitemap，没写完的课 `noindex`；`lessonSources`（把课文原文写成站点里的文本文件，给助教）、`contentPolicy`（内容安全策略） | 是 |
| `jim-learn/kit/og` | 分享图：`drawCards`（每页一张模板卡）、`drawSiteImages`（首页卡和主屏图标） | 是 |
| `jim-learn/kit/testing` | `renderInCourse`、`renderLesson`、`checkLesson`（课程冒烟检查）、`checkArt`（每课都有示意图）、`checkChapters`（章节卡片的字放得下）、`staleOgCards`、`isDraftPage`；`jim-learn/kit/testing/setup` 是 jsdom 补丁；`jim-learn/kit/testing/art`、`/testing/chapters` 单独拿 `checkArt`、`checkChapters`，不需要 DOM、MDX 和 testing-library | 是（vitest） |
| `jim-learn/kit/styles.css` | jim-uiux 主题 + 课程排版（正文、滑块、边缘渐隐、KaTeX 修正），带 `@source` | — |

`Quiz` 的 `hints`（可选，0.2.4 起）：和 `options` 一一对应，学员选了哪个错项，就在「不对，再想想。」后面显示那一项的提示；正确项写 `""`。答对时照旧显示 `explain`。选项组以题干命名，读屏进入选项时会念出题目。

命令（课程根目录下 `npx` 运行，或写进 `scripts`）：

| 命令 | 做什么 |
| --- | --- |
| `jim-learn-audit [--url …] [--prefix 章/] [--width 1280,390]` | 版面检查：每节已写的课，桌面和手机宽度各一遍，查文字重叠、出界、卡片溢出、NaN、整页横向滚动；再看每个章节页，示意图有没有画出画布、字有没有叠在一起。要开着开发服务器 |
| `jim-learn-og cards [--all]` | 画每页的分享卡到 `public/og/`，只画改过的；不用开发服务器 |
| `jim-learn-og site [--url …]` | 首页分享卡 `public/og.png` 和 `apple-touch-icon.png`，要开着开发服务器 |
| `jim-learn-og readme [--url …]` | README 里的首页和章节卡片截图 `docs/images/home-*.png`、`chapters-*.png`，亮暗各一，双语的课每种语言一套；要开着开发服务器，改了首页就重拍 |
| `jim-learn-films build <片目录>…` | 配音动画：合成人声、放音效、混音、响度自检，写 `audio.mp3` 和 `timing.json` |
| `jim-learn-films frames <章>/<课> [--dark …]` | 一张帧表截图，并查出画面外和重叠的字 |
| `jim-learn-films voices` / `say` | MiniMax 的音色列表、试读一句 |
| `jim-learn-films path` | Python 模块所在目录（给自己写管线的课 `sys.path` 用） |

这些命令都从当前目录读课程：`src/site/site.config.ts` 导出 `SITE`，`src/site/seo.ts` 导出 `seo`（和可选的 `OG_ICONS`），`src/curriculum/curriculum.ts` 导出 `curriculum`。Node 22.18 以上直接跑课程的 TypeScript。

## 怎么接

Headroom 是第一个接上的，整个改动见它的 PR，可以照抄。

**1. 安装。** 依赖指向 Release 地址，React 这一套是课程自己装的 peer 依赖（kit 的 peer 全是可选，所以只用客户端核心的课不会被拉进 React）：

```bash
npm install https://github.com/linjiejim/jim-learn/releases/download/v0.5.0/jim-learn-0.5.0.tgz
npm install react react-dom react-router radix-ui lucide-react cmdk sonner class-variance-authority clsx tailwind-merge @mdx-js/react katex
```

课程直接从 `react-router` 引路由（v7 的 react-router-dom 只是它的转出口），不要再装 react-router-dom：两个都装的话，单独升级其中一个就会装出两份 react-router，kit 的外壳读不到课程的路由。

**2. 样式。** `src/index.css` 只剩两行：

```css
@import "tailwindcss";
@import "jim-learn/kit/styles.css";
```

Tailwind 默认不扫 `node_modules`。`styles.css` 里有一行 `@source "../src"`，相对它自己，指向 kit 编译后的组件，所以 kit 组件的 class 会被生成。万一某个版本的 Tailwind 不认这一行（症状：kit 的页面没有样式），在课程的 `index.css` 里自己加：

```css
@source "../node_modules/jim-learn/dist/kit/src";
```

KaTeX 的样式照旧在 `main.tsx` 里 `import "katex/dist/katex.min.css"`。

**3. 描述这门课**（都是不依赖 React 的文件，`vite.config.ts` 和命令也读）：

- `src/site/site.config.ts`：`SITE`，满足 `SiteConfig`：名字、线上地址、标题和描述、存储键前缀、账号 app id、仓库、作者、标志路径、开发端口、`published: { en }`。
- `src/curriculum/curriculum.ts`：照旧写 `STAGES`，末尾 `export const curriculum = defineCurriculum(STAGES, EN)`，`EN` 是可选的英文目录（`{ stages, chapters, lessons }`，按 id）。
- `src/site/text.ts`：这门课和 kit 文案不同的地方，按语言、按分区覆盖（比如 `search.placeholder`、`glossary.placeholder`、`seo.lessonDescription`）。
- `src/site/seo.ts`：`export const seo = createSeo({ site, curriculum, text, pages })`，`pages` 返回课程自己的页面（速查、工具箱、术语表），可选 `OG_ICONS` 给这些页面的分享卡配图。

**4. 浏览器这边。** `src/course.ts`：

```ts
export const course = defineCourse({
  site: SITE, curriculum, seo, text: TEXT, glossary: GLOSSARY,
  content: import.meta.glob("/src/content/*/*.mdx"),       // 中文 <课>.mdx，英文在旁边 <课>.en.mdx
  films: import.meta.glob("/src/films/*/*/Film.tsx"),
  art: import.meta.glob("/src/art/*.tsx"),                  // 章节页的示意图，一章一个文件
  accountBase: import.meta.env.VITE_ACCOUNT_BASE,           // 没配就是纯本地
  preview: import.meta.env.DEV,                             // 没发布的语言只在开发环境看得到
  colors: { series: SERIES_COLORS, signal: DEFAULT_SIGNAL }, // src/lab/colors.ts
  mdx: { Guess, Predict },                                  // 课程自己加的 MDX 组件
})
```

glob 必须写在课程里：Vite 只在课程源码里展开 `import.meta.glob`。`main.tsx` 在路由外面包 `<CourseProvider course={course}>`，`Toaster`、`TooltipProvider` 从 `jim-learn/kit/ui` 拿。

**5. 路由。** 页面挂两遍，中文在根，英文在 `/en`。英文没发布时只在开发环境挂上（`defineCourse` 的 `preview` 同理）；线上的 `/en/…` 落到中文的 404，链接以后也不用改：

```tsx
function pages() {
  return [
    <Route key="home" index element={<HomePage />} />,
    <Route key="chapter" path="learn/:chapterId" element={<ChapterPage />} />,
    <Route key="lesson" path="learn/:chapterId/:lessonSlug" element={<LessonPage />} />,
    <Route key="glossary" path="glossary" element={<GlossaryPage />} />,
    <Route key="missing" path="*" element={<NotFoundPage />} />,
  ]
}
<Route element={<Shell />}>
  {(SITE.published?.en || import.meta.env.DEV) && <Route path="en">{pages()}</Route>}
  {pages()}
</Route>
```

课程的 `Shell` 是一层薄包装：`<Shell pages={…} search={…} />` 把自己的页面放进侧栏和 ⌘K（首页、术语表是 kit 加的）。首页见下文「首页」。最底下一行是同系列的其他课，从课程登记表来，跳过自己（按 `site.accountApp`），只列上线的（英文页用 `urlEn`）。自己写课程首页的课（Turnery）从 `jim-learn/kit/shell` 拿 `MoreCourses`，同样的内容，排成卡片，建设中的也列。

**外壳的选项。** Ohmwork、Headroom 只用前两项，其余是给形状不同的课（Turnery 的学习栏目）留的，默认行为不变：

| `Shell` 的 prop | 做什么 |
| --- | --- |
| `pages` | 侧栏顶部和 ⌘K「页面」里，首页后面的条目，按语言给。`{ path }` 是站内页面（`exact` 只在这一页高亮），`{ href }` 是站外链接，新标签打开 |
| `search` | ⌘K 里课程自己的分组（工具、速查的小节） |
| `home` | 首页指向哪（默认 `/`）；`false` 表示课程在 `pages` 里自己列第一项 |
| `glossaryPath` | `<GlossaryPage>` 挂在哪（默认 `/glossary`），侧栏和 ⌘K 的术语跟着指过去 |
| `sidebar` | 换掉侧栏里的课程目录：目录形状不同的课（主线 / 选修、条目种类）放自己的列表 |
| `brand`、`account` | 换掉品牌按钮里的标志和名字、页脚的账号入口（课程自己的登录） |
| `onSearch` | 课程有自己的 ⌘K：侧栏的「搜索」调它，kit 的搜索面板不挂 |
| `wide` | 哪些页面要整个宽度（播放式课程页、整宽的立体视图）：侧栏收起，`openFrom` 宽度以上默认展开，读者的选择记在 `<存储键>:wide-sidebar`；`topBar: false` 去掉手机顶栏。页面在自己的工具栏里放 `<SidebarToggle />`：md 以上侧栏收着时它把侧栏拿回来，侧栏展开时收起按钮在侧栏顶上（这类页面没有 56 宽的图标栏，点了就整个收起），工具栏里不再重复一个；窄屏它打开抽屉。`useShellLayout()` 读状态 |
| `locale`、`onSwitchLocale` | 语言不在路径里、而在路由的 basename 里的课（Turnery）：传给 kit 的路径不加 `/en`，切换语言走课程自己的方式（整页跳转） |
| `syncTitle` | 默认每次导航按 seo 改标签页标题；自己管标题的课关掉 |
| `scrollOnBack` | 后退、前进回到哪：默认 `"top"`，和打开新页面一样回到顶部；`"router"` 交给课程的路由（数据路由的 `<ScrollRestoration>`，Turnery），回到离开时的位置 |

侧栏条目都是真链接：能在新标签打开、能按 href 预取，普通点击由路由处理。href 带着路由的 basename（Turnery 英文版的 `/en`），新标签打开的还是同一种语言。手机抽屉里点任何一个链接（包括课程自己 `sidebar` 里的路由链接）都立刻关上抽屉，不等下一页的代码下载完。

**谁在滚动。** 普通页面滚的是整个文档，侧栏和手机顶栏用 sticky 定住：手机浏览器的地址栏能收起，iOS 点状态栏能回到顶部，页内查找和锚点也和普通网页一样。`wide` 的页面是占满窗口的应用式框架，只有主区域在里面滚。被定住的高度（手机上 48px 的顶栏）是 CSS 变量 `--shell-top`：`Page fill` 和正文小标题的锚点都扣掉它。以前（Ohmwork 线上至今）是整页在内层 div 里滚。

**图上的标签。** `Plot` 给标记点和参考线的标签挑位置时，按会压到什么打分：别的标签、画出来的线、点、参考线、出界，选最便宜的；只擦边的比真压上去便宜。`jim-learn-audit` 也会报「标签压在线上 / 点上」。实在挤的图（手机宽度上两条陡线夹着一个点）可能仍然压线，审计会列出来，改短标签或换个标记点。

**横向滚动的提示。** 表格、公式、宽图在窄屏上横向滚动时，被挡住的那一边渐隐（`watchEdgeFades`），现在挂在外壳上，所有页面都有，不只是课程页。kit 的页面可以挂在数据路由里，也可以是懒加载路由（`lazy: async () => ({ Component: LessonPage })`）。

**6. 工具包。** `src/lab/index.ts` 先 `export * from "jim-learn/kit/lab"`，再导出课程自己的零件（电路图、流量图、仿真）。组件照旧 `import … from "@/lab"`，不用改。

**7. 构建和测试。** `vite.config.ts` 用 `sitePages(seo, { root: import.meta.dirname })`，`test.setupFiles` 写 `["jim-learn/kit/testing/setup"]`，并让 jim-learn 也经过 Vite：`test.server.deps.inline: ["jim-learn"]`（测试文件自己 import `react-router` 时，否则 Node 和 Vite 各解析出一份 react-router，外壳读不到测试里的 `MemoryRouter`）。课程冒烟测试用 `renderLesson` + `checkLesson`，分享卡用 `staleOgCards`。设计守卫和对比度检查仍是 jim-uiux 的文件，留在课程里，`design-guard.config.json` 的 `themeFiles` 指向 `node_modules/jim-learn/dist/kit/styles/theme.css`。

## 首页

几门课的首页是同一个骨架（`HomePage`），从上到下：一句话，一个马上能动手的东西，一句点题和「开始第一课」的按钮，每章一张卡片，最后一行同系列的课。课程只交自己的部分：

```tsx
const Opening = React.lazy(() => import("@/site/Opening"))

export const HomePage = () => (
  <CourseHome
    title="把难看的界面，一步步改好"
    lead="左右两张卡片，字一个没改。"
    demo={<Opening />}
    point={{ title: "这门课教的，就是中间那一段", text: "先动哪一样，为什么是它，动多少才够。" }}
    links={[{ to: "/tools", label: "工具箱" }]}
  />
)
```

首页是宽页，侧栏收在左上角的按钮后面：`<Shell wide={(path) => (path === "/" ? { topBar: false } : false)} />`。

**能动手的东西。** 每门课自己写，只讲一件事：一个问题，点一下就看到答案，答案正好是这门课要教的。只留一两个按钮，不放说明文字和一排读数，数字要是真算的。懒加载，用 `demoHeight` 占住位置，别让版面跳。

**章节卡片。** 一张图、章节名、一句话，不列课名：左边目录和章节页都有。所有阶段连着排，阶段名是标题上面的一行小字。进度学过才出现。鼠标移上去或者键盘选中时，图变淡，这一章的关键词浮出来慢慢飘，每次换位置；开了「减少动态效果」只淡入不飘。手机上没有悬浮，左图右字，点了就进。

在 `src/curriculum/curriculum.ts` 里给每章写：

- `summary`：一句话，两行放得下，中文最多 36 个字。写不下就改短，不用省略号。
- `terms`：四到七个词，学完这章会认得的。每个不超过 9 个字宽。前两个显示得大一点，放最要紧的。别拿课的 `keywords` 来用，那是给搜索的，混着英文同义词。英文写在 `curriculum.en.ts` 里，没写的话英文页不飘。
- `cover`：拿哪节课的示意图当封面，不写就是第一节。挑一眼认得出这章讲什么的。

整章都还没写的，名字旁边标「编写中」。图等卡片离屏幕 300px 以内才取，不进首屏。测试里 `expect(checkChapters(curriculum)).toEqual([])`，上面几条写错会报；有英文版的课传 `{ locales: ["zh", "en"] }`。目录不归 kit 管的课（Turnery）从 `jim-learn/kit/shell` 拿 `ChapterGrid`、`ChapterCard`、`useCoverArt` 自己拼，`checkChapters` 从 `jim-learn/kit/testing/chapters` 拿。

**从 0.3 升到 0.4。** 旧首页的写法不再支持，只升版本不改首页，类型检查会报错。要改的：

- `demo` 和 `point` 变成必填。`point` 是「开始」按钮上面的那句点题。
- `shortcuts`（随手查的卡片）没有了，换成 `links`，只留名字和地址，放在顶栏右边。术语表自动加在最后，没有术语表就不加。
- `Shell` 加上 `wide`，让首页用整个宽度，写法见上面。
- 每章补 `terms`，`summary` 改到两行以内，用 `checkChapters` 查。`terms` 和 `cover` 不写也能跑，只是不飘词、拿第一节的图当封面。

不用 `HomePage` 的课（Turnery）不受影响。

## 示意图

章节页一行一张横向卡片：左边是这节课的图，右边是序号、标题、简介、难度和时长，各占一半；放不下时图在上、字在下。看的是卡片自己的宽度，不是窗口宽度，所以侧栏开着也对。

**放哪。** `src/art/<章>.tsx`，默认导出 `{ <课>: 图 }`，图是 320 × 180 画布里的 SVG 内容，不用自己写 `<svg>`。课程自己的零件放 `src/art/parts/`（子目录不会被当成章）。

```tsx
import { Axes, Curve, type ChapterArt } from "jim-learn/kit/art"
import { trace } from "@/lab/colors"

export default {
  "ohms-law": (
    <>
      <Axes x={56} y={24} w={216} h={124} />
      <Curve x={56} y={24} w={216} h={124} f={(v) => v} color={trace.current} />
    </>
  ),
} satisfies ChapterArt
```

**什么时候加载。** 打开哪一章才取哪一章的图，不进首屏；`jim-learn/kit/vite` 给章节页的 HTML 加了预加载，直接打开链接也只等一轮。图到之前画布是空的但占着位置，版面不跳。

**没有图的时候。** 课还没写、图还没画、文件没取到：画布上是一张虚线纸，中间是这一章的图标。整章都没有图文件时，卡片只有文字，不留空画布。

**画法。** 所有课一起守，换一门课看还是同一套图：

- 一张图只说这节课的那一个想法。先读正文再画。画概念，不画界面截图，也不画装饰图标。
- 底子全是灰，只有一个颜色在讲话，用这个颜色在课里的含义（各课 `src/lab/colors.ts`）。讲颜色本身、或者正文就靠两种颜色对比的课除外。
- 线宽三档 `STROKE`：底线、边框、刻度 `thin`，连线和箭头 `join`，这节课的主角 `subject`。灰分四档 `tone`：`ink`、`mid`、`soft`、`faint`，课程自己的零件要用数值就引 `STRENGTH`。圆角跟着零件走。别在图里另定一套。
- 四边留 16。字不小于 11，尽量不写字；要写就写符号、数字和单位，双语的课跟着语言走。
- 图里的事实要对：曲线用 `Curve` 按公式画，数字、比例、符号、极性和正文对得上。
- 颜色只用主题变量。纸用 `fill-popover`，反白用 `fill-background`，别写色值，也别写 `dark:`。

**检查。** 测试里 `expect(await checkArt(course)).toEqual([])`：每节写好的课都有图、没有多余的、没有 NaN、字不太小、英文页没有中文。字叠字、画出画布要真浏览器才看得出来，`jim-learn-audit` 会报；课多的时候按章分开跑（`--prefix <章>/`），可以同时跑两三章。

**自己写章节页的课（Turnery）。** 从 `jim-learn/kit/shell` 拿 `LessonCards`、`LessonCard`：序号的位置 `mark` 可以放种类图标，下面那行 `meta` 随便放。`defineCourse({ site, art })` 给了图，就用 `useChapterArt(章, 图标)` 按 `<课>` 取；`checkArt` 从 `jim-learn/kit/testing/art` 拿，用 `lessons` 传要有图的地址，语言不归 kit 切换的课再传 `locales`。

## 几个取舍和理由

**路由：react-router 是宽松的 peer 依赖（`>=7 <9`），只在 `kit/src/router.ts` 一处 import。** Ohmwork、Headroom 用 react-router-dom 7，它本身就是 react-router 7 的转出口，同一份路由上下文；Turnery 用 react-router 8 的数据路由，kit 用到的 `Link`、`Outlet`、`useLocation`、`useNavigate`、`useParams`、`useSearchParams` 两个版本都有、用法一样。另一种做法是把链接组件和当前路径由课程注入，但 kit 的页面还要 `useParams` 和 `Outlet`，全注入一遍很啰嗦，换来的只是不依赖一个各课都已经在用的包。以后哪个版本改了名字，改 `router.ts` 一个文件。CI 另有一个任务把 react-router 换成 8 再跑 kit 的类型检查和测试，其中一条用 `createMemoryRouter` + 懒加载路由挂外壳和课程页。

**jim-uiux 组件：kit 自带一份，并且导出给课程用。** 由课程注入的话，kit 的页面要依赖各课那份组件的 props 和样式，改设计还是要一门一门改，正是要避免的事。自带一份、导出 `jim-learn/kit/ui`，和 kit 同版本的课（Ohmwork、Headroom）删掉自己的 `src/components/ui`，全站只有一份。kit 没有的组件，课程照常用 jim-uiux 的方式拷一份进 `src/components/ui`。Turnery 的那份是更早的版本（例如 AppShell 还没有 `actions`），接入时要么整体升到 kit 的版本，要么只在学习栏目用 kit 的。`Button`、`Tooltip`、`Popover` 和 `Select` 使用 jim-uiux 1.12.1，保留 kit 的相对导入。kit 这份的 `AppShell` 和 `Page` 与 jim-uiux 1.11.0 一模一样，只有 import 路径不同。kit 原来给 AppShell 加的几项（`scroll="document"` 让文档滚动、`hidden` 整栏收起、`onCollapse`、`mobileBar`、外部控制抽屉、`NavItem` 的 `target` 和点击事件、根节点的 `data-sidebar` 和 `--shell-top`、`actions`）2026-12-02 已收回 jim-uiux。以后改这两个组件：先在 jim-uiux 改、发版，再原样拷过来，只换 import 路径。0.3.0 给助教加的几样都在 jim-uiux 1.15.0 里：`AppShell` 的 `rail` / `onRailExpand`（从外面把侧栏按在图标栏上，助教停靠时腾地方用），kit 这份上的写法和 1.15.0 一样，其余部分仍是 1.11.0（1.12.0 的手机底部标签栏、1.13.0 的焦点环、1.14.0 的形状变量还没跟）；`side-sheet.tsx`（`SideSheet`：sm 以上从右边滑出、手机上从底部升起的盖层；`useSidePanel`：面板该停靠还是进盖层、侧栏要不要让位）是 1.15.0 的原文件；`CopyButton`、`ResizeHandle` 来自 1.13.0，`use-return-focus`（盖层关闭后焦点回到打开它的地方）来自 1.14.0。

**首屏不带用不上的东西。** 登录客户端核心只在配了账号中心、第一次用到时才加载，没配的课（Turnery 的外壳、本地开发）永远不加载。⌘K 的面板（连同 cmdk）也是单独一块：第一次打开时显示，打开前趁浏览器空闲先取回来，所以第一次按 ⌘K 不用等；自带搜索的课（`onSearch`，Turnery）永远不加载它。0.2.3 量过：首屏 JS（gzip）Ohmwork 197.6 → 191.1 KB，Headroom 180.8 → 175.2 KB，Turnery 学习栏目各页少约 6 KB。往外壳里加东西时照这个做法：不是每页一打开就要用的，放进 `React.lazy` 或动态 `import()`。

**助教是可选的一整块。** 面板、Markdown、公式、模型客户端都在 `jim-learn/kit/tutor`，由课程自己写 `() => import("jim-learn/kit/tutor")` 交进来：外壳里每页都带的只有入口、快捷键和停靠时的版面；停靠栏、选区浮条、高亮是 kit 自己的另一块（`Stage.tsx`），浏览器空闲时才取。外壳不引用 `jim-learn/kit/tutor`，所以没开助教的课不用装它的依赖，开了的课也只在读者第一次打开面板时下载。停靠的宽度规则和 jim-uiux 的 inspector 一样（360–520，默认 400），但 1280 起就停靠、不浮在正文上面：助教是和正文对照着看的。见 [助教](tutor.md)。

**颜色含义归课程，形状归 kit。** `Plot` 默认依次发的颜色、`Timing` 默认的信号色由课程在 `defineCourse({ colors })` 里给，kit 只认「一组系列色 + 一个信号色」这个形状，值都是主题的分类色。

**文案：kit 自带中英文，课程按分区覆盖。** 外壳、课程页、实验、播放器、账号的话都在 `kit/src/text.ts`，账号部分和 [各门课保持一致的地方](consistency.md) 的文案表一致。课程自己的页面和组件用 `useCopy({ zh, en })` 把话放在代码旁边。

**没写完的课。** 课程目录里列了、`src/content` 里还没有正文的课：侧栏和章节页标「编写中」，⌘K 里注明，「继续学习」跳过它，课程页说「这节课还在编写中」，不给「完成本课」；构建时照常出页面，但 `noindex`、不进 sitemap、用站点的分享卡。Ohmwork 现在没有这种课，行为不变。

**依赖全是可选 peer。** `jim-learn`、`jim-learn/testing`、`jim-learn/courses` 三个原有入口不会因为 kit 被迫依赖 React：`tests/boundary.test.ts` 顺着 import 检查，CI 在纯 Node 里加载它们和 kit 的 `config`、`vite` 两个 Node 入口。

## 不在 kit 里的，以及为什么

规则：今天至少两门课都在用、并且以后改设计希望一起变的，才放进来。

| 东西 | 在哪 | 为什么不放 |
| --- | --- | --- |
| 舞台：电路图 `schematic`、立体视图 `view3d`、流量图 `flow` | 各课 `src/lab/` | 只有一门课在用，画的东西是课程内容 |
| 仿真和理论：`sim`、`random`、`queueing`、电路专用数学（二极管、并联电阻） | 各课 `src/lab/` | 同上。kit 的 `math` 只留通用的（插值、对数刻度、RK4、分贝、E 系列取整，后者给滑块的 `snap` 用） |
| 颜色的含义（电压橙、请求蓝……） | 各课 `src/lab/colors.ts` | 含义是课程的；形状由 kit 约定 |
| 正文、交互组件、每课的配音动画 | `src/content`、`src/widgets`、`src/films/<章>/<课>` | 课程内容 |
| 每课的示意图，和按题材长出来的零件（电路符号、队列、等轴测线稿） | 各课 `src/art/` | 图是课程内容；几门课都用得上的零件（纸、线、箭头、坐标轴、曲线）在 `jim-learn/kit/art` |
| 课程目录的数据、术语表的词条、首页的话和演示实验 | 各课 | 内容；kit 只管怎么列、怎么查、怎么排版 |
| 课程专属页面：工具箱、符号速查、速查、拆板子 | 各课 | 只有一门课有 |
| Turnery 的播放式课程页、工作台、目录模型（主线 / 选修、条目种类） | Turnery | 只有一门课有，结构和另两门不同 |
| 设计守卫、对比度检查 | 各课 `src/tests/design` | 是 jim-uiux 的文件，所有用 jim-uiux 的项目都有，不归课程系列管；kit 在自己的测试里也跑一遍 |
| 课程总入口 `hub/` 的主题 | `hub/jim-theme.css` | 总入口不是课程站点，暂时没换成 kit 的主题 |

拿不准、先不放的（以后有第二门课用到就搬进来）：

- `Guess` / `Predict`（先猜再揭晓）：只有 Headroom 有。AI 基础课大概也要。
- `compare.tsx` 的 `VsReadout`（仿真值和理论值并排）、`random.ts` 的种子随机数：同上。
- Ohmwork 的 `audit-mobile-labs.mjs`（手机上实验卡的专项检查）：`jim-learn-audit` 已经覆盖手机宽度，专项检查要不要并进来，等 Ohmwork 接入时看。
- Turnery 的分步配音 `scripts/voice/build.py`：一步一段，和整片配音的混音规则不同，只共享 MiniMax 客户端（`jim-learn-films path` 给出它的目录）。

## Turnery 怎么接

Turnery 的学习栏目要换成同一套外壳：去掉顶栏，「工作台」「桌面版」进侧栏，和 Ohmwork 的「工具箱」「符号速查」同一层；课程正文保留播放式。对应到 kit：

- 从 `jim-learn/kit/shell` 拿外壳；`defineCourse` 只给 `site`（不给 `accountBase`，登录照旧用 Turnery 自己懒加载的那套，放进 `account`）。
- `pages` 放「从这里开始」（`exact`）、案例拆解、工具图鉴、术语表、工作台、桌面版；`sidebar` 放 Turnery 自己的目录（主线 / 选修、条目种类、综合项目），`onSearch` 接它自己的 ⌘K，`brand` 放它的标志。
- 课程页和拆解页用 `wide`（`openFrom: 1440, topBar: false`），页面工具栏里的目录按钮换成 `<SidebarToggle />`。
- 路由是带 `<ScrollRestoration>` 的数据路由：`scrollOnBack="router"`，后退时回到离开时的位置，和换外壳以前一样。
- 语言保持 `t(中, en)` 和路由 basename：`locale` 给当前语言，`onSwitchLocale` 接它的切换；`syncTitle={false}`，标题和分享卡照旧。
- 主题：不引入 kit 的 `styles.css`（那是课程正文的排版），在 Turnery 的 CSS 里加 `@source "../node_modules/jim-learn/dist/kit/src";`，并补上 kit 外壳用到、Turnery 主题里还没有的层级 `--z-sticky`（手机顶栏）、`--z-overlay`（抽屉、对话框）。

## 配音动画管线

`kit/films/*.py` 随包分发，`jim-learn-films` 在课程根目录调用它们，缓存在课程的 `.cache/films`。用的是 Headroom 的新混音：音效按响度定在人声以下 18 dB，人声处再闪避 6 dB，15 ms 软起音、6 kHz 低通，整片 −16 LUFS，最后用 ffmpeg ebur128 自检，超出范围就报错。`film.json` 不再写每个音效的 `gain`（写了会报错），音效每分钟 5–8 个。`minimax.py` 是 Turnery 那份的超集（多一个 `language` 参数）。

需要：python3 + numpy、ffmpeg、环境变量 `MINIMAX_API_KEY`（`set -a; source ~/.config/letpot-film/minimax.env; set +a`）。

Ohmwork 现在的 57 段动画是旧混音（每个音效有 `gain`）。换到 kit 的管线要删 `gain`、重建全部音频，并按自检结果调音效；这件事可以和换外壳分开做，播放器不在乎音频是哪套管线出的。

## 以后改设计怎么让各门课一起变

1. 在本仓库改 `kit/`（组件、页面、样式、文案、模板）。kit 自己的测试在 `kit/tests/`：配置和路径、进度、页面渲染、jim-uiux 设计守卫和主题对比度。
2. 改了分享卡模板（`kit/src/og.ts`），同时把 `kit/src/seo.ts` 的 `OG_TEMPLATE` 加一；各课的 `staleOgCards` 测试会要求重画。
3. 改了 jim-uiux 组件：从 jim-uiux 拿新版本覆盖 `kit/src/ui/`，import 路径改成相对路径（`../lib/utils.ts`），跑测试。
4. 发新版本（[分发](distribution.md)）。改了课程会用到的接口（`defineCourse` 的参数、页面的 props）就升次版本号，并在 Release 说明里写清各课要改什么。
5. 各门课把依赖地址里的版本号改掉，`npm install`，跑 `npm test`、`npm run build`、`npm run audit`（开着开发服务器），需要的话 `npm run og` 重画分享卡。

课程里**不要**为了改外观去改 kit 的副本或者包一层覆盖样式：外观上的差异要么说明 kit 该加一个选项，要么说明这东西本来就该是课程自己的。拿不准的先在这份文档的「拿不准」里记一笔。
