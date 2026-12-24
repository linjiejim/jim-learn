import * as React from "react"
import { Check, ExternalLink } from "lucide-react"
import { Button } from "../ui/button.tsx"
import { Callout } from "../ui/callout.tsx"
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from "../ui/dialog.tsx"
import { Field, FieldGroup } from "../ui/field.tsx"
import { Input } from "../ui/input.tsx"
import { useTutorText } from "./words.ts"
import { checkKey, ModelError, type Preset } from "./provider.ts"
import type { ModelSetup, TutorStore } from "./store.ts"

/*
 * Where the reader's own model key goes in. One provider, already filled in: the only thing to do is paste a
 * key, with three steps saying where a key comes from. 测试 asks the provider whether the key works (and what
 * the balance is); 保存 keeps it, encrypted, in this browser.
 *
 * The key field is a password field that password managers are told to leave alone: a key saved as this
 * site's "password" would be offered on the sign-in page of every course.
 */
export function TutorSettings({
  open,
  onOpenChange,
  store,
  setup,
  preset,
  customEndpoint,
  onSaved,
  fetcher,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  store: TutorStore
  setup: ModelSetup | null
  preset: Preset
  customEndpoint?: boolean
  onSaved: () => void
  fetcher?: typeof fetch
}) {
  const t = useTutorText()
  const [key, setKey] = React.useState("")
  const [replacing, setReplacing] = React.useState(false)
  const [model, setModel] = React.useState("")
  const [baseUrl, setBaseUrl] = React.useState("")
  const [error, setError] = React.useState<string | null>(null)
  const [tested, setTested] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState<"test" | "save" | null>(null)
  const kept = Boolean(setup?.hasKey) && !replacing

  React.useEffect(() => {
    if (!open) return
    setKey("")
    setReplacing(false)
    setError(null)
    setTested(null)
    setBusy(null)
    setModel(setup?.model ?? "")
    setBaseUrl(setup?.baseUrl ?? "")
  }, [open, setup])

  const config = { baseUrl: (customEndpoint && baseUrl.trim().replace(/\/+$/, "")) || preset.baseUrl, model: (customEndpoint && model.trim()) || preset.model }
  const failure = (e: unknown) => {
    if (!(e instanceof ModelError)) return t.errorOther
    if (e.kind === "key") return t.errorKey
    if (e.kind === "balance") return t.errorBalance(preset.name)
    if (e.kind === "network") return t.errorNetwork
    if (e.kind === "busy") return t.errorBusy
    return e.detail ? `${t.errorOther}（${e.detail}）` : t.errorOther
  }
  /** The key to act on: the one typed, or the kept one. Null (with the field's error set) when there is none. */
  const typed = (): string | null => {
    const k = key.trim()
    if (!k) {
      setError(t.keyRequired)
      return null
    }
    // an address of the reader's own may take any key
    if (config.baseUrl === preset.baseUrl && !preset.keyLooksRight(k)) {
      setError(t.keyOdd(preset.name))
      return null
    }
    return k
  }
  const test = async () => {
    setTested(null)
    setError(null)
    const k = kept ? ((await store.current())?.key ?? null) : typed()
    if (!k) return
    setBusy("test")
    try {
      setTested(t.testOk((await checkKey(preset, config, k, fetcher)).balance))
    } catch (e) {
      setError(failure(e))
    } finally {
      setBusy(null)
    }
  }
  const save = async () => {
    setError(null)
    const choice = { preset: preset.id, model: (customEndpoint && model.trim()) || undefined, baseUrl: (customEndpoint && baseUrl.trim().replace(/\/+$/, "")) || undefined }
    if (kept) {
      await store.choose(choice)
      onSaved()
      return onOpenChange(false)
    }
    const k = typed()
    if (!k) return
    setBusy("save")
    try {
      await store.choose(choice, k)
      onSaved()
      onOpenChange(false)
    } finally {
      setBusy(null)
    }
  }
  const forget = async () => {
    await store.forget()
    onSaved()
    setReplacing(false)
    setTested(null)
    setError(null)
  }
  const steps = t.keySteps(preset.name)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="md">
        <DialogHeader title={t.settings} />
        <form
          className="contents"
          onSubmit={(e) => {
            e.preventDefault()
            void save()
          }}
        >
          <DialogBody>
            <FieldGroup>
              <ol className="flex list-decimal flex-col gap-1 pl-5 text-body text-muted-foreground marker:text-faint-foreground">
                <li>
                  {steps[0]}
                  <a href={preset.keyUrl} target="_blank" rel="noreferrer" className="ml-2 inline-flex items-center gap-1 text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground">
                    {t.keySite(preset.name)}
                    <ExternalLink className="size-3.5" />
                  </a>
                </li>
                <li>{steps[1]}</li>
                <li>{steps[2]}</li>
              </ol>
              <Field label={t.keyLabel} error={error ?? undefined} hint={store.keeps ? t.keyPrivacy(preset.name) : t.keyNotKept}>
                {kept ? (
                  <div className="flex items-center gap-2">
                    <span className="flex h-(--control-md) min-w-0 flex-1 items-center gap-1.5 rounded-md bg-sunken px-2.5 text-body">
                      <Check className="size-4 shrink-0 text-success" />
                      <span className="truncate">{t.keySaved(setup?.tail ?? "")}</span>
                    </span>
                    <Button type="button" onClick={() => setReplacing(true)}>
                      {t.keyReplace}
                    </Button>
                    <Button type="button" variant="ghost" onClick={() => void forget()}>
                      {t.keyForget}
                    </Button>
                  </div>
                ) : (
                  <Input
                    type="password"
                    name="tutor-model-key"
                    value={key}
                    onChange={(e) => {
                      setKey(e.target.value)
                      setError(null)
                      setTested(null)
                    }}
                    placeholder={preset.keyPlaceholder}
                    autoComplete="off"
                    autoCapitalize="off"
                    autoCorrect="off"
                    spellCheck={false}
                    // password managers: this is not a sign-in
                    data-1p-ignore
                    data-lpignore="true"
                    data-form-type="other"
                  />
                )}
              </Field>
              {customEndpoint && (
                <>
                  <Field label={t.baseUrl}>
                    <Input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder={preset.baseUrl} autoComplete="off" spellCheck={false} />
                  </Field>
                  <Field label={t.model}>
                    <Input value={model} onChange={(e) => setModel(e.target.value)} placeholder={preset.model} autoComplete="off" spellCheck={false} />
                  </Field>
                </>
              )}
              {tested && (
                <Callout tone="info" icon={<Check />} role="status">
                  {tested}
                </Callout>
              )}
            </FieldGroup>
          </DialogBody>
          <DialogFooter>
            <Button type="button" loading={busy === "test"} disabled={busy === "save"} onClick={() => void test()}>
              {t.test}
            </Button>
            <Button type="submit" variant="primary" loading={busy === "save"} disabled={busy === "test"}>
              {t.saveKey}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
