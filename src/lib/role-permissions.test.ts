import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  defaultRolePermissions,
  effectivePermissions,
  permissionInfo,
  permissionKeys,
  refusalReason,
  resolveRolePermissions,
  workspaceRoleOf,
} from "./role-permissions";
import { resolveTenantServices } from "./tenant-services";

const allServices = resolveTenantServices(null);

describe("role permissions", () => {
  it("keeps what each role could do before, for a tenant with nothing stored", () => {
    for (const stored of [null, undefined, {}, [], "x", { admin: 1, user: [] }]) {
      expect(resolveRolePermissions(stored)).toEqual(defaultRolePermissions);
    }
    expect(permissionKeys.every((k) => defaultRolePermissions.admin[k])).toBe(true);
    for (const k of permissionKeys)
      expect(defaultRolePermissions.user[k]).toBe(!permissionInfo[k].changes);
  });

  it("changes only the role and key that were set", () => {
    const roles = resolveRolePermissions({
      admin: { "prompts.delete": false, "prompts.edit": "no" },
      user: { "campaigns.testCall": true },
    });
    expect(roles.admin).toEqual({ ...defaultRolePermissions.admin, "prompts.delete": false });
    expect(roles.user).toEqual({ ...defaultRolePermissions.user, "campaigns.testCall": true });
  });

  it("turns off whatever needs a permission that is off", () => {
    const { admin } = resolveRolePermissions({ admin: { "calls.view": false } });
    expect(admin["calls.export"]).toBe(false);
    expect(admin["calls.recordings"]).toBe(false);
    expect(admin["callbacks.view"]).toBe(true);
  });

  it("never grants past the tenant's services, and says which of the two refused", () => {
    const services = { ...allServices, outbound: false };
    const { admin, user } = defaultRolePermissions;
    expect(effectivePermissions(admin, services)["campaigns.manage"]).toBe(false);
    expect(effectivePermissions(admin, services)["calls.view"]).toBe(true);
    expect(refusalReason("campaigns.manage", admin, services)).toMatch(/isn't enabled/);
    expect(refusalReason("campaigns.manage", user, allServices)).toMatch(/Your role doesn't allow/);
    expect(refusalReason("campaigns.manage", admin, allServices)).toBeNull();
  });

  it("treats only viewers as users", () => {
    expect(["owner", "member", "viewer"].map(workspaceRoleOf)).toEqual(["admin", "admin", "user"]);
  });
});

it("every tenant server function checks a permission", () => {
  // Open to anyone signed in to the workspace, on purpose.
  const open = [
    "getMyPermissions",
    "getWorkspaceServices",
    "getWorkspaceCredits",
    "getVoiceOptions",
  ];
  const lib = path.resolve(process.cwd(), "src/lib");
  const checked: string[] = [];
  const unchecked: string[] = [];
  for (const file of readdirSync(lib).filter((f) => f.endsWith(".functions.ts"))) {
    const source = readFileSync(path.join(lib, file), "utf8");
    for (const part of source.split(/^export const /m).slice(1)) {
      const body = part.split(/^\}\);|^export /m)[0] ?? "";
      if (!body.includes("createServerFn") || !body.includes("requireAuth")) continue;
      const name = part.split(" ")[0]!;
      (/assertPermission\(|permissionsOf\(|authorizeCallFilter\(/.test(body)
        ? checked
        : unchecked
      ).push(name);
    }
  }
  expect(checked.length).toBeGreaterThan(20);
  // getMyPermissions reads permissions itself, so it counts as checked.
  expect(unchecked.filter((name) => !open.includes(name))).toEqual([]);
});
