// Support Desk: the task scheduler for Batao's support / customer-success
// team, plus the customer master that sales creates and support works on.
// It replaces the Ops Center data model (migrated later).
//
//   admin-data/customers/accounts/{id}            CustomerAccount
//   admin-data/customers/payments/{id}            CustomerPayment (sales-owned)
//   admin-data/customers/activities/{id}          CustomerActivity, the append-only account timeline
//   admin-data/support-desk/tasks/{id}            SupportTask, all support work
//   admin-data/support-desk/ticket-series/{id}    SupportTicketSeries (recurring tickets)
//   admin-data/support-desk/config/scheduler      SupportDeskConfig (managers edit)
//   admin-data/support-desk/config-history/{id}   every saved config
import { SalesPerson } from "./sales-desk";
import { addWorkDays, istDate, istParts, snapToWorking, WorkHours } from "./desk-time";

// ------------------------------------------------------------- accounts

// Ops Center names: engage = loyalty, discover = seo, engage_discover = combined.
export type CustomerPlan = "loyalty" | "seo" | "combined" | "review-collector";

export const CUSTOMER_PLAN_LABEL: Record<CustomerPlan, string> = {
  loyalty: "Loyalty",
  seo: "SEO",
  combined: "Combined",
  "review-collector": "Review Collector",
};

export const planHasSeo = (plan: CustomerPlan) => plan === "seo" || plan === "combined";
export const planHasLoyalty = (plan: CustomerPlan) => plan === "loyalty" || plan === "combined";

export type CustomerBillingCycle = "monthly" | "quarterly" | "half_yearly" | "annual";

export const CUSTOMER_BILLING_LABEL: Record<CustomerBillingCycle, string> = {
  monthly: "Monthly",
  quarterly: "Quarterly",
  half_yearly: "Half-yearly",
  annual: "Annual",
};

export type CustomerStatus = "onboarding" | "live" | "ended";

export const CUSTOMER_STATUS_LABEL: Record<CustomerStatus, string> = {
  onboarding: "Onboarding",
  live: "Live",
  ended: "Ended",
};

export interface CustomerAccount {
  id: string;
  name: string;
  contactName?: string;
  contactRole?: string;
  phone: string; // E.164
  city?: string;
  area?: string;
  waGroupLink?: string; // https://chat.whatsapp.com/…
  storeId?: string | null; // linked Batao store (set at Store setup if it didn't exist yet)
  subdomain?: string | null;

  plan: CustomerPlan;
  websiteAddOn: boolean;
  hasPetpooja: boolean;
  blogsOn: boolean;
  priority: boolean; // Priority customer: its tasks get a scheduler boost
  billingCycle: CustomerBillingCycle;
  setupFee?: number;
  recurringAmount?: number;

  status: CustomerStatus;
  onboardingStartedAt: Date;
  liveAt?: Date | null;
  endedAt?: Date | null;
  churnReason?: string;

  ownerId: string | null; // support account owner; null = in the support pool
  ownerName?: string | null;
  soldById: string; // the sales rep, read-only after creation
  soldByName?: string;
  leadId?: string | null; // Sales Desk lead it was created from

  notes?: string;
  lastContactAt?: Date | null; // last WhatsApp/call either way
  lastActivityAt?: Date;
  createdAt: Date;
  createdById: string;
  createdByName?: string;

  // An outlet of a chain (admin-data/customers/chains). The chain bills,
  // renews and gets the GBP report work for all its outlets.
  chainId?: string;
  chainName?: string;
}

// ---------------------------------------------------------------- tasks

export type SupportTaskKind = "onboarding" | "recurring" | "renewal" | "ticket";

export type SupportTaskStatus = "todo" | "waiting" | "blocked" | "done" | "skipped" | "no_response";

export const SUPPORT_TASK_STATUS_LABEL: Record<SupportTaskStatus, string> = {
  todo: "To do",
  waiting: "Waiting on customer",
  blocked: "Blocked",
  done: "Done",
  skipped: "Not needed",
  no_response: "No response",
};

export function isOpenTaskStatus(s: SupportTaskStatus): boolean {
  return s === "todo" || s === "waiting" || s === "blocked";
}

export type SupportTicketPriority = "low" | "normal" | "high" | "urgent";

