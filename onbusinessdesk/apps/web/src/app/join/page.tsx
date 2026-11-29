import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthFrame } from "@/components/auth-frame";
import { createClient } from "@/lib/supabase/server";
import { JoinForm } from "./join-form";

/** For a person with no account, joining a business from an invitation: link + code, then a new password. */
export default async function JoinPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  // already signed in: the normal invitation page handles it
  if (data?.claims?.sub) redirect(token ? `/invite?token=${encodeURIComponent(token)}` : "/invite");

  return (
    <AuthFrame>
      <div className="grid gap-5">
        <div>
          <h1 className="text-[22px] font-extrabold tracking-tight">Join your team</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Enter the link and access code you were given, then choose your own password.
          </p>
        </div>
        <JoinForm initialLink={token ?? ""} />
        <p className="text-center text-sm text-muted-foreground">
          Already have an account?{" "}
          <Link href="/login" className="font-semibold text-primary hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </AuthFrame>
  );
}
