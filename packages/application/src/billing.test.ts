import { createDb, type Db } from "@obd/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getBillingOverview } from "./billing";
import { inviteMember } from "./invitations";
import { code, makeTeam } from "./test-helpers";

const url = process.env.DATABASE_URL_APP;

describe.skipIf(!url)("billing overview", () => {
  let db: Db;
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ db, close } = createDb(url!, { max: 4 }));
  });
  afterAll(async () => {
    await close();
  });

  it("shows the plan, and counts members and pending invitations as used seats", async () => {
    const t = await makeTeam(db, "finance_manager");
    await inviteMember(db, t.owner, t.orgId, { email: "new@test.local", roleKey: "member" });
    const b = await getBillingOverview(db, t.owner, t.orgId);
    expect(b.plan.key).toBe("starter");
    expect(b.seatsUsed).toBe(3); // owner + finance manager + pending invitation
    expect(b.seatLimit).toBe(10); // set by the test helper, like the platform operator would
    expect(b.storageUsedBytes).toBe(0);
    expect(b.storageLimitBytes).toBe(1024 ** 3);
    // Finance managers may see the plan too
    expect((await getBillingOverview(db, t.finance_manager, t.orgId)).plan.name).toBe("Starter");
  });

  it("is hidden from members and other businesses", async () => {
    const t = await makeTeam(db, "member");
    const other = await makeTeam(db);
    expect(await code(getBillingOverview(db, t.member, t.orgId))).toBe("FORBIDDEN");
    expect(await code(getBillingOverview(db, other.owner, t.orgId))).not.toBe("OK");
  });
});