export const SUPPORT_TICKET_PRIORITY_LABEL: Record<SupportTicketPriority, string> = {
  low: "Low",
  normal: "Normal",
  high: "High",
  urgent: "Urgent",
};

export type SupportTicketCategory = "login" | "training" | "bug" | "content" | "billing" | "other";

export const SUPPORT_TICKET_CATEGORY_LABEL: Record<SupportTicketCategory, string> = {
  login: "Login / access",
  training: "Training",
  bug: "Bug",
  content: "Content change",
  billing: "Billing",
  other: "Other",
};

export interface SupportTask {
  id: string;
  accountId: string | null; // null = internal ticket
  accountName?: string;
  kind: SupportTaskKind;
  templateKey: string; // e.g. "logo", "keyword_research", "ticket"
  title: string;
  workflowId?: string; // one onboarding run / campaign cycle / renewal
  dependsOn: string[]; // task ids that must be done (or not needed) first

  status: SupportTaskStatus;
  open: boolean; // denormalized: status is todo / waiting / blocked
  ownerId: string | null; // null = pool
  ownerName?: string | null;

  startAt?: Date | null; // not shown in Now before this
  dueAt?: Date | null;
  fixedTime?: boolean; // a meeting at dueAt
  expectedMin?: number;
  readyAt?: Date | null; // became actionable (unblocked / created)
  // When unblocked, start this many days after the step before finished
  // (renewal reminders are spaced this way).
  startAfterDays?: number;
  renewalEndsAt?: Date | null; // renewal tasks: the subscription end date

  // Recurring work: which job and which cycle (1, 2, …)
  job?: RecurringJob;
  cycleNo?: number;
  // Blog cycles: the Blog Studio post they're for
  // (seo-settings/{blogLocationId}/blogs/{blogId}).
  blogId?: string;
  blogLocationId?: string;

  // Steps that wait on the customer (logo, access, approvals…)
  customerStep?: boolean;
  approval?: boolean; // a recurring-work approval: no response after N days ends the cycle
  firstAskAt?: Date | null;
  chaseCount: number; // asks sent, including the first request
  lastChaseAt?: Date | null;
  escalatedAt?: Date | null;

  // Tickets
  category?: SupportTicketCategory;
  priority?: SupportTicketPriority;
  description?: string;
  raisedById?: string;
  raisedByName?: string;
  reportedByCustomer?: boolean;
  resolutionNote?: string;
  seriesId?: string | null;
  occurrenceNo?: number;
  missedCount?: number;

  lastNote?: string;
  createdAt: Date;
  createdById: string;
  createdByName?: string;
  completedAt?: Date | null;
  completedById?: string | null;

  // Chain work (renewals, GBP report cycles): set with accountId null.
  chainId?: string | null;
}

// ------------------------------------------------------- recurring tickets

export type SupportRepeatUnit = "days" | "weeks" | "months";

export interface SupportTicketSeries {
  id: string;
  accountId: string | null;
  accountName?: string;
  title: string;
  category: SupportTicketCategory;
  priority: SupportTicketPriority;
  description?: string;
  ownerId: string | null;
  ownerName?: string | null;

  every: number;
  unit: SupportRepeatUnit;
  weekdays?: number[]; // unit = weeks; 0 = Sunday
  monthDay?: number; // unit = months; 31 = last day of the month
  countFrom: "schedule" | "last_closed";
  endsAfter?: number | null;
  endsOn?: Date | null;
  dueAfterWorkingDays: number;

  startsOn: Date;
  nextStartAt: Date | null; // null once ended
  occurrences: number;
  missedCount: number;
  paused: boolean;
  stopped: boolean;
  createdAt: Date;
  createdById: string;
  createdByName?: string;
}

// ------------------------------------------------------------- payments

export type CustomerPaymentKind = "setup" | "recurring" | "renewal";

export interface CustomerPayment {
  id: string;
  accountId: string;
  accountName: string;
  kind: CustomerPaymentKind;
  amountDue: number;
  amountReceived: number; // part payments add up
  dueDate: Date;
  followUpDate?: Date | null;
  paidDate?: Date | null;
  ownerId: string; // the account's "Sold by" rep
  ownerName?: string;
  notes?: string;
  open: boolean; // denormalized: amountReceived < amountDue
  createdAt: Date;
  createdById?: string;
  createdByName?: string;
}

