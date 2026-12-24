import type { I18nNameOverlay } from "../i18n.js";

export type RulebookId = number;

export type PublicationCategory =
  | "core"
  | "supplement"
  | "setting"
  | "magazine"
  | "other";

export type PublicationSourceKind =
  | "rulebook"
  | "magazine"
  | "web"
  | "other";

export type PublicationReviewStatus = "accepted" | "review" | "deferred";

export type Edition = {
  id: number;
  name: string;
  system: string;
  slug: string;
  core: boolean;
};

export type RulebookMin = {
  id: RulebookId;
  abbr: string;
  name: string;
  displayAbbr?: string | undefined;
  displayName?: string | undefined;
  publicationCategory?: PublicationCategory | undefined;
  publicationFamily?: string | undefined;
  publicationSourceKind?: PublicationSourceKind | undefined;
  publicationDisplayOrder?: number | undefined;
  publicationYear?: string | undefined;
  publicationDate?: string | undefined;
  publicationUrl?: string | undefined;
  publicationImage?: string | undefined;
  publicationReviewStatus?: PublicationReviewStatus | undefined;
};

export type Rulebook = RulebookMin & {
  slug: string;
  edition: Edition;
};

export type RulebookView = Rulebook & {
  i18n?: I18nNameOverlay | undefined;
};

export type EditionListResponse = {
  items: Edition[];
};

export type RulebookListResponse = {
  items: Rulebook[];
};

/** Positive source relationships within an explicitly bounded candidate set. */
export type PublicationClassSource = {
  classId: number;
  variantId: number;
  name: string;
  slug: string;
  prestige: boolean;
  i18n?: I18nNameOverlay | undefined;
  listKind: "spells" | "maneuvers" | "infusions";
  relation: "class-entry" | "variant" | "reprint";
};

export type PublicationDomainSource = {
  domainId: number;
  name: string;
  slug: string;
};

export type PublicationStats = {
  /** Omitted when unknown. Only positive definition pairs, never a total. */
  domainSources?: {
    coverage: "bounded-candidates";
    inventoryComplete: false;
    supported: PublicationDomainSource[];
  };
  rulebookId: number;
  /** Canonical distinct SpellContent.id count; no list/translation duplicates. */
  siteSpellCount: number;
  classSources: {
    coverage: "bounded-candidates" | "unknown";
    /** Never a certified complete inventory of the original book. */
    inventoryComplete: false;
    handoffRevision: string | null;
    supported: PublicationClassSource[];
    excludedCandidateCount: number;
    uncertainCandidateCount: number;
  };
};

export type PublicationStatsResponse = { items: PublicationStats[] };
