import { useEffect, useRef, useState } from "react";
import { SPELL_REPORT_ACTION, type Lang } from "@dnd/contracts";
import { useTranslation } from "react-i18next";
import { Button } from "~/components/ui/button";

interface Turnstile {
  render(
    element: HTMLElement,
    options: {
      sitekey: string;
      action: string;
      size: "compact" | "flexible";
      language: string;
      callback: (token: string) => void;
      "error-callback": () => void;
      "expired-callback": () => void;
      "timeout-callback": () => void;
    },
  ): string;
  remove(id: string): void;
}

let loading: Promise<Turnstile> | undefined;
function loadWidget() {
  return (loading ??= new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement("script");
    script.src =
      "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    const failed = () => {
      clearTimeout(timer);
      loading = undefined;
      script.remove();
      reject(new Error("Turnstile unavailable"));
    };
    const timer = setTimeout(failed, 15000);
    script.onerror = failed;
    script.onload = () => {
      clearTimeout(timer);
      const api = (window as Window & { turnstile?: Turnstile }).turnstile;
      if (api) resolve(api);
      else failed();
    };
    document.head.appendChild(script);
  }));
}

export function ReportVerification({
  sitekey,
  lang,
  onToken,
}: {
  sitekey: string;
  lang: Lang;
  onToken: (token: string) => void;
}) {
  const { t } = useTranslation("spell-detail");
  const ref = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (failed) return;
    let active = true;
    let cleanup: (() => void) | undefined;
    function invalidate() {
      if (active) {
        onToken("");
        setFailed(true);
      }
    }
    loadWidget()
      .then((api) => {
        const element = ref.current;
        if (!active || !element) return;
        const id = api.render(element, {
          sitekey,
          action: SPELL_REPORT_ACTION,
          size: element.clientWidth < 300 ? "compact" : "flexible",
          language: lang === "zh" ? "zh-CN" : "en",
          callback: (token) => {
            if (active) onToken(token);
          },
          "expired-callback": invalidate,
          "timeout-callback": invalidate,
          "error-callback": invalidate,
        });
        cleanup = () => api.remove(id);
      })
      .catch(invalidate);
    return () => {
      active = false;
      cleanup?.();
    };
  }, [failed, sitekey, lang, onToken]);
  return failed ? (
    <div role="alert" className="text-sm">
      {t("report.verification")}
      <Button variant="link" onClick={() => setFailed(false)}>
        {t("report.retry")}
      </Button>
    </div>
  ) : (
    <div ref={ref} className="min-h-16" />
  );
}
