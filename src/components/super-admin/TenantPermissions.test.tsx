import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { TenantPermissions } from "./TenantPermissions";
import { defaultRolePermissions } from "@/lib/role-permissions";
import { getRolePermissions, setRolePermissions } from "@/lib/role-permissions.functions";
import { getTenantServices } from "@/lib/tenant-services.functions";
import { resolveTenantServices } from "@/lib/tenant-services";

vi.mock("@/lib/role-permissions.functions", () => ({
  getRolePermissions: vi.fn(),
  setRolePermissions: vi.fn(),
}));
vi.mock("@/lib/tenant-services.functions", () => ({ getTenantServices: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
afterEach(cleanup);

it("edits each role separately, switches off what depends on a view, and saves both roles", async () => {
  vi.mocked(getRolePermissions).mockResolvedValue(defaultRolePermissions);
  vi.mocked(getTenantServices).mockResolvedValue(resolveTenantServices({ recording: false }));
  vi.mocked(setRolePermissions).mockImplementation(((input: { data: { permissions: unknown } }) =>
    Promise.resolve(input.data.permissions)) as never);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TenantPermissions clientId="tenant" />
    </QueryClientProvider>,
  );
  const slow = { timeout: 10_000 };
  const toggle = (name: string) => screen.getByLabelText(name);
  await screen.findByLabelText("User: Place test calls", {}, slow);
  await screen.findByText(/Call recording is off for this tenant/, {}, slow);
  const save = screen.getByText("Save permissions");
  expect(save.hasAttribute("disabled")).toBe(true);

  fireEvent.click(toggle("User: Place test calls"));
  fireEvent.click(toggle("User: See call history and summaries"));
  expect(toggle("User: Read transcripts").getAttribute("aria-checked")).toBe("false");
  expect(toggle("User: Read transcripts").hasAttribute("disabled")).toBe(true);
  expect(toggle("Admin: Read transcripts").getAttribute("aria-checked")).toBe("true");

  fireEvent.click(save);
  await waitFor(() => expect(setRolePermissions).toHaveBeenCalledTimes(1));
  const sent = vi.mocked(setRolePermissions).mock.calls[0]![0].data;
  expect(sent.clientId).toBe("tenant");
  expect(sent.permissions.admin).toEqual(defaultRolePermissions.admin);
  expect(sent.permissions.user).toMatchObject({
    "campaigns.testCall": true,
    "calls.view": false,
    "calls.export": false,
  });
}, 20_000);
