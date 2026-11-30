/*
 * Light or dark, as on the course sites: not chosen, the page follows the system; choosing the one the system
 * already shows hands it back to the system. Stored for this origin only (each site keeps its own choice).
 */
const KEY = "jim-learn:appearance"
const system = matchMedia("(prefers-color-scheme: dark)")

function read(): "light" | "dark" | null {
  try {
    const v = localStorage.getItem(KEY)
    return v === "light" || v === "dark" ? v : null
  } catch {
    return null
  }
}

function apply(button: HTMLElement | null) {
  const dark = (read() ?? (system.matches ? "dark" : "light")) === "dark"
  document.documentElement.classList.toggle("dark", dark)
  button?.setAttribute("aria-label", dark ? "切换到浅色" : "切换到深色")
}

export function initAppearance() {
  const button = document.querySelector<HTMLElement>("[data-appearance-toggle]")
  apply(button)
  system.addEventListener("change", () => apply(button))
  button?.addEventListener("click", () => {
    const next = document.documentElement.classList.contains("dark") ? "light" : "dark"
    try {
      if (next === (system.matches ? "dark" : "light")) localStorage.removeItem(KEY)
      else localStorage.setItem(KEY, next)
    } catch {
      // storage blocked: the choice lasts for this visit
      document.documentElement.classList.toggle("dark", next === "dark")
      return
    }
    apply(button)
  })
}
