import { env } from "cloudflare:workers";
import { isAdminAuthenticated } from "@/lib/auth";
import { AdminDashboard } from "@/components/AdminDashboard";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const workerEnv = env as unknown as Record<string, any>;
  const authenticated = await isAdminAuthenticated(workerEnv);
  return <AdminDashboard initialAuthenticated={authenticated} />;
}
