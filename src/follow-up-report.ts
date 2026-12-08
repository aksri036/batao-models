// Follow-up performance report: the PDF support sends an existing client to
// show what Batao did for them (Google rankings, AI search, Google Business
// Profile growth and, for loyalty clients, guests and ROI).
//
// Firestore: admin-data/follow-up-reports/reports/{id}   FollowUpReport
// Storage:   follow-up-reports/{id}/…                    screenshots and PDFs
//
// The backend (followUpReportOps) fills the research fields; admins edit the
// rest from the builder page. The rules below (months, interactions, ROI,
// checks) are pure so the builder and the PDF always agree.

export type FollowUpReportType = "seo" | "seo_loyalty";
export type FollowUpReportStatus = "researching" | "draft" | "sent" | "failed";

export const FOLLOW_UP_REPORT_TYPE_LABEL: Record<FollowUpReportType, string> = {
  seo: "SEO only",
  seo_loyalty: "SEO + Loyalty",
};

export const FOLLOW_UP_TOP_N = 10; // Google Places cut-off
export const FOLLOW_UP_MIN_PLACES_SHOTS = 5;
export const FOLLOW_UP_MIN_PLACES_SHOTS_CHAIN = 3; // per outlet, in a chain report
export const FOLLOW_UP_CHATGPT_TOP_N = 3;
export const FOLLOW_UP_MAX_SEARCH_KM = 3; // search point must be within this of the restaurant
export const FOLLOW_UP_MAX_KEYWORD_CHECKS = 30;
export const FOLLOW_UP_TARGET_TOP10 = 6; // fewer than this in the top 10 → ask AI for more generic searches
export const FOLLOW_UP_GBP_LAG_DAYS = 5; // GBP data is complete ~5 days after a month ends
export const FOLLOW_UP_MIN_ROI = 1; // ROI below this is left out of the report
export const FOLLOW_UP_OLDER_CAMPAIGNS = 3; // best older campaigns listed besides the report months'

export interface FollowUpLatLng {
  lat: number;
  lng: number;
}

export type FollowUpKeywordSource = "seo_keyword" | "dish" | "area" | "gbp_term" | "ai" | "manual";

export const FOLLOW_UP_KEYWORD_SOURCE_LABEL: Record<FollowUpKeywordSource, string> = {
  seo_keyword: "SEO keyword",
  dish: "Dish",
  area: "Area",
  gbp_term: "GBP search term",
  ai: "AI suggestion",
  manual: "Added by hand",
};

export interface FollowUpKeyword {
  query: string;
  source: FollowUpKeywordSource;
  // Rank in the Places API top 20 from the search point; null = not found,
  // undefined = not checked yet.
  apiRank?: number | null;
  included: boolean; // ticked for the report's ranking table
  checkedAt?: Date;
}