export const CUSTOMER_PAYMENT_KIND_LABEL: Record<CustomerPaymentKind, string> = {
  setup: "Setup fee",
  recurring: "Subscription",
  renewal: "Renewal",
};

export type PaymentStatus = "pending" | "partial" | "overdue" | "paid";

export function paymentStatus(p: Pick<CustomerPayment, "amountDue" | "amountReceived" | "dueDate">, now = new Date()): PaymentStatus {
  if (p.amountReceived >= p.amountDue) return "paid";
  if (p.dueDate.getTime() < now.getTime()) return "overdue";
  if (p.amountReceived > 0) return "partial";
  return "pending";
}

// ------------------------------------------------------------- timeline

export type CustomerActivityType =
  | "account_created"
  | "account_updated"
  | "account_owner"
  | "account_status"
  | "task_created"
  | "task_status"
  | "task_owner"
  | "task_due"
  | "chase"
  | "escalated"
  | "note"
  | "whatsapp"
  | "call"
  | "customer_reply"
  | "payment"
  | "series";

export type CustomerChannel = "whatsapp" | "call" | "reply";

export type SupportCallOutcome = "connected" | "no_answer" | "busy" | "callback";

export const SUPPORT_CALL_OUTCOME_LABEL: Record<SupportCallOutcome, string> = {
  connected: "Connected",
  no_answer: "No answer",
  busy: "Busy / switched off",
  callback: "Asked to call back",
};

export interface CustomerActivity {
  id: string;
  accountId: string | null;
  accountName?: string;
  taskId?: string;
  taskTitle?: string;
  type: CustomerActivityType;
  channel?: CustomerChannel; // set for communication (the Messages & calls filter)
  at: Date;
  byId: string;
  byName?: string;
  groupId: string; // written together

  text?: string; // note / message / reply
  fields?: string[]; // account_updated
  statusFrom?: string;
  statusTo?: string;
  ownerFrom?: SalesPerson | null;
  ownerTo?: SalesPerson | null;
  dueFrom?: Date | null;
  dueTo?: Date | null;
  waTarget?: "group" | "contact";
  callOutcome?: SupportCallOutcome;
  durationMin?: number;
}

// --------------------------------------------------------------- config

export interface SupportDeskConfig {
  workStartHour: number;
  workEndHour: number;
  workDays: number[]; // 0 = Sunday

  typeWeight: {
    urgentTicket: number;
    renewal: number;
    onboarding: number;
    recurring: number;
    highTicket: number;
    ticket: number;
    lowTicket: number;
  };
  overduePerHour: number; // points per hour past the due date, capped at 72h
  readyAgePerHour: number; // points per hour a task without a due date has been ready, capped at 72h
  priorityBoost: number;
  behindTargetBoost: number;
  chaseDueBoost: number;

  onboardingTargetDays: number;
  chaseEveryWorkingDays: number;
  escalateAfterChases: number; // chases after the first request

  approvalReminders: number;
  approvalWaitDays: number;
  recurringEveryDays: { campaign: number; gbpReport: number; blog: number };
  renewalLeadDays: Record<CustomerBillingCycle, number>;
  renewalReminderGapDays: Record<CustomerBillingCycle, number>;

  expectedMin: Record<string, number>; // by templateKey; "ticket" for tickets
  messageTemplates: Record<string, string>; // by key; {contact} {account} {item}

  updatedAt?: Date;
  updatedById?: string;
  updatedByName?: string;
}

// ----------------------------------------------------- onboarding steps

export interface OnboardingStepDef {
  key: string;
  title: string;
  customerStep: boolean; // waits on the customer
  dependsOn: string[]; // step keys
}

type StepRule = {
  key: string;
  title: string;
  customerStep?: boolean;
  plans: CustomerPlan[];
  when?: (a: OnboardingInput) => boolean;
  dependsOn: (a: OnboardingInput) => string[];
};

export type OnboardingInput = Pick<CustomerAccount, "plan" | "websiteAddOn" | "hasPetpooja">;

