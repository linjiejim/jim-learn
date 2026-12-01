import { Button } from "../ui/button.tsx"
import { Page } from "../ui/page.tsx"
import { StateView } from "../ui/state.tsx"
import { useKitText, useLocalePath } from "../course.tsx"
import { useNavigate } from "../router.ts"

/** Any address the course has no page for. Route: *. */
export function NotFoundPage() {
  const navigate = useNavigate()
  const t = useKitText()
  const to = useLocalePath()
  return (
    <Page width="narrow">
      <StateView kind="empty" title={t.notFound.title} action={<Button onClick={() => navigate(to("/"))}>{t.notFound.backHome}</Button>} />
    </Page>
  )
}
