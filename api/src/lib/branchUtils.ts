export interface ApiBranchDetails {
  institutionName: string;
  branchName: string;
  branchNameSomali: string;
  fullTitle: string;
  fullTitleSomali: string;
  cleanCore: string;
}

export function formatApiBranch(rawSchoolName?: string | null, orgName?: string | null): ApiBranchDetails {
  const institutionName = orgName?.trim() || "Ilays Academy";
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
    institutionName,
    branchName,
    branchNameSomali,
    fullTitle: `${institutionName} — ${branchName}`,
    fullTitleSomali: `${institutionName} — ${branchNameSomali}`,
    cleanCore,
  };
}

