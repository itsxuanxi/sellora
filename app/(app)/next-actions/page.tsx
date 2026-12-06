import { redirect } from "next/navigation";

/** Next Actions is now the dashboard's Recommendations section. */
export default function NextActionsPage() {
  redirect("/dashboard/recommendations");
}