// Box around the client's listing, as fractions (0–1) of the image size.
export interface FollowUpHighlight {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface FollowUpPlacesShot {
  id: string;
  query: string;
  position: number | null; // confirmed from the screenshot
  imageUrl: string;
  imagePath: string;
  highlight?: FollowUpHighlight | null;
  caption?: string;
}

export type FollowUpAiShotKind = "google_ai" | "chatgpt";

export interface FollowUpAiShot {
  id: string;
  kind: FollowUpAiShotKind;
  query: string;
  position?: number | null; // ChatGPT only: must be in the top 3
  imageUrl: string;
  imagePath: string;
  caption?: string;
}

export interface FollowUpUpload {
  url: string;
  path: string;
}

export interface GbpDeviceSplit {
  searchMobile: number;
  mapsMobile: number;
  searchDesktop: number;
  mapsDesktop: number;
}

// One reported month. The *YoY values are percentages vs the comparison month
// (null = unknown): normally the same month a year earlier. From the API
// they're computed; in manual mode (no GBP access) the admin types them from
// the GBP dashboard.
export interface FollowUpGbpMonth {
  month: string; // "2026-10"
  views: number | null;
  viewsYoY: number | null;
  devices: GbpDeviceSplit | null;
  interactions: number | null;
  interactionsYoY: number | null;
  searches: number | null;
  searchesYoY: number | null;
  searchesEdited?: boolean; // typed from the dashboard over the API figure
  topTerms: { term: string; count: number }[];
  // The month the percentages compare with. Absent: the same month a year
  // earlier (older reports, manual mode). A different month: the profile's
  // first full month on Google, used when it has no full month a year
  // earlier. null: no comparison, the profile is too new.
  comparedTo?: string | null;
}

export interface FollowUpGbp {
  source: "api" | "manual";
  months: FollowUpGbpMonth[];
  error?: string | null; // why the API couldn't be used
  uploads: FollowUpUpload[]; // optional real GBP screenshots
}

export interface FollowUpCampaignRow {
  id: string;
  name: string;
  sentAt: Date | null;
  delivered: number;
  spend: number; // ₹
  spendEstimated: boolean; // old campaign without billing data: delivered × current price
  visits: number;
  revenue: number; // ₹, orders within the attribution window
}

export interface FollowUpLoyalty {
  eligible: boolean;
  reasons: string[]; // why it isn't eligible
  since: Date; // store joined
  newGuests: number;
  visits: number;
  guestRevenue: number;
  pointsIssued: number;
  pointsRedeemed: number;
  rewardsGiven: number; // ₹ value of redeemed points
  campaigns: FollowUpCampaignRow[];
}

// An outlet in a chain report: its own outlet report for the same months.
export interface FollowUpChainOutlet {
  accountId: string;
  name: string;
  reportId: string | null; // null = not linked yet
}

export type FollowUpReportScope = "outlet" | "chain";

// A chain report (scope "chain") does no research of its own: it has the
// chain overview and summary text and puts its outlets' reports together.
// accountId is empty and the research fields stay empty. An outlet report
// linked to a chain report carries the chain's id (fewer screenshots needed).
export interface FollowUpReport {
  id: string;
  scope?: FollowUpReportScope; // missing = outlet
  chainId?: string | null;
  outlets?: FollowUpChainOutlet[]; // chain reports only
  accountId: string;
  storeId: string | null;
  locationId: string | null; // GBP location (null = no API access)
  placeId: string | null;
  name: string;
  address: string;
  category?: string;
  type: FollowUpReportType;
  status: FollowUpReportStatus;
  progress?: string; // research step shown while researching
  error?: string | null;

  months: string[]; // the two reported months, oldest first
  restaurantPoint: FollowUpLatLng | null;
  searchPoint: FollowUpLatLng | null;
  brandWords: string[]; // a keyword containing any of these is blocked

  keywords: FollowUpKeyword[];
  placesShots: FollowUpPlacesShot[];
  aiShots: FollowUpAiShot[];
  chatgptSkipped: boolean;

  gbp: FollowUpGbp;
  loyalty: FollowUpLoyalty | null; // seo_loyalty only

  overview: string;
  summary: string;

  pdfUrl?: string | null;
  pdfGeneratedAt?: Date | null;
  sentAt?: Date | null;
  sentById?: string | null;
  sentByName?: string | null;

