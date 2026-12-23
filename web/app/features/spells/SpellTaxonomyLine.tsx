import { cn } from "~/lib/utils";

export function SpellTaxonomyLine({
  schoolText,
  descriptors = [],
  lang = "en",
  className,
}: {
  schoolText: string;
  descriptors?: string[];
  lang?: "en" | "zh";
  className?: string;
}) {
  const cleanDescriptors = descriptors.map((item) => item.trim()).filter(Boolean);
  const separator = lang === "zh" ? "、" : ", ";

  return (
    <span className={cn("min-w-0 break-words", className)}>
      <span className="font-medium text-foreground/85">{schoolText}</span>
      {cleanDescriptors.length > 0 ? (
        <span className="ml-1 text-muted-foreground">
          [{cleanDescriptors.join(separator)}]
        </span>
      ) : null}
    </span>
  );
}
