import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { LevelCode } from "@prisma/client";

export type BranchExitFeeConfig = {
  schoolId: string;
  primaryExitFeeCents: number;
  secondaryExitFeeCents: number;
  currency: string;
  updatedAt: string | null;
  updatedByUserId: string | null;
  updatedByName: string | null;
};

export function isSecondaryLevel(level: LevelCode | string): boolean {
  return String(level).startsWith("FORM_");
}

function configPath(schoolId: string): string {
  const safeSchoolId = schoolId.replace(/[^a-zA-Z0-9_-]/g, "");
  return path.join(process.cwd(), "storage", "school-config", safeSchoolId, "exit-fee.json");
}

export async function getBranchExitFeeConfig(schoolId: string): Promise<BranchExitFeeConfig> {
  const filePath = configPath(schoolId);
  try {
    const raw = await readFile(filePath, "utf8");
    const parsed = JSON.parse(raw) as Partial<BranchExitFeeConfig>;
    return {
      schoolId,
      primaryExitFeeCents: Math.max(0, Number(parsed.primaryExitFeeCents ?? 0) || 0),
      secondaryExitFeeCents: Math.max(0, Number(parsed.secondaryExitFeeCents ?? 0) || 0),
      currency: parsed.currency || "USD",
      updatedAt: parsed.updatedAt ?? null,
      updatedByUserId: parsed.updatedByUserId ?? null,
      updatedByName: parsed.updatedByName ?? null,
    };
  } catch {
    return {
      schoolId,
      primaryExitFeeCents: 0,
      secondaryExitFeeCents: 0,
      currency: "USD",
      updatedAt: null,
      updatedByUserId: null,
      updatedByName: null,
    };
  }
}

export async function saveBranchExitFeeConfig(config: BranchExitFeeConfig): Promise<BranchExitFeeConfig> {
  const filePath = configPath(config.schoolId);
  const dir = path.dirname(filePath);
  await mkdir(dir, { recursive: true });
  const tempPath = path.join(dir, `exit-fee.${randomUUID()}.tmp`);
  await writeFile(tempPath, JSON.stringify(config, null, 2), "utf8");
  await rename(tempPath, filePath);
  return config;
}

export function resolveStandardExitFeeCents(config: BranchExitFeeConfig, level: LevelCode | string): number {
  return isSecondaryLevel(level) ? config.secondaryExitFeeCents : config.primaryExitFeeCents;
}
