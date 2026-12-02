// Keyword research for a client's Google Business Profile (onboarding step
// "Keyword research"). Automates the support team's process:
//   1. business facts from the menu   2. GBP snapshot (categories, description,
//   search terms)   3. Claude audit + keyword ideas   4. team ticks keywords
//   5. validation: Google Ads search volume + Google Places rank/competition
//   6. shortlist → client picks 5–6 (recorded by hand)   7. apply.
//
// Firestore:
//   seo-settings/{locationId}                      SeoSettings.businessFacts, .adsGeoTarget
//   seo-settings/{locationId}/keyword-runs/{runId} KeywordRun
//
// Menus are never read here: facts come from the content menus Blog Studio
// already extracted (seo-settings/{locationId}/menus).

import { AiCostLine } from "./ai-cost";

// ---------------------------------------------------------------- limits

export const KEYWORD_MAX_CANDIDATES = 40;
export const KEYWORD_MAX_VALIDATE = 30; // ticked keywords checked per validation
export const KEYWORD_SHORTLIST_SIZE = 12;
export const KEYWORD_CLIENT_PICKS = 6;
export const KEYWORD_RANK_DEPTH = 20; // Google Places results looked at
export const KEYWORD_BIAS_RADIUS_M = 3000;
// Google Maps (Places API New) list prices on the India price list, in ₹ at
// USD_TO_INR, before Google's free monthly allowance (7,000 of each on the
// India list, shared with every other feature that uses Places):
//   text search with rating/review fields (Enterprise): $10.50 per 1,000
//   place details with rating/review fields (Enterprise): $6.00 per 1,000
//   text search returning place ids only: free, unlimited
// Rank checks search with ids only and look up details just for the
// businesses that show in a top 3, so most of a run's searches are free.
export const PLACES_TEXT_SEARCH_INR = 0.92;
export const PLACES_DETAILS_INR = 0.53;
// Google Ads reports tiny volumes as 10: treat ≤ this as "too few to measure".
export const KEYWORD_TINY_VOLUME = 10;

// ---------------------------------------------------------------- business facts

export type VegType = "pure_veg" | "veg_and_non_veg" | "unknown";

export const VEG_TYPE_LABEL: Record<VegType, string> = {
  pure_veg: "Pure veg",
  veg_and_non_veg: "Veg and non-veg",
  unknown: "Not sure",
};

// What the business is, worked out once from its menus and confirmed by the
// team. Stored on SeoSettings.businessFacts and copied into each run.
export interface BusinessFacts {
  cuisines: string[]; // primary first: "North Indian", "Chinese"
  veg: VegType;
  format: string; // "Cafe", "QSR", "Casual dining", "Fine dining", "Bakery"…
  signatureDishes: string[];
  demandItems: string[]; // items people search for by name: "biryani", "momos"
  notes: string[]; // other useful facts: "rooftop", "breakfast from 7 am"
  // The content menus these facts came from. Facts are worked out again only
  // when this changes (a menu added, removed or re-read).
  menuIds: string[];
  menuKey: string;
  source: "ai" | "team";
  confirmedBy?: string | null;
  confirmedAt?: Date | null;
  updatedAt?: Date | null;
}

// Fingerprint of a set of menus: ids + when each was read.
export function menuKeyOf(menus: { id: string; extractedAt?: number | null }[]): string {
  return menus
    .map((m) => `${m.id}:${m.extractedAt ?? 0}`)
    .sort()
    .join("|");
}

// Google Ads location the search volumes are measured for.
export interface AdsGeoTarget {
  id: string; // geoTargetConstants/{id}
  name: string; // "Bengaluru,Karnataka,India"
  type: string; // "City", "Neighborhood"…
}

// ---------------------------------------------------------------- GBP snapshot

export type SearchTermType = "brand" | "cuisine" | "dish" | "category" | "generic";