const ALL: CustomerPlan[] = ["loyalty", "seo", "combined"];
const LOYALTY: CustomerPlan[] = ["loyalty", "combined"];
const SEO: CustomerPlan[] = ["seo", "combined"];
const REVIEWS: CustomerPlan[] = ["review-collector"];

export const REVIEW_CARDS_KEY = "review_cards";

const STEP_RULES: StepRule[] = [
  { key: "logo", title: "Logo", customerStep: true, plans: ALL, dependsOn: () => [] },
  { key: "photos", title: "Photos", customerStep: true, plans: ALL, dependsOn: () => [] },
  { key: "data_form", title: "Data form (Google sheet)", customerStep: true, plans: ALL, dependsOn: () => [] },
  { key: "store_setup", title: "Store setup", plans: ALL, dependsOn: () => ["logo", "photos", "data_form"] },
  { key: "offer_setup", title: "Offer setup", plans: LOYALTY, dependsOn: () => ["store_setup"] },
  { key: "qr_design", title: "QR design", plans: LOYALTY, dependsOn: () => ["store_setup"] },
  { key: "website_design", title: "Website design", plans: ALL, when: (a) => a.websiteAddOn, dependsOn: () => ["store_setup"] },
  { key: "website_approval", title: "Website approval", customerStep: true, plans: ALL, when: (a) => a.websiteAddOn, dependsOn: () => ["website_design"] },
  { key: "website_publish", title: "Website publish", plans: ALL, when: (a) => a.websiteAddOn, dependsOn: () => ["website_approval"] },
  { key: "gbp_access", title: "Google Business access", customerStep: true, plans: SEO, dependsOn: () => [] },
  { key: "keyword_research", title: "Keyword research", plans: SEO, dependsOn: () => ["gbp_access"] },
  { key: "seo_settings", title: "SEO settings", plans: SEO, dependsOn: () => ["keyword_research", "store_setup"] },
  { key: "meta_access", title: "Meta Business access", customerStep: true, plans: LOYALTY, dependsOn: () => [] },
  {
    key: "wa_setup",
    title: "WhatsApp setup",
    plans: LOYALTY,
    dependsOn: (a) => ["meta_access", "qr_design", ...(a.websiteAddOn ? ["website_design"] : [])],
  },
  { key: "petpooja", title: "Petpooja integration", plans: LOYALTY, when: (a) => a.hasPetpooja, dependsOn: () => ["store_setup"] },
  { key: REVIEW_CARDS_KEY, title: "Review cards set up", customerStep: true, plans: REVIEWS, dependsOn: () => [] },
  { key: "review_check", title: "First reviews check", plans: REVIEWS, dependsOn: () => [REVIEW_CARDS_KEY] },
];

// Training waits for every other step.
const TRAINING_KEY = "training";

export function onboardingSteps(a: OnboardingInput): OnboardingStepDef[] {
  const steps: OnboardingStepDef[] = STEP_RULES.filter((r) => r.plans.includes(a.plan) && (!r.when || r.when(a))).map(
    (r) => ({ key: r.key, title: r.title, customerStep: !!r.customerStep, dependsOn: r.dependsOn(a) }),
  );
  if (planHasLoyalty(a.plan)) {
    steps.push({ key: TRAINING_KEY, title: "Training", customerStep: false, dependsOn: steps.map((s) => s.key) });
  }
  return steps;
}

// The step whose completion makes the account Live.
export function liveStepKey(plan: CustomerPlan): string {
  if (plan === "seo") return "seo_settings";
  if (plan === "review-collector") return "review_check";
  return TRAINING_KEY;
}

// Steps an upgraded / changed account still needs (by key).
export function missingOnboardingSteps(a: OnboardingInput, existingKeys: string[]): OnboardingStepDef[] {
  const have = new Set(existingKeys);
  return onboardingSteps(a).filter((s) => !have.has(s.key));
}

// ------------------------------------------------------- recurring work

export type RecurringJob = "campaign" | "gbp_report" | "blog";

export const RECURRING_JOB_LABEL: Record<RecurringJob, string> = {
  campaign: "WhatsApp campaign",
  gbp_report: "GBP progress report",
  blog: "Blog",
};

export interface RecurringStepDef {
  key: string;
  title: string;
  customerStep: boolean;
  approval: boolean;
}

