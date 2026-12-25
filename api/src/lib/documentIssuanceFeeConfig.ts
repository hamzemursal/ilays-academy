import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

export type BranchDocumentIssuanceFeeConfig = {
  schoolId: string;
  amountCents: number;
  currency: string;
  updatedAt: string | null;
  updatedByUserId: string | null;
  updatedByName: string | null;
};

function configPath(schoolId: string): string {
  const safeSchoolId = schoolId.replace(/[^a-zA-Z0-9_-]/g, "");
  return path.join(process.cwd(), "storage", "school-config", safeSchoolId, "document-issuance-fee.json");
}

/** Read the branch-specific Official Document Issuance Fee configuration (defaults to $0 if unconfigured). */
export async function getBranchDocumentIssuanceFeeConfig(
  schoolId: string,
): Promise<BranchDocumentIssuanceFeeConfig> {
  const filePath = configPath(schoolId);
  try {
    const raw = await readFile(filePath, "utf8");
    const parsed = JSON.parse(raw) as Partial<BranchDocumentIssuanceFeeConfig>;
    return {
      schoolId,
      amountCents: Math.max(0, Number(parsed.amountCents ?? 0) || 0),
      currency: parsed.currency || "USD",
      updatedAt: parsed.updatedAt ?? null,
      updatedByUserId: parsed.updatedByUserId ?? null,
      updatedByName: parsed.updatedByName ?? null,
    };
  } catch {
    return {
      schoolId,
      amountCents: 0,
      currency: "USD",
      updatedAt: null,
      updatedByUserId: null,
      updatedByName: null,
    };
  }
}

/** Atomically persist the branch-specific Official Document Issuance Fee configuration. */
export async function saveBranchDocumentIssuanceFeeConfig(
  config: BranchDocumentIssuanceFeeConfig,
): Promise<BranchDocumentIssuanceFeeConfig> {
  const filePath = configPath(config.schoolId);
  const dir = path.dirname(filePath);
  await mkdir(dir, { recursive: true });
  const tempPath = path.join(dir, `document-issuance-fee.${randomUUID()}.tmp`);
  await writeFile(tempPath, JSON.stringify(config, null, 2), "utf8");
  await rename(tempPath, filePath);
  return config;
}