export const SEARCH_TERM_TYPE_LABEL: Record<SearchTermType, string> = {
  brand: "Brand name",
  cuisine: "Cuisine",
  dish: "Dish",
  category: "Restaurant type",
  generic: "Generic",
};

export interface GbpSearchTerm {
  term: string;
  impressions: number;
  // Google gives small counts only as "under N": impressions is then N.
  approx: boolean;
  type?: SearchTermType;
}

export interface KeywordGbpSnapshot {
  name: string;
  primaryCategory: string;
  additionalCategories: string[];
  description: string;
  locality: string;
  city: string;
  state: string;
  point: { lat: number; lng: number } | null;
  placeId: string | null;
  rating: number | null;
  reviews: number | null;
  searchTerms: GbpSearchTerm[];
  monthsCovered: string[]; // "2026-06"…
  fetchedAt: Date;
}

export interface KeywordCompetitor {
  placeId: string;
  name: string;
  rating: number | null;
  reviews: number | null;
}

// ---------------------------------------------------------------- AI analysis

export interface CategoryAdvice {
  category: string;
  role: "primary" | "secondary";
  action: "keep" | "add" | "remove" | "make_primary";
  reason: string;
  // Phase 2: the team ticks it once done in GBP by hand.
  applied?: boolean;
}

export interface KeywordAudit {
  summary: string; // 2–4 sentences on the profile as it stands
  descriptionNotes: string[]; // what the current description misses
  searchInsight: string; // how people find the business today
  categories: CategoryAdvice[];
}

export type KeywordIntent = "cuisine" | "restaurant_type" | "dish" | "location" | "occasion" | "near_me";

export const KEYWORD_INTENT_LABEL: Record<KeywordIntent, string> = {
  cuisine: "Cuisine",
  restaurant_type: "Restaurant type",
  dish: "Dishes",
  location: "Area",
  occasion: "Occasion and features",
  near_me: "Near me",
};

export const KEYWORD_INTENTS: KeywordIntent[] = ["cuisine", "restaurant_type", "dish", "location", "occasion", "near_me"];

export type KeywordFlag = "off_menu" | "too_generic" | "duplicate" | "no_location" | "brand";

export const KEYWORD_FLAG_LABEL: Record<KeywordFlag, string> = {
  off_menu: "Not on the menu",
  too_generic: "Too generic",
  duplicate: "Repeats another",
  no_location: "No area or city",
  brand: "Brand name",
};

export type KeywordSource = "ai" | "gbp" | "client" | "team";

export const KEYWORD_SOURCE_LABEL: Record<KeywordSource, string> = {
  ai: "AI",
  gbp: "Google search term",
  client: "Client's idea",
  team: "Added by team",
};

// Google Ads Keyword Planner numbers for the run's city.
export interface AdsKeywordMetrics {
  avgMonthlySearches: number | null;
  competition: "LOW" | "MEDIUM" | "HIGH" | null;
  competitionIndex: number | null; // 0–100
  lowBidInr: number | null;
  highBidInr: number | null;
  monthly: { month: string; searches: number }[]; // "2026-10", last 12
}

// Where the client ranks in Google Places around the restaurant.
export interface PlacesKeywordCheck {
  rank: number | null; // 1–20, null = not in the top 20
  top3: KeywordCompetitor[];
  checkedAt: Date;
}

export interface KeywordCandidate {
  keyword: string;
  intent: KeywordIntent;
  reason: string;
  source: KeywordSource;
  flags: KeywordFlag[];
  ticked: boolean;
  // The keyword without its area or "near me" ("mutton biryani"). Google Ads
  // rarely has numbers for area phrases, so the city-wide volume of this
  // stands in as the demand signal.
  headTerm?: string | null;
  ads?: AdsKeywordMetrics | null;
  headAds?: AdsKeywordMetrics | null;
  // Typed in by the team when Ads has no number (e.g. from Local Falcon).
  manualVolume?: number | null;
  places?: PlacesKeywordCheck | null;
  score?: number | null; // 0–100
  scoreReason?: string | null;
}

