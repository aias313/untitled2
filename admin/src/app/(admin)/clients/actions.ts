"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, schema } from "@/lib/db";
import { req, str } from "@/lib/util";

function fields(fd: FormData) {
  return {
    name: req(fd, "name"),
    email: str(fd, "email"),
    phone: str(fd, "phone"),
    website: str(fd, "website"),
    address: str(fd, "address"),
    status: (str(fd, "status") ?? "active") as "lead" | "active" | "past",
    notes: str(fd, "notes"),
  };
}

export async function createClient(fd: FormData) {
  const [c] = await db.insert(schema.clients).values({ businessId: Number(req(fd, "businessId")), ...fields(fd) }).returning();
  redirect(`/clients/${c.id}`);
}

export async function updateClient(id: number, fd: FormData) {
  await db.update(schema.clients).set(fields(fd)).where(eq(schema.clients.id, id));
  revalidatePath(`/clients/${id}`);
}

export async function deleteClient(id: number) {
  await db.delete(schema.clients).where(eq(schema.clients.id, id));
  redirect("/clients");
}
