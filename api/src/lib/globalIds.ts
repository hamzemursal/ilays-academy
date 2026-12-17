import { type Prisma } from "@prisma/client";

async function nextSeqValue(tx: Prisma.TransactionClient, key: string) {
  const rows = await tx.$queryRaw<Array<{ value: number }>>`
    INSERT INTO "IdSequence" ("id", "value") VALUES (${key}, 1)
    ON CONFLICT ("id") DO UPDATE SET "value" = "IdSequence"."value" + 1
    RETURNING "value"
  `;
  return rows[0].value;
}

/** Generate a globally unique Student permanentId (STU-YY-BAND-NNNNNN), advancing past any legacy org-scoped IDs. */
export async function nextStudentPermanentId(tx: Prisma.TransactionClient, yearMark: string, band: string) {
  const key = `student:global:${yearMark}:${band}`;
  const prefix = `STU-${yearMark}-${band}-`;
  while (true) {
    const seq = await nextSeqValue(tx, key);
    const candidate = `${prefix}${String(seq).padStart(6, "0")}`;
    const exists = await tx.student.findUnique({ where: { permanentId: candidate }, select: { id: true } });
    if (!exists) return candidate;
  }
}

/** Generate a globally unique Guardian publicId (PAR-NNNNN), advancing past any legacy org-scoped IDs. */
export async function nextGuardianPublicId(tx: Prisma.TransactionClient) {
  const key = "guardian:global";
  while (true) {
    const seq = await nextSeqValue(tx, key);
    const candidate = `PAR-${String(seq).padStart(5, "0")}`;
    const exists = await tx.guardian.findUnique({ where: { publicId: candidate }, select: { id: true } });
    if (!exists) return candidate;
  }
}