// ---------------------------------------------------------------- run

export type KeywordRunStatus =
  | "analysing" // GBP snapshot + Claude analysis running
  | "picking" // team ticks keywords
  | "validating" // Ads + Places checks running
  | "validated" // numbers in; next: shortlist
  | "shortlisted" // 10–12 sent to the client; waiting for their picks
  | "done" // client's picks saved as target keywords
  | "failed";

export const KEYWORD_RUN_STATUS_LABEL: Record<KeywordRunStatus, string> = {
  analysing: "Analysing",
  picking: "Pick keywords",
  validating: "Checking numbers",
  validated: "Numbers ready",
  shortlisted: "Shortlist sent",
  done: "Done",
  failed: "Failed",
};

export interface KeywordRunCost {
  lines: AiCostLine[];
  usd: number;
  placesCalls: number; // paid text searches (rating/review fields)
  placesDetails?: number; // paid place details lookups
  placesFree?: number; // id-only searches (free)
  adsCalls: number;
}

export interface KeywordRun {
  id: string;
  locationId: string;
  storeId: string | null;
  name: string;
  status: KeywordRunStatus;
  error: string | null;
  // Problems that didn't stop the run ("search volumes unavailable: …").
  warnings: string[];
  facts: BusinessFacts | null;
  gbp: KeywordGbpSnapshot | null;
  competitors: KeywordCompetitor[];
  nearbyAreas: string[];
  audit: KeywordAudit | null;
  candidates: KeywordCandidate[];
  geo: AdsGeoTarget | null;
  cost: KeywordRunCost;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
  analysedAt?: Date | null;
  validatedAt?: Date | null;

  // Step 6: the 10–12 keywords sent to the client, then their 5–6 picks.
  shortlist?: string[];
  shortlistedAt?: Date | null;
  shortlistedBy?: string | null;
  picks?: string[];
  clientNote?: string | null;
  pickedAt?: Date | null;
  pickedBy?: string | null;

  // Step 7: the Google description written from the picks.
  description?: KeywordDescription | null;
}

export interface KeywordDescription {
  text: string; // the latest draft or edit
  draftedAt?: Date | null;
  publishedText?: string | null; // what went to Google
  publishedAt?: Date | null;
  publishedBy?: string | null;
}

// Google's limit for a Business Profile description.
export const GBP_DESCRIPTION_MAX = 750;

export function emptyRunCost(): KeywordRunCost {
  return { lines: [], usd: 0, placesCalls: 0, placesDetails: 0, placesFree: 0, adsCalls: 0 };
}

// What the run's Google Maps calls cost at list price, before the free allowance.
export function placesListInr(c: KeywordRunCost): number {
  return c.placesCalls * PLACES_TEXT_SEARCH_INR + (c.placesDetails ?? 0) * PLACES_DETAILS_INR;
}