// Steps of one cycle, in order; each waits for the one before it.
export const RECURRING_STEPS: Record<RecurringJob, RecurringStepDef[]> = {
  campaign: [
    { key: "campaign_balance", title: "Check WhatsApp balance", customerStep: false, approval: false },
    { key: "campaign_prepare", title: "Prepare campaign", customerStep: false, approval: false },
    { key: "campaign_approval", title: "Campaign approval", customerStep: true, approval: true },
    { key: "campaign_run", title: "Run campaign", customerStep: false, approval: false },
    { key: "campaign_report", title: "Campaign report to client", customerStep: false, approval: false },
  ],
  gbp_report: [
    { key: "gbp_report_prepare", title: "Prepare GBP report", customerStep: false, approval: false },
    { key: "gbp_report_send", title: "Send GBP report", customerStep: false, approval: false },
  ],
  blog: [
    { key: "blog_generate", title: "Generate blog", customerStep: false, approval: false },
    { key: "blog_approval", title: "Blog approval", customerStep: true, approval: true },
    { key: "blog_publish", title: "Publish blog", customerStep: false, approval: false },
  ],
};

// What the customer is asked for when a step waits on them (chase messages).
export const CUSTOMER_ITEM_LABEL: Record<string, string> = {
  campaign_balance: "WhatsApp balance recharge",
  campaign_approval: "approval for this month's campaign",
  blog_approval: "approval for the new blog",
  website_approval: "approval for the website",
};

// Which recurring jobs an account gets.
// A chain's outlets get no GBP report cycles of their own: the chain gets
// one (jobsForChain).
export function jobsForAccount(a: Pick<CustomerAccount, "plan" | "blogsOn"> & { chainId?: string | null }): RecurringJob[] {
  const jobs: RecurringJob[] = [];
  if (planHasLoyalty(a.plan)) jobs.push("campaign");
  if (planHasSeo(a.plan) && !a.chainId) jobs.push("gbp_report");
  if (a.blogsOn) jobs.push("blog");
  return jobs;
}

// Which recurring jobs a chain gets: one GBP report cycle for all its live
// SEO / Combined outlets.
export function jobsForChain(outlets: Pick<CustomerAccount, "plan" | "status">[]): RecurringJob[] {
  return outlets.some((o) => o.status === "live" && planHasSeo(o.plan)) ? ["gbp_report"] : [];
}

// Whether a job's cycles follow each other on a timer. Blog cycles don't:
// Blog Studio starts one per post (monthly posts follow
// BlogSettings.postsPerMonth) and moves it on as the post is shared and
// published.
export function jobRunsOnSchedule(job: RecurringJob): boolean {
  return job !== "blog";
}

// Recurring jobs whose first cycle starts when an account goes live.
export function scheduledJobsForAccount(a: Pick<CustomerAccount, "plan" | "blogsOn"> & { chainId?: string | null }): RecurringJob[] {
  return jobsForAccount(a).filter(jobRunsOnSchedule);
}

export function jobEveryDays(job: RecurringJob, cfg: Pick<SupportDeskConfig, "recurringEveryDays">): number {
  return job === "campaign" ? cfg.recurringEveryDays.campaign : job === "gbp_report" ? cfg.recurringEveryDays.gbpReport : cfg.recurringEveryDays.blog;
}

// When an account goes Live: the first campaign and blog start right away;
// the first GBP report comes one interval later (it reports progress).
export function firstCycleStart(job: RecurringJob, liveAt: Date, cfg: SupportDeskConfig, h: WorkHours): Date {
  if (job === "gbp_report") return snapToWorking(new Date(liveAt.getTime() + jobEveryDays(job, cfg) * 86_400_000), h);
  return snapToWorking(liveAt, h);
}

// The next cycle starts N days after the last one finished (done or no response).
export function nextCycleStart(job: RecurringJob, finishedAt: Date, cfg: SupportDeskConfig, h: WorkHours): Date {
  return snapToWorking(new Date(finishedAt.getTime() + jobEveryDays(job, cfg) * 86_400_000), h);
}

// ---------------------------------------------------- recurring tickets

function startOfWorkDay(d: Date, h: WorkHours): Date {
  const p = istParts(d);
  return istDate(p.year, p.month, p.day, h.startHour);
}

