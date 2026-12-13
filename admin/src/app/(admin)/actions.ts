"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { SCOPE_COOKIE } from "@/lib/scope";
import { SESSION_COOKIE } from "@/lib/session";

export async function setScope(fd: FormData) {
  (await cookies()).set(SCOPE_COOKIE, String(fd.get("biz") ?? "all"), { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  revalidatePath("/", "layout");
}

export async function logout() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/login");
}