export function normalizeKeyword(k: string): string {
  return k.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

// ---------------------------------------------------------------- opportunity score

// One number to sort keywords by: is there demand, can we win it, and is it
// worth winning. Kept here so the backend and the page always agree. Tune
// the weights in one place.
export const OPPORTUNITY_WEIGHTS = { demand: 0.45, reach: 0.25, beat: 0.3 };

export function keywordVolume(c: Pick<KeywordCandidate, "ads" | "manualVolume">): number | null {
  if (typeof c.manualVolume === "number") return c.manualVolume;
  return c.ads?.avgMonthlySearches ?? null;
}

// Share of a city's searches for a dish or cuisine that an area phrase is
// taken to get, when Google has no number for the phrase itself. Rough on
// purpose: it ranks keywords against each other, it isn't a forecast.
export const AREA_SHARE_OF_CITY = 0.05;

export function headVolume(c: Pick<KeywordCandidate, "headAds">): number | null {
  return c.headAds?.avgMonthlySearches ?? null;
}

export function opportunity(
  c: Pick<KeywordCandidate, "ads" | "manualVolume" | "places" | "intent" | "headTerm" | "headAds">,
  ourReviews: number | null,
): { score: number; reason: string } | null {
  if (!c.places) return null;
  const volume = keywordVolume(c);
  const head = headVolume(c);
  const estimated = volume == null && head != null ? head * AREA_SHARE_OF_CITY : null;
  const rank = c.places.rank;

  // Demand: 10 searches → 0, 100 → 0.33, 1,000 → 0.67, 10,000+ → 1. Unknown = middle.
  const v = volume ?? estimated;
  const demand = v == null ? 0.5 : Math.min(1, Math.max(0, (Math.log10(Math.max(v, 10)) - 1) / 3));
  // Reach: how close we already are.
  const reach = rank == null ? 0.4 : rank <= 10 ? 1 : 0.7;
  // Beat: our reviews against the top 3's middle value.
  const top = c.places.top3.map((t) => t.reviews ?? 0).sort((a, b) => a - b);
  const mid = top.length ? top[Math.floor(top.length / 2)] : 0;
  const beat = mid <= 0 ? 1 : Math.min(1, Math.max(0.2, Math.sqrt((ourReviews ?? 0) / mid)));
  // Already top 3: little left to gain.
  const headroom = rank != null && rank <= 3 ? 0.15 : 1;

  const w = OPPORTUNITY_WEIGHTS;
  const score = Math.round(100 * (w.demand * demand + w.reach * reach + w.beat * beat) * headroom);

  const parts: string[] = [];
  if (rank != null && rank <= 3) parts.push(`already #${rank}, keep it`);
  else parts.push(rank == null ? "not in the top 20 yet" : `now #${rank}`);
  if (volume == null && head != null) parts.push(`'${c.headTerm}' has ${head.toLocaleString("en-IN")} searches a month city-wide`);
  else if (volume == null) parts.push("search volume unknown");
  else if (volume <= KEYWORD_TINY_VOLUME) parts.push("very few searches");
  else parts.push(`${volume.toLocaleString("en-IN")} searches a month`);
  if (mid > 0) parts.push(beat >= 0.9 ? "top 3 are beatable on reviews" : `top 3 have about ${mid.toLocaleString("en-IN")} reviews`);
  if (c.intent === "near_me") parts.push("'near me' ranks by distance");
  return { score, reason: parts.join(", ") };
}

// ---------------------------------------------------------------- shortlist

// Already in the top 3 on Google Maps: won, keep it and protect it.
export function isWon(c: Pick<KeywordCandidate, "places">): boolean {
  const r = c.places?.rank;
  return r != null && r <= 3;
}

export type KeywordBucket = "won" | "close" | "stretch";

export const KEYWORD_BUCKET_LABEL: Record<KeywordBucket, string> = {
  won: "Won, keep",
  close: "Close, push",
  stretch: "Stretch",
};

export function bucketOf(c: Pick<KeywordCandidate, "places">): KeywordBucket | null {
  if (!c.places) return null;
  const r = c.places.rank;
  if (r != null && r <= 3) return "won";
  if (r != null && r <= 10) return "close";
  return "stretch";
}

// How much a keyword is searched: the exact phrase, else the city-wide head term.
function demandOf(c: KeywordCandidate): number {
  return keywordVolume(c) ?? (headVolume(c) != null ? headVolume(c)! * AREA_SHARE_OF_CITY : 0);
}

// The suggested list for the client: 3–4 already won (most searched first),
// 3–4 close ones and 2–3 stretch ones (best opportunity first), then the
// best of the rest up to `size`, with no more than 3 of one intent.
export function suggestShortlist(candidates: KeywordCandidate[], size = KEYWORD_SHORTLIST_SIZE): string[] {
  const pool = candidates.filter((c) => c.ticked && c.places);
  const byScore = (a: KeywordCandidate, b: KeywordCandidate) => (b.score ?? 0) - (a.score ?? 0);
  const won = pool.filter((c) => bucketOf(c) === "won").sort((a, b) => demandOf(b) - demandOf(a));
  const close = pool.filter((c) => bucketOf(c) === "close").sort(byScore);
  const stretch = pool.filter((c) => bucketOf(c) === "stretch").sort(byScore);

  const out: KeywordCandidate[] = [];
  const perIntent = new Map<KeywordIntent, number>();
  const take = (list: KeywordCandidate[], n: number, maxPerIntent = 3) => {
    for (const c of list) {
      if (n <= 0 || out.length >= size) return;
      if (out.includes(c) || (perIntent.get(c.intent) ?? 0) >= maxPerIntent) continue;
      out.push(c);
      perIntent.set(c.intent, (perIntent.get(c.intent) ?? 0) + 1);
      n--;
    }
  };
  take(won, 4);
  take(close, 4);
  take(stretch, 3);
  take([...pool].sort(byScore), size, 3);
  take([...pool].sort(byScore), size, 99); // a small list: fill regardless of intent
  return out.map((c) => c.keyword);
}

// The shortlist as a WhatsApp message for the client.
export function shortlistMessage(name: string, keywords: string[], candidates: KeywordCandidate[]): string {
  const byKey = new Map(candidates.map((c) => [normalizeKeyword(c.keyword), c]));
  const lines = keywords.map((k, i) => {
    const c = byKey.get(normalizeKeyword(k));
    const r = c?.places?.rank;
    const where = r == null ? "" : r <= 3 ? ` (you're #${r} already)` : ` (now #${r})`;
    return `${i + 1}. ${k}${where}`;
  });
  return [
    `Hi! Here are the Google search keywords we recommend for ${name || "your restaurant"}, based on your menu, how people find you on Google today and how many people search for each:`,
    "",
    ...lines,
    "",
    `Please pick the ${KEYWORD_CLIENT_PICKS - 1}–${KEYWORD_CLIENT_PICKS} that matter most to you (just reply with the numbers). We'll build your Google profile around them.`,
  ].join("\n");
}

// ---------------------------------------------------------------- callables

export interface LocationRequest {
  locationId: string;
}

export interface KeywordRunRequest {
  locationId: string;
  runId: string;
}

export interface BusinessFactsResult {
  facts: BusinessFacts | null;
  // true when the saved facts are from older menus (or there are none yet)
  stale: boolean;
  menuCount: number;
  cost: AiCostLine | null;
}

export interface ConfirmFactsRequest {
  locationId: string;
  facts: Pick<BusinessFacts, "cuisines" | "veg" | "format" | "signatureDishes" | "demandItems" | "notes">;
  // also copy signature dishes into SeoSettings.signatureDishes
  updateSignatureDishes: boolean;
}

export interface SaveCandidatesRequest {
  locationId: string;
  runId: string;
  // full replacement of ticks, team additions and manual volumes
  candidates: Pick<KeywordCandidate, "keyword" | "intent" | "ticked" | "source" | "manualVolume" | "reason">[];
}

export interface SaveShortlistRequest {
  locationId: string;
  runId: string;
  keywords: string[];
}

export interface SavePicksRequest {
  locationId: string;
  runId: string;
  picks: string[];
  clientNote?: string;
}

export interface SaveDescriptionRequest {
  locationId: string;
  runId: string;
  text: string;
  publish: boolean; // also write it to the Google profile
}

export interface CategoryAppliedRequest {
  locationId: string;
  runId: string;
  index: number; // in audit.categories
  applied: boolean;
}

export interface SetGeoRequest {
  locationId: string;
  geo: AdsGeoTarget;
}

export interface SuggestGeoResult {
  options: AdsGeoTarget[];
}
