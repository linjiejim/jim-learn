import { Cloud, CloudOff, ExternalLink, LogOut, RefreshCw } from "lucide-react"
import { Button } from "../ui/button.tsx"
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from "../ui/dialog.tsx"
import { useCourse, useKitText } from "../course.tsx"

/** The signed-in account: progress and sync state, sync now, the account center, sign out. The shell mounts it. */
export function AccountDialog() {
  const { account, progress: store } = useCourse()
  const auth = account.useAuth()
  const progress = store.useProgress()
  const words = useKitText()
  const user = auth.user
  const open = auth.dialog === "account" && user !== null
  if (!user) return null

  const t = words.account
  const syncLabel = auth.syncState === "syncing" ? t.syncing : auth.syncState === "offline" ? t.offline : t.synced

  return (
    <Dialog open={open} onOpenChange={(v) => !v && account.closeAccountDialog()}>
      <DialogContent size="sm">
        <DialogHeader title={t.title} description={t.current(account.displayName(user))} />
        <DialogBody className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3 rounded-lg border bg-sunken px-3.5 py-3">
            <div className="min-w-0">
              <div className="tabular text-body font-medium">{t.progress(progress.count, progress.total)}</div>
              <div className="mt-0.5 flex items-center gap-1.5 text-caption text-muted-foreground">
                {auth.syncState === "offline" ? <CloudOff className="size-3.5 text-warning" /> : <Cloud className="size-3.5 text-success" />}
                <span>{syncLabel}</span>
              </div>
            </div>
            <Button type="button" variant="secondary" size="sm" loading={auth.syncState === "syncing"} onClick={() => void account.syncNow()}>
              <RefreshCw />
              {t.syncNow}
            </Button>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-lg border px-3.5 py-3">
            <p className="min-w-0 text-caption text-muted-foreground">{t.changePassword}</p>
            <Button asChild variant="ghost" size="sm">
              <a href={account.accountCenterUrl()} target="_blank" rel="noreferrer">
                {t.accountCenter}
                <ExternalLink />
              </a>
            </Button>
          </div>
        </DialogBody>
        <DialogFooter className="border-t">
          <Button type="button" variant="ghost" onClick={() => void account.signOut()}>
            <LogOut />
            {t.signOut}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
