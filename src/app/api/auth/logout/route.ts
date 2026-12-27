import { destroySession } from "@/lib/auth";
import { apiError, json } from "@/lib/api";
import { isSameOrigin } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return apiError("Cross-origin request blocked", 403);
  await destroySession();
  return json({ ok: true });
}
