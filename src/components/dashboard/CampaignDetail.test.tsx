import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Campaign, Lead } from "@/lib/campaigns";
import { CampaignDetail } from "./CampaignDetail";
import { deleteLeadSheet, importLeads } from "@/lib/leads.functions";

vi.mock("@/lib/use-permissions", () => ({
  usePermissions: () => ({ "campaigns.manage": true, "campaigns.leads": true }),
}));
vi.mock("@/lib/tenant-services.functions", () => ({ authorizeLeadExport: vi.fn() }));
vi.mock("@/lib/leads.functions", () => ({
  importLeads: vi.fn().mockResolvedValue({ imported: 1, submitted: 1 }),
  deleteLeadSheet: vi.fn().mockResolvedValue({ deleted: 3 }),
}));
vi.mock("./TestOutboundCallCard", () => ({ TestOutboundCallCard: () => null }));

beforeAll(() => {
  // jsdom lacks what the Radix select calls when it opens.
  Element.prototype.scrollIntoView = () => {};
  Element.prototype.hasPointerCapture = () => false;
});
afterEach(cleanup);

const lead = (n: number, sheetId: string | null): Lead => ({
  id: `lead-${n}`,
  name: `Person ${n}`,
  phone: `+9198765${String(n).padStart(5, "0")}`,
  outcome: "Not called",
  endedBy: "—",
  queue: "Queued",
  lastCall: "—",
  attempts: 0,
  followUp: "—",
  sheetId,
});
const rows = [
  ...Array.from({ length: 57 }, (_, i) => lead(i + 1, "big")),
  ...[58, 59, 60].map((n) => lead(n, "small")),
];
const campaign: Campaign = {
  id: "campaign",
  name: "Test",
  purpose: "Sales",
  status: "Paused",
  created: "2026-12-25",
  leads: rows.length,
  calls: 0,
  minutes: 0,
  interested: 0,
  persona: "p",
  voice: "v",
  voiceId: "",
  voiceModelId: "",
  ambience: false,
  rules: {
    start: "09:00",
    end: "18:00",
    days: "All days",
    maxTries: 3,
    retryGap: 30,
    callbackWindow: 3,
  },
  rows,
};

function open(status: Campaign["status"] = "Paused") {
  render(
    <CampaignDetail
      campaign={{ ...campaign, status }}
      sheets={[
        { id: "big", fileName: "big.csv", createdAt: new Date() },
        { id: "small", fileName: "small.csv", createdAt: new Date() },
      ]}
      onLeadsChanged={() => {}}
      onBack={() => {}}
      onEdit={() => {}}
      onUpdate={() => {}}
    />,
  );
  const tab = screen.getByRole("tab", { name: "Leads" });
  fireEvent.mouseDown(tab);
}
const shownRows = () => within(screen.getByRole("table")).getAllByRole("row").length - 1;

describe("campaign leads tab", () => {
  it("shows 10 rows by default and lets the page size be 50 or 100", async () => {
    open();
    expect(shownRows()).toBe(10);
    expect(screen.getByText("Page 1 of 6")).toBeTruthy();

    for (const [size, shown, pages] of [
      ["50", 50, 2],
      ["100", 60, 1],
    ] as const) {
      fireEvent.keyDown(screen.getByRole("combobox", { name: "Rows per page" }), { key: "Enter" });
      fireEvent.click(await screen.findByRole("option", { name: size }));
      expect(shownRows()).toBe(shown);
      expect(screen.getByText(`Page 1 of ${pages}`)).toBeTruthy();
    }
  });

  it("views one sheet's contacts, even from a later page", () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: "Next leads" }));
    expect(screen.getByText("11–20 of 60")).toBeTruthy();
    const small = screen.getByText("small.csv").closest("li")!;
    fireEvent.click(within(small).getByRole("button", { name: "View" }));
    expect(shownRows()).toBe(3);
    expect(screen.getByText("Page 1 of 1")).toBeTruthy();
  });

  it("deletes a sheet only after confirmation", async () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: "Delete small.csv" }));
    expect(deleteLeadSheet).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() =>
      expect(deleteLeadSheet).toHaveBeenCalledWith({
        data: { campaignId: "campaign", sheetId: "small" },
      }),
    );
  });

  it("adds a typed contact to the chosen sheet", async () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: "Add contacts to small.csv" }));
    fireEvent.change(screen.getByLabelText("Contact 1 phone number"), {
      target: { value: "98765 43210" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add to campaign" }));
    await waitFor(() =>
      expect(importLeads).toHaveBeenCalledWith({
        data: {
          campaignId: "campaign",
          sheetId: "small",
          rows: [{ name: "", phone: "9876543210" }],
        },
      }),
    );
  });

  it("does not allow deleting while the campaign is dialling", () => {
    open("Active");
    const button = screen.getByRole("button", { name: "Delete small.csv" });
    expect((button as HTMLButtonElement).disabled).toBe(true);
  });
});
