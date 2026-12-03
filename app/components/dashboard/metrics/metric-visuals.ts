import {
  AlarmClock,
  BellOff,
  BriefcaseBusiness,
  CalendarClock,
  CalendarDays,
  CircleCheckBig,
  CircleDollarSign,
  Clock,
  FileQuestion,
  FolderKanban,
  HandCoins,
  HardDrive,
  Hourglass,
  ListTodo,
  MailX,
  MessageCircle,
  Receipt,
  TrendingDown,
  TrendingUp,
  TriangleAlert,
  Trophy,
  UserCog,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { MetricId } from "@/lib/dashboard-metrics";

/**
 * Visual identity of each dashboard box. Tones follow meaning: problems in rose/amber,
 * money in emerald, neutral counts in blue/violet/cyan. Typed by MetricId so a new
 * metric does not compile until it gets an icon and a tone.
 */
export type MetricTone = "blue" | "violet" | "cyan" | "emerald" | "amber" | "rose";

export const METRIC_VISUALS: Record<MetricId, { icon: LucideIcon; tone: MetricTone }> = {
  "my-active-tasks": { icon: ListTodo, tone: "blue" },
  "my-tasks-due-week": { icon: CalendarClock, tone: "amber" },
  "my-overdue-tasks": { icon: AlarmClock, tone: "rose" },
  "my-completed-month": { icon: CircleCheckBig, tone: "cyan" },
  "my-pending-quotes": { icon: FileQuestion, tone: "violet" },
  "my-collection-accounts": { icon: HandCoins, tone: "emerald" },
  "my-active-projects": { icon: FolderKanban, tone: "blue" },
  "my-sales-month": { icon: CircleDollarSign, tone: "emerald" },
  "my-projects-overdue-tasks": { icon: AlarmClock, tone: "rose" },
  "my-waiting-tasks": { icon: Hourglass, tone: "violet" },
  "unread-chat": { icon: MessageCircle, tone: "cyan" },
  "my-upcoming-deliveries": { icon: CalendarDays, tone: "violet" },
  "active-projects": { icon: FolderKanban, tone: "blue" },
  "sales-month": { icon: CircleDollarSign, tone: "emerald" },
  "margin-month": { icon: TrendingUp, tone: "emerald" },
  "projects-at-risk": { icon: TriangleAlert, tone: "rose" },
  "workload-top": { icon: Users, tone: "violet" },
  "top-clients": { icon: Trophy, tone: "emerald" },
  "projects-by-commercial": { icon: BriefcaseBusiness, tone: "blue" },
  "collection-pending": { icon: Wallet, tone: "emerald" },
  "costs-month": { icon: Receipt, tone: "emerald" },
  "internal-hours-cost-month": { icon: Clock, tone: "emerald" },
  "worst-margins": { icon: TrendingDown, tone: "rose" },
  "users-by-role": { icon: UserCog, tone: "blue" },
  "notification-failures": { icon: BellOff, tone: "rose" },
  "drive-failures": { icon: HardDrive, tone: "amber" },
  "broken-email-connections": { icon: MailX, tone: "rose" },
};

/** Literal Tailwind classes per tone (kept whole so Tailwind can see them). */
export const TONE_STYLES: Record<MetricTone, { card: string; chip: string; value: string }> = {
  blue: {
    card: "border-blue-500/25 from-blue-500/15 dark:from-blue-500/20",
    chip: "bg-blue-500/15 text-blue-600 ring-blue-500/30 dark:text-blue-300",
    value: "text-blue-700 dark:text-blue-300",
  },
  violet: {
    card: "border-violet-500/25 from-violet-500/15 dark:from-violet-500/20",
    chip: "bg-violet-500/15 text-violet-600 ring-violet-500/30 dark:text-violet-300",
    value: "text-violet-700 dark:text-violet-300",
  },
  cyan: {
    card: "border-cyan-500/25 from-cyan-500/15 dark:from-cyan-500/20",
    chip: "bg-cyan-500/15 text-cyan-600 ring-cyan-500/30 dark:text-cyan-300",
    value: "text-cyan-700 dark:text-cyan-300",
  },
  emerald: {
    card: "border-emerald-500/25 from-emerald-500/15 dark:from-emerald-500/20",
    chip: "bg-emerald-500/15 text-emerald-600 ring-emerald-500/30 dark:text-emerald-300",
    value: "text-emerald-700 dark:text-emerald-300",
  },
  amber: {
    card: "border-amber-500/30 from-amber-500/15 dark:from-amber-500/20",
    chip: "bg-amber-500/15 text-amber-600 ring-amber-500/30 dark:text-amber-300",
    value: "text-amber-700 dark:text-amber-300",
  },
  rose: {
    card: "border-rose-500/30 from-rose-500/15 dark:from-rose-500/20",
    chip: "bg-rose-500/15 text-rose-600 ring-rose-500/30 dark:text-rose-300",
    value: "text-rose-700 dark:text-rose-300",
  },
};

/** Vivid per-item chart colors (defined for both themes in app/globals.css). */
const ITEM_COLORS = [
  "var(--viz-1)",
  "var(--viz-2)",
  "var(--viz-3)",
  "var(--viz-4)",
  "var(--viz-5)",
  "var(--viz-6)",
  "var(--viz-7)",
  "var(--viz-8)",
];
export const NEGATIVE_COLOR = "var(--viz-negative)";

export const itemColor = (index: number) => ITEM_COLORS[index % ITEM_COLORS.length];
