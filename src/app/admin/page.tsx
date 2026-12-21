import { redirect } from "next/navigation";
import { ADMIN_HOME } from "@/data/navigation";
import { requireAdmin } from "@/lib/auth";

export default async function AdminDashboard() {
  await requireAdmin();
  redirect(ADMIN_HOME);
}
