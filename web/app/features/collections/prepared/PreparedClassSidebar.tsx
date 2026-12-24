import { useEffect, useId, useMemo, useState } from "react";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { Button } from "~/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { Separator } from "~/components/ui/separator";
import { cn } from "~/lib/utils";
import { useTranslation } from "react-i18next";

export type OptionType = "class" | "domain";

type Option = {
  type: OptionType;
  id: number;
  name: string;
};

export type ClassOption = Option & { type: "class" };
export type DomainOption = Option & { type: "domain" };

export type Candidate = Option & {
  count: number;
};

const DESKTOP_QUERY = "(min-width: 1024px)";

function getIsDesktop() {
  if (typeof window === "undefined") return true;
  return window.matchMedia(DESKTOP_QUERY).matches;
}

function useIsDesktop() {
  const [isDesktop, setIsDesktop] = useState(getIsDesktop);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const media = window.matchMedia(DESKTOP_QUERY);
    const update = () => setIsDesktop(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  return isDesktop;
}

export function PreparedClassAndDomainSidebar({
  selectedClasses,
  selectedDomains,
  candidates,
  onAdd,
  onRemove,
  className,
}: {
  selectedClasses: ClassOption[];
  selectedDomains: DomainOption[];
  candidates: Candidate[];
  onAdd: (option: Option) => void;
  onRemove: (option: Option) => void;
  className?: string;
}) {
  const { t } = useTranslation("collections");
  const sidebarId = useId();
  const isDesktop = useIsDesktop();
  const [candidateFilter, setCandidateFilter] = useState("");
  const [collapsed, setCollapsed] = useState(() => !getIsDesktop());
  const selected = [...selectedClasses, ...selectedDomains];
  const hasCandidates = candidates.length > 0;
  const filteredCandidates = useMemo(() => {
    const query = candidateFilter.trim().toLowerCase();
    if (!query) {
      return candidates;
    }

    return candidates.filter((candidate) =>
      candidate.name.toLowerCase().includes(query),
    );
  }, [candidateFilter, candidates]);

  useEffect(() => {
    setCollapsed(!isDesktop);
  }, [isDesktop]);

  return (
    <aside
      className={cn(
        "w-full shrink-0 self-start transition-[width] lg:sticky lg:top-[var(--app-sticky-top-offset)]",
        collapsed ? "lg:w-11" : "lg:w-[320px]",
        className,
      )}
    >
      <div>
        {collapsed && (
          <div className="app-side-card-collapsed lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none">
            <Button
              type="button"
              variant="outline"
              className="w-full justify-between lg:h-11 lg:w-11 lg:justify-center lg:px-0"
              onClick={() => setCollapsed(false)}
              aria-expanded={false}
              aria-controls={sidebarId}
            >
              <span className="inline-flex min-w-0 items-center gap-2">
                <PanelLeftOpen className="size-4 shrink-0" aria-hidden="true" />
                <span className="truncate lg:sr-only">
                  {t("prepared.sidebar.title")}
                </span>
              </span>
              <span className="shrink-0 text-xs font-normal text-muted-foreground lg:hidden">
                {t("prepared.sidebar.show")}
              </span>
            </Button>
          </div>
        )}

        {!collapsed && (
          <Card id={sidebarId} className="app-side-card">
            <CardHeader className="app-side-card-header gap-1 py-2.5">
              <CardTitle className="text-sm font-semibold">
                {t("prepared.sidebar.title")}
              </CardTitle>
              <CardDescription className="text-xs leading-4">
                {t("prepared.sidebar.description")}
              </CardDescription>
              <CardAction>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-7 shrink-0"
                  aria-label={t("prepared.sidebar.hide")}
                  aria-expanded={true}
                  aria-controls={sidebarId}
                  title={t("prepared.sidebar.hide")}
                  onClick={() => setCollapsed(true)}
                >
                  <PanelLeftClose className="size-4" aria-hidden="true" />
                </Button>
              </CardAction>
            </CardHeader>

            <CardContent className="app-side-card-content app-side-card-scroll-lg app-side-sections space-y-4">
              <section className="space-y-2">
                <div className="space-y-1">
                  <h3 className="app-side-section-title">
                    {t("prepared.sidebar.selected")}
                  </h3>
                  {selected.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      {t("prepared.sidebar.none-selected-help")}
                    </p>
                  ) : null}
                </div>

                {selected.length !== 0 && (
                  <div className="max-h-48 space-y-1 overflow-auto pr-1">
                    {selected.map((opt) => (
                      <div
                        key={`selected-${opt.type}-${opt.id}`}
                        className="app-compact-row flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-sm"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="min-w-0 wrap-anywhere font-medium text-foreground">
                            {opt.name}
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {opt.type === "class"
                              ? t("common.class")
                              : t("common.domain")}
                          </div>
                        </div>

                        <Button
                          size="xs"
                          variant="ghost"
                          className="shrink-0"
                          onClick={() => onRemove(opt)}
                        >
                          {t("actions.remove")}
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <Separator />

              <section className="space-y-2">
                <h3 className="app-side-section-title">
                  {t("prepared.sidebar.candidates")}
                </h3>
                {hasCandidates && (
                  <Input
                    value={candidateFilter}
                    onChange={(e) => setCandidateFilter(e.target.value)}
                    placeholder={t("prepared.sidebar.filter-candidates")}
                  />
                )}
                {!hasCandidates ? (
                  <div className="text-sm text-muted-foreground">
                    {t("prepared.sidebar.no-candidates")}
                  </div>
                ) : filteredCandidates.length === 0 ? (
                  <div className="text-sm text-muted-foreground">
                    {t("prepared.sidebar.no-matching-candidates")}
                  </div>
                ) : (
                  <div className="max-h-64 space-y-1 overflow-auto pr-1">
                    {filteredCandidates.map((candidate) => (
                      <div
                        key={`candidates-${candidate.type}-${candidate.id}`}
                        className="app-compact-row flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-sm"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="wrap-anywhere font-medium text-foreground">
                            {candidate.name}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {candidate.type === "class"
                              ? t("common.class")
                              : t("common.domain")}
                            {" · "}
                            {t("prepared.sidebar.occurrence-count", {
                              count: candidate.count,
                            })}
                          </div>
                        </div>

                        <Button
                          size="xs"
                          variant="outline"
                          className="shrink-0"
                          onClick={() => onAdd(candidate)}
                        >
                          {t("actions.add")}
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </CardContent>
          </Card>
        )}
      </div>
    </aside>
  );
}
