// Reading and enforcing role permissions. Kept free of other server-function imports so any of those modules
// can call assertPermission without an import cycle.
import type { PrismaClient } from "@prisma/client";

import {
  defaultRolePermissions,
  effectivePermissions,
  refusalReason,
  resolveRolePermissions,
  workspaceRoleOf,
  type PermissionKey,
  type Permissions,
} from "@/lib/role-permissions";
import { resolveTenantServices, type TenantServices } from "@/lib/tenant-services";

interface Access {
  permissions: Permissions;
  services: TenantServices;
}

/** Read fresh on every call, so a change by the Super Admin applies to the next request. Uses the same
 * (oldest) membership currentWorkspaceClient does; null when that finds no active workspace. */
async function accessOf(database: PrismaClient, userId: string): Promise<Access | null> {
  const membership = await database.clientMember.findFirst({
    where: { userId },
    orderBy: { createdAt: "asc" },
    select: {
      role: true,
      client: { select: { status: true, services: true, rolePermissions: true } },
    },
  });
  if (!membership || membership.client.status !== "active") return null;
  return {
    permissions: resolveRolePermissions(membership.client.rolePermissions)[
      workspaceRoleOf(membership.role)
    ],
    services: resolveTenantServices(membership.client.services),
  };
}

/** Everything the caller can do, services included. With no workspace there is nothing to hide: the pages
 * say so themselves, and no server function returns or changes anything without one. */
export async function permissionsOf(database: PrismaClient, userId: string): Promise<Permissions> {
  const access = await accessOf(database, userId);
  return access
    ? effectivePermissions(access.permissions, access.services)
    : defaultRolePermissions.user;
}

/**
 * Throws the message the caller sees when their role, or their workspace's services, don't allow `key`.
 * Every tenant server function that reads or changes a feature's data must call this. No workspace is left
 * to the function's own message. `evenIfServiceOff` checks the role alone, for winding down (pausing a
 * campaign) after the service was switched off.
 */
export async function assertPermission(
  database: PrismaClient,
  userId: string,
  key: PermissionKey,
  options: { evenIfServiceOff?: boolean } = {},
): Promise<void> {
  const access = await accessOf(database, userId);
  if (!access) return;
  const services = options.evenIfServiceOff ? resolveTenantServices(null) : access.services;
  const reason = refusalReason(key, access.permissions, services);
  if (reason) throw new Error(reason);
}
