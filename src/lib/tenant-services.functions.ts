// Per-tenant service switches. The Super Admin sets them (requireSuperAdmin); a tenant only ever reads its
// own (requireAuth). Enforcement is part of assertPermission (role-permissions.server.ts).
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { PrismaClient } from "@prisma/client";

import { requireAuth, requireSuperAdmin } from "@/lib/auth.server";
import { db } from "@/lib/db.server";
import { assertPermission } from "@/lib/role-permissions.server";
import { stopCampaignDispatch } from "@/lib/campaigns.functions";
import { setInboundNumbersSuspendedForClient } from "@/lib/inbound.functions";
import { getServicesForClient } from "@/lib/tenant-services.server";
import {
  resolveTenantServices,
  tenantServiceKeys,
  type TenantServices,
} from "@/lib/tenant-services";
import { currentWorkspaceClient } from "@/lib/workspace.functions";

export interface SetTenantServicesResult {
  ok: boolean;
  reason?: string;
  services?: TenantServices;
  /** Saved, but the engine could not be updated for these; saving again retries them. */
  inboundFailures: { phone: string; error: string }[];
  campaignFailures: { campaignId: string; name: string; error: string }[];
}

const setServicesSchema = z.object({
  clientId: z.string().uuid(),
  services: z.object(
    Object.fromEntries(tenantServiceKeys.map((k) => [k, z.boolean()])) as Record<
      (typeof tenantServiceKeys)[number],
      z.ZodBoolean
    >,
  ),
});
export type SetTenantServicesInput = z.infer<typeof setServicesSchema>;

export async function getTenantServicesFor(database: PrismaClient, clientId: string) {
  return getServicesForClient(database, clientId);
}

export async function setTenantServicesFor(
  database: PrismaClient,
  superAdminUserId: string,
  input: SetTenantServicesInput,
): Promise<SetTenantServicesResult> {
  const client = await database.client.findUnique({
    where: { id: input.clientId },
    select: { id: true, name: true, status: true, services: true },
  });
  if (!client) return { ok: false, reason: "Tenant not found.", inboundFailures: [], campaignFailures: [] };

  const previous = resolveTenantServices(client.services);
  const services = resolveTenantServices(input.services);
  // A previous save whose engine update failed leaves this flag, so the next save retries it even when no
  // switch changed. Engine calls are otherwise made only for the switches that actually changed.
  const syncPending =
    typeof client.services === "object" &&
    client.services !== null &&
    (client.services as Record<string, unknown>)["syncPending"] === true;
  // Saved first (with the flag set), so the switch is enforced even if the engine step below fails.
  await database.client.update({
    where: { id: client.id },
    data: { services: { ...services, syncPending: true } },
  });

  const inboundFailures: SetTenantServicesResult["inboundFailures"] = [];
  if (syncPending || services.inbound !== previous.inbound) {
    // A suspended tenant's numbers stay off whatever the inbound switch says.
    const outcomes = await setInboundNumbersSuspendedForClient(
      database,
      client.id,
      !services.inbound || client.status === "suspended",
    );
    for (const o of outcomes) if (!o.ok) inboundFailures.push({ phone: o.phone, error: o.error ?? "Unknown error" });
  }

  const campaignFailures: SetTenantServicesResult["campaignFailures"] = [];
  if (!services.outbound && (syncPending || previous.outbound)) {
    // Same stop-then-pause the Super Admin suspension performs; calls already connected finish.
    const active = await database.campaign.findMany({
      where: { clientId: client.id, status: "Active" },
      select: { id: true, name: true },
    });
    for (const campaign of active) {
      try {
        await stopCampaignDispatch(database, { campaignId: campaign.id, clientId: client.id });
        await database.campaign.updateMany({
          where: { id: campaign.id, clientId: client.id, status: "Active" },
          data: { status: "Paused" },
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : "Could not reach the voice engine.";
        console.error(`[super-admin] couldn't stop campaign ${campaign.id} for outbound off: ${message}`);
        campaignFailures.push({ campaignId: campaign.id, name: campaign.name, error: message });
      }
    }
  }

  await database.client.update({
    where: { id: client.id },
    data: {
      services: { ...services, syncPending: inboundFailures.length + campaignFailures.length > 0 },
    },
  });

  console.log(
    `[super-admin] tenant services: client=${client.id} by=${superAdminUserId} ` +
      tenantServiceKeys.map((k) => `${k}=${services[k]}`).join(" "),
  );
  return { ok: true, services, inboundFailures, campaignFailures };
}

/** The caller's own workspace's services (everything on if they have no workspace — pages refuse that themselves). */
export async function getWorkspaceServicesFor(
  database: PrismaClient,
  userId: string,
): Promise<TenantServices> {
  const client = await currentWorkspaceClient(database, userId);
  return client ? getServicesForClient(database, client.id) : resolveTenantServices(null);
}

export const getTenantServices = createServerFn({ method: "GET" })
  .middleware([requireSuperAdmin])
  .validator(z.object({ clientId: z.string().uuid() }))
  .handler(({ data }) => getTenantServicesFor(db, data.clientId));

export const setTenantServices = createServerFn({ method: "POST" })
  .middleware([requireSuperAdmin])
  .validator(setServicesSchema)
  .handler(({ context, data }) => setTenantServicesFor(db, context.userId, data));

/** Checked by the browser just before it builds a lead CSV, so a switch changed since the page loaded
 * (or a stale cached copy of the services) cannot let an export through. */
export const authorizeLeadExport = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .handler(async ({ context }) => {
    await assertPermission(db, context.userId, "campaigns.export");
    return { ok: true as const };
  });

export const getWorkspaceServices = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .handler(({ context }) => getWorkspaceServicesFor(db, context.userId));
