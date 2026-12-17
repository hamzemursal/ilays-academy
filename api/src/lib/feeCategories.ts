export const ACADEMIC_MONTHS = [
  "JULY",
  "AUGUST",
  "SEPTEMBER",
  "OCTOBER",
  "NOVEMBER",
  "DECEMBER",
  "JANUARY",
  "FEBRUARY",
  "MARCH",
  "APRIL",
  "MAY",
  "JUNE",
] as const;

export type AcademicMonth = (typeof ACADEMIC_MONTHS)[number];

export function formatFeeCategoryLabel(type: string): string {
  switch (type) {
    case "TUITION":
      return "Tuition Fee";
    case "REGISTRATION":
      return "Admission Fee";
    case "EXAM":
      return "Examination Fee";
    case "DISCIPLINARY_FINE":
      return "Disciplinary Fine";
    case "EXTERNAL_TRANSFER":
      return "External Transfer Fee";
    case "TRANSPORT":
      return "Transport Fee";
    case "UNIFORM":
      return "Uniform Fee";
    case "BOOKS":
      return "Books Fee";
    case "OTHER":
    default:
      return "Other Fees";
  }
}

export function normalizeCanonicalFeeCategory(type: string): string {
  switch (type) {
    case "TUITION":
    case "REGISTRATION":
    case "EXAM":
    case "DISCIPLINARY_FINE":
    case "EXTERNAL_TRANSFER":
      return type;
    default:
      return "OTHER";
  }
}
