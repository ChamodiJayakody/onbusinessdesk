import { redirect } from "next/navigation";

/** "My work" became the "Assigned to me" tab of Tasks. Old links still work. */
export default function MyWorkPage() {
  redirect("/dashboard/tasks");
}
