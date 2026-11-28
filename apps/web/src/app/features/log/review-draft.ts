import { Injectable, signal } from '@angular/core';
import type { FoodCandidate, Meal, ParseResult, PortionUnit } from '@mundfuld/shared';

/** How the review's items were logged; saved as diary_entries.log_source. */
export type AiLogSource = 'text' | 'voice' | 'photo' | 'photo_voice';
import type { Amount } from '../../shared/ui/amount-picker';

/** One line on the review screen. */
export type ReviewRow = {
  key: number;
  aiName: string;
  candidate: FoodCandidate | null;
  alternatives: FoodCandidate[];
  amount: Amount;
  needsReview: boolean;
  open: 'none' | 'alternatives' | 'amount';
  units: PortionUnit[] | null;
  /** Beta "multiMeal": days back from today ("i går aftes" → -1). Missing = the chosen date. */
  dateOffset?: number;
  /** Beta "multiMeal": the item's own meal. Missing = the chosen meal. */
  meal?: Meal;
};

/** Which row a food picked on /search replaces, or 'new' for "Tilføj vare manuelt". */
export type PickTarget = number | 'new';

export type ReviewDraft = {
  result: ParseResult;
  /** Missing in drafts from before M5 = 'text'. */
  logSource?: AiLogSource;
  /** Beta "canteen": the place the entries are saved with. */
  placeId?: string;
  date: string;
  meal: Meal;
  rows: ReviewRow[];
  nextKey: number;
};

export type PickedFood = {
  target: PickTarget;
  candidate: FoodCandidate;
  amount: Amount;
  units: PortionUnit[];
};

/** ?pick=3 → 3, ?pick=new → 'new', anything else → null. */
export function parsePickTarget(value: string | null | undefined): PickTarget | null {
  if (value === 'new') return 'new';
  if (value && /^\d{1,4}$/.test(value)) return Number(value);
  return null;
}

/**
 * Replaces the target row with the picked food (the old match becomes an alternative), or adds
 * it as a new row. Returns the rows and the key of the changed row.
 */
export function applyPick(
  rows: ReviewRow[],
  pick: PickedFood,
  nextKey: number,
): { rows: ReviewRow[]; key: number; nextKey: number } {
  const target = pick.target === 'new' ? undefined : rows.find((r) => r.key === pick.target);
  const picked = {
    candidate: pick.candidate,
    amount: pick.amount,
    units: pick.units,
    needsReview: false,
    open: 'none' as const,
  };
  if (!target) {
    const row: ReviewRow = {
      key: nextKey,
      aiName: pick.candidate.name,
      alternatives: [],
      ...picked,
    };
    return { rows: [...rows, row], key: nextKey, nextKey: nextKey + 1 };
  }
  const others = target.alternatives.filter((a) => a.foodId !== pick.candidate.foodId);
  const updated: ReviewRow = {
    ...target,
    ...picked,
    alternatives:
      target.candidate && target.candidate.foodId !== pick.candidate.foodId
        ? [target.candidate, ...others]
        : others,
  };
  return {
    rows: rows.map((r) => (r.key === target.key ? updated : r)),
    key: target.key,
    nextKey,
  };
}

/**
 * Keeps an unsaved review in memory while the user searches for a food (pick mode), so "Søg
 * selv" and "Tilføj vare manuelt" don't lose the other items. Never persisted (health data):
 * cleared on save, on "Prøv igen", on logout, and when /log is opened afresh.
 */
@Injectable({ providedIn: 'root' })
export class ReviewDraftService {
  private readonly _draft = signal<ReviewDraft | null>(null);
  private picked: PickedFood | null = null;
  private returning = false;

  /** The stashed review, if any (the search page checks it for pick mode). */
  readonly draft = this._draft.asReadonly();

  /** Called by the review screen right before it navigates to /search?pick=…. */
  stash(draft: ReviewDraft): void {
    this._draft.set(draft);
    this.picked = null;
    this.returning = false;
  }

  /** Search page, pick mode: "Vælg" hands the food back. */
  completePick(pick: PickedFood): void {
    if (!this._draft()) return;
    this.picked = pick;
    this.returning = true;
  }

  /** Search page, pick mode: "Tilbage" returns to the review unchanged. */
  cancelPick(): void {
    if (this._draft()) this.returning = true;
  }

  /**
   * /log calls this when it opens: returns the stashed review only when coming back from pick
   * mode; otherwise the stale draft is dropped so an old review doesn't reappear.
   */
  resume(): ReviewDraft | null {
    const draft = this.returning ? this._draft() : null;
    if (!draft) this.clear();
    this.returning = false;
    return draft;
  }

  /** Review screen: the stashed rows with the picked food applied (once). */
  restore(aiRequestId: string): { draft: ReviewDraft; focusKey: number | null } | null {
    const draft = this._draft();
    if (!draft || draft.result.aiRequestId !== aiRequestId) return null;
    const pick = this.picked;
    this.picked = null;
    if (!pick) return { draft, focusKey: null };
    const applied = applyPick(draft.rows, pick, draft.nextKey);
    const next = { ...draft, rows: applied.rows, nextKey: applied.nextKey };
    this._draft.set(next);
    return { draft: next, focusKey: applied.key };
  }

  clear(): void {
    this._draft.set(null);
    this.picked = null;
    this.returning = false;
  }
}
