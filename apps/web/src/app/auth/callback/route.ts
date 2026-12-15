import { NextResponse, type NextRequest } from "next/server";
import { safeNext } from "@/lib/safe-next";
import { createClient } from "@/lib/supabase/server";

/** Links in sign-up and email-change confirmation emails land here with a one-time code. */
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const next = safeNext(request.nextUrl.searchParams.get("next"), "/choose");
  const url = request.nextUrl.clone();
  url.search = "";
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(next, request.nextUrl.origin));
  }
  // an email change confirmed from one address while the other still has to be confirmed
  // comes back without a code: send them to their profile, which says what is left to do
  if (next.startsWith("/dashboard/profile"))
    return NextResponse.redirect(new URL("/dashboard/profile?email=half", request.nextUrl.origin));
  url.pathname = "/login";
  url.searchParams.set("error", "That link has expired. Please sign in or sign up again.");
  return NextResponse.redirect(url);
}