function addMonthsOnDay(d: Date, months: number, monthDay: number, h: WorkHours): Date {
  const p = istParts(d);
  const y = p.year + Math.floor((p.month + months) / 12);
  const m = (p.month + months) % 12;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return istDate(y, m, Math.min(monthDay, last), h.startHour);
}

const DAY = 86_400_000;

// The first start on or after `from` that matches the series rule (fixed
// schedule), anchored at startsOn. Moved into working hours.
export function seriesStartOnOrAfter(series: Pick<SupportTicketSeries, "every" | "unit" | "weekdays" | "monthDay" | "startsOn">, from: Date, h: WorkHours): Date {
  const every = Math.max(1, series.every);
  const anchor = startOfWorkDay(series.startsOn, h);
  const target = from;
  if (series.unit === "days") {
    let t = anchor;
    if (target > t) t = new Date(t.getTime() + Math.ceil((startOfWorkDay(target, h).getTime() - t.getTime()) / (every * DAY)) * every * DAY);
    return snapToWorking(t, h);
  }
  if (series.unit === "weeks") {
    const days = series.weekdays?.length ? series.weekdays : [istParts(anchor).weekday];
    const anchorWeekStart = anchor.getTime() - istParts(anchor).weekday * DAY;
    let t = startOfWorkDay(target > anchor ? target : anchor, h);
    for (let i = 0; i < 7 * every * 2 + 7; i++) {
      const weekIndex = Math.floor((t.getTime() - anchorWeekStart) / (7 * DAY));
      if (t >= anchor && weekIndex % every === 0 && days.includes(istParts(t).weekday)) return snapToWorking(t, h);
      t = new Date(t.getTime() + DAY);
    }
    return snapToWorking(t, h);
  }
  // months
  const monthDay = series.monthDay ?? istParts(anchor).day;
  let k = 0;
  let t = addMonthsOnDay(anchor, 0, monthDay, h);
  while (t < anchor || t < startOfWorkDay(target, h)) {
    k += every;
    t = addMonthsOnDay(anchor, k, monthDay, h);
  }
  return snapToWorking(t, h);
}

// Next start for a series after an occurrence started at `prevStart`
// (fixed schedule) or was closed at `closedAt` (after last closed).
export function nextSeriesStart(
  series: Pick<SupportTicketSeries, "every" | "unit" | "weekdays" | "monthDay" | "startsOn" | "countFrom">,
  ref: Date,
  h: WorkHours,
): Date {
  if (series.countFrom === "schedule") {
    return seriesStartOnOrAfter(series, new Date(startOfWorkDay(ref, h).getTime() + DAY), h);
  }
  const every = Math.max(1, series.every);
  if (series.unit === "days") return snapToWorking(startOfWorkDay(new Date(ref.getTime() + every * DAY), h), h);
  if (series.unit === "weeks") {
    const base = startOfWorkDay(new Date(ref.getTime() + every * 7 * DAY), h);
    const days = series.weekdays ?? [];
    let t = base;
    for (let i = 0; i < 7 && days.length && !days.includes(istParts(t).weekday); i++) t = new Date(t.getTime() + DAY);
    return snapToWorking(t, h);
  }
  return snapToWorking(addMonthsOnDay(ref, every, series.monthDay ?? istParts(ref).day, h), h);
}

// Whether the series still has occurrences to create after `occurrences`
// have been made and the next would start at `nextStart`.
export function seriesContinues(series: Pick<SupportTicketSeries, "endsAfter" | "endsOn">, occurrences: number, nextStart: Date): boolean {
  if (series.endsAfter && occurrences >= series.endsAfter) return false;
  if (series.endsOn && nextStart.getTime() > series.endsOn.getTime() + DAY - 1) return false;
  return true;
}

export function occurrenceDueAt(start: Date, dueAfterWorkingDays: number, h: WorkHours): Date {
  return dueAfterWorkingDays > 0 ? addWorkDays(start, dueAfterWorkingDays, h) : start;
}

export function supportWorkHours(cfg: Pick<SupportDeskConfig, "workStartHour" | "workEndHour" | "workDays">): WorkHours {
  return { startHour: cfg.workStartHour, endHour: cfg.workEndHour, days: cfg.workDays };
}

