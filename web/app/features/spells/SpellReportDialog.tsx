import { useState } from "react";
import { Flag, Copy, Check, ChevronRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  SPELL_REPORT_LIMIT,
  type SpellDetailView,
  type SpellReportReceipt,
  type SpellReportRequest,
} from "@dnd/contracts";
import { ApiError, apiPost } from "~/api/http";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogClose,
} from "~/components/ui/dialog";
import { Textarea } from "~/components/ui/textarea";
import { useAppI18n } from "~/i18n/hooks/useAppI18n";
import { reportContext } from "./spell-report";
import { ReportVerification } from "./ReportVerification";

const sitekey = import.meta.env.VITE_TURNSTILE_SITE_KEY?.trim();

export default function SpellReportDialog({
  spell,
  source,
}: {
  spell: SpellDetailView;
  source: string;
}) {
  const { lang, spellName } = useAppI18n();
  const { t } = useTranslation("spell-detail");
  const [open, setOpen] = useState(false);
  const [note, edit] = useState("");
  const [copyState, setCopy] = useState<"ok" | "fail" | null>(null);
  const [token, setToken] = useState("");
  const [pending, setPending] = useState(false);
  const [receipt, setReceipt] = useState<number>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const context = reportContext(spell, lang);
  const { sources } = context;
  const versionLabel = (value: string) => {
    if (value === "not displayed") return t("report.absent");
    if (value === "en (canonical)") return t("report.english");
    if (value === "chm") return t("report.chm");
    return value;
  };
  const details = [
    [t("report.id"), "#" + spell.id],
    [t("report.link"), "https://www.d20spellcodex.com/spells/" + spell.id],
    [t("report.language"), lang],
    [t("report.name"), versionLabel(sources.name)],
    [t("report.summary"), versionLabel(sources.summary)],
    [t("report.body"), versionLabel(sources.body)],
    [t("report.frontend"), context.frontend],
  ];
  const bodyLabel =
    sources.body === "en (canonical)" ||
    spell.i18n?.bodyProvenance?.language === "en"
      ? t("report.english")
      : spell.i18n?.variant === "chm"
        ? t("report.chm")
        : t("report.translation");

  async function copy() {
    try {
      await navigator.clipboard.writeText(
        [
          spellName(spell),
          source,
          note.trim(),
          ...details.map(([k, v]) => k + " · " + v),
        ].join("\n"),
      );
      setCopy("ok");
    } catch {
      setCopy("fail");
    }
  }

  async function submit() {
    if (!token || pending || !note.trim()) return;
    setPending(true);
    setError("");
    try {
      const result = await apiPost<SpellReportReceipt, SpellReportRequest>(
        "/api/spell-reports",
        { ...context, note: note.trim(), token },
        AbortSignal.timeout(30000),
      );
      if (!Number.isSafeInteger(result.number) || result.number < 1)
        throw new Error();
      setReceipt(result.number);
      edit("");
      setCopy(null);
    } catch (err) {
      const status = err instanceof ApiError ? err.status : 0;
      setError(
        status === 429
          ? t("report.limited")
          : status === 403
            ? t("report.reverify")
            : status === 503
              ? t("report.offline")
              : t("report.failed"),
      );
    } finally {
      setToken("");
      setAttempt((n) => n + 1);
      setPending(false);
    }
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        setOpen(value);
        setToken("");
        setCopy(null);
      }}
    >
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="-my-2 -mr-2 h-10 gap-1.5 text-[13px] text-muted-foreground hover:text-[var(--app-binding)] touch-manipulation"
        >
          <Flag aria-hidden className="size-3.5" />
          {t("actions.report")}
        </Button>
      </DialogTrigger>
      <DialogContent
        onCloseAutoFocus={() => setReceipt(undefined)}
        className="max-h-[92dvh] overflow-y-auto grid-cols-[minmax(0,1fr)] p-5 sm:p-6 gap-4 [&>button]:size-10 [&>button]:grid [&>button]:place-items-center [&>button]:top-2 [&>button]:right-2 bg-card"
      >
        <div className="space-y-3">
          <DialogTitle className="flex items-center gap-2 pr-8">
            <Flag className="size-4 text-[var(--app-binding)]" />
            {t("report.title")}
          </DialogTitle>
          <DialogDescription className="border-l-2 border-[var(--app-binding)] pl-3 leading-5 [overflow-wrap:anywhere]">
            <strong className="block text-foreground font-medium">
              {spellName(spell)}
            </strong>
            {source} · {bodyLabel}
          </DialogDescription>
        </div>
        {receipt ? (
          <div role="status">{t("report.receipt", { number: receipt })}</div>
        ) : (
          <>
            <div className="grid gap-2">
              <label htmlFor="problem" className="text-sm font-medium">
                {t("report.question")}
              </label>
              <Textarea
                id="problem"
                value={note}
                readOnly={pending}
                maxLength={SPELL_REPORT_LIMIT}
                onChange={(e) => {
                  setError("");
                  edit(e.target.value);
                  setCopy(null);
                }}
                spellCheck={false}
                autoComplete="off"
                className="h-28 resize-y focus-visible:ring-2 focus-visible:ring-ring/25 leading-6 bg-background"
                placeholder={t("report.example")}
              />
              {note.length >= SPELL_REPORT_LIMIT - 100 && (
                <span className="text-xs text-muted-foreground">
                  {note.length} / {SPELL_REPORT_LIMIT}
                </span>
              )}
              <details className="group text-[13px] text-muted-foreground">
                <summary className="flex cursor-pointer items-center gap-1 min-h-9 hover:text-foreground">
                  <ChevronRight className="size-4 transition-transform group-open:rotate-90" />
                  {t("report.included")}
                </summary>
                <dl className="p-3 rounded-md bg-muted space-y-1">
                  {details.map(([k, v]) => (
                    <div
                      key={k}
                      className="grid grid-cols-[auto_minmax(0,1fr)] gap-4"
                    >
                      <dt>{k}</dt>
                      <dd className="text-right [overflow-wrap:anywhere] text-foreground">
                        {v}
                      </dd>
                    </div>
                  ))}
                </dl>
              </details>
            </div>
            {sitekey && open && (
              <ReportVerification
                key={attempt}
                sitekey={sitekey}
                lang={lang}
                onToken={setToken}
              />
            )}
            <p className="border-t pt-3 text-[13px] text-muted-foreground leading-5">
              {sitekey ? t("report.privacy") : t("report.offline")}
            </p>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            {copyState === "fail" && (
              <p role="alert">{t("report.copy-failed")}</p>
            )}
          </>
        )}
        <div className="flex flex-wrap gap-2 justify-end">
          {!receipt && (
            <Button
              disabled={!note.trim()}
              variant={sitekey ? "ghost" : "default"}
              className={
                sitekey ? "mr-auto h-10 has-[>svg]:px-1" : "order-last h-10"
              }
              onClick={copy}
              aria-live="polite"
            >
              {copyState === "ok" ? <Check /> : <Copy />}
              {copyState === "ok" ? t("report.copied") : t("report.copy")}
            </Button>
          )}
          <div className="flex gap-2">
            <DialogClose asChild>
              <Button variant="outline" className="h-10">
                {t("report.close")}
              </Button>
            </DialogClose>
            {sitekey && !receipt && (
              <Button
                disabled={!note.trim() || !token || pending}
                className="h-10 bg-[var(--app-binding)] text-white hover:bg-[var(--app-binding-strong)]"
                onClick={submit}
              >
                {pending ? t("report.pending") : t("report.submit")}
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
