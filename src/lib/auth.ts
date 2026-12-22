import "server-only";

import type { DecodedIdToken } from "firebase-admin/auth";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getAdminAuth } from "./firebase-admin";
import { SESSION_COOKIE_NAME } from "./session";
import { isAdminToken } from "./validation";

// cache(): the admin layout and the page share one verification per request.
export const getAdminSession = cache(async (): Promise<DecodedIdToken | null> => {
  const adminAuth = getAdminAuth();
  if (!adminAuth) return null;

  const cookieStore = await cookies();
  const sessionCookie = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!sessionCookie) return null;

  try {
    const token = await adminAuth.verifySessionCookie(sessionCookie, true);
    return isAdminToken(token) ? token : null;
  } catch {
    return null;
  }
});

// Every admin page calls this before reading data.
export async function requireAdmin(): Promise<DecodedIdToken> {
  const session = await getAdminSession();
  if (!session) redirect("/login");
  return session;
}

// Every admin server action calls this first and stops when it returns an error.
// Redirecting to the login page instead would unmount the form and lose the text
// typed into it, also when the session could only not be verified for a moment.
export async function adminSessionError(): Promise<{ error: string } | null> {
  if (await getAdminSession()) return null;
  return {
    error:
      "Oturumunuz doğrulanamadı. Yeni bir sekmede giriş yapıp bu sayfadan tekrar deneyin.",
  };
}
