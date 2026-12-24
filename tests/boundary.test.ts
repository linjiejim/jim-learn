/**
 * The kit lives in the same package as the framework-free entries, and must never leak into them: jim-learn,
 * jim-learn/testing and jim-learn/courses stay importable without React (docs/kit.md → 边界). Also: the kit's
 * Node entries (config, vite) stay free of React, so vite.config.ts and the scripts can load them.
 */
import fs from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"

const root = path.resolve(import.meta.dirname, "..")

/** Every file reachable through relative imports from `entry`, and the bare packages they import. */
function graph(entry: string) {
  const files = new Set<string>()
  const packages = new Set<string>()
  const visit = (file: string) => {
    if (files.has(file)) return
    files.add(file)
    const src = fs.readFileSync(file, "utf8")
    for (const m of src.matchAll(/^\s*(?:import|export)\s+(?!type\b)(?:[^"';]*?\s+from\s+)?["']([^"']+)["']/gm)) {
      const spec = m[1]
      if (spec.startsWith(".")) visit(path.resolve(path.dirname(file), spec))
      else packages.add(spec.startsWith("@") ? spec.split("/").slice(0, 2).join("/") : spec.split("/")[0])
    }
  }
  visit(path.join(root, entry))
  return { files: [...files].map((f) => path.relative(root, f)), packages: [...packages] }
}

describe("entry boundaries", () => {
  for (const entry of ["client/src/index.ts", "testing/index.ts", "courses.ts"]) {
    it(`${entry} pulls in nothing from the kit and no React`, () => {
      const g = graph(entry)
      expect(g.files.filter((f) => f.startsWith("kit/"))).toEqual([])
      expect(g.packages.filter((p) => /^(react|react-dom|react-router|radix-ui|lucide-react)$/.test(p))).toEqual([])
    })
  }

  it("kit/src/shell.ts pulls in no MDX and no KaTeX: a course that takes only the shell needn't install them", () => {
    const g = graph("kit/src/shell.ts")
    expect(g.packages.filter((p) => /^(@mdx-js\/react|katex)$/.test(p))).toEqual([])
  })

  it("kit/src/testing/art.tsx needs React only: a course without MDX and testing-library can check its drawings", () => {
    const g = graph("kit/src/testing/art.tsx")
    expect(g.packages.filter((p) => /^(@mdx-js\/react|katex|@testing-library\/react|vitest)$/.test(p))).toEqual([])
  })

  for (const entry of ["kit/src/config.ts", "kit/src/vite.ts"]) {
    it(`${entry} stays loadable in plain Node (no React, no DOM)`, () => {
      const g = graph(entry)
      expect(g.packages.filter((p) => /^(react|react-dom|react-router|radix-ui|@mdx-js\/react)$/.test(p))).toEqual([])
      expect(g.files.filter((f) => f.endsWith(".tsx"))).toEqual([])
    })
  }
})