  createdById: string;
  createdByName?: string;
  createdAt: Date;
  updatedAt: Date;
  researchedAt?: Date | null;
}

// ── Callables (followUpReportOps-*) ──────────────────────────────────────────

export interface PrepareFollowUpReportRequest {
  accountId: string;
}

export interface PrepareFollowUpReportResult {
  name: string;
  address: string;
  locationId: string | null;
  placeId: string | null;
  restaurantPoint: FollowUpLatLng | null;
  gbpError: string | null; // set when GBP can't be used (manual entry)
  months: string[];
  gbpLagWarning: boolean;
  loyaltyAllowed: boolean; // plan includes loyalty
  loyaltyEligible: boolean;
  loyaltyReasons: string[];
  openDraftId: string | null;
}

export interface StartFollowUpReportRequest {
  accountId: string;
  type: FollowUpReportType;
  searchPoint?: FollowUpLatLng | null; // defaults to the restaurant
  // Picked by hand (seoReportOps-searchReportPlaces) when there's no GBP access.
  place?: { placeId: string; name: string; address: string; location: FollowUpLatLng } | null;
  // Started from a chain report: the new outlet report is linked to it.
  chainReportId?: string | null;
}

export interface StartFollowUpReportResult {
  reportId: string;
}

// A chain report for the last two completed months; outlets that already
// have an outlet report for those months are linked to it.
export interface StartChainReportRequest {
  chainId: string;
}

export interface GenerateFollowUpPdfRequest extends FollowUpReportIdRequest {
  preview?: boolean; // draft PDF: checks don't block, marked DRAFT
}

export interface FollowUpReportIdRequest {
  reportId: string;
}

export interface RerunFollowUpRanksRequest extends FollowUpReportIdRequest {
  all?: boolean; // false = only unchecked keywords
}

export interface DraftFollowUpTextResult {
  overview: string;
  summary: string;
}

export interface GenerateFollowUpPdfResult {
  url: string;
}

// ── Rules ────────────────────────────────────────────────────────────────────

// India time, so a report made just after midnight on the 1st is right.
function istParts(now: Date): { year: number; month: number; day: number } {
  const ist = new Date(now.getTime() + 330 * 60_000);
  return { year: ist.getUTCFullYear(), month: ist.getUTCMonth() + 1, day: ist.getUTCDate() };
}

export function monthKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, "0")}`;
}

export function shiftMonth(key: string, by: number): string {
  const [y, m] = key.split("-").map(Number);
  const idx = y * 12 + (m - 1) + by;
  return monthKey(Math.floor(idx / 12), (idx % 12) + 1);
}

// The last `count` completed months, oldest first. Nov 2026 → Sep, Oct 2026.
export function lastCompletedMonths(now: Date, count = 2): string[] {
  const { year, month } = istParts(now);
  const current = monthKey(year, month);
  return Array.from({ length: count }, (_, i) => shiftMonth(current, i - count));
}

// GBP data for last month may still be filling in.
export function gbpLagWarning(now: Date): boolean {
  return istParts(now).day <= FOLLOW_UP_GBP_LAG_DAYS;
}

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function monthLabel(key: string, short = false): string {
  const [y, m] = key.split("-").map(Number);
  const name = MONTH_NAMES[m - 1] ?? "";
  return `${short ? name.slice(0, 3) : name} ${y}`;
}

export function yoyPercent(current: number | null, lastYear: number | null): number | null {
  if (current == null || lastYear == null || lastYear <= 0) return null;
  return Math.round(((current - lastYear) / lastYear) * 1000) / 10;
}

export function formatYoY(pct: number | null): string {
  if (pct == null) return "–";
  return `${pct > 0 ? "+" : ""}${pct.toFixed(1)}%`;
}

// The month a reported month's percentages compare with (null = none).
export function comparisonMonth(m: Pick<FollowUpGbpMonth, "month" | "comparedTo">): string | null {
  return m.comparedTo === undefined ? shiftMonth(m.month, -12) : m.comparedTo;
}

// True when the month compares with something other than a year earlier.
export function comparesWithFirstMonth(m: Pick<FollowUpGbpMonth, "month" | "comparedTo">): boolean {
  const c = comparisonMonth(m);
  return c != null && c !== shiftMonth(m.month, -12);
}

// "vs Nov 2025", "vs Dec 2025 (first full month)" or "" when there's none.
export function comparisonText(m: Pick<FollowUpGbpMonth, "month" | "comparedTo">): string {
  const c = comparisonMonth(m);
  if (!c) return "";
  return `vs ${monthLabel(c, true)}${comparesWithFirstMonth(m) ? " (first full month)" : ""}`;
}

// Interactions rule: if either month is down against its comparison month (or
// unknown), leave interactions out of the whole report. A month with no
// comparison (profile too new) doesn't hide them.
export function interactionsHidden(months: FollowUpGbpMonth[]): boolean {
  if (months.length === 0) return true;
  return months.some(
    (m) => m.interactions == null || (m.comparedTo !== null && (m.interactionsYoY == null || m.interactionsYoY < 0)),
  );
}

// Words that don't identify a brand on their own.
const GENERIC_NAME_WORDS = new Set([
  "the", "and", "of", "by", "at", "in", "on", "a", "an", "n",
  "cafe", "café", "caffe", "restaurant", "restro", "kitchen", "bar", "bistro", "eatery", "dhaba",
  "hotel", "family", "veg", "pure", "foods", "food", "house", "corner", "point", "hub", "co",
  "company", "bakery", "bakers", "lounge", "grill", "express", "multicuisine", "cuisine",
]);

export function normalizeQuery(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/['’`]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// The distinctive words of the restaurant's name. A name word that also
// appears in the client's own SEO vocabulary (e.g. "chaat" in "Chaat Attack"
// when "best chaat in HSR" is a target keyword) is generic, not brand.
export function brandWordsFor(name: string, seoVocabulary: string[]): string[] {
  const vocab = new Set(seoVocabulary.flatMap((v) => normalizeQuery(v).split(" ")));
  const words = normalizeQuery(name).split(" ").filter(Boolean);
  const core = words.filter((w) => !GENERIC_NAME_WORDS.has(w));
  const distinctive = core.filter((w) => w.length >= 3 && !vocab.has(w));
  const out = new Set(distinctive);
  if (core.length > 1) out.add(core.join(" ")); // the name itself
  if (out.size === 0 && core.length) out.add(core.join(" "));
  return [...out];
}

