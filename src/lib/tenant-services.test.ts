import { expect, it } from "vitest";
import { resolveTenantServices, tenantServiceKeys } from "./tenant-services";

it("enables every service for a tenant with nothing stored", () => {
  for (const stored of [null, undefined, {}, [], "x"]) {
    const s = resolveTenantServices(stored);
    expect(tenantServiceKeys.every((k) => s[k] === true)).toBe(true);
  }
});

it("only an explicit false turns a service off", () => {
  const s = resolveTenantServices({ inbound: false, recording: 0, outbound: true });
  expect(s.inbound).toBe(false);
  expect(s.recording).toBe(true);
  expect(s.outbound).toBe(true);
});
