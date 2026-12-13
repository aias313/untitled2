import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { timingSafeEqual, createHash } from "node:crypto";
import { SESSION_COOKIE, createSession } from "@/lib/session";

async function login(fd: FormData) {
  "use server";
  const expected = process.env.ADMIN_PASSWORD;
  const given = String(fd.get("password") ?? "");
  const next = String(fd.get("next") ?? "/");
  const h = (s: string) => createHash("sha256").update(s).digest();
  if (!expected || !timingSafeEqual(h(given), h(expected))) redirect(`/login?error=1&next=${encodeURIComponent(next)}`);
  (await cookies()).set(SESSION_COOKIE, await createSession(), {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 30,
  });
  redirect(next.startsWith("/") && !next.startsWith("//") ? next : "/");
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; next?: string }> }) {
  const { error, next } = await searchParams;
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <form action={login} className="card w-full max-w-sm space-y-4 p-6">
        <div>
          <h1>Business Admin</h1>
          <p className="mt-1 text-sm text-muted">Sign in to continue.</p>
        </div>
        <input type="hidden" name="next" value={next ?? "/"} />
        <input type="password" name="password" className="input" placeholder="Password" autoFocus required />
        {error && <p className="text-sm text-red-700">Wrong password.</p>}
        <button className="btn w-full">Sign in</button>
      </form>
    </main>
  );
}