export function isBrandQuery(query: string, brandWords: string[]): boolean {
  const q = ` ${normalizeQuery(query)} `;
  return brandWords.some((w) => w && q.includes(` ${normalizeQuery(w)} `));
}

export function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
}

// ── Loyalty ROI ──────────────────────────────────────────────────────────────

export interface FollowUpPointsRoi {
  rewardsGiven: number;
  guestRevenue: number;
  multiple: number;
}

// Null = leave it out (nothing redeemed yet, or weak).
export function pointsRoi(l: FollowUpLoyalty | null): FollowUpPointsRoi | null {
  if (!l || l.rewardsGiven <= 0) return null;
  const multiple = l.guestRevenue / l.rewardsGiven;
  if (multiple < FOLLOW_UP_MIN_ROI) return null;
  return { rewardsGiven: l.rewardsGiven, guestRevenue: l.guestRevenue, multiple };
}

export interface FollowUpCampaignRoi {
  spend: number;
  revenue: number;
  visits: number;
  multiple: number;
  campaignCount: number;
  anyEstimated: boolean;
  rows: (FollowUpCampaignRow & { multiple: number })[]; // listed in the report
}

function inMonths(d: Date | null, months: string[]): boolean {
  if (!d) return false;
  const { year, month } = istParts(d);
  return months.includes(monthKey(year, month));
}

// Total over every campaign with a cost; null when weak. Rows: the report
// months' campaigns plus the best few older ones, each at least 1x.
export function campaignRoi(l: FollowUpLoyalty | null, months: string[]): FollowUpCampaignRoi | null {
  const paid = (l?.campaigns ?? []).filter((c) => c.spend > 0);
  const spend = paid.reduce((s, c) => s + c.spend, 0);
  if (spend <= 0) return null;
  const revenue = paid.reduce((s, c) => s + c.revenue, 0);
  const multiple = revenue / spend;
  if (multiple < FOLLOW_UP_MIN_ROI) return null;

  const strong = paid
    .map((c) => ({ ...c, multiple: c.revenue / c.spend }))
    .filter((c) => c.multiple >= FOLLOW_UP_MIN_ROI);
  const recent = strong.filter((c) => inMonths(c.sentAt, months));
  const older = strong
    .filter((c) => !inMonths(c.sentAt, months))
    .sort((a, b) => b.multiple - a.multiple)
    .slice(0, FOLLOW_UP_OLDER_CAMPAIGNS);
  const rows = [...recent, ...older].sort((a, b) => (b.sentAt?.getTime() ?? 0) - (a.sentAt?.getTime() ?? 0));
  return {
    spend,
    revenue,
    visits: paid.reduce((s, c) => s + c.visits, 0),
    multiple,
    campaignCount: paid.length,
    anyEstimated: paid.some((c) => c.spendEstimated),
    rows,
  };
}

// ── Checks before export ─────────────────────────────────────────────────────

export interface FollowUpCheck {
  key: string;
  label: string;
  ok: boolean;
  blocking: boolean;
}

export const isChainReport = (r: Pick<FollowUpReport, "scope">) => r.scope === "chain";

// Places screenshots an outlet report needs: fewer when it's part of a chain report.
export function minPlacesShots(r: Pick<FollowUpReport, "scope" | "chainId">): number {
  return r.chainId && !isChainReport(r) ? FOLLOW_UP_MIN_PLACES_SHOTS_CHAIN : FOLLOW_UP_MIN_PLACES_SHOTS;
}

// A month's GBP figures are complete when views are in and either the change
// is known or there's nothing to compare with.
export function gbpMonthComplete(m: FollowUpGbpMonth): boolean {
  return m.views != null && (m.viewsYoY != null || m.comparedTo === null);
}

