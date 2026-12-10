import type { ModuleKey } from "@/types/subscription";
import type { UserRole } from "@/types/user";

/** Pages that are gated per-role. Billing (the "/" screen) and Users (admin-only) aren't in here. */
export type PageKey =
  | "dashboard"
  | "expenses"
  | "items"
  | "reports"
  | "ledger"
  | "settings"
  | "reminders";

export const PAGE_CATALOG: { key: PageKey; label: string }[] = [
  { key: "dashboard", label: "Dashboard" },
  { key: "expenses", label: "Expenses" },
  { key: "items", label: "Products & Services" },
  { key: "reports", label: "Reports" },
  { key: "ledger", label: "Ledger" },
  { key: "reminders", label: "Reminders" },
  { key: "settings", label: "Store Settings" },
];

export type ConfigurableRole = "manager" | "billing";

export type RolePermissions = Record<ConfigurableRole, PageKey[]>;

/** Manager starts with everything except Store Settings; Billing starts with nothing extra
 * (every active user can already open the Billing screen). Used until the admin configures
 * page access on the Users & Roles screen. */
export const DEFAULT_ROLE_PERMISSIONS: RolePermissions = {
  manager: ["dashboard", "expenses", "items", "reports", "ledger", "reminders"],
  billing: [],
};

/** Pages that belong to a paid add-on: hidden from everyone, admins included, while it's off. */
export const PAGE_MODULE: Partial<Record<PageKey, ModuleKey>> = {
  reports: "reports",
  ledger: "reports",
  reminders: "reminders",
};

export function canAccessPage(
  role: UserRole,
  page: PageKey,
  rolePermissions: Partial<RolePermissions> | undefined,
  hasModule: (module: ModuleKey) => boolean,
): boolean {
  const pageModule = PAGE_MODULE[page];
  if (pageModule && !hasModule(pageModule)) return false;
  if (role === "admin") return true;
  if (role !== "manager" && role !== "billing") return false;
  const allowed = rolePermissions?.[role] ?? DEFAULT_ROLE_PERMISSIONS[role];
  return allowed.includes(page);
}
