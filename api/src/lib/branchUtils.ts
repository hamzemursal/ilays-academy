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

export interface BranchContactPayload {
  id: string;
  publicId: string | null;
  name: string;
  branchName: string;
  branchNameSomali: string;
  institutionName: string;
  displayName: string;
  location: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
}

/**
 * Formats a School record into a safe, consistent branch contact payload for portals.
 */
export function serializeBranchContact(school: {
  id: string;
  publicId?: string | null;
  name: string;
  address?: string | null;
  contactPhone?: string | null;
  contactEmail?: string | null;
  organization?: { name?: string | null } | null;
  adminSchools?: Array<{
    admin?: {
      user?: { email?: string | null; phone?: string | null } | null;
      employee?: { phone?: string | null } | null;
    } | null;
  }>;
}): BranchContactPayload {
  const details = formatApiBranch(school.name, school.organization?.name);
  const activeAdmin = school.adminSchools?.[0]?.admin;
  const adminPhone = activeAdmin?.user?.phone?.trim() || activeAdmin?.employee?.phone?.trim() || null;
  const adminEmail = activeAdmin?.user?.email?.trim() || null;
  return {
    id: school.id,
    publicId: school.publicId ?? null,
    name: school.name,
    branchName: details.branchName,
    branchNameSomali: details.branchNameSomali,
    institutionName: details.institutionName,
    displayName: details.fullTitleSomali,
    location: school.address?.trim() || null,
    contactPhone: school.contactPhone?.trim() || adminPhone,
    contactEmail: school.contactEmail?.trim() || adminEmail,
  };
}