export function followUpChecks(r: FollowUpReport, now: Date = new Date()): FollowUpCheck[] {
  const shots = r.placesShots ?? [];
  const minShots = minPlacesShots(r);
  const included = (r.keywords ?? []).filter((k) => k.included);
  const brandHits = [...included.map((k) => k.query), ...shots.map((s) => s.query), ...(r.aiShots ?? []).map((s) => s.query)].filter(
    (q) => isBrandQuery(q, r.brandWords ?? []),
  );
  const hidden = interactionsHidden(r.gbp?.months ?? []);
  const text = `${r.overview ?? ""} ${r.summary ?? ""}`.toLowerCase();
  const chatgpt = (r.aiShots ?? []).filter((s) => s.kind === "chatgpt");
  const gbpMonths = r.gbp?.months ?? [];
  const gbpComplete = gbpMonths.length === 2 && gbpMonths.every(gbpMonthComplete);
  const gbpNote = gbpMonths.some((m) => m.comparedTo === null)
    ? " (no comparison: profile too new)"
    : gbpMonths.some(comparesWithFirstMonth)
      ? " (vs first full month: no data a year earlier)"
      : "";
  const expectedMonths = lastCompletedMonths(r.createdAt ?? now);

  const checks: FollowUpCheck[] = [
    { key: "brand", label: brandHits.length ? `Brand name in “${brandHits[0]}”` : "No keyword uses the brand name", ok: brandHits.length === 0, blocking: true },
    {
      key: "shots",
      label:
        shots.length >= minShots
          ? `${shots.length} Places screenshots`
          : `Need ${minShots - shots.length} more Places screenshot${minShots - shots.length === 1 ? "" : "s"}`,
      ok: shots.length >= minShots,
      blocking: true,
    },
    {
      key: "positions",
      label: "All positions within the top 10",
      ok: shots.every((s) => s.position != null && s.position >= 1 && s.position <= FOLLOW_UP_TOP_N),
      blocking: true,
    },
    { key: "highlight", label: "Client highlighted in every screenshot", ok: shots.every((s) => !!s.highlight), blocking: true },
    {
      key: "chatgpt",
      label: "ChatGPT screenshots are top 3",
      ok: chatgpt.every((s) => s.position != null && s.position >= 1 && s.position <= FOLLOW_UP_CHATGPT_TOP_N),
      blocking: true,
    },
    { key: "gbp", label: `GBP figures for both months${gbpNote}`, ok: gbpComplete, blocking: true },
    {
      key: "interactions",
      label: !hidden
        ? "Interactions up in both months"
        : /interaction/.test(text)
          ? "Text mentions interactions, but they're left out this time"
          : "Interactions left out (rule applied)",
      ok: !hidden || !/interaction/.test(text),
      blocking: true,
    },
    { key: "months", label: "Last two completed months", ok: (r.months ?? []).join() === expectedMonths.join(), blocking: false },
  ];
  if (r.type === "seo_loyalty") {
    checks.push({ key: "loyalty", label: r.loyalty?.eligible ? "Loyalty eligible" : "Client isn't eligible for loyalty data", ok: !!r.loyalty?.eligible, blocking: true });
  }
  checks.push({ key: "text", label: r.overview?.trim() && r.summary?.trim() ? "Overview and summary written" : "Write the overview and summary", ok: !!(r.overview?.trim() && r.summary?.trim()), blocking: true });
  return checks;
}

export function followUpBlockers(r: FollowUpReport, now?: Date): string[] {
  return followUpChecks(r, now)
    .filter((c) => c.blocking && !c.ok)
    .map((c) => c.label);
}

// ── Chain reports ────────────────────────────────────────────────────────────

// One row of a chain report's overview table: the outlet's latest reported
// month. Interactions are null when the outlet's report leaves them out.
export interface FollowUpChainRow {
  accountId: string;
  name: string;
  keywordsTop10: number; // included keywords ranked 1–10
  keywordsIncluded: number;
  bestRank: number | null;
  month: string | null;
  views: number | null;
  viewsYoY: number | null;
  searches: number | null;
  searchesYoY: number | null;
  interactions: number | null;
  interactionsYoY: number | null;
  comparedTo: string | null; // what the percentages compare with (see comparisonMonth)
  firstMonthComparison: boolean; // compared with the first full month, not a year earlier
  newGuests: number | null; // loyalty outlets only
  pointsRoi: number | null; // ₹ earned per ₹1 of rewards, when strong enough
}