// --------------------------------------------------------------- renewals

export type RenewalOutcome = "renewed" | "upgraded" | "downgraded" | "ended";

export const RENEWAL_OUTCOME_LABEL: Record<RenewalOutcome, string> = {
  renewed: "Renewed",
  upgraded: "Upgraded",
  downgraded: "Downgraded",
  ended: "Ended",
};

export type ChurnReason = "price" | "no_value" | "competitor" | "closed_business" | "unresponsive" | "other";

export const CHURN_REASON_LABEL: Record<ChurnReason, string> = {
  price: "Price",
  no_value: "Didn't see value",
  competitor: "Moved to a competitor",
  closed_business: "Business closed",
  unresponsive: "Stopped responding",
  other: "Other",
};

export const RENEWAL_REMINDERS = 5;

export function renewalWorkflowId(accountId: string, endsAt: Date): string {
  const p = istParts(endsAt);
  return `${accountId}-renewal-${p.year}${String(p.month + 1).padStart(2, "0")}${String(p.day).padStart(2, "0")}`;
}

// The day the renewal conversation starts for a subscription ending at endsAt.
export function renewalStartsAt(endsAt: Date, cycle: CustomerBillingCycle, cfg: Pick<SupportDeskConfig, "renewalLeadDays">): Date {
  return new Date(endsAt.getTime() - cfg.renewalLeadDays[cycle] * 86_400_000);
}

// Report → send → meeting → reminders 1–5 (each N days after the one
// before) → decision. Only the decision step allows ending the subscription.
export function renewalTasks(
  account: Pick<CustomerAccount, "id" | "name" | "ownerId" | "ownerName" | "billingCycle">,
  endsAt: Date,
  ids: string[],
  by: { id: string; name?: string },
  cfg: SupportDeskConfig,
  now: Date,
): Omit<SupportTask, "id">[] {
  const gap = cfg.renewalReminderGapDays[account.billingCycle];
  const steps: { key: string; title: string; after?: number }[] = [
    { key: "renewal_report", title: "Prepare renewal report" },
    { key: "renewal_send", title: "Send renewal report" },
    { key: "renewal_meeting", title: "Renewal meeting" },
    ...Array.from({ length: RENEWAL_REMINDERS }, (_, i) => ({ key: `renewal_reminder_${i + 1}`, title: `Renewal reminder ${i + 1}`, after: gap })),
    { key: "renewal_decision", title: "Renewal decision", after: gap },
  ];
  return steps.map((st, i) => ({
    accountId: account.id,
    accountName: account.name,
    kind: "renewal",
    templateKey: st.key,
    title: st.title,
    workflowId: renewalWorkflowId(account.id, endsAt),
    dependsOn: i === 0 ? [] : [ids[i - 1]],
    status: i === 0 ? "todo" : "blocked",
    open: true,
    ownerId: account.ownerId ?? null,
    ownerName: account.ownerName ?? null,
    startAt: i === 0 ? now : null,
    readyAt: i === 0 ? now : null,
    startAfterDays: st.after,
    renewalEndsAt: endsAt,
    expectedMin: cfg.expectedMin[st.key.startsWith("renewal_reminder") ? "renewal_reminder" : st.key],
    chaseCount: 0,
    createdAt: now,
    createdById: by.id,
    createdByName: by.name,
  }));
}

// ------------------------------------------------- task builders (shared)

type By = { id: string; name?: string };

// One recurring cycle's tasks. `ids` are pre-allocated doc ids (one per
// step) so each step can depend on the previous one. The first step is To do
// from `startAt`; the rest are Blocked until the step before is finished.
export function cycleTasks(
  account: Pick<CustomerAccount, "id" | "name" | "ownerId" | "ownerName">,
  job: RecurringJob,
  cycleNo: number,
  startAt: Date,
  ids: string[],
  by: By,
  cfg: SupportDeskConfig,
  now: Date,
): Omit<SupportTask, "id">[] {
  const steps = RECURRING_STEPS[job];
  return steps.map((st, i) => ({
    accountId: account.id,
    accountName: account.name,
    kind: "recurring",
    templateKey: st.key,
    title: st.title,
    workflowId: `${account.id}-${job}-${cycleNo}`,
    dependsOn: i === 0 ? [] : [ids[i - 1]],
    status: i === 0 ? "todo" : "blocked",
    open: true,
    ownerId: account.ownerId ?? null,
    ownerName: account.ownerName ?? null,
    startAt: i === 0 ? startAt : null,
    expectedMin: cfg.expectedMin[st.key],
    readyAt: i === 0 ? startAt : null,
    job,
    cycleNo,
    customerStep: st.customerStep,
    approval: st.approval,
    chaseCount: 0,
    createdAt: now,
    createdById: by.id,
    createdByName: by.name,
  }));
}

