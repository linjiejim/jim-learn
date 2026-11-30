import tailwindcss from "@tailwindcss/vite"
import { defineConfig, type Plugin } from "vite"
import { COURSES } from "../courses.ts"
import { renderCourses } from "./render.ts"

/** Fills index.html from courses.ts: the page is static, built once per change to the registry. */
function courses(): Plugin {
  return {
    name: "jim-learn-courses",
    transformIndexHtml: {
      order: "pre",
      handler: (html) =>
        html
          .replace("__COURSES__", renderCourses(COURSES))
          .replace("__COURSE_COUNT__", String(COURSES.length))
          .replace("__COURSE_NAMES__", COURSES.map((c) => `${c.name}（${c.subtitle}）`).join("、")),
    },
  }
}

export default defineConfig({
  root: import.meta.dirname,
  plugins: [courses(), tailwindcss()],
  server: { port: 5290, strictPort: true },
  preview: { port: 5290, strictPort: true },
  build: { outDir: "dist", emptyOutDir: true },
})
