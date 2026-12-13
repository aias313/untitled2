"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, schema } from "@/lib/db";
import { num, req, str } from "@/lib/util";

function fields(fd: FormData) {
  return {
    name: req(fd, "name"), shortName: req(fd, "shortName"), color: str(fd, "color") ?? "#2E5E96",
    legalName: str(fd, "legalName"), address: str(fd, "address"), email: str(fd, "email"), phone: str(fd, "phone"),
    website: str(fd, "website"), taxNumber: str(fd, "taxNumber"), currency: str(fd, "currency") ?? "CAD",
    defaultTaxRate: num(fd, "defaultTaxRate") ?? 0, taxLabel: str(fd, "taxLabel") ?? "HST",
    invoicePrefix: str(fd, "invoicePrefix") ?? "", nextInvoiceNumber: num(fd, "nextInvoiceNumber") ?? 1001,
    paymentTermsDays: num(fd, "paymentTermsDays") ?? 30, invoiceNotes: str(fd, "invoiceNotes"), logoUrl: str(fd, "logoUrl"),
    senderName: str(fd, "senderName"), senderEmail: str(fd, "senderEmail"), replyTo: str(fd, "replyTo"),
  };
}

export async function createBusiness(fd: FormData) {
  const [b] = await db.insert(schema.businesses).values(fields(fd)).returning();
  redirect(`/settings/${b.id}`);
}

export async function updateBusiness(id: number, fd: FormData) {
  await db.update(schema.businesses).set(fields(fd)).where(eq(schema.businesses.id, id));
  revalidatePath("/", "layout");
}

export async function deleteBusiness(id: number) {
  await db.delete(schema.businesses).where(eq(schema.businesses.id, id));
  redirect("/settings");
}

export async function addCategory(fd: FormData) {
  await db.insert(schema.categories).values({ name: req(fd, "name"), kind: req(fd, "kind") as "income" | "expense" });
  revalidatePath("/settings");
}
