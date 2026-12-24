// Reading a tenant's service switches. Enforced through role permissions: see role-permissions.server.ts.
import type { PrismaClient } from "@prisma/client";

import { resolveTenantServices, type TenantServices } from "@/lib/tenant-services";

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
