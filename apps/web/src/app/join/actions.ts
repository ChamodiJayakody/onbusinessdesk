"use server";

import { acceptInvitation, AppError, verifyJoinCode } from "@obd/application";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { siteUrl } from "@/lib/env";
import { tokenFromInput } from "@/lib/invite-link";
import { roleLabel } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { getDb } from "@/server/db";
import { ACTIVE_ORG_COOKIE } from "@/server/session";

/** What the join form shows: step 1 asks for the link and code, step 2 asks for a new password. */
export type JoinState = {
  step: "check" | "password";
  error?: string;
  message?: string;
  link?: string;
  code?: string;
  orgName?: string;
  role?: string;
  email?: string;
  signInHref?: string;
};

const text = (f: FormData, k: string) => String(f.get(k) ?? "");

/** Step 1: is this link plus code right? Nothing is created yet. */
async function checkJoin(_prev: JoinState, formData: FormData): Promise<JoinState> {
  const link = text(formData, "link").trim();
  const code = text(formData, "code").trim();
  if (!link || !code) {
    return { step: "check", link, code, error: "Enter the invitation link and the access code." };
  }
  const r = await verifyJoinCode(getDb(), tokenFromInput(link), code);
  if (r.status !== "ok") return { step: "check", link, code, error: r.message };
  return {
    step: "password",
    link,
    code,
    orgName: r.orgName,
    role: roleLabel(r.roleKey, r.roleName),
    email: r.email,
  };
}

/**
 * Step 2: the link and code are checked AGAIN (the form is not trusted), then the account is
 * made with the person's own new password, they join the business and go in.
 */
async function join(_prev: JoinState, formData: FormData): Promise<JoinState> {
  const link = text(formData, "link").trim();
  const code = text(formData, "code").trim();
  const password = text(formData, "password");
  const token = tokenFromInput(link);
  const db = getDb();

  const r = await verifyJoinCode(db, token, code);
  if (r.status !== "ok") return { step: "check", link, code, error: r.message };
  const again: JoinState = {
    step: "password",
    link,
    code,
    orgName: r.orgName,
    role: roleLabel(r.roleKey, r.roleName),
    email: r.email,
  };

  const fullName = text(formData, "fullName").trim();
  if (fullName.length < 2 || fullName.length > 80) {
    return { ...again, error: "Enter your full name (2 to 80 characters)." };
  }
  if (password.length < 8) return { ...again, error: "Use a password of at least 8 characters." };
  if (password !== text(formData, "confirm")) {
    return { ...again, error: "The two passwords don't match." };
  }

  const supabase = await createClient();
  const callback = new URL("/auth/callback", siteUrl());
  callback.searchParams.set("next", `/invite?token=${encodeURIComponent(token)}`);
  const { data, error } = await supabase.auth.signUp({
    email: r.email,
    password,
    options: { emailRedirectTo: callback.toString(), data: { full_name: fullName } },
  });
  const signInHref = `/login?next=${encodeURIComponent(`/invite?token=${token}`)}`;
  if (error) {
    const exists = /already|registered|exists/i.test(error.message);
    return {
      ...again,
      error: exists
        ? `${r.email} already has an account. Sign in with it, then enter the code on the invitation page.`
        : error.message,
      ...(exists ? { signInHref } : {}),
    };
  }
  // With "Confirm email" on there is no session yet: they must click the email link first.
  if (!data.session || !data.user?.email) {
    return {
      ...again,
      message:
        "Check your email and click the link to finish. If you already have an account, sign in instead.",
      signInHref,
    };
  }

  try {
    const { orgId } = await acceptInvitation(
      db,
      { userId: data.user.id, email: data.user.email },
      token,
      code,
    );
    (await cookies()).set(ACTIVE_ORG_COOKIE, orgId, { httpOnly: true, sameSite: "lax", path: "/" });
  } catch (e) {
    if (e instanceof AppError) return { ...again, error: e.message, signInHref };
    throw e;
  }
  redirect("/dashboard");
}

/** One action for both steps of the form; the hidden "step" field says which one was submitted. */
export async function joinFlowAction(prev: JoinState, formData: FormData): Promise<JoinState> {
  return text(formData, "step") === "password" ? join(prev, formData) : checkJoin(prev, formData);
}
