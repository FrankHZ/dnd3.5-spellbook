import type { Lang } from "../i18n.js";

export const SPELL_REPORT_LIMIT = 2000;
export const SPELL_REPORT_ACTION = "spell_report";

export interface SpellReportRequest {
  spellId: number;
  lang: Lang;
  note: string;
  token: string;
  frontend: string;
  sources: { name: string; summary: string; body: string };
}

export interface SpellReportReceipt {
  number: number;
}
