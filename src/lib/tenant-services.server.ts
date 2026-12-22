// Reading and enforcing a tenant's service switches. Kept free of inbound/campaign imports so those
// modules can call assertServiceEnabled without an import cycle.
import type { PrismaClient } from "@prisma/client";

import {
  resolveTenantServices,
  tenantServiceInfo,
  type TenantServiceKey,
  type TenantServices,
} from "@/lib/tenant-services";
import { currentWorkspaceClient } from "@/lib/workspace.functions";

export async function getServicesForClient(
  database: PrismaClient,
  clientId: string,
): Promise<TenantServices> {
  const row = await database.client.findUnique({
    where: { id: clientId },
    select: { services: true },
  });
  return resolveTenantServices(row?.services);
}

/** Whether the caller's workspace has this service. No workspace -> false (callers already refuse that). */
export async function isServiceEnabled(
  database: PrismaClient,
  userId: string,
  key: TenantServiceKey,
): Promise<boolean> {
  const client = await currentWorkspaceClient(database, userId);
  if (!client) return false;
  return (await getServicesForClient(database, client.id))[key];
}

/** Throws the message the tenant sees when Super Admin has not enabled the service. */
export async function assertServiceEnabled(
  database: PrismaClient,
  userId: string,
  key: TenantServiceKey,
): Promise<void> {
  const client = await currentWorkspaceClient(database, userId);
  // Leave "no workspace" to the function's own existing message.
  if (!client) return;
  if (!(await getServicesForClient(database, client.id))[key]) {
    throw new Error(
      `${tenantServiceInfo[key].label} isn't enabled for your workspace. Contact your administrator.`,
    );
  }
}
