import { randomUUID } from "node:crypto";
import { organizations, withTenant, type Db } from "@obd/db";
import { eq } from "drizzle-orm";
import { AppError } from "./errors";
import { acceptInvitation, inviteMember } from "./invitations";
import { createOrganization, type Actor } from "./organizations";

/** Test-only helpers. Not exported from the package. */

export const person = (name: string): Actor => ({
  userId: randomUUID(),
  email: `${name}-${randomUUID().slice(0, 8)}@test.local`,
});

/** "OK", or the AppError code when the call is refused. */
export const code = (p: Promise<unknown>) =>
  p.then(
    () => "OK",
    (e) => (e instanceof AppError ? e.code : String(e)),
  );

/** A business with an Owner and one person per requested role (10 seats; joining starts no checklist). */
export async function makeTeam<R extends string>(db: Db, ...roles: R[]) {
  const owner = person("owner");
  const org = await createOrganization(db, owner, { name: `Team ${randomUUID().slice(0, 6)}` });
  await withTenant(db, { orgId: org.id, userId: owner.userId }, (tx) =>
    tx
      .update(organizations)
      .set({ seatLimit: 10, onboardingAuto: false })
      .where(eq(organizations.id, org.id)),
  );
  const people = {} as Record<R, Actor>;
  for (const roleKey of roles) {
    const p = person(roleKey);
    const { token } = await inviteMember(db, owner, org.id, { email: p.email, roleKey });
    await acceptInvitation(db, p, token);
    people[roleKey] = p;
  }
  return { orgId: org.id, owner, ...people };
}
