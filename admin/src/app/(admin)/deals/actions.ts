"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db, schema } from "@/lib/db";
import { DEAL_STAGES } from "@/lib/schema";
import { num, req, str, toCents } from "@/lib/util";

type Stage = (typeof DEAL_STAGES)[number];

export async function createDeal(fd: FormData) {
  await db.insert(schema.deals).values({
    businessId: Number(req(fd, "businessId")),
    title: req(fd, "title"),
    clientId: num(fd, "clientId"),
    valueCents: toCents(fd.get("value")),
    stage: (str(fd, "stage") ?? "lead") as Stage,
    source: str(fd, "source"),
    expectedClose: str(fd, "expectedClose"),
    notes: str(fd, "notes"),
  });
  revalidatePath("/deals");
}

export async function updateDeal(id: number, fd: FormData) {
  await db.update(schema.deals).set({
    title: req(fd, "title"),
    clientId: num(fd, "clientId"),
    valueCents: toCents(fd.get("value")),
    stage: req(fd, "stage") as Stage,
    source: str(fd, "source"),
    expectedClose: str(fd, "expectedClose"),
    notes: str(fd, "notes"),
  }).where(eq(schema.deals.id, id));
  revalidatePath("/deals");
}

export async function moveDeal(id: number, fd: FormData) {
  await db.update(schema.deals).set({ stage: req(fd, "stage") as Stage }).where(eq(schema.deals.id, id));
  revalidatePath("/deals");
}

export async function deleteDeal(id: number) {
  await db.delete(schema.deals).where(eq(schema.deals.id, id));
  revalidatePath("/deals");
}
