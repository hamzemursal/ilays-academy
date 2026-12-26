import { randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import PDFDocument from "pdfkit";
import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  ImageRun,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";
import { getBrandingAssetBuffer } from "./branding.js";
import { levelLabel } from "./levels.js";
import { prisma } from "./prisma.js";

export const OFFICIAL_DOCUMENT_TYPES = [
  "TRANSFER_CERTIFICATE",
  "ACADEMIC_TRANSCRIPT",
  "FULL_ACADEMIC_HISTORY",
  "CURRENT_YEAR_REPORT",
  "RECOMMENDATION_LETTER",
  "CHARACTER_CERTIFICATE",
  "CLEARANCE_CERTIFICATE",
] as const;

export type OfficialDocumentType = (typeof OFFICIAL_DOCUMENT_TYPES)[number];

export const DOCUMENT_TYPE_LABELS: Record<OfficialDocumentType, { title: string; prefix: string; subtitle: string }> = {
  TRANSFER_CERTIFICATE: {
    title: "OFFICIAL TRANSFER CERTIFICATE",
    prefix: "TC",
    subtitle: "Issued under the Authority of the Office of the School Registrar",
  },
  ACADEMIC_TRANSCRIPT: {
    title: "STUDENT SUMMATIVE REPORT — ACADEMIC TRANSCRIPT",
    prefix: "TRN",
    subtitle: "Certified Record of Published Term & Annual Examinations",
  },
  FULL_ACADEMIC_HISTORY: {
    title: "STUDENT SUMMATIVE REPORT — FULL ACADEMIC HISTORY",
    prefix: "HIS",
    subtitle: "Multi-Year Institutional Academic Progression & Published Results",
  },
  CURRENT_YEAR_REPORT: {
    title: "CURRENT ACADEMIC YEAR REPORT",
    prefix: "RPT",
    subtitle: "Official Current-Year Enrollment & Published Term Standing",
  },
  RECOMMENDATION_LETTER: {
    title: "OFFICIAL LETTER OF RECOMMENDATION",
    prefix: "REC",
    subtitle: "Academic & Character Endorsement from Ilays Educational Academy",
  },
  CHARACTER_CERTIFICATE: {
    title: "OFFICIAL CHARACTER & CONDUCT CERTIFICATE",
    prefix: "CHR",
    subtitle: "Certification of Student Discipline, Integrity & School Citizenship",
  },
  CLEARANCE_CERTIFICATE: {
    title: "OFFICIAL SCHOOL CLEARANCE CERTIFICATE",
    prefix: "CLR",
    subtitle: "Verification of Financial, Academic & Institutional Clearance",
  },
};

export type PublishedTermSummary = {
  term: "TERM_1" | "TERM_2";
  label: string;
  published: boolean;
  average: number | null;
  obtained: number;
  possible: number;
  subjects: Array<{
    subject: string;
    marks: number | null;
    maxMarks: number;
    percentage: number | null;
    isAbsent: boolean;
  }>;
};

export type VerifiedAcademicYearRecord = {
  enrollmentId: string;
  academicYearId: string;
  academicYearName: string;
  isCurrentYear: boolean;
  schoolName: string;
  classLevel: string;
  classLabel: string;
  sectionName: string | null;
  enrollmentStatus: string;
  rollNumber: number | null;
  studentNumber: string | null;
  term1: PublishedTermSummary;
  term2: PublishedTermSummary;
  annualAverage: number | null;
};

export type VerifiedStudentDocumentContext = {
  school: {
    id: string;
    name: string;
    code: string;
    address: string | null;
    contactPhone: string | null;
    contactEmail: string | null;
  };
  student: {
    id: string;
    permanentId: string;
    secondaryPermanentId: string | null;
    fullName: string;
    fatherName?: string;
    motherName?: string | null;
    placeOfBirth?: string | null;
    gender: string | null;
    dateOfBirth: string | null;
    status: string;
    guardianName: string | null;
    guardianPhone: string | null;
    guardianRelationship: string | null;
  };
  currentEnrollment: VerifiedAcademicYearRecord | null;
  academicHistory: VerifiedAcademicYearRecord[];
  financialClearance: {
    totalInvoiced: number;
    totalPaid: number;
    outstandingBalance: number;
    isCleared: boolean;
  };
};

export type EditableDocumentFields = {
  recipientName: string;
  salutation: string;
  openingParagraph: string;
  bodyParagraph: string;
  closingParagraph: string;
  conductRemarks: string;
  destinationSchool: string;
  transferReason: string;
  signatoryName: string;
  signatoryTitle: string;
  motherName?: string;
  fatherName?: string;
  placeOfBirth?: string;
  dateOfBirth?: string;
  textAlign?: "left" | "center" | "right" | "justify";
  fontSize?: "sm" | "md" | "lg";
};

export type RichTextRun = {
  text: string;
  bold?: boolean;
  italic?: boolean;
  color?: string;
};

/** Parse lightweight inline formatting (**bold**, *italic*, [color=#HEX]...[/color]) safely. */
export function parseRichTextRuns(input: string): RichTextRun[] {
  if (!input) return [];
  const tokenRegex = /(\*\*[^*]+\*\*|\*[^*]+\*|\[color=(#[0-9a-fA-F]{6})\][\s\S]*?\[\/color\])/g;
  const runs: RichTextRun[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(input)) !== null) {
    if (match.index > lastIndex) {
      runs.push({ text: input.slice(lastIndex, match.index) });
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      runs.push({ text: token.slice(2, -2), bold: true });
    } else if (token.startsWith("*") && token.endsWith("*")) {
      runs.push({ text: token.slice(1, -1), italic: true });
    } else if (token.startsWith("[color=")) {
      const hex = match[2];
      const inner = token.replace(/^\[color=#[0-9a-fA-F]{6}\]/, "").replace(/\[\/color\]$/, "");
      const innerRuns = parseRichTextRuns(inner).map((r) => ({ ...r, color: r.color || hex }));
      runs.push(...innerRuns);
    }
    lastIndex = match.index + token.length;
  }
  if (lastIndex < input.length) {
    runs.push({ text: input.slice(lastIndex) });
  }
  return runs;
}

export type OfficialDocumentVersionEntry = {
  version: number;
  status: "DRAFT" | "APPROVED";
  updatedAt: string;
  updatedByName: string;
  approvedAt?: string | null;
  approvedByName?: string | null;
  pdfFile?: string | null;
  docxFile?: string | null;
};

export type DuplicateCopyRecord = {
  id: string;
  duplicateNumber: string;
  originalDocumentNumber: string;
  originalApprovedAt: string;
  duplicateIssuedAt: string;
  operatorUserId: string;
  operatorName: string;
  reason: string;
  feeMode: "NONE" | "FULL_FEE" | "PARTIAL_WAIVER" | "FULL_WAIVER" | "CUSTOM_FEE";
  feeId: string | null;
  invoiceNumber: string | null;
  feeAmountCents: number;
  discountCents: number;
  feeWaived: boolean;
  feeReason: string | null;
  pdfFile: string;
  docxFile: string;
};

export type OfficialDocumentManifest = {
  id: string;
  schoolId: string;
  studentId: string;
  enrollmentId: string | null;
  documentType: OfficialDocumentType;
  documentNumber: string;
  status: "DRAFT" | "APPROVED";
  version: number;
  editableFields: EditableDocumentFields;
  snapshot: VerifiedStudentDocumentContext;
  versions: OfficialDocumentVersionEntry[];
  duplicates?: DuplicateCopyRecord[];
  createdByUserId: string;
  createdByName: string;
  approvedByUserId: string | null;
  approvedByName: string | null;
  approvedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

const INSTITUTION_NAME = "Ilays Educational Academy";

const BRAND = {
  navy: "#2B4C9B",
  navyDark: "#1E3A8A",
  crimson: "#C83232",
  mint: "#B9DFB0",
  mintLight: "#EDF7EA",
  teal: "#2B4C9B",
  gold: "#E2E8F0",
  lightGrey: "#F8FAFC",
  white: "#FFFFFF",
  ink: "#0F172A",
  slate700: "#334155",
  slate500: "#475569",
  border: "#94A3B8",
  gridBorder: "#334155",
};

function docStorageDir(schoolId: string, studentId: string, docId: string) {
  return path.join(process.cwd(), "storage", "official-documents", schoolId, studentId, docId);
}

function studentDocsRoot(schoolId: string, studentId: string) {
  return path.join(process.cwd(), "storage", "official-documents", schoolId, studentId);
}

function formatHumanDate(val?: string | Date | null): string {
  if (!val) return "N/A";
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
}

function computeStanding(pct: number | null): string {
  if (pct == null) return "N/A";
  if (pct >= 90) return "Excellent (A+)";
  if (pct >= 80) return "Very Good (A)";
  if (pct >= 70) return "Good (B)";
  if (pct >= 60) return "Satisfactory (C)";
  if (pct >= 50) return "Pass (D)";
  return "Needs Improvement (F)";
}

export async function loadVerifiedStudentDocumentContext(
  schoolId: string,
  studentId: string,
): Promise<VerifiedStudentDocumentContext | null> {
  const school = await prisma.school.findUnique({ where: { id: schoolId } });
  if (!school) return null;

  const student = await prisma.student.findFirst({
    where: {
      id: studentId,
      organizationId: school.organizationId,
      enrollments: { some: { schoolId: school.id } },
    },
    include: {
      guardians: {
        include: { guardian: true },
        take: 1,
      },
      enrollments: {
        where: { schoolId: school.id },
        orderBy: { academicYear: { startDate: "desc" } },
        include: {
          school: { select: { name: true } },
          academicYear: { select: { id: true, name: true, isCurrent: true, startDate: true } },
          classGroup: {
            select: {
              id: true,
              level: true,
              subjects: { include: { subject: { select: { id: true, name: true } } } },
            },
          },
          section: { select: { id: true, name: true } },
          results: {
            where: {
              state: "PUBLISHED",
              examSubject: { status: "ACTIVE" },
            },
            include: {
              examSubject: {
                select: {
                  subjectId: true,
                  maxMarks: true,
                  exam: {
                    select: {
                      id: true,
                      term: true,
                      academicYearId: true,
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  });

  if (!student) return null;

  const yearIds = Array.from(new Set(student.enrollments.map((e) => e.academicYearId)));
  const subjectIds = Array.from(
    new Set(student.enrollments.flatMap((e) => e.results.map((r) => r.examSubject.subjectId))),
  );
  const [publications, subjectsList] = await Promise.all([
    prisma.resultPublication.findMany({
      where: {
        schoolId: school.id,
        exam: { schoolId: school.id, academicYearId: { in: yearIds } },
      },
      include: {
        exam: { select: { id: true, term: true, academicYearId: true } },
      },
    }),
    subjectIds.length > 0
      ? prisma.subject.findMany({ where: { id: { in: subjectIds } }, select: { id: true, name: true } })
      : Promise.resolve([]),
  ]);

  const subjectNameMap = new Map(subjectsList.map((s) => [s.id, s.name]));
  const publishedExamIds = new Set(publications.map((p) => p.examId));

  const academicHistory: VerifiedAcademicYearRecord[] = student.enrollments.map((enr) => {
    const buildTerm = (termCode: "TERM_1" | "TERM_2", label: string): PublishedTermSummary => {
      const termPubs = publications.filter(
        (p) => p.exam.academicYearId === enr.academicYearId && p.exam.term === termCode,
      );
      if (termPubs.length === 0) {
        return { term: termCode, label, published: false, average: null, obtained: 0, possible: 0, subjects: [] };
      }
      const termResults = enr.results.filter(
        (r) => r.examSubject.exam.term === termCode && publishedExamIds.has(r.examSubject.exam.id),
      );
      let obtained = 0;
      let possible = 0;
      const subjects = termResults.map((r) => {
        const maxMarks = r.examSubject.maxMarks || 100;
        const marks = r.isAbsent ? 0 : r.marks;
        if (marks != null) {
          obtained += marks;
          possible += maxMarks;
        }
        return {
          subject: subjectNameMap.get(r.examSubject.subjectId) || "Subject",
          marks: r.marks,
          maxMarks,
          percentage: marks != null && maxMarks > 0 ? Number(((marks / maxMarks) * 100).toFixed(2)) : null,
          isAbsent: r.isAbsent,
        };
      });
      const average = possible > 0 ? Number(((obtained / possible) * 100).toFixed(2)) : null;
      return { term: termCode, label, published: true, average, obtained, possible, subjects };
    };

    const term1 = buildTerm("TERM_1", "Term 1");
    const term2 = buildTerm("TERM_2", "Term 2");
    const annualAverage =
      term1.published && term2.published && term1.average != null && term2.average != null
        ? Number(((term1.average + term2.average) / 2).toFixed(2))
        : null;

    return {
      enrollmentId: enr.id,
      academicYearId: enr.academicYearId,
      academicYearName: enr.academicYear.name,
      isCurrentYear: enr.academicYear.isCurrent,
      schoolName: enr.school.name,
      classLevel: enr.classGroup.level,
      classLabel: levelLabel(enr.classGroup.level),
      sectionName: enr.section?.name ?? null,
      enrollmentStatus: enr.status,
      rollNumber: enr.rollNumber,
      studentNumber: enr.studentNumber,
      term1,
      term2,
      annualAverage,
    };
  });

  const fees = await prisma.studentFee.findMany({
    where: {
      enrollmentId: { in: student.enrollments.map((e) => e.id) },
      cancelledAt: null,
      status: { not: "WAIVED" },
    },
    select: { amount: true, discountAmount: true, paidAmount: true },
  });

  let totalInvoiced = 0;
  let totalPaid = 0;
  for (const f of fees) {
    totalInvoiced += Math.max((f.amount || 0) - (f.discountAmount || 0), 0);
    totalPaid += f.paidAmount || 0;
  }
  const outstandingBalance = Math.max(totalInvoiced - totalPaid, 0);

  const guardianLink = student.guardians[0];
  const fullName = `${student.firstName} ${student.fatherName} ${student.grandfatherName}`.replace(/\s+/g, " ").trim();

  return {
    school: {
      id: school.id,
      name: school.name,
      code: school.code,
      address: school.address,
      contactPhone: school.contactPhone,
      contactEmail: school.contactEmail,
    },
    student: {
      id: student.id,
      permanentId: student.permanentId,
      secondaryPermanentId: student.secondaryPermanentId,
      fullName,
      fatherName: `${student.fatherName} ${student.grandfatherName}`.replace(/\s+/g, " ").trim(),
      motherName: (student as { motherName?: string | null }).motherName ?? null,
      placeOfBirth: student.placeOfBirth ?? null,
      gender: student.gender,
      dateOfBirth: student.dateOfBirth ? student.dateOfBirth.toISOString() : null,
      status: student.status,
      guardianName: guardianLink ? `${guardianLink.guardian.firstName} ${guardianLink.guardian.lastName}`.trim() : null,
      guardianPhone: guardianLink?.guardian.phone ?? null,
      guardianRelationship: guardianLink?.relationship ?? null,
    },
    currentEnrollment: academicHistory.find((a) => a.enrollmentStatus === "ACTIVE") || academicHistory[0] || null,
    academicHistory,
    financialClearance: {
      totalInvoiced,
      totalPaid,
      outstandingBalance,
      isCleared: outstandingBalance === 0,
    },
  };
}

export function buildDefaultEditableFields(
  docType: OfficialDocumentType,
  ctx: VerifiedStudentDocumentContext,
): EditableDocumentFields {
  const enr = ctx.currentEnrollment;
  const classText = enr ? `${enr.classLabel}${enr.sectionName ? ` (Section ${enr.sectionName})` : ""}` : "their enrolled class";
  const yearText = enr?.academicYearName || "the current academic year";
  const latestAvg =
    enr?.annualAverage ?? enr?.term2.average ?? enr?.term1.average ?? null;
  const avgPhrase =
    latestAvg != null
      ? `with a verified published average of ${latestAvg}% (${computeStanding(latestAvg)})`
      : "in good academic standing";

  if (docType === "RECOMMENDATION_LETTER") {
    return {
      recipientName: "Admissions / Scholarship Committee",
      salutation: "To Whom It May Concern,",
      openingParagraph: `It is with great pleasure that I recommend ${ctx.student.fullName} (Student ID: ${ctx.student.permanentId}), a student of ${INSTITUTION_NAME}, who has been enrolled in ${classText} during ${yearText}.`,
      bodyParagraph: `Throughout their time at ${INSTITUTION_NAME}, ${ctx.student.fullName} has demonstrated strong academic commitment ${avgPhrase}, exemplary classroom conduct, and respect for teachers and peers. They consistently participate constructively in school activities and show maturity and readiness for further academic challenges.`,
      closingParagraph: `We confidently endorse ${ctx.student.fullName} for admission, scholarship, or academic placement. Please feel free to contact the Office of the Principal should you require any additional verification.`,
      conductRemarks: "Exemplary conduct, punctual, and respectful.",
      destinationSchool: "",
      transferReason: "",
      signatoryName: "Office of the Principal",
      signatoryTitle: `${INSTITUTION_NAME} Headteacher`,
      motherName: ctx.student.motherName || "",
      fatherName: ctx.student.fatherName || "",
      placeOfBirth: ctx.student.placeOfBirth || "",
      dateOfBirth: ctx.student.dateOfBirth ? ctx.student.dateOfBirth.slice(0, 10) : "",
    };
  }

  if (docType === "CHARACTER_CERTIFICATE") {
    return {
      recipientName: "To Whom It May Concern",
      salutation: "To Whom It May Concern,",
      openingParagraph: `This is to certify that ${ctx.student.fullName} (Student ID: ${ctx.student.permanentId}) has been a bona fide student of ${INSTITUTION_NAME} in ${classText} (${yearText}).`,
      bodyParagraph: `During their period of study at ${INSTITUTION_NAME}, ${ctx.student.fullName} has maintained good moral character, regular attendance, and respectful behavior toward faculty and fellow students.`,
      closingParagraph: `We wish ${ctx.student.fullName} every success in their future endeavors.`,
      conductRemarks: "Good moral character and satisfactory school citizenship.",
      destinationSchool: "",
      transferReason: "",
      signatoryName: "Office of the Principal",
      signatoryTitle: `${INSTITUTION_NAME} Headteacher`,
      motherName: ctx.student.motherName || "",
      fatherName: ctx.student.fatherName || "",
      placeOfBirth: ctx.student.placeOfBirth || "",
      dateOfBirth: ctx.student.dateOfBirth ? ctx.student.dateOfBirth.slice(0, 10) : "",
    };
  }

  if (docType === "CLEARANCE_CERTIFICATE") {
    const finNote = ctx.financialClearance.isCleared
      ? `All tuition, examination, and institutional fees totaling $${ctx.financialClearance.totalInvoiced.toLocaleString()} have been settled in full (Balance: $0).`
      : `Outstanding institutional fee balance recorded: $${ctx.financialClearance.outstandingBalance.toLocaleString()} (Total Invoiced: $${ctx.financialClearance.totalInvoiced.toLocaleString()}, Paid: $${ctx.financialClearance.totalPaid.toLocaleString()}).`;
    return {
      recipientName: "To Whom It May Concern",
      salutation: "To Whom It May Concern,",
      openingParagraph: `This certifies the institutional and financial clearance status of ${ctx.student.fullName} (Student ID: ${ctx.student.permanentId}) at ${INSTITUTION_NAME} for ${classText} (${yearText}).`,
      bodyParagraph: `${finNote} All school books, laboratory items, and institutional records have been reviewed by the school administration.`,
      closingParagraph: "Issued for official administrative and transfer clearance purposes.",
      conductRemarks: "Cleared by School Administration & Finance Office.",
      destinationSchool: "",
      transferReason: "",
      signatoryName: "School Bursar & Principal",
      signatoryTitle: "Authorized Signatory",
      motherName: ctx.student.motherName || "",
      fatherName: ctx.student.fatherName || "",
    };
  }

  return {
    recipientName: "To Whom It May Concern",
    salutation: "To Whom It May Concern,",
    openingParagraph: `This official document verifies the academic and enrollment record of ${ctx.student.fullName} (Student ID: ${ctx.student.permanentId}) at ${INSTITUTION_NAME}.`,
    bodyParagraph: `The student is recorded in ${classText} for the ${yearText} academic session ${avgPhrase}.`,
    closingParagraph: `Issued upon official administrative request and verified against ${INSTITUTION_NAME} records.`,
    conductRemarks: "Good standing.",
    destinationSchool: "",
    transferReason: "",
    signatoryName: "Office of the Principal",
    signatoryTitle: `${INSTITUTION_NAME} Headteacher`,
    motherName: ctx.student.motherName || "",
    fatherName: ctx.student.fatherName || "",
  };
}

export async function listStudentOfficialDocuments(schoolId: string, studentId: string): Promise<OfficialDocumentManifest[]> {
  const root = studentDocsRoot(schoolId, studentId);
  try {
    const entries = await readdir(root, { withFileTypes: true });
    const manifests: OfficialDocumentManifest[] = [];
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      try {
        const raw = await readFile(path.join(root, entry.name, "manifest.json"), "utf8");
        manifests.push(JSON.parse(raw) as OfficialDocumentManifest);
      } catch {
        // skip invalid folder
      }
    }
    return manifests.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  } catch {
    return [];
  }
}

export async function getOfficialDocumentManifest(
  schoolId: string,
  studentId: string,
  docId: string,
): Promise<OfficialDocumentManifest | null> {
  try {
    const raw = await readFile(path.join(docStorageDir(schoolId, studentId, docId), "manifest.json"), "utf8");
    return JSON.parse(raw) as OfficialDocumentManifest;
  } catch {
    return null;
  }
}

export async function saveOfficialDocumentManifest(manifest: OfficialDocumentManifest): Promise<void> {
  const dir = docStorageDir(manifest.schoolId, manifest.studentId, manifest.id);
  await mkdir(dir, { recursive: true });
  const target = path.join(dir, "manifest.json");
  const tmp = path.join(dir, `manifest.${randomUUID()}.tmp`);
  await writeFile(tmp, JSON.stringify(manifest, null, 2), "utf8");
  await rename(tmp, target);
}

export async function saveGeneratedDocumentFile(
  manifest: OfficialDocumentManifest,
  ext: "pdf" | "docx",
  buffer: Buffer,
  customFilename?: string,
): Promise<string> {
  const dir = docStorageDir(manifest.schoolId, manifest.studentId, manifest.id);
  await mkdir(dir, { recursive: true });
  const filename = customFilename || `v${manifest.version}.${ext}`;
  await writeFile(path.join(dir, filename), buffer);
  return filename;
}

export async function readGeneratedDocumentFile(
  manifest: OfficialDocumentManifest,
  filename: string,
): Promise<Buffer | null> {
  try {
    return await readFile(path.join(docStorageDir(manifest.schoolId, manifest.studentId, manifest.id), filename));
  } catch {
    return null;
  }
}

export async function deleteDraftOfficialDocument(manifest: OfficialDocumentManifest): Promise<void> {
  if (manifest.status !== "DRAFT") {
    throw new Error("Approved official documents are immutable and cannot be deleted.");
  }
  await rm(docStorageDir(manifest.schoolId, manifest.studentId, manifest.id), { recursive: true, force: true });
}

export function createDocumentId() {
  return randomUUID();
}

export async function renderOfficialDocumentPdf(
  manifest: OfficialDocumentManifest,
  duplicateCopy?: DuplicateCopyRecord | null,
): Promise<Buffer> {
  const logoBuf = await getBrandingAssetBuffer("logo");
  const watermarkBuf = await getBrandingAssetBuffer("watermark");
  const stampBuf = manifest.status === "APPROVED" ? await getBrandingAssetBuffer("stamp") : null;
  const sigBuf = manifest.status === "APPROVED" ? await getBrandingAssetBuffer("signature") : null;

  const meta = DOCUMENT_TYPE_LABELS[manifest.documentType];
  const ctx = manifest.snapshot;
  const fields = manifest.editableFields;

  return new Promise<Buffer>((resolve, reject) => {
    const margin = 38;
    const doc = new PDFDocument({ size: "A4", margin, info: { Title: `${meta.title} - ${ctx.student.fullName}` } });
    const chunks: Buffer[] = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const pageWidth = doc.page.width;
    const contentWidth = pageWidth - margin * 2;

    if (watermarkBuf) {
      try {
        doc.save();
        doc.opacity(0.05);
        doc.image(watermarkBuf, (pageWidth - 280) / 2, 270, { width: 280 });
        doc.restore();
      } catch {
        // ignore bad watermark
      }
    }

    let y = 24;
    if (logoBuf) {
      try {
        const logoW = contentWidth;
        doc.image(logoBuf, margin, y, { width: logoW });
        y += Math.round(logoW / 3) + 4;
      } catch {
        doc.fillColor(BRAND.navy).font("Helvetica-Bold").fontSize(18).text(INSTITUTION_NAME.toUpperCase(), margin, y, {
          width: contentWidth,
          align: "center",
        });
        y += 28;
      }
    } else {
      doc.fillColor(BRAND.navy).font("Helvetica-Bold").fontSize(18).text(INSTITUTION_NAME.toUpperCase(), margin, y, {
        width: contentWidth,
        align: "center",
      });
      y += 28;
    }

    // Crisp Royal Blue + Crimson institutional rules beneath full-width banner
    doc.rect(margin, y, contentWidth, 2.5).fill(BRAND.navy);
    doc.rect(margin, y + 2.5, contentWidth, 1.5).fill(BRAND.crimson);
    y += 7;

    // Unified institutional subtitle line (no internal branch name or code)
    const branchInfo = [INSTITUTION_NAME, ctx.school.address || null, ctx.school.contactPhone || null]
      .filter(Boolean)
      .join("  •  ");
    doc.fillColor(BRAND.slate500).font("Helvetica").fontSize(8).text(branchInfo, margin, y, {
      width: contentWidth,
      align: "center",
    });
    y += 13;

    // Document Title Banner (Ilays Royal Blue)
    doc.fillColor(BRAND.navy).font("Helvetica-Bold").fontSize(13.5).text(meta.title, margin, y, {
      width: contentWidth,
      align: "left",
    });
    y += 17;
    doc.fillColor(BRAND.slate500).font("Helvetica").fontSize(8).text(meta.subtitle, margin, y, {
      width: contentWidth,
      align: "left",
    });
    y += 14;

    // Reference / ID & Issue Date Row
    doc.fillColor(BRAND.ink).font("Helvetica-Bold").fontSize(9).text(
      `ID: ${ctx.student.permanentId}   |   Ref: ${manifest.documentNumber}`,
      margin,
      y,
    );
    doc.text(
      duplicateCopy
        ? `DUPLICATE COPY (${duplicateCopy.duplicateNumber})  •  ${formatHumanDate(manifest.approvedAt || manifest.updatedAt)}`
        : manifest.status === "APPROVED"
          ? `Date: ${formatHumanDate(manifest.approvedAt || manifest.updatedAt)}`
          : `Date: ${formatHumanDate(manifest.updatedAt)}   (DRAFT)`,
      margin,
      y,
      { width: contentWidth, align: "right" },
    );
    y += 15;

    if (duplicateCopy) {
      doc.roundedRect(margin, y, contentWidth, 18, 2).fill("#FEF2F2");
      doc.fillColor(BRAND.crimson).font("Helvetica-Bold").fontSize(8).text(
        `DUPLICATE COPY ISSUED: ${formatHumanDate(duplicateCopy.duplicateIssuedAt)}  •  Operator: ${duplicateCopy.operatorName}  •  Reason: ${duplicateCopy.reason}`,
        margin + 6,
        y + 5,
        { width: contentWidth - 12 },
      );
      y += 24;
    }

    // Student Identity Grid (matching Ilays Summative Report / Transcript header: Name, ID, Date, Mother, Place of Birth, DOB, Father, School Year, School Name)
    const curEnr = ctx.currentEnrollment;
    const colW = contentWidth / 3;
    const fatherDisplay = (fields.fatherName || ctx.student.fatherName || "").trim() || "N/A";
    const motherDisplay = (fields.motherName || ctx.student.motherName || "").trim() || "N/A";
    const pobDisplay = (fields.placeOfBirth || ctx.student.placeOfBirth || "").trim() || "N/A";
    const dobRaw = (fields.dateOfBirth || ctx.student.dateOfBirth || "").trim();
    const dobDisplay = dobRaw ? formatHumanDate(dobRaw) : "N/A";
    const issueDateDisplay = formatHumanDate(manifest.approvedAt || manifest.updatedAt);
    const schoolFullDisplay = `${INSTITUTION_NAME}${ctx.school.address ? ` — ${ctx.school.address}` : ""}`;
    const classDisplay = curEnr ? `${curEnr.classLabel}${curEnr.sectionName ? ` (${curEnr.sectionName})` : ""}` : "N/A";

    doc.lineWidth(0.7).strokeColor(BRAND.gridBorder);
    doc.rect(margin, y, contentWidth, 84).fillAndStroke(BRAND.lightGrey, BRAND.gridBorder);
    doc.moveTo(margin + colW, y).lineTo(margin + colW, y + 63).stroke();
    doc.moveTo(margin + colW * 2, y).lineTo(margin + colW * 2, y + 63).stroke();
    doc.moveTo(margin, y + 21).lineTo(margin + contentWidth, y + 21).stroke();
    doc.moveTo(margin, y + 42).lineTo(margin + contentWidth, y + 42).stroke();
    doc.moveTo(margin, y + 63).lineTo(margin + contentWidth, y + 63).stroke();

    // Row 1: Student name | Student ID | Date
    doc.fillColor(BRAND.ink).font("Helvetica-Bold").fontSize(8).text("Student name: ", margin + 5, y + 6, { continued: true, width: colW - 10 });
    doc.font("Helvetica").text(ctx.student.fullName);
    doc.font("Helvetica-Bold").text("Student ID: ", margin + colW + 5, y + 6, { continued: true, width: colW - 10 });
    doc.font("Helvetica").text(ctx.student.permanentId);
    doc.font("Helvetica-Bold").text("Date: ", margin + colW * 2 + 5, y + 6, { continued: true, width: colW - 10 });
    doc.font("Helvetica").text(issueDateDisplay);

    // Row 2: Mother's name | Place of birth | Date of birth
    doc.font("Helvetica-Bold").text("Mother's name: ", margin + 5, y + 27, { continued: true, width: colW - 10 });
    doc.font("Helvetica").text(motherDisplay);
    doc.font("Helvetica-Bold").text("Place of birth: ", margin + colW + 5, y + 27, { continued: true, width: colW - 10 });
    doc.font("Helvetica").text(pobDisplay);
    doc.font("Helvetica-Bold").text("Date of birth: ", margin + colW * 2 + 5, y + 27, { continued: true, width: colW - 10 });
    doc.font("Helvetica").text(dobDisplay);

    // Row 3: Father's name | School year | Class
    doc.font("Helvetica-Bold").text("Father's name: ", margin + 5, y + 48, { continued: true, width: colW - 10 });
    doc.font("Helvetica").text(fatherDisplay);
    doc.font("Helvetica-Bold").text("School year: ", margin + colW + 5, y + 48, { continued: true, width: colW - 10 });
    doc.font("Helvetica").text(curEnr?.academicYearName || "N/A");
    doc.font("Helvetica-Bold").text("Class: ", margin + colW * 2 + 5, y + 48, { continued: true, width: colW - 10 });
    doc.font("Helvetica").text(classDisplay);

    // Row 4: School name (full width)
    doc.font("Helvetica-Bold").text("School name: ", margin + 5, y + 69, { continued: true, width: contentWidth - 10 });
    doc.font("Helvetica").text(schoolFullDisplay);
    y += 94;

    // Document-specific body (supports bold, italic, colors, alignment, and font size across all 7 documents)
    const isLetter = manifest.documentType === "RECOMMENDATION_LETTER" || manifest.documentType === "CHARACTER_CERTIFICATE";
    const bodyAlign = fields.textAlign || (isLetter ? "justify" : "left");
    const bodyFontSize = fields.fontSize === "lg" ? 11 : fields.fontSize === "sm" ? 9 : isLetter ? 10 : 9.5;

    const renderPdfRichParagraph = (rawText: string, startY: number, align: "left" | "center" | "right" | "justify", size: number) => {
      const runs = parseRichTextRuns(rawText);
      if (runs.length === 0) return startY;
      doc.fontSize(size);
      runs.forEach((run, idx) => {
        const isLast = idx === runs.length - 1;
        const fontName =
          run.bold && run.italic
            ? "Helvetica-BoldOblique"
            : run.bold
              ? "Helvetica-Bold"
              : run.italic
                ? "Helvetica-Oblique"
                : "Helvetica";
        doc.fillColor(run.color || BRAND.ink).font(fontName);
        if (idx === 0) {
          doc.text(run.text, margin, startY, {
            width: contentWidth,
            align,
            lineGap: 3,
            continued: !isLast,
          });
        } else {
          doc.text(run.text, {
            width: contentWidth,
            align,
            lineGap: 3,
            continued: !isLast,
          });
        }
      });
      return doc.y + 9;
    };

    if (isLetter) {
      if (fields.recipientName) {
        doc.fillColor(BRAND.slate500).font("Helvetica-Bold").fontSize(9.5).text(`To: ${fields.recipientName}`, margin, y);
        y += 15;
      }
      if (fields.salutation) {
        doc.fillColor(BRAND.ink).font("Helvetica-Bold").fontSize(bodyFontSize + 0.5).text(fields.salutation, margin, y);
        y += 17;
      }
      for (const para of [fields.openingParagraph, fields.bodyParagraph, fields.closingParagraph]) {
        if (!para) continue;
        y = renderPdfRichParagraph(para, y, bodyAlign, bodyFontSize);
      }
    } else {
      for (const para of [fields.openingParagraph, fields.bodyParagraph, fields.closingParagraph]) {
        if (!para) continue;
        y = renderPdfRichParagraph(para, y, bodyAlign, bodyFontSize);
      }
    }

    // Transfer details if TC
    if (manifest.documentType === "TRANSFER_CERTIFICATE") {
      doc.rect(margin, y, contentWidth, 38).fillAndStroke(BRAND.mintLight, BRAND.gridBorder);
      doc.fillColor(BRAND.navy).font("Helvetica-Bold").fontSize(8.5).text("TRANSFER PARTICULARS", margin + 8, y + 6);
      doc.fillColor(BRAND.ink).font("Helvetica").fontSize(8.5).text(
        `Destination School: ${fields.destinationSchool || "Not specified"}   |   Reason: ${fields.transferReason || "Parent / Guardian Request"}`,
        margin + 8,
        y + 20,
      );
      y += 48;
    }

    // Financial clearance box if Clearance Certificate
    if (manifest.documentType === "CLEARANCE_CERTIFICATE") {
      doc.rect(margin, y, contentWidth, 40).fillAndStroke(BRAND.mintLight, BRAND.gridBorder);
      doc.fillColor(BRAND.navy).font("Helvetica-Bold").fontSize(8.5).text("FINANCIAL CLEARANCE SUMMARY", margin + 8, y + 6);
      doc.fillColor(BRAND.ink).font("Helvetica").fontSize(8.5).text(
        `Total Invoiced: $${ctx.financialClearance.totalInvoiced.toLocaleString()}   |   Total Paid: $${ctx.financialClearance.totalPaid.toLocaleString()}   |   Outstanding Balance: $${ctx.financialClearance.outstandingBalance.toLocaleString()}   |   Status: ${ctx.financialClearance.isCleared ? "CLEARED" : "BALANCE OUTSTANDING"}`,
        margin + 8,
        y + 21,
      );
      y += 50;
    }

    // Published Academic Years Table for Transcript / Full History / Current Year Report
    const showAcademic =
      manifest.documentType === "ACADEMIC_TRANSCRIPT" ||
      manifest.documentType === "FULL_ACADEMIC_HISTORY" ||
      manifest.documentType === "CURRENT_YEAR_REPORT";

    if (showAcademic) {
      const yearsToShow = (
        manifest.documentType === "CURRENT_YEAR_REPORT" ? ctx.academicHistory.slice(0, 1) : [...ctx.academicHistory].reverse()
      );

      if (yearsToShow.length === 0) {
        doc.fillColor(BRAND.slate500).font("Helvetica-Oblique").fontSize(9).text("No published academic years recorded.", margin, y);
        y += 18;
      } else if (yearsToShow.length === 1) {
        const yr = yearsToShow[0];
        const colWidths = [32, contentWidth - 272, 80, 80, 80];
        const rowH = 16;

        doc.rect(margin, y, contentWidth, 18).fill(BRAND.navy);
        doc.fillColor(BRAND.white).font("Helvetica-Bold").fontSize(8.5).text(
          `${yr.academicYearName}  —  ${yr.classLabel}${yr.sectionName ? ` (${yr.sectionName})` : ""}`,
          margin + 6,
          y + 5,
        );
        doc.text(
          `Annual Avg: ${yr.annualAverage != null ? `${yr.annualAverage}%` : "Pending both terms"}`,
          margin + 6,
          y + 5,
          { width: contentWidth - 12, align: "right" },
        );
        y += 18;

        const headers = ["#", "MAADDO / SUBJECT", "TERM 1", "TERM 2", "AVERAGE"];
        let cx = margin;
        doc.lineWidth(0.6).strokeColor(BRAND.gridBorder);
        for (let i = 0; i < headers.length; i++) {
          doc.rect(cx, y, colWidths[i], rowH).fillAndStroke(BRAND.mint, BRAND.gridBorder);
          doc.fillColor(BRAND.ink).font("Helvetica-Bold").fontSize(8).text(headers[i], cx + 4, y + 4.5, {
            width: colWidths[i] - 8,
            align: i <= 1 ? "left" : "center",
          });
          cx += colWidths[i];
        }
        y += rowH;

        const allSubjects = Array.from(
          new Set([...yr.term1.subjects.map((s) => s.subject), ...yr.term2.subjects.map((s) => s.subject)]),
        ).sort();

        allSubjects.slice(0, 18).forEach((subj, idx) => {
          const t1s = yr.term1.subjects.find((s) => s.subject === subj);
          const t2s = yr.term2.subjects.find((s) => s.subject === subj);
          const t1Val = t1s ? (t1s.isAbsent ? "Absent" : `${t1s.marks ?? "—"}`) : "—";
          const t2Val = t2s ? (t2s.isAbsent ? "Absent" : `${t2s.marks ?? "—"}`) : "—";
          const avgNums = [t1s?.percentage, t2s?.percentage].filter((v): v is number => v != null);
          const subjAvg = avgNums.length > 0 ? `${Math.round((avgNums.reduce((a, b) => a + b, 0) / avgNums.length) * 10) / 10}%` : "—";

          const cells = [`${idx + 1}`, subj, t1Val, t2Val, subjAvg];
          const rowFill = idx % 2 === 1 ? BRAND.lightGrey : BRAND.white;
          cx = margin;
          for (let i = 0; i < cells.length; i++) {
            doc.rect(cx, y, colWidths[i], rowH).fillAndStroke(rowFill, BRAND.gridBorder);
            doc.fillColor(BRAND.ink).font(i === 1 ? "Helvetica-Bold" : "Helvetica").fontSize(8).text(cells[i], cx + 4, y + 4.5, {
              width: colWidths[i] - 8,
              align: i <= 1 ? "left" : "center",
            });
            cx += colWidths[i];
          }
          y += rowH;
        });

        const totalObtained = yr.term1.obtained + yr.term2.obtained;
        const totalPossible = yr.term1.possible + yr.term2.possible;
        const totalCells = [
          "",
          "WADAR / TOTAL",
          yr.term1.published ? `${yr.term1.obtained}/${yr.term1.possible}` : "—",
          yr.term2.published ? `${yr.term2.obtained}/${yr.term2.possible}` : "—",
          totalPossible > 0 ? `${totalObtained}/${totalPossible}` : "—",
        ];
        cx = margin;
        for (let i = 0; i < totalCells.length; i++) {
          doc.rect(cx, y, colWidths[i], rowH).fillAndStroke(BRAND.crimson, BRAND.gridBorder);
          doc.fillColor(BRAND.white).font("Helvetica-Bold").fontSize(8).text(totalCells[i], cx + 4, y + 4.5, {
            width: colWidths[i] - 8,
            align: i <= 1 ? "left" : "center",
          });
          cx += colWidths[i];
        }
        y += rowH;

        const avgCells = [
          "",
          "AVERAGE / CELCELIS",
          yr.term1.published && yr.term1.average != null ? `${yr.term1.average}%` : "—",
          yr.term2.published && yr.term2.average != null ? `${yr.term2.average}%` : "—",
          yr.annualAverage != null ? `${yr.annualAverage}%` : "—",
        ];
        cx = margin;
        for (let i = 0; i < avgCells.length; i++) {
          doc.rect(cx, y, colWidths[i], rowH).fillAndStroke(BRAND.mint, BRAND.gridBorder);
          doc.fillColor(BRAND.ink).font("Helvetica-Bold").fontSize(8).text(avgCells[i], cx + 4, y + 4.5, {
            width: colWidths[i] - 8,
            align: i <= 1 ? "left" : "center",
          });
          cx += colWidths[i];
        }
        y += rowH + 10;
      } else {
        // Unified Multi-Year Summative Matrix (Form 1 -> Form 4 on 1 single page, matching Ilays Transcript)
        const numYears = yearsToShow.length;
        const codeW = 36;
        const yearColW = Math.min(82, Math.floor((contentWidth - codeW - 150) / numYears));
        const subjW = contentWidth - codeW - yearColW * numYears;
        const colWidths = [codeW, subjW, ...yearsToShow.map(() => yearColW)];
        const rowH = 16;

        // Transcript range bar (Royal Blue)
        doc.rect(margin, y, contentWidth, 18).fill(BRAND.navy);
        doc.fillColor(BRAND.white).font("Helvetica-Bold").fontSize(8.5).text(
          `TRANSCRIPT FROM ${yearsToShow[0].classLabel.toUpperCase()} TO ${yearsToShow[numYears - 1].classLabel.toUpperCase()}`,
          margin + 6,
          y + 5,
        );
        y += 18;

        // Header row (Mint Green #B9DFB0)
        const headers = [
          "#",
          "MAADDO / SUBJECT",
          ...yearsToShow.map((yr) => `${yr.classLabel}`),
        ];
        let cx = margin;
        doc.lineWidth(0.6).strokeColor(BRAND.gridBorder);
        for (let i = 0; i < headers.length; i++) {
          doc.rect(cx, y, colWidths[i], rowH).fillAndStroke(BRAND.mint, BRAND.gridBorder);
          doc.fillColor(BRAND.ink).font("Helvetica-Bold").fontSize(8).text(headers[i], cx + 4, y + 4.5, {
            width: colWidths[i] - 8,
            align: i <= 1 ? "left" : "center",
          });
          cx += colWidths[i];
        }
        y += rowH;

        const allSubjects = Array.from(
          new Set(
            yearsToShow.flatMap((yr) => [
              ...yr.term1.subjects.map((s) => s.subject),
              ...yr.term2.subjects.map((s) => s.subject),
            ]),
          ),
        ).sort();

        allSubjects.slice(0, 18).forEach((subj, idx) => {
          if (y > 700) {
            doc.addPage();
            y = margin;
          }
          const yearCells = yearsToShow.map((yr) => {
            const t1s = yr.term1.subjects.find((s) => s.subject === subj);
            const t2s = yr.term2.subjects.find((s) => s.subject === subj);
            const nums = [t1s?.percentage, t2s?.percentage].filter((v): v is number => v != null);
            return nums.length > 0 ? `${Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 10) / 10}%` : "";
          });
          const cells = [`${idx + 1}`, subj, ...yearCells];
          const rowFill = idx % 2 === 1 ? BRAND.lightGrey : BRAND.white;
          cx = margin;
          for (let i = 0; i < cells.length; i++) {
            doc.rect(cx, y, colWidths[i], rowH).fillAndStroke(rowFill, BRAND.gridBorder);
            doc.fillColor(BRAND.ink).font(i === 1 ? "Helvetica-Bold" : "Helvetica").fontSize(8).text(cells[i], cx + 4, y + 4.5, {
              width: colWidths[i] - 8,
              align: i <= 1 ? "left" : "center",
            });
            cx += colWidths[i];
          }
          y += rowH;
        });

        // WADAR / TOTAL row (Crimson Red #C83232 with white bold text)
        const totalCells = [
          "",
          "WADAR / TOTAL",
          ...yearsToShow.map((yr) => {
            const obt = yr.term1.obtained + yr.term2.obtained;
            const pos = yr.term1.possible + yr.term2.possible;
            return pos > 0 ? `${obt}/${pos}` : "—";
          }),
        ];
        cx = margin;
        for (let i = 0; i < totalCells.length; i++) {
          doc.rect(cx, y, colWidths[i], rowH).fillAndStroke(BRAND.crimson, BRAND.gridBorder);
          doc.fillColor(BRAND.white).font("Helvetica-Bold").fontSize(8).text(totalCells[i], cx + 4, y + 4.5, {
            width: colWidths[i] - 8,
            align: i <= 1 ? "left" : "center",
          });
          cx += colWidths[i];
        }
        y += rowH;

        // AVERAGE / CELCELIS row (Mint Green #B9DFB0)
        const avgCells = [
          "",
          "AVERAGE / CELCELIS",
          ...yearsToShow.map((yr) => (yr.annualAverage != null ? `${yr.annualAverage}%` : yr.term1.average != null ? `${yr.term1.average}%` : "—")),
        ];
        cx = margin;
        for (let i = 0; i < avgCells.length; i++) {
          doc.rect(cx, y, colWidths[i], rowH).fillAndStroke(BRAND.mint, BRAND.gridBorder);
          doc.fillColor(BRAND.ink).font("Helvetica-Bold").fontSize(8).text(avgCells[i], cx + 4, y + 4.5, {
            width: colWidths[i] - 8,
            align: i <= 1 ? "left" : "center",
          });
          cx += colWidths[i];
        }
        y += rowH + 10;
      }
    }

    // Signature & Stamp Footer Block
    if (y > 670) {
      doc.addPage();
      y = margin;
    }
    const sigY = Math.max(y + 18, 675);
    doc.strokeColor(BRAND.gridBorder).lineWidth(0.7).moveTo(margin, sigY).lineTo(margin + 190, sigY).stroke();
    if (sigBuf) {
      try {
        doc.image(sigBuf, margin + 20, sigY - 46, { width: 120 });
      } catch {
        // fallback blank
      }
    }
    doc.fillColor(BRAND.ink).font("Helvetica-Bold").fontSize(9.5).text(fields.signatoryName || "School Headteacher", margin, sigY + 6);
    doc.fillColor(BRAND.slate500).font("Helvetica").fontSize(8).text(fields.signatoryTitle || "School Headteacher / Principal", margin, sigY + 18);

    // Official Stamp Area (clean blank space for physical school stamp unless digital stamp is configured)
    if (stampBuf) {
      try {
        doc.image(stampBuf, contentWidth - 62, sigY - 44, { width: 80 });
      } catch {
        // leave clean blank space
      }
    }

    doc.strokeColor(BRAND.border).lineWidth(0.5).moveTo(margin, 782).lineTo(margin + contentWidth, 782).stroke();
    doc.fillColor(BRAND.slate500).font("Helvetica").fontSize(7.5).text(
      `${INSTITUTION_NAME}${ctx.school.address ? `, ${ctx.school.address}` : ""}  •  ${manifest.documentNumber}`,
      margin,
      788,
      { width: contentWidth, align: "center" },
    );

    doc.end();
  });
}

export async function renderOfficialDocumentDocx(
  manifest: OfficialDocumentManifest,
  duplicateCopy?: DuplicateCopyRecord | null,
): Promise<Buffer> {
  const logoBuf = await getBrandingAssetBuffer("logo");
  const stampBuf = manifest.status === "APPROVED" ? await getBrandingAssetBuffer("stamp") : null;
  const sigBuf = manifest.status === "APPROVED" ? await getBrandingAssetBuffer("signature") : null;
  const meta = DOCUMENT_TYPE_LABELS[manifest.documentType];
  const ctx = manifest.snapshot;
  const fields = manifest.editableFields;

  const noBorders = {
    top: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
    bottom: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
    left: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
    right: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
  };

  const children: (Paragraph | Table)[] = [
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            new TableCell({
              width: { size: 100, type: WidthType.PERCENTAGE },
              borders: {
                top: { style: BorderStyle.NONE },
                bottom: { style: BorderStyle.DOUBLE, size: 12, color: "2B4C9B" },
                left: { style: BorderStyle.NONE },
                right: { style: BorderStyle.NONE },
              },
              margins: { top: 40, bottom: 100, left: 0, right: 0 },
              children: [
                ...(logoBuf
                  ? [
                      new Paragraph({
                        alignment: AlignmentType.CENTER,
                        spacing: { after: 60 },
                        children: [
                          new ImageRun({
                            data: logoBuf,
                            type: "png",
                            transformation: { width: 580, height: 193 },
                          }),
                        ],
                      }),
                    ]
                  : [
                      new Paragraph({
                        alignment: AlignmentType.CENTER,
                        children: [
                          new TextRun({ text: INSTITUTION_NAME.toUpperCase(), bold: true, size: 32, color: "2B4C9B" }),
                        ],
                      }),
                    ]),
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [
                    new TextRun({
                      text: `${INSTITUTION_NAME}${ctx.school.address ? `  •  ${ctx.school.address}` : ""}`,
                      size: 18,
                      color: "64748B",
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
      ],
    }),
    new Paragraph({ spacing: { before: 120, after: 40 } }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            new TableCell({
              width: { size: 100, type: WidthType.PERCENTAGE },
              shading: { type: ShadingType.CLEAR, fill: "2B4C9B" },
              borders: noBorders,
              margins: { top: 110, bottom: 110, left: 160, right: 160 },
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [new TextRun({ text: meta.title, bold: true, size: 26, color: "FFFFFF" })],
                }),
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [new TextRun({ text: meta.subtitle, size: 17, color: "E2E8F0" })],
                }),
              ],
            }),
          ],
        }),
      ],
    }),
    new Paragraph({
      spacing: { before: 140, after: duplicateCopy ? 40 : 100 },
      children: [
        new TextRun({ text: `Ref No: ${manifest.documentNumber}   |   `, bold: true, size: 19, color: "172B4D" }),
        new TextRun({
          text: duplicateCopy
            ? `DUPLICATE COPY (${duplicateCopy.duplicateNumber})   |   `
            : manifest.status === "APPROVED"
              ? ""
              : "DRAFT   |   ",
          size: 19,
          color: duplicateCopy ? "B91C1C" : "0F766E",
          bold: true,
        }),
        new TextRun({ text: `Date: ${formatHumanDate(manifest.approvedAt || manifest.updatedAt)}`, size: 19, color: "64748B" }),
      ],
    }),
    ...(duplicateCopy
      ? [
          new Paragraph({
            spacing: { after: 100 },
            children: [
              new TextRun({
                text: `DUPLICATE COPY — Issued: ${formatHumanDate(duplicateCopy.duplicateIssuedAt)}  |  Operator: ${duplicateCopy.operatorName}  |  Reason: ${duplicateCopy.reason}`,
                bold: true,
                size: 18,
                color: "B91C1C",
              }),
            ],
          }),
        ]
      : []),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            new TableCell({
              width: { size: 100, type: WidthType.PERCENTAGE },
              shading: { type: ShadingType.CLEAR, fill: "F3F5F8" },
              borders: {
                top: { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" },
                bottom: { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" },
                left: { style: BorderStyle.SINGLE, size: 16, color: "0F766E" },
                right: { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" },
              },
              margins: { top: 100, bottom: 100, left: 140, right: 140 },
              children: [
                new Paragraph({
                  children: [new TextRun({ text: `Student: ${ctx.student.fullName}  (${ctx.student.permanentId})`, bold: true, size: 21, color: "172B4D" })],
                }),
                new Paragraph({
                  children: [
                    new TextRun({
                      text: `Mother's Name: ${(fields.motherName || ctx.student.motherName || "N/A").trim()}  •  Father's Name: ${(fields.fatherName || ctx.student.fatherName || "N/A").trim()}`,
                      size: 19,
                      color: "334155",
                    }),
                  ],
                }),
                new Paragraph({
                  children: [
                    new TextRun({
                      text: `Place of Birth: ${(fields.placeOfBirth || ctx.student.placeOfBirth || "N/A").trim()}  •  Date of Birth: ${formatHumanDate(fields.dateOfBirth || ctx.student.dateOfBirth)}`,
                      size: 19,
                      color: "334155",
                    }),
                  ],
                }),
                new Paragraph({
                  children: [
                    new TextRun({
                      text: `School Name: ${INSTITUTION_NAME}${ctx.school.address ? ` — ${ctx.school.address}` : ""}  •  School Year: ${ctx.currentEnrollment?.academicYearName || "N/A"}  •  Class: ${ctx.currentEnrollment ? `${ctx.currentEnrollment.classLabel}${ctx.currentEnrollment.sectionName ? ` (${ctx.currentEnrollment.sectionName})` : ""}` : "N/A"}`,
                      size: 19,
                      color: "334155",
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
      ],
    }),
    new Paragraph({ spacing: { before: 160 } }),
  ];

  if (fields.recipientName && (manifest.documentType === "RECOMMENDATION_LETTER" || manifest.documentType === "CHARACTER_CERTIFICATE")) {
    children.push(new Paragraph({ children: [new TextRun({ text: `To: ${fields.recipientName}`, bold: true, size: 20, color: "64748B" })], spacing: { after: 80 } }));
    children.push(new Paragraph({ children: [new TextRun({ text: fields.salutation, bold: true, size: 21, color: "172B4D" })], spacing: { after: 100 } }));
  }

  const docxAlignMap = {
    left: AlignmentType.LEFT,
    center: AlignmentType.CENTER,
    right: AlignmentType.RIGHT,
    justify: AlignmentType.JUSTIFIED,
  } as const;
  const docxAlign = docxAlignMap[fields.textAlign || "justify"];
  const docxFontSize = fields.fontSize === "lg" ? 23 : fields.fontSize === "sm" ? 19 : 21;

  for (const para of [fields.openingParagraph, fields.bodyParagraph, fields.closingParagraph]) {
    if (!para) continue;
    const runs = parseRichTextRuns(para).map(
      (r) =>
        new TextRun({
          text: r.text,
          bold: r.bold,
          italics: r.italic,
          color: (r.color || "#0F172A").replace("#", ""),
          size: docxFontSize,
        }),
    );
    children.push(new Paragraph({ alignment: docxAlign, children: runs, spacing: { after: 120 } }));
  }

  if (
    manifest.documentType === "ACADEMIC_TRANSCRIPT" ||
    manifest.documentType === "FULL_ACADEMIC_HISTORY" ||
    manifest.documentType === "CURRENT_YEAR_REPORT"
  ) {
    const yearsToShow = manifest.documentType === "CURRENT_YEAR_REPORT" ? ctx.academicHistory.slice(0, 1) : ctx.academicHistory;
    const gridBorder = { style: BorderStyle.SINGLE, size: 4, color: "334155" };
    const cellBorders = { top: gridBorder, bottom: gridBorder, left: gridBorder, right: gridBorder };
    for (const yr of yearsToShow) {
      children.push(
        new Paragraph({
          spacing: { before: 140, after: 60 },
          children: [
            new TextRun({
              text: `${yr.academicYearName} — ${yr.classLabel}${yr.sectionName ? ` (${yr.sectionName})` : ""}  |  Annual Avg: ${yr.annualAverage != null ? `${yr.annualAverage}%` : "Pending both terms"}`,
              bold: true,
              size: 20,
              color: "2B4C9B",
            }),
          ],
        }),
      );
      const allSubjects = Array.from(
        new Set([...yr.term1.subjects.map((s) => s.subject), ...yr.term2.subjects.map((s) => s.subject)]),
      );
      const makeRow = (cells: string[], fill: string | null, textColor: string, bold: boolean) =>
        new TableRow({
          children: cells.map((text, idx) =>
            new TableCell({
              width: { size: idx === 0 ? 8 : idx === 1 ? 44 : 16, type: WidthType.PERCENTAGE },
              borders: cellBorders,
              shading: fill ? { type: ShadingType.CLEAR, fill } : undefined,
              margins: { top: 60, bottom: 60, left: 80, right: 80 },
              children: [
                new Paragraph({
                  alignment: idx <= 1 ? AlignmentType.LEFT : AlignmentType.CENTER,
                  children: [new TextRun({ text, bold, size: 18, color: textColor })],
                }),
              ],
            }),
          ),
        });

      const tableRows: TableRow[] = [
        makeRow(["#", "MAADDO / SUBJECT", "TERM 1", "TERM 2", "AVERAGE"], "B9DFB0", "0F172A", true),
        ...allSubjects.slice(0, 14).map((subj, idx) => {
          const t1s = yr.term1.subjects.find((s) => s.subject === subj);
          const t2s = yr.term2.subjects.find((s) => s.subject === subj);
          const t1Val = t1s ? (t1s.isAbsent ? "Absent" : `${t1s.marks ?? "—"}`) : "—";
          const t2Val = t2s ? (t2s.isAbsent ? "Absent" : `${t2s.marks ?? "—"}`) : "—";
          const avgNums = [t1s?.percentage, t2s?.percentage].filter((v): v is number => v != null);
          const subjAvg = avgNums.length > 0 ? `${Math.round((avgNums.reduce((a, b) => a + b, 0) / avgNums.length) * 10) / 10}%` : "—";
          return makeRow([`${idx + 1}`, subj, t1Val, t2Val, subjAvg], idx % 2 === 1 ? "F8FAFC" : null, "0F172A", idx === 1);
        }),
        makeRow(
          [
            "",
            "WADAR / TOTAL",
            yr.term1.published ? `${yr.term1.obtained}/${yr.term1.possible}` : "—",
            yr.term2.published ? `${yr.term2.obtained}/${yr.term2.possible}` : "—",
            yr.term1.possible + yr.term2.possible > 0 ? `${yr.term1.obtained + yr.term2.obtained}/${yr.term1.possible + yr.term2.possible}` : "—",
          ],
          "C83232",
          "FFFFFF",
          true,
        ),
        makeRow(
          [
            "",
            "AVERAGE / CELCELIS",
            yr.term1.published && yr.term1.average != null ? `${yr.term1.average}%` : "—",
            yr.term2.published && yr.term2.average != null ? `${yr.term2.average}%` : "—",
            yr.annualAverage != null ? `${yr.annualAverage}%` : "—",
          ],
          "B9DFB0",
          "0F172A",
          true,
        ),
      ];
      children.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: tableRows }));
    }
  }

  // Signature & Stamp Table
  children.push(new Paragraph({ spacing: { before: 240 } }));
  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            new TableCell({
              width: { size: 55, type: WidthType.PERCENTAGE },
              borders: noBorders,
              children: [
                ...(sigBuf
                  ? [new Paragraph({ children: [new ImageRun({ data: sigBuf, type: "png", transformation: { width: 120, height: 44 } })] })]
                  : [new Paragraph({ children: [new TextRun({ text: "____________________________", color: "64748B" })] })]),
                new Paragraph({ children: [new TextRun({ text: fields.signatoryName || "Principal", bold: true, size: 20, color: "172B4D" })] }),
                new Paragraph({ children: [new TextRun({ text: fields.signatoryTitle || "Principal / Headteacher", size: 18, color: "64748B" })] }),
              ],
            }),
            new TableCell({
              width: { size: 45, type: WidthType.PERCENTAGE },
              borders: noBorders,
              margins: { top: 100, bottom: 100, left: 100, right: 100 },
              children: [
                ...(stampBuf
                  ? [new Paragraph({ alignment: AlignmentType.CENTER, children: [new ImageRun({ data: stampBuf, type: "png", transformation: { width: 80, height: 80 } })] })]
                  : [new Paragraph({ children: [] })]),
              ],
            }),
          ],
        }),
      ],
    }),
  );

  const doc = new Document({
    sections: [
      {
        properties: { page: { margin: { top: 900, bottom: 900, left: 960, right: 960 } } },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({ text: `${INSTITUTION_NAME}  •  ${manifest.documentNumber}  •  Page `, size: 16, color: "94A3B8" }),
                  new TextRun({ children: [PageNumber.CURRENT], size: 16, color: "94A3B8" }),
                ],
              }),
            ],
          }),
        },
        children,
      },
    ],
  });

  return Packer.toBuffer(doc);
}
