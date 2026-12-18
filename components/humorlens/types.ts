import type { CaptionDivergence } from "@/utils/humorlens";

export const MIN_CAPTION_CELL_DEFAULT = 5;

export type GroupView = {
  name: string;
  participants: number;
  total: number;
  positives: number;
  rate: number | null;
  interval: { low: number; high: number } | null;
  /** Compared with everyone else in the study, using a two-proportion test. */
  verdict: "higher" | "lower" | "same";
  small: boolean;
  isUnknown: boolean;
  /** Combined row for groups too small to judge on their own. */
  isOther?: boolean;
  didntGetIt: number | null;
};

export type CaptionView = CaptionDivergence & { text: string; captionId: string; imageUrl: string | null; imageAlt: string | null; flavor: string | null };
