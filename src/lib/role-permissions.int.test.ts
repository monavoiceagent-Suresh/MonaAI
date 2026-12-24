// Role permissions against a real database: per tenant, per role, and at once.
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db.server";
import { createTenant, deleteTenants, type Tenant } from "@/test/tenant-fixtures";
import { authorizeCallFilter, callFilterSchema } from "@/lib/calls.functions";
import { getRolePermissionsFor, setRolePermissionsFor } from "@/lib/role-permissions.functions";
import { assertPermission, permissionsOf } from "@/lib/role-permissions.server";
import { defaultRolePermissions } from "@/lib/role-permissions";

const ADMIN = randomUUID();
const tenants: Tenant[] = [];
const users: string[] = [];
afterAll(async () => {
  await deleteTenants(db, tenants);
  await db.user.deleteMany({ where: { id: { in: users } } });
});

async function newTenant() {
  const tenant = await createTenant(db);
  tenants.push(tenant);
  const user = await db.user.create({
    data: {
      email: `viewer-${randomUUID()}@example.test`,
      memberships: { create: { clientId: tenant.clientId, role: "viewer" } },
    },
  });
  users.push(user.id);
  return { clientId: tenant.clientId, adminId: tenant.userId, viewerId: user.id };
}
const { admin, user } = defaultRolePermissions;

describe("role permissions", () => {
  it("starts every tenant on the defaults", async () => {
    const t = await newTenant();
    expect(await getRolePermissionsFor(db, t.clientId)).toEqual(defaultRolePermissions);
    expect(await permissionsOf(db, t.adminId)).toEqual(admin);
    expect(await permissionsOf(db, t.viewerId)).toEqual(user);
    await expect(assertPermission(db, t.viewerId, "campaigns.manage")).rejects.toThrow(/Your role/);
  });

  it("applies a change to that tenant's role only, on the next request", async () => {
    const t = await newTenant();
    const other = await newTenant();
    await setRolePermissionsFor(db, ADMIN, {
      clientId: t.clientId,
      permissions: {
        admin: { ...admin, "prompts.delete": false },
        user: { ...user, "campaigns.testCall": true, "calls.view": false },
      },
    });
    await expect(assertPermission(db, t.adminId, "prompts.delete")).rejects.toThrow();
    await expect(assertPermission(db, t.adminId, "prompts.edit")).resolves.toBeUndefined();
    await expect(assertPermission(db, t.viewerId, "campaigns.testCall")).resolves.toBeUndefined();
    await expect(assertPermission(db, t.viewerId, "calls.transcripts")).rejects.toThrow();
    expect(await permissionsOf(db, other.adminId)).toEqual(admin);
    expect(await permissionsOf(db, other.viewerId)).toEqual(user);
  });

  it("lets an admin pause, but not start, once outbound is switched off", async () => {
    const t = await newTenant();
    await db.client.update({ where: { id: t.clientId }, data: { services: { outbound: false } } });
    await expect(assertPermission(db, t.adminId, "campaigns.manage")).rejects.toThrow(
      /isn't enabled/,
    );
    const windDown = { evenIfServiceOff: true };
    await expect(
      assertPermission(db, t.adminId, "campaigns.manage", windDown),
    ).resolves.toBeUndefined();
    await expect(assertPermission(db, t.viewerId, "campaigns.manage", windDown)).rejects.toThrow(
      /Your role/,
    );
  });

  it("doesn't let the callbacks permission reach other calls", async () => {
    const t = await newTenant();
    await setRolePermissionsFor(db, ADMIN, {
      clientId: t.clientId,
      permissions: { admin, user: { ...user, "calls.view": false } },
    });
    const asked = callFilterSchema.parse({ view: "missedCallbacks", outcome: "All" });
    expect((await authorizeCallFilter(db, t.viewerId, asked)).outcome).toBe("Callback");
    await expect(authorizeCallFilter(db, t.viewerId, callFilterSchema.parse({}))).rejects.toThrow(
      /Your role/,
    );
  });

  it("refuses an unknown tenant", async () => {
    await expect(
      setRolePermissionsFor(db, ADMIN, {
        clientId: randomUUID(),
        permissions: defaultRolePermissions,
      }),
    ).rejects.toThrow("Tenant not found.");
  });
});
