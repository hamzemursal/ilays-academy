export interface BranchDetails {
  institution: string;
  branchName: string;
  branchNameSomali: string;
  fullTitle: string;
  fullTitleSomali: string;
  badgeLabel: string;
  cleanCore: string;
}

/**
 * Standardizes institution and branch/campus naming across the platform.
 * In this multi-school system, the institution is one central identity (e.g. "Ilays Academy")
 * and each individual school in the database represents a branch/campus (Laan).
 */
export function formatBranch(rawSchoolName?: string | null, orgName?: string | null): BranchDetails {
  const institution = orgName?.trim() || "Ilays Academy";
  const raw = (rawSchoolName || "").trim();
  const lower = raw.toLowerCase();

  let cleanCore = "";
  if (lower === "swl school" || lower === "swl" || lower.includes("saamalay")) {
    cleanCore = "Saamalay";
  } else if (lower === "sool school" || lower === "sool") {
    cleanCore = "Sool";
  } else if (lower.includes("xaafuun")) {
    cleanCore = "Xaafuun";
  } else if (lower.includes("ilays combined") || lower === "ilays" || lower === "main") {
    cleanCore = "Koowaad";
  } else if (!raw) {
    cleanCore = "Koowaad";
  } else {
    // Strip common redundant suffixes like "secondary school", "primary school", "combined school", "school"
    const stripped = raw
      .replace(/(secondary\s+school|combined\s+school|primary\s+school|\bschool\b)/gi, "")
      .trim();
    cleanCore = stripped || raw;
    cleanCore = cleanCore.charAt(0).toUpperCase() + cleanCore.slice(1);
  }

  const isMain = cleanCore.toLowerCase() === "koowaad" || cleanCore.toLowerCase().includes("main");
  const branchName = isMain
    ? "Main Campus"
    : cleanCore.toLowerCase().includes("branch")
    ? cleanCore
    : `${cleanCore} Branch`;

  const branchNameSomali = isMain
    ? "Laanta Koowaad"
    : cleanCore.toLowerCase().startsWith("laanta")
    ? cleanCore
    : `Laanta ${cleanCore}`;

  return {
    institution,
    branchName,
    branchNameSomali,
    fullTitle: `${institution} — ${branchName}`,
    fullTitleSomali: `${institution} — ${branchNameSomali}`,
    badgeLabel: branchNameSomali,
    cleanCore,
  };
}