export function isLastCycleStep(task: Pick<SupportTask, "job" | "templateKey">): boolean {
  if (!task.job) return false;
  const steps = RECURRING_STEPS[task.job];
  return steps[steps.length - 1].key === task.templateKey;
}

// One occurrence of a recurring ticket.
export function occurrenceTask(
  series: SupportTicketSeries,
  start: Date,
  occurrenceNo: number,
  h: WorkHours,
  now: Date,
): Omit<SupportTask, "id"> {
  return {
    accountId: series.accountId,
    accountName: series.accountName,
    kind: "ticket",
    templateKey: "ticket",
    title: series.title,
    dependsOn: [],
    status: "todo",
    open: true,
    ownerId: series.ownerId,
    ownerName: series.ownerName ?? null,
    startAt: start,
    dueAt: occurrenceDueAt(start, series.dueAfterWorkingDays, h),
    readyAt: start,
    chaseCount: 0,
    category: series.category,
    priority: series.priority,
    description: series.description,
    raisedById: series.createdById,
    raisedByName: series.createdByName,
    seriesId: series.id,
    occurrenceNo,
    missedCount: 0,
    createdAt: now,
    createdById: series.createdById,
    createdByName: series.createdByName,
  };
}

// ---------------------------------------------------------------- defaults

export const DEFAULT_SUPPORT_DESK_CONFIG: SupportDeskConfig = {
  workStartHour: 10,
  workEndHour: 19,
  workDays: [1, 2, 3, 4, 5, 6],
  typeWeight: { urgentTicket: 100, renewal: 60, onboarding: 40, recurring: 25, highTicket: 30, ticket: 15, lowTicket: 5 },
  overduePerHour: 2,
  readyAgePerHour: 0.5,
  priorityBoost: 15,
  behindTargetBoost: 20,
  chaseDueBoost: 10,
  onboardingTargetDays: 7,
  chaseEveryWorkingDays: 2,
  escalateAfterChases: 3,
  approvalReminders: 3,
  approvalWaitDays: 7,
  recurringEveryDays: { campaign: 30, gbpReport: 60, blog: 14 },
  renewalLeadDays: { annual: 30, half_yearly: 21, quarterly: 15, monthly: 7 },
  renewalReminderGapDays: { annual: 7, half_yearly: 7, quarterly: 7, monthly: 2 },
  expectedMin: {
    store_setup: 40,
    offer_setup: 20,
    qr_design: 30,
    website_design: 60,
    website_publish: 20,
    keyword_research: 60,
    seo_settings: 30,
    wa_setup: 30,
    petpooja: 30,
    training: 45,
    chase: 5,
    ticket: 20,
    campaign_balance: 5,
    campaign_prepare: 30,
    campaign_run: 10,
    campaign_report: 20,
    gbp_report_prepare: 30,
    gbp_report_send: 5,
    blog_generate: 30,
    blog_publish: 10,
    renewal_report: 30,
    renewal_send: 5,
    renewal_meeting: 30,
    renewal_reminder: 5,
    renewal_decision: 10,
  },
  messageTemplates: {
    request: "Hi {contact}, to set up {account} on Batao we need your {item}. Could you please share it here?",
    chase: "Hi {contact}, a gentle reminder to share the {item} for {account} so we can continue your setup.",
    general: "Hi {contact}, ",
    renewal_reminder: "Hi {contact}, a reminder that the Batao subscription for {account} ends on {endDate}. Shall we go ahead with the renewal?",
    renewal_report: "Hi {contact}, sharing the Batao results for {account} ahead of your renewal on {endDate}.",
  },
};
