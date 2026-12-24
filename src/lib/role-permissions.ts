// Browser-safe: what each role in a tenant can be allowed to do. The Super Admin edits this per tenant
// (role-permissions.functions.ts); every tenant server function enforces it (role-permissions.server.ts).
import {
  tenantServiceInfo,
  type TenantServiceKey,
  type TenantServices,
} from "@/lib/tenant-services";

/** What the UI calls the roles. client_members stores "owner" (admin) and "viewer" (user). */
export const workspaceRoles = ["admin", "user"] as const;
export type WorkspaceRole = (typeof workspaceRoles)[number];

export const permissionKeys = [
  "campaigns.view",
  "campaigns.manage",
  "campaigns.leads",
  "campaigns.testCall",
  "campaigns.export",
  "calls.view",
  "calls.transcripts",
  "calls.recordings",
  "calls.export",
  "callbacks.view",
  "prompts.view",
  "prompts.edit",
  "prompts.create",
  "prompts.delete",
  "inbound.view",
  "inbound.manage",
  "outcomes.view",
  "outcomes.manage",
] as const;
export type PermissionKey = (typeof permissionKeys)[number];
export type Permissions = Record<PermissionKey, boolean>;
export type RolePermissions = Record<WorkspaceRole, Permissions>;

export interface PermissionInfo {
  group: string;
  label: string;
  /** Useless without this other permission, so it is off whenever that one is. */
  requires?: PermissionKey;
  /** The tenant service it belongs to: off for every role while the service is off. */
  service?: TenantServiceKey;
  /** Changes something, places a call or spends money. Off for users unless granted. */
  changes?: true;
}

export const permissionInfo: Record<PermissionKey, PermissionInfo> = {
  "campaigns.view": { group: "Campaigns", label: "See campaigns and leads", service: "outbound" },
  "campaigns.manage": {
    group: "Campaigns",
    label: "Create, edit, start and pause campaigns",
    requires: "campaigns.view",
    service: "outbound",
    changes: true,
  },
  "campaigns.leads": {
    group: "Campaigns",
    label: "Add leads to an existing campaign",
    requires: "campaigns.view",
    service: "outbound",
    changes: true,
  },
  "campaigns.testCall": {
    group: "Campaigns",
    label: "Place test calls",
    requires: "campaigns.view",
    service: "outbound",
    changes: true,
  },
  "campaigns.export": {
    group: "Campaigns",
    label: "Download campaign and lead reports",
    requires: "campaigns.view",
    service: "leadExport",
  },
  "calls.view": { group: "Calls", label: "See call history and summaries" },
  "calls.transcripts": { group: "Calls", label: "Read transcripts", requires: "calls.view" },
  "calls.recordings": {
    group: "Calls",
    label: "Play recordings",
    requires: "calls.view",
    service: "recording",
  },
  "calls.export": { group: "Calls", label: "Download call history", requires: "calls.view" },
  "callbacks.view": {
    group: "Calls",
    label: "See callback requests",
    service: "missedCallbacks",
  },
  "prompts.view": { group: "Prompts", label: "See personas and prompts" },
  "prompts.edit": {
    group: "Prompts",
    label: "Edit personas",
    requires: "prompts.view",
    changes: true,
  },
  "prompts.create": {
    group: "Prompts",
    label: "Create personas",
    requires: "prompts.view",
    service: "personaBuilder",
    changes: true,
  },
  "prompts.delete": {
    group: "Prompts",
    label: "Delete personas",
    requires: "prompts.view",
    changes: true,
  },
  "inbound.view": { group: "Inbound numbers", label: "See inbound numbers", service: "inbound" },
  "inbound.manage": {
    group: "Inbound numbers",
    label: "Add, edit and publish numbers",
    requires: "inbound.view",
    service: "inbound",
    changes: true,
  },
  "outcomes.view": { group: "Call outcome rules", label: "See call outcome rules" },
  "outcomes.manage": {
    group: "Call outcome rules",
    label: "Edit call outcome rules",
    requires: "outcomes.view",
    changes: true,
  },
};

const fromEach = (value: (key: PermissionKey) => boolean) =>
  Object.fromEntries(permissionKeys.map((key) => [key, value(key)])) as Permissions;

/** What the roles could do before they were customisable: admins everything, users everything read-only. */
export const defaultRolePermissions: RolePermissions = {
  admin: fromEach(() => true),
  user: fromEach((key) => !permissionInfo[key].changes),
};

/** The stored role of a member -> the role its permissions come from. Only "viewer" is a user. */
export function workspaceRoleOf(memberRole: string): WorkspaceRole {
  return memberRole === "viewer" ? "user" : "admin";
}

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

/** Switches off whatever depends on a permission that is off. */
export function withRequirements(permissions: Permissions): Permissions {
  return fromEach((key) => {
    const { requires } = permissionInfo[key];
    return permissions[key] && (!requires || permissions[requires]);
  });
}

/** Stored JSON -> every key of both roles. Anything that isn't a boolean falls back to that role's default. */
export function resolveRolePermissions(stored: unknown): RolePermissions {
  const roles = asRecord(stored);
  const resolve = (role: WorkspaceRole) => {
    const source = asRecord(roles[role]);
    return withRequirements(
      fromEach((key) => {
        const value = source[key];
        return typeof value === "boolean" ? value : defaultRolePermissions[role][key];
      }),
    );
  };
  return { admin: resolve("admin"), user: resolve("user") };
}

/** What a role can really do: its own permissions, minus those whose service the tenant doesn't have. */
export function effectivePermissions(
  permissions: Permissions,
  services: TenantServices,
): Permissions {
  return withRequirements(
    fromEach((key) => {
      const { service } = permissionInfo[key];
      return permissions[key] && (!service || services[service]);
    }),
  );
}

/** Why a permission is refused, in words for the person refused; null when it is allowed. */
export function refusalReason(
  key: PermissionKey,
  permissions: Permissions,
  services: TenantServices,
): string | null {
  const { requires, service, label } = permissionInfo[key];
  const missing = [requires && permissionInfo[requires].service, service].find(
    (s) => s && !services[s],
  );
  if (missing) {
    return `${tenantServiceInfo[missing].label} isn't enabled for your workspace. Contact your administrator.`;
  }
  return withRequirements(permissions)[key]
    ? null
    : `Your role doesn't allow this: ${label.charAt(0).toLowerCase()}${label.slice(1)}.`;
}

/** Workspace pages (WorkspaceShell `active` label) and the permission that opens them. */
export const pagePermissions: Record<string, PermissionKey> = {
  Campaigns: "campaigns.view",
  Prompts: "prompts.view",
  "Inbound Numbers": "inbound.view",
  "Outbound Calls": "calls.view",
  "Missed Callbacks": "callbacks.view",
  "Call Outcome Rules": "outcomes.view",
};
