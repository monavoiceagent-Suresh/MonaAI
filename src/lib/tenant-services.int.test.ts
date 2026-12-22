// Per-tenant service switches: defaults, server-side refusal, and engine reconciliation with retry.
import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db.server";
import { createTenant, deleteTenants, type Tenant } from "@/test/tenant-fixtures";
import { getTenantServicesFor, setTenantServicesFor } from "@/lib/tenant-services.functions";
import { assertServiceEnabled } from "@/lib/tenant-services.server";
import { cancelEngineJob } from "@/lib/voice-engine/client";
import { tenantServiceKeys, type TenantServices } from "@/lib/tenant-services";

vi.mock("@/lib/voice-engine/client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/voice-engine/client")>(
    "@/lib/voice-engine/client",
  );
  return { ...actual, cancelEngineJob: vi.fn(), publishInboundRoute: vi.fn() };
});

const ADMIN = randomUUID();
const tenants: Tenant[] = [];
afterAll(() => deleteTenants(db, tenants));
beforeEach(() => vi.mocked(cancelEngineJob).mockReset());

const allOn = Object.fromEntries(tenantServiceKeys.map((k) => [k, true])) as TenantServices;

async function newTenant() {
  const t = await createTenant(db);
  tenants.push(t);
  return t;
}

describe("tenant services", () => {
  it("has every service on for a tenant that never had them set", async () => {
    const t = await newTenant();
    expect(await getTenantServicesFor(db, t.clientId)).toEqual(allOn);
    await expect(assertServiceEnabled(db, t.userId, "recording")).resolves.toBeUndefined();
  });

  it("refuses a switched-off service for that tenant only", async () => {
    const off = await newTenant();
    const on = await newTenant();
    const result = await setTenantServicesFor(db, ADMIN, {
      clientId: off.clientId,
      services: { ...allOn, personaBuilder: false },
    });
    expect(result.ok).toBe(true);
    await expect(assertServiceEnabled(db, off.userId, "personaBuilder")).rejects.toThrow(
      /isn't enabled for your workspace/,
    );
    await expect(assertServiceEnabled(db, off.userId, "inbound")).resolves.toBeUndefined();
    await expect(assertServiceEnabled(db, on.userId, "personaBuilder")).resolves.toBeUndefined();
  });

  it("pauses active campaigns when outbound is turned off, and reports an engine failure", async () => {
    const t = await newTenant();
    const campaign = await db.campaign.create({
      data: { clientId: t.clientId, name: "Running", status: "Active" },
    });
    await db.voiceEngineJob.create({
      data: { clientId: t.clientId, campaignId: campaign.id, status: "running", engineJobId: randomUUID() },
    });
    vi.mocked(cancelEngineJob).mockRejectedValue(new Error("engine down"));

    const failed = await setTenantServicesFor(db, ADMIN, {
      clientId: t.clientId,
      services: { ...allOn, outbound: false },
    });
    expect(failed.campaignFailures).toHaveLength(1);
    expect((await db.campaign.findUnique({ where: { id: campaign.id } }))?.status).toBe("Active");
    // The switch is enforced even though the engine step failed.
    await expect(assertServiceEnabled(db, t.userId, "outbound")).rejects.toThrow();

    // Saving the same switches again retries only what failed.
    vi.mocked(cancelEngineJob).mockResolvedValue({ status: "cancelled" });
    const retried = await setTenantServicesFor(db, ADMIN, {
      clientId: t.clientId,
      services: { ...allOn, outbound: false },
    });
    expect(retried.campaignFailures).toEqual([]);
    expect((await db.campaign.findUnique({ where: { id: campaign.id } }))?.status).toBe("Paused");

    // Now settled: an unrelated change makes no engine call.
    vi.mocked(cancelEngineJob).mockClear();
    await setTenantServicesFor(db, ADMIN, {
      clientId: t.clientId,
      services: { ...allOn, outbound: false, recording: false },
    });
    expect(cancelEngineJob).not.toHaveBeenCalled();
  });
});
