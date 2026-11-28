/**
 * Ocean Blue Serenity — the bounded Curriculum surface system.
 *
 * Three tiers, reused across the Curriculum hero, its filter panel and
 * record cards, the tab navigation, and the mutation/confirmation dialogs so
 * the "70% clean SaaS / 30% soft claymorphism" balance stays consistent
 * instead of drifting per surface. Every shadow uses the same ocean-navy +
 * sky-cyan color family (rgba(8,47,73,·) / rgba(14,116,144,·)) at
 * progressively lighter weight the further a surface sits from the page
 * background, and a faint inset highlight stands in for clay-style depth
 * without any glossy or embossed effect.
 */

// A. Primary elevated surface — the Curriculum hero/header card. Allowed a
// very soft blue-white tint since (unlike the dialog) it isn't required to
// stay a flat white card. dark: falls back to the flat tuned card token —
// the gradient's whole point is a barely-there light-mode tint, which would
// just read as a mismatched glow on a dark surface.
export const CURRICULUM_PRIMARY_SURFACE =
  "relative overflow-hidden rounded-[2rem] border border-sky-100/80 bg-gradient-to-b from-white to-sky-50/60 shadow-[0_30px_72px_-34px_rgba(8,47,73,0.55),0_10px_28px_-16px_rgba(14,116,144,0.35),inset_0_1px_0_0_rgba(255,255,255,0.8)] dark:border-sky-900/40 dark:bg-none dark:bg-card dark:shadow-[0_30px_72px_-34px_rgba(2,6,23,0.7)]";

// A. Primary elevated surface, dialog variant — mutation + confirmation
// dialog card. Same radius/border/shadow language as the hero, kept a touch
// deeper since it floats over the overlay, but the background stays solid
// white per the accepted dialog layout.
export const CURRICULUM_DIALOG_SURFACE =
  "rounded-[2rem] border border-sky-100/80 bg-card shadow-[0_36px_90px_-30px_rgba(8,47,73,0.6),0_14px_34px_-16px_rgba(14,116,144,0.4),inset_0_1px_0_0_rgba(255,255,255,0.85)] dark:border-sky-900/40 dark:shadow-[0_36px_90px_-30px_rgba(2,6,23,0.7)]";

// Shared operational panels, records, and tab navigation.
export const CURRICULUM_PANEL_SURFACE = "op-surface";
export const CURRICULUM_RECORD_SURFACE = "op-surface op-row";

export const CURRICULUM_TABS_LIST_SURFACE =
  "op-surface min-h-11";

export const CURRICULUM_TABS_TAB_SURFACE =
  "shrink-0 grow-0";
