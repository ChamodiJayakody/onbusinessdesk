"use server";

import { redirect } from "next/navigation";
import { siteUrl } from "@/lib/env";
import { safeNext } from "@/lib/safe-next";
import { createClient } from "@/lib/supabase/server";

function readForm(formData: FormData) {
  return {
    email: String(formData.get("email") ?? "").trim(),
    password: String(formData.get("password") ?? ""),
    next: safeNext(formData.get("next"), ""),
  };
}

/** Back to the login page with a message, on the same tab (sign in or create account). */
function back(key: "error" | "message", text: string, next: string, signup = false): never {
  const q = new URLSearchParams({ [key]: text });
  if (next) q.set("next", next);
  if (signup) q.set("mode", "signup");
  redirect(`/login?${q.toString()}`);
}

export async function signIn(formData: FormData) {
  const { email, password, next } = readForm(formData);
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) back("error", "Email or password is incorrect.", next);
  redirect(next || "/dashboard");
}

export async function signUp(formData: FormData) {
  const { email, password, next } = readForm(formData);
  if (password.length < 8) back("error", "Use a password of at least 8 characters.", next, true);
  const supabase = await createClient();
  const callback = new URL("/auth/callback", siteUrl());
  if (next) callback.searchParams.set("next", next);
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: callback.toString() },
  });
  if (error) back("error", error.message, next, true);
  // With "Confirm email" on, there is no session yet: the person must click the email link first.
  if (!data.session)
    back("message", "Check your email and click the link to finish signing up.", next);
  redirect(next || "/onboarding");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
