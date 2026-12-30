// Turns the raw numbers in rates.json into the extra tier views on /ow (Gold, Diamond, Grandmaster, 6v6).
// The landing view (5v5, all ranks) is the approved list in heroes.json and is never computed here.
import heroes from "./heroes.json";
import rates from "./rates.json";

export type Tier = "S" | "A" | "B" | "C" | "D";
type Rank = "gold" | "diamond" | "grandmaster";

export interface ViewRow {
  /** Tier in this view. */
  t: Tier;
  /** Tier on the approved 5v5 all-ranks list. */
  from: Tier;
  /** "u" up, "d" down, "~" placed differently but not because of the mode, "" same tier. */
  mv: "u" | "d" | "~" | "";
  /** Thin or split data. */
  q: boolean;
  /** Sort key inside a tier. */
  w: number;
  /** Numbers line shown on the card. */
  line: string;
  /** 6v6 perk note, if a listed perk is weaker there. */
  note?: string;
}
export type View = Record<string, ViewRow>;

const TIERS: Tier[] = ["S", "A", "B", "C", "D"];
const ROLES = ["tank", "damage", "support"] as const;

/** Smallest win rate change, in points, that counts as a real difference. */
const MIN_SHIFT = 1;
/** Win rate floors for S, A, B and C. Below the last one is D. */
const RANK_FLOORS = [53.5, 51.5, 49.5, 48];
/** Counterwatch's own floors. Its F tier (under 47%) is folded into D. */
const MODE_FLOORS = [53, 51.5, 50, 48.5];
/** Regions this far apart, or a hero picked this rarely, get a "?". */
const REGION_GAP = 3;
const MIN_PICK = 3;

const base: Record<string, Tier> = {};
for (const role of ROLES) {
  for (const t of TIERS) {
    for (const h of heroes[role][t] as { id: string }[]) base[h.id] = t;
  }
}

const tierIndex = (win: number, floors: number[]) => {
  const i = floors.findIndex((f) => win >= f);
  return i === -1 ? floors.length : i;
};
const pct = (n: number) => `${n.toFixed(1)}%`;
// One decimal, so 51.3 - 50.3 is 1 and not 0.9999.
const diff = (a: number, b: number) => Math.round((a - b) * 10) / 10;

/** A hero keeps its all-ranks tier unless both regions moved the same way, by a point or more on average, into another tier. */
function rankView(rank: Rank, label: string): View {
  const all = rates.ranks5v5.all as Record<string, number[]>;
  const here = rates.ranks5v5[rank] as Record<string, number[]>;
  const view: View = {};
  for (const [id, from] of Object.entries(base)) {
    const [am, eu, pickAm, pickEu] = here[id];
    const [allAm, allEu] = all[id];
    const shiftAm = diff(am, allAm);
    const shiftEu = diff(eu, allEu);
    const shift = (shiftAm + shiftEu) / 2;
    const start = TIERS.indexOf(from);
    const landing = [tierIndex(am, RANK_FLOORS), tierIndex(eu, RANK_FLOORS)];
    let to = start;
    if (Math.abs(shift) >= MIN_SHIFT && shiftAm * shiftEu > 0) {
      // Go only as far as both regions support.
      to = shift > 0 ? Math.min(start, Math.max(...landing)) : Math.max(start, Math.min(...landing));
    }
    view[id] = {
      t: TIERS[to],
      from,
      mv: to < start ? "u" : to > start ? "d" : "",
      q: Math.abs(diff(am, eu)) >= REGION_GAP || (pickAm + pickEu) / 2 < MIN_PICK,
      w: (am + eu) / 2,
      line: `${label} win rate ${pct(am)} Americas, ${pct(eu)} Europe. All ranks: ${pct(allAm)} and ${pct(allEu)}.`,
    };
  }
  return view;
}

/** 6v6 tiers are Counterwatch's own. An arrow needs a real shift between modes on that same site. */
function modeView(): View {
  const all = rates.mode6v6.all as Record<string, number[]>;
  const notes = rates.mode6v6.perkNotes as Record<string, string>;
  const view: View = {};
  for (const [id, from] of Object.entries(base)) {
    const [win6, win5] = all[id];
    const to = tierIndex(win6, MODE_FLOORS);
    const step = TIERS.indexOf(from) - to;
    const shift = diff(win6, win5);
    const real = step * shift > 0 && Math.abs(shift) >= MIN_SHIFT;
    view[id] = {
      t: TIERS[to],
      from,
      mv: step === 0 ? "" : !real ? "~" : step > 0 ? "u" : "d",
      q: false,
      w: win6,
      line: `Win rate ${pct(win6)} in 6v6, ${pct(win5)} in 5v5 on the same site.`,
      ...(notes[id] ? { note: notes[id] } : {}),
    };
  }
  return view;
}

export const VIEWS: Record<string, View> = {
  gold: rankView("gold", "Gold"),
  diamond: rankView("diamond", "Diamond"),
  grandmaster: rankView("grandmaster", "Grandmaster"),
  "6v6": modeView(),
};
