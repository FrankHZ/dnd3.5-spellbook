import { useMemo } from "react";
import DOMPurify from "dompurify";
import type { SpellDesc } from "~/i18n/display/spell-description";

export default function DescriptionSection({
  description,
}: {
  description: SpellDesc;
}) {
  const safeHtml = useMemo(
    () => (description.html ? DOMPurify.sanitize(description.html) : ""),
    [description.html],
  );

  const content = description.html ? (
    <div
      className="app-spell-prose max-w-none"
      dangerouslySetInnerHTML={{ __html: safeHtml }}
    />
  ) : (
    <pre className="app-spell-prose whitespace-pre-wrap [font-family:inherit]">
      {description.text ?? "—"}
    </pre>
  );

  return (
    <section className="app-reading-surface rounded-md border bg-card px-4 py-5 shadow-xs sm:px-6">
      {content}
      {description.sourceKey && (
        <div className="mt-5 border-t border-border/60 pt-2.5 font-mono text-[11px] text-muted-foreground/80">
          {description.sourceKey}
        </div>
      )}
    </section>
  );
}
