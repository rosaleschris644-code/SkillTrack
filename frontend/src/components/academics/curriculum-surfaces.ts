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

// B. Secondary content surface — the search/filter panel.
export const CURRICULUM_PANEL_SURFACE =
  "rounded-2xl border border-sky-100 bg-card shadow-[0_18px_40px_-30px_rgba(8,47,73,0.4)] dark:border-sky-900/40 dark:shadow-none";

// B. Secondary content surface — individual Grade Level / Framework record
// cards. Lighter than the filter panel since these repeat down a list, with
// a restrained hover lift.
export const CURRICULUM_RECORD_SURFACE =
  "rounded-2xl border border-sky-100 bg-card shadow-[0_14px_30px_-26px_rgba(8,47,73,0.35)] transition hover:border-sky-200 hover:shadow-[0_16px_34px_-24px_rgba(8,47,73,0.4)] dark:border-sky-900/40 dark:shadow-none dark:hover:border-sky-800/60";

// C. Navigation surface — the Curriculum tab list.
export const CURRICULUM_TABS_LIST_SURFACE =
  "flex h-auto min-h-11 w-full flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-sky-100 bg-card/80 p-1.5 shadow-[0_10px_26px_-20px_rgba(8,47,73,0.35)] backdrop-blur-sm sm:w-fit dark:border-sky-900/40 dark:shadow-none";

// C. Navigation surface — each Curriculum tab. Only the active tab becomes a
// solid navy pill; inactive tabs stay quiet so the bar never reads as
// oversized or "pill overloaded".
export const CURRICULUM_TABS_TAB_SURFACE =
  "h-9 gap-1.5 rounded-xl px-3.5 text-muted-foreground transition hover:bg-sky-50 hover:text-sky-900 focus-visible:ring-sky-500/30 data-selected:bg-sky-900 data-selected:text-white data-selected:shadow-[0_10px_22px_-10px_rgba(8,47,73,0.55)] dark:hover:bg-sky-500/10 dark:hover:text-sky-200 dark:data-selected:bg-sky-500 dark:data-selected:text-sky-950";
