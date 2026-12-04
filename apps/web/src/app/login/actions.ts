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

/** Back to the sign-in or create-account page with a message. */
function back(key: "error" | "message", text: string, next: string, signup = false): never {
  const q = new URLSearchParams({ [key]: text });
  if (next) q.set("next", next);
  redirect(`${signup ? "/signup" : "/login"}?${q.toString()}`);
}

export async function signIn(formData: FormData) {
  const { email, password, next } = readForm(formData);
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) back("error", "Email or password is incorrect.", next);
  redirect(next || "/choose");
}

export async function signUp(formData: FormData) {
  const { email, password, next } = readForm(formData);
  const fullName = String(formData.get("fullName") ?? "").trim();
  if (fullName.length < 2 || fullName.length > 80) {
    back("error", "Enter your full name (2 to 80 characters).", next, true);
  }
  if (password.length < 8) back("error", "Use a password of at least 8 characters.", next, true);
  const supabase = await createClient();
  const callback = new URL("/auth/callback", siteUrl());
  if (next) callback.searchParams.set("next", next);
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    // saved with the account, then copied to the app's own user row on first use
    options: { emailRedirectTo: callback.toString(), data: { full_name: fullName } },
  });
  if (error) back("error", error.message, next, true);
  // With "Confirm email" on, there is no session yet: the person must click the email link first.
  if (!data.session)
    back("message", "Check your email and click the link to finish signing up.", next, true);
  redirect(next || "/choose");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/"); // back to the public home page
}