export function chainOverviewRow(outlet: FollowUpChainOutlet, r: FollowUpReport): FollowUpChainRow {
  const included = (r.keywords ?? []).filter((k) => k.included);
  const ranks = included.map((k) => k.apiRank).filter((x): x is number => typeof x === "number" && x >= 1);
  const months = r.gbp?.months ?? [];
  const last = months.find((m) => m.month === r.months[r.months.length - 1]) ?? months[months.length - 1] ?? null;
  const hidden = interactionsHidden(months);
  const loyalty = r.type === "seo_loyalty" && r.loyalty?.eligible ? r.loyalty : null;
  return {
    accountId: outlet.accountId,
    name: outlet.name,
    keywordsTop10: ranks.filter((x) => x <= FOLLOW_UP_TOP_N).length,
    keywordsIncluded: included.length,
    bestRank: ranks.length ? Math.min(...ranks) : null,
    month: last?.month ?? null,
    views: last?.views ?? null,
    viewsYoY: last?.viewsYoY ?? null,
    searches: last?.searches ?? null,
    searchesYoY: last?.searchesYoY ?? null,
    interactions: hidden ? null : last?.interactions ?? null,
    interactionsYoY: hidden ? null : last?.interactionsYoY ?? null,
    comparedTo: last ? comparisonMonth(last) : null,
    firstMonthComparison: last ? comparesWithFirstMonth(last) : false,
    newGuests: loyalty ? loyalty.newGuests : null,
    pointsRoi: loyalty ? pointsRoi(loyalty)?.multiple ?? null : null,
  };
}

// Totals over the outlets that have the figure (null when none has it).
export function chainOverviewTotals(rows: FollowUpChainRow[]) {
  const sum = (pick: (r: FollowUpChainRow) => number | null) => {
    const v = rows.map(pick).filter((x): x is number => x != null);
    return v.length ? v.reduce((s, x) => s + x, 0) : null;
  };
  return {
    keywordsTop10: rows.reduce((s, r) => s + r.keywordsTop10, 0),
    keywordsIncluded: rows.reduce((s, r) => s + r.keywordsIncluded, 0),
    views: sum((r) => r.views),
    searches: sum((r) => r.searches),
    interactions: sum((r) => r.interactions),
    newGuests: sum((r) => r.newGuests),
  };
}

// Checks for a chain report: every outlet has a finished report for the same
// months that passes its own checks, and the chain text is written.
export function chainReportChecks(chain: FollowUpReport, outletReports: Map<string, FollowUpReport>, now: Date = new Date()): FollowUpCheck[] {
  const checks: FollowUpCheck[] = [];
  const outlets = chain.outlets ?? [];
  if (!outlets.length) checks.push({ key: "outlets", label: "No outlets with SEO in this chain", ok: false, blocking: true });
  for (const o of outlets) {
    const r = o.reportId ? outletReports.get(o.reportId) : undefined;
    const key = `outlet-${o.accountId}`;
    if (!r) {
      checks.push({ key, label: `${o.name}: no report yet`, ok: false, blocking: true });
      continue;
    }
    if (r.status === "researching" || r.status === "failed") {
      checks.push({ key, label: `${o.name}: ${r.status === "failed" ? "research failed" : "still researching"}`, ok: false, blocking: true });
      continue;
    }
    if (r.months.join() !== chain.months.join()) {
      checks.push({ key, label: `${o.name}: report is for other months`, ok: false, blocking: true });
      continue;
    }
    const blockers = followUpBlockers(r, now);
    checks.push({
      key,
      label: blockers.length ? `${o.name}: ${blockers.length} check${blockers.length === 1 ? "" : "s"} to fix (${blockers[0]})` : `${o.name}: report ready`,
      ok: blockers.length === 0,
      blocking: true,
    });
  }
  checks.push({
    key: "text",
    label: chain.overview?.trim() && chain.summary?.trim() ? "Chain overview and summary written" : "Write the chain overview and summary",
    ok: !!(chain.overview?.trim() && chain.summary?.trim()),
    blocking: true,
  });
  return checks;
}
