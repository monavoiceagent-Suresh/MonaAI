import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db.server";
import { createTenant, deleteTenants, type Tenant } from "@/test/tenant-fixtures";
import { createCampaignFor } from "./campaigns.functions";
import { deleteLeadSheetFor, importLeadsFor, listLeadsFor } from "./leads.functions";

const tenants: Tenant[] = [];
afterAll(() => deleteTenants(db, tenants));

async function newTenant() {
  const tenant = await createTenant(db);
  tenants.push(tenant);
  return tenant;
}

const campaignInput = {
  name: "Sheets campaign",
  purpose: "Sales",
  callingStart: "09:00",
  callingEnd: "18:00",
  maxTries: 3,
  retryGapMinutes: 30,
  callbackWindowDays: 3,
  personaKey: "october-14",
  voice: "Voice 8",
  ambience: false,
  creditCap: null,
};

const asha = { name: "Asha", phone: "+919876500001" };
const ravi = { name: "Ravi", phone: "+919876500002" };
const mina = { name: "Mina", phone: "+919876500003" };

async function setup() {
  const tenant = await newTenant();
  const campaign = await createCampaignFor(db, tenant.userId, {
    ...campaignInput,
    sheetName: "first.csv",
    rows: [asha, ravi],
  });
  const { sheets } = await listLeadsFor(db, tenant.userId, campaign.id);
  return { tenant, campaign, sheet: sheets[0]! };
}

describe("lead sheets", () => {
  it("records the file a campaign was created with and each later upload", async () => {
    const { tenant, campaign, sheet } = await setup();
    await importLeadsFor(db, tenant.userId, {
      campaignId: campaign.id,
      sheetName: "second.csv",
      rows: [ravi, mina],
    });

    const { sheets, leads } = await listLeadsFor(db, tenant.userId, campaign.id);
    expect(sheet.fileName).toBe("first.csv");
    expect(sheets.map((s) => s.fileName).sort()).toEqual(["first.csv", "second.csv"]);
    expect(leads).toHaveLength(3);
    expect(leads.filter((l) => l.sheetId === sheet.id)).toHaveLength(2);
  });

  it("keeps no sheet for an upload that added nobody", async () => {
    const { tenant, campaign } = await setup();
    await importLeadsFor(db, tenant.userId, {
      campaignId: campaign.id,
      sheetName: "same.csv",
      rows: [asha],
    });
    expect((await listLeadsFor(db, tenant.userId, campaign.id)).sheets).toHaveLength(1);
  });

  it("adds contacts to an existing sheet, then deletes only that sheet and its contacts", async () => {
    const { tenant, campaign, sheet } = await setup();
    await importLeadsFor(db, tenant.userId, {
      campaignId: campaign.id,
      sheetId: sheet.id,
      rows: [mina],
    });
    await importLeadsFor(db, tenant.userId, {
      campaignId: campaign.id,
      rows: [{ name: "Loose", phone: "+919876500004" }],
    });

    await expect(
      deleteLeadSheetFor(db, tenant.userId, { campaignId: campaign.id, sheetId: sheet.id }),
    ).resolves.toEqual({ deleted: 3 });
    const after = await listLeadsFor(db, tenant.userId, campaign.id);
    expect(after.sheets).toHaveLength(0);
    expect(after.leads.map((l) => l.name)).toEqual(["Loose"]);

    await expect(
      deleteLeadSheetFor(db, tenant.userId, { campaignId: campaign.id, sheetId: null }),
    ).resolves.toEqual({ deleted: 1 });
    expect(await db.lead.count({ where: { campaignId: campaign.id } })).toBe(0);
  });

  it("keeps call history when the called contact is deleted", async () => {
    const { tenant, campaign, sheet } = await setup();
    const lead = await db.lead.findFirstOrThrow({ where: { campaignId: campaign.id } });
    const call = await db.call.create({
      data: { clientId: tenant.clientId, campaignId: campaign.id, leadId: lead.id },
    });
    await deleteLeadSheetFor(db, tenant.userId, { campaignId: campaign.id, sheetId: sheet.id });
    expect(await db.call.findUnique({ where: { id: call.id } })).toMatchObject({ leadId: null });
  });

  it("refuses to delete while calls may still go out", async () => {
    const { tenant, campaign, sheet } = await setup();
    const input = { campaignId: campaign.id, sheetId: sheet.id };

    await db.campaign.update({ where: { id: campaign.id }, data: { status: "Active" } });
    await expect(deleteLeadSheetFor(db, tenant.userId, input)).rejects.toThrow(
      "Pause the campaign",
    );

    await db.campaign.update({ where: { id: campaign.id }, data: { status: "Paused" } });
    await db.voiceEngineJob.create({
      data: { clientId: tenant.clientId, campaignId: campaign.id, status: "pending" },
    });
    await expect(deleteLeadSheetFor(db, tenant.userId, input)).rejects.toThrow("call batch");
    expect(await db.lead.count({ where: { campaignId: campaign.id } })).toBe(2);
  });

  it("does not let another tenant add to or delete a sheet", async () => {
    const { campaign, sheet } = await setup();
    const other = await newTenant();
    const otherCampaign = await createCampaignFor(db, other.userId, campaignInput);

    await expect(
      deleteLeadSheetFor(db, other.userId, { campaignId: campaign.id, sheetId: sheet.id }),
    ).rejects.toThrow("Campaign not found.");
    await expect(
      deleteLeadSheetFor(db, other.userId, { campaignId: otherCampaign.id, sheetId: sheet.id }),
    ).rejects.toThrow("no longer exists");
    await expect(
      importLeadsFor(db, other.userId, {
        campaignId: otherCampaign.id,
        sheetId: sheet.id,
        rows: [
          {
            name: "X",
            phone: `+9198${randomUUID().replace(/\D/g, "").padEnd(8, "1").slice(0, 8)}`,
          },
        ],
      }),
    ).rejects.toThrow("no longer exists");
    expect(await db.lead.count({ where: { sheetId: sheet.id } })).toBe(2);
  });
});
