import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth-form";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; message?: string; next?: string; mode?: string }>;
}) {
  const { error, message, next, mode } = await searchParams;
  // old links used /login?mode=signup: they now live at /signup
  if (mode === "signup") redirect(next ? `/signup?next=${encodeURIComponent(next)}` : "/signup");
  return <AuthForm mode="signin" error={error} message={message} next={next} />;
}
