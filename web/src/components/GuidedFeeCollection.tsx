import React, { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronRight,
  CreditCard,
  DollarSign,
  FileText,
  GraduationCap,
  Layers,
  Printer,
  Receipt,
  RefreshCw,
  Search,
  Sparkles,
  User,
  Users,
  Wallet,
} from "lucide-react";
import { api, type SessionUser } from "../lib/api";
import { MonthlyYearlySummaryPanel } from "./MonthlyYearlySummaryPanel";

type HierarchyResponse = {
  branch: { id: string; name: string; code: string };
  summary: {
    totalExpectedCents: number;
    totalCollectedCents: number;
    outstandingBalanceCents: number;
    todaysCollectionCents: number;
  };
  academicYears: Array<{
    id: string;
    name: string;
    isCurrent: boolean;
    startDate: string;
    endDate: string;
    classes: Array<{
      id: string;
      level: string;
      label: string;
      sectionCount: number;
      sections: Array<{ id: string; name: string }>;
    }>;
  }>;
};

type SectionCardItem = {
  sectionId: string;
  name: string;
  studentCount: number;
  expectedCents: number;
  collectedCents: number;
  outstandingCents: number;
  paidCount: number;
  partialCount: number;
  unpaidCount: number;
  freeCount: number;
  progressPercent: number;
};

type SectionStudentItem = {
  studentId: string;
  enrollmentId: string;
  permanentId: string;
  rollNumber: number;
  name: string;
  photoUrl: string | null;
  guardianName: string | null;
  guardianPublicId: string | null;
  guardianPhone: string | null;
  grossCents?: number;
  discountCents?: number;
  expectedCents: number;
  paidCents: number;
  outstandingCents: number;
  feeStatus: "PAID" | "PARTIAL" | "PARTIALLY_PAID" | "UNPAID" | "FREE" | "NO_FEES" | "WAIVED" | "OVERDUE";
  invoiceCount: number;
  invoices?: StudentProfileResponse["invoices"];
};

type SectionAnnualSummary = {
  expectedCents: number;
  collectedCents: number;
  outstandingCents: number;
  studentsWithObligations: number;
  totalEnrollments: number;
  totalInvoices: number;
};

type SectionMonthOverviewItem = {
  key: string;
  billingMonth: string;
  shortLabel: string;
  expectedCents: number;
  collectedCents: number;
  outstandingCents: number;
  expectedStudents: number;
  fullyPaidStudents: number;
  partiallyPaidStudents: number;
  unpaidStudents: number;
  waivedStudents: number;
  overdueStudents: number;
  invoiceCount: number;
};

type StudentProfileResponse = {
  student: {
    id: string;
    permanentId: string;
    name: string;
    photoUrl: string | null;
    gender: string;
    guardianName: string | null;
    guardianPublicId: string | null;
    guardianPhone: string | null;
  };
  enrollment: {
    id: string;
    rollNumber: number;
    academicYearId: string;
    academicYearName: string;
    classGroupId: string;
    classLabel: string;
    sectionId: string;
    sectionName: string;
  };
  effectiveFeeStructure: {
    monthlyFee: number;
    admissionFee: number;
    examFee: number;
    hasSectionOverride: boolean;
  } | null;
  arrangements: Array<{
    id: string;
    arrangementType: string;
    discountPercent: number | null;
    discountAmount: number | null;
    specialMonthlyFee: number | null;
    reason: string;
    effectiveFrom: string;
    effectiveTo: string | null;
  }>;
  summary: {
    totalExpectedCents: number;
    totalPaidCents: number;
    outstandingBalanceCents: number;
    paymentStatus: "PAID" | "PARTIAL" | "UNPAID" | "FREE" | "NO_FEES";
  };
  allYearsSummary?: {
    totalExpectedCents: number;
    totalPaidCents: number;
    outstandingBalanceCents: number;
    totalInvoices: number;
  };
  allYearsHistory?: Array<{
    academicYearId: string;
    academicYearName: string;
    schoolName: string;
    classLabel: string;
    sectionName: string;
    enrollmentStatus: string;
    expectedCents: number;
    paidCents: number;
    outstandingCents: number;
    invoices: Array<{
      id: string;
      invoiceNumber: string | null;
      type: string;
      title: string;
      billingMonth: string | null;
      status: string;
      netExpectedCents: number;
      paidCents: number;
      outstandingCents: number;
      dueDate: string | null;
    }>;
    payments: Array<{
      id: string;
      receiptNumber: string;
      invoiceTitle: string;
      amountCents: number;
      paymentMethod: string;
      voidedAt: string | null;
      createdAt: string;
    }>;
  }>;
  invoices: Array<{
    id: string;
    invoiceNumber: string | null;
    type: string;
    title: string;
    billingMonth: string | null;
    dueDate: string | null;
    status: string;
    isCollectibleHere: boolean;
    grossCents: number;
    discountCents: number;
    netExpectedCents: number;
    paidCents: number;
    outstandingCents: number;
  }>;
  payments: Array<{
    id: string;
    receiptNumber: string;
    invoiceId: string;
    invoiceNumber: string;
    feeTitle: string;
    amountCents: number;
    paymentMethod: string;
    transactionRef: string | null;
    note: string | null;
    collectorName: string;
    voidedAt: string | null;
    voidReason: string | null;
    allocations: Array<{
      id: string;
      paymentMethod: string;
      amountCents: number;
      transactionRef: string | null;
      isVoided: boolean;
    }>;
    createdAt: string;
  }>;
};

type AllocationDraft = {
  paymentMethod: "CASH" | "ZAAD" | "EDAHAB" | "SAHAL" | "BANK_TRANSFER" | "OTHER";
  amountUsd: string;
  transactionRef: string;
};

function usd(cents: number | null | undefined): string {
  return `$${((cents ?? 0) / 100).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function statusPill(status: string) {
  switch (status) {
    case "PAID":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "PARTIAL":
    case "PARTIALLY_PAID":
      return "bg-amber-50 text-amber-700 border-amber-200";
    case "FREE":
    case "WAIVED":
      return "bg-teal-50 text-[#0F766E] border-teal-200";
    case "NO_FEES":
      return "bg-slate-100 text-slate-600 border-slate-200";
    default:
      return "bg-rose-50 text-rose-700 border-rose-200";
  }
}

export function GuidedFeeCollection({
  currentUser,
  schoolId,
  readOnly = false,
}: {
  currentUser: SessionUser | null;
  schoolId?: string;
  readOnly?: boolean;
}) {
  const [hierarchy, setHierarchy] = useState<HierarchyResponse | null>(null);
  const [loadingHierarchy, setLoadingHierarchy] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  // Guided Selection State
  const [selectedYearId, setSelectedYearId] = useState<string | null>(null);
  const [selectedClassId, setSelectedClassId] = useState<string | null>(null);
  const [selectedSectionId, setSelectedSectionId] = useState<string | null>(null);
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);

  // Step 3: Section Cards
  const [sectionCards, setSectionCards] = useState<SectionCardItem[]>([]);
  const [loadingSections, setLoadingSections] = useState(false);

  // Step 4: Students in Section & Monthly Overview
  const [students, setStudents] = useState<SectionStudentItem[]>([]);
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [annualSummary, setAnnualSummary] = useState<SectionAnnualSummary | null>(null);
  const [monthlyOverview, setMonthlyOverview] = useState<SectionMonthOverviewItem[]>([]);
  const [loadingMonthlyOverview, setLoadingMonthlyOverview] = useState(false);
  const [studentSearch, setStudentSearch] = useState("");
  const [studentStatusFilter, setStudentStatusFilter] = useState("ALL");
  const [step4Category, setStep4Category] = useState<"TUITION" | "EXAM" | "REGISTRATION" | "DISCIPLINARY_FINE" | "EXTERNAL_TRANSFER" | "OTHER" | "ALL">("ALL");
  const [step4Month, setStep4Month] = useState<string>("ALL");

  // Step 5: Student Financial Profile
  const [profile, setProfile] = useState<StudentProfileResponse | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(false);

  // Step 6: Record Payment Modal & Receipt Preview
  const [payInvoice, setPayInvoice] = useState<StudentProfileResponse["invoices"][number] | null>(null);
  const [payStudentId, setPayStudentId] = useState<string | null>(null);
  const [payStudentName, setPayStudentName] = useState<string | null>(null);
  const [targetTotalUsd, setTargetTotalUsd] = useState("0.00");
  const [allocations, setAllocations] = useState<AllocationDraft[]>([
    { paymentMethod: "CASH", amountUsd: "0.00", transactionRef: "" },
  ]);
  const [paymentNote, setPaymentNote] = useState("");
  const [submittingPayment, setSubmittingPayment] = useState(false);
  const [receiptPreview, setReceiptPreview] = useState<StudentProfileResponse["payments"][number] | null>(null);
  const [reverseTarget, setReverseTarget] = useState<StudentProfileResponse["payments"][number] | null>(null);
  const [reverseReason, setReverseReason] = useState("");
  const [reverseAmountUsd, setReverseAmountUsd] = useState("");
  const [reversing, setReversing] = useState(false);
  const [syncingSection, setSyncingSection] = useState(false);
  const [sectionPage, setSectionPage] = useState(1);
  const [sectionTotal, setSectionTotal] = useState(0);
  const [planModalOpen, setPlanModalOpen] = useState(false);
  const [planStudentFeeId, setPlanStudentFeeId] = useState<string | null>(null);
  const [planType, setPlanType] = useState<"FREE_EDUCATION" | "SPECIAL_DISCOUNT" | "INDIVIDUAL_DISCOUNT">("FREE_EDUCATION");
  const [planPercent, setPlanPercent] = useState("");
  const [planAmountUsd, setPlanAmountUsd] = useState("");
  const [planReason, setPlanReason] = useState("");
  const [submittingPlan, setSubmittingPlan] = useState(false);
  const [summaryRefreshKey, setSummaryRefreshKey] = useState(0);

  const [searchParams] = useSearchParams();
  const schoolQuery = schoolId ? `schoolId=${encodeURIComponent(schoolId)}` : "";

  async function loadHierarchy() {
    setLoadingHierarchy(true);
    setError("");
    try {
      const data = await api<HierarchyResponse>(
        `/api/v1/fees/collection/hierarchy${schoolQuery ? `?${schoolQuery}` : ""}`,
      );
      setHierarchy(data);
      if (!selectedYearId && data.academicYears.length > 0) {
        const defaultYear = data.academicYears.find((y) => y.isCurrent) ?? data.academicYears[0];
        setSelectedYearId(defaultYear.id);
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Could not load fee collection hierarchy.");
    } finally {
      setLoadingHierarchy(false);
    }
  }

  useEffect(() => {
    void loadHierarchy();
  }, []);

  useEffect(() => {
    const paramStudentId = searchParams.get("studentId");
    if (paramStudentId && paramStudentId !== selectedStudentId) {
      void handleSelectStudent(paramStudentId, searchParams.get("academicYearId") ?? "");
    }
  }, [searchParams]);

  const selectedYear = useMemo(
    () => hierarchy?.academicYears.find((y) => y.id === selectedYearId) ?? null,
    [hierarchy, selectedYearId]
  );

  const selectedClass = useMemo(
    () => selectedYear?.classes.find((c) => c.id === selectedClassId) ?? null,
    [selectedYear, selectedClassId]
  );

  const selectedSection = useMemo(
    () => sectionCards.find((s) => s.sectionId === selectedSectionId) ?? null,
    [sectionCards, selectedSectionId]
  );

  // Determine current active step (1..5)
  const currentStep = selectedStudentId
    ? 5
    : selectedSectionId
    ? 4
    : selectedClassId
    ? 3
    : selectedYearId
    ? 2
    : 1;

  function handleSelectYear(yearId: string) {
    setSelectedYearId(yearId);
    setSelectedClassId(null);
    setSelectedSectionId(null);
    setSelectedStudentId(null);
    setSectionCards([]);
    setStudents([]);
    setProfile(null);
  }

  async function handleSelectClass(classGroupId: string) {
    setSelectedClassId(classGroupId);
    setSelectedSectionId(null);
    setSelectedStudentId(null);
    setStudents([]);
    setProfile(null);
    setLoadingSections(true);
    setError("");
    try {
      const res = await api<{ sections: SectionCardItem[] }>(
        `/api/v1/fees/collection/classes/${classGroupId}/sections${schoolQuery ? `?${schoolQuery}` : ""}`
      );
      setSectionCards(res.sections);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Could not load sections.");
    } finally {
      setLoadingSections(false);
    }
  }

  async function loadSectionMonthlyOverview(sectionId: string, category = step4Category) {
    setLoadingMonthlyOverview(true);
    try {
      const params = new URLSearchParams();
      if (schoolId) params.set("schoolId", schoolId);
      if (category && category !== "ALL") params.set("category", category);
      const res = await api<{
        annualSummary: SectionAnnualSummary;
        monthlyOverview: SectionMonthOverviewItem[];
      }>(`/api/v1/fees/collection/sections/${sectionId}/monthly-overview?${params.toString()}`);
      setAnnualSummary(res.annualSummary);
      setMonthlyOverview(res.monthlyOverview);
    } catch {
      // ignore if secondary overview fails; main error handled by student fetch
    } finally {
      setLoadingMonthlyOverview(false);
    }
  }

  async function loadSectionStudents(sectionId: string, targetPage = 1, billingMonth = step4Month, category = step4Category) {
    setSectionPage(targetPage);
    setLoadingStudents(true);
    setError("");
    try {
      const params = new URLSearchParams({ page: String(targetPage), pageSize: "50" });
      if (schoolId) params.set("schoolId", schoolId);
      if (billingMonth && billingMonth !== "ALL") params.set("billingMonth", billingMonth);
      if (category && category !== "ALL") params.set("category", category);
      const res = await api<{ students: SectionStudentItem[]; total?: number }>(
        `/api/v1/fees/collection/sections/${sectionId}/students?${params.toString()}`
      );
      setStudents(res.students);
      setSectionTotal(res.total ?? res.students.length);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Could not load enrolled students.");
    } finally {
      setLoadingStudents(false);
    }
  }

  async function handleSelectSection(sectionId: string, targetPage = 1) {
    setSelectedSectionId(sectionId);
    setSelectedStudentId(null);
    setProfile(null);
    if (targetPage === 1) {
      setStudentSearch("");
      setStudentStatusFilter("ALL");
      setStep4Month("ALL");
    }
    const monthArg = targetPage === 1 ? "ALL" : step4Month;
    await Promise.all([
      loadSectionMonthlyOverview(sectionId, step4Category),
      loadSectionStudents(sectionId, targetPage, monthArg, step4Category),
    ]);
  }

  async function handleSelectStudent(studentId: string, academicYearOverride?: string) {
    setSelectedStudentId(studentId);
    setLoadingProfile(true);
    setError("");
    try {
      const targetYear = academicYearOverride !== undefined ? academicYearOverride : (selectedYearId ?? "");
      const pParams = new URLSearchParams();
      if (targetYear) pParams.set("academicYearId", targetYear);
      if (schoolId) pParams.set("schoolId", schoolId);
      const res = await api<StudentProfileResponse>(
        `/api/v1/fees/collection/students/${studentId}/profile?${pParams.toString()}`
      );
      setProfile(res);
      if (res.enrollment?.academicYearId) {
        setSelectedYearId(res.enrollment.academicYearId);
      }
      if (res.enrollment?.classGroupId) {
        setSelectedClassId(res.enrollment.classGroupId);
      }
      if (res.enrollment?.sectionId) {
        setSelectedSectionId(res.enrollment.sectionId);
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Could not load student financial profile.");
    } finally {
      setLoadingProfile(false);
    }
  }

  function openPaymentModal(inv: StudentProfileResponse["invoices"][number], studentIdOverride?: string, studentNameOverride?: string) {
    const remUsd = (inv.outstandingCents / 100).toFixed(2);
    setPayInvoice(inv);
    setPayStudentId(studentIdOverride ?? profile?.student.id ?? null);
    setPayStudentName(studentNameOverride ?? profile?.student.name ?? null);
    setTargetTotalUsd(remUsd);
    setAllocations([{ paymentMethod: "CASH", amountUsd: remUsd, transactionRef: "" }]);
    setPaymentNote("");
    setError("");
  }

  const parsedTargetCents = Math.round(Number(targetTotalUsd || 0) * 100);
  const parsedAllocations = allocations.map((a) => ({
    paymentMethod: a.paymentMethod,
    amountCents: Math.round(Number(a.amountUsd || 0) * 100),
    transactionRef: a.transactionRef.trim() || null,
  }));
  const allocationsSumCents = parsedAllocations.reduce((s, a) => s + a.amountCents, 0);
  const exceedsOutstanding = Boolean(payInvoice && allocationsSumCents > payInvoice.outstandingCents);
  const allocationsMatchTotal =
    parsedTargetCents > 0 &&
    allocationsSumCents === parsedTargetCents &&
    !exceedsOutstanding &&
    parsedAllocations.every((a) => a.amountCents > 0);
  const remainingAfterPaymentCents = payInvoice
    ? Math.max(payInvoice.outstandingCents - allocationsSumCents, 0)
    : 0;

  async function submitPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!payInvoice) return;
    const targetStuId = profile?.student.id ?? payStudentId;
    if (!allocationsMatchTotal) {
      setError("Sum of payment allocations must equal the total payment amount and be greater than $0.");
      return;
    }
    if (allocationsSumCents > payInvoice.outstandingCents) {
      setError("Payment amount cannot exceed the invoice remaining balance.");
      return;
    }

    setSubmittingPayment(true);
    setError("");
    setMessage("");
    try {
      const idempotencyKey = `gfc_${payInvoice.id}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const created = await api<{ id: string; receiptNumber: string }>(
        `/api/v1/fees/${payInvoice.id}/payments`,
        {
          method: "POST",
          body: JSON.stringify({
            allocations: parsedAllocations,
            note: paymentNote.trim() || undefined,
            idempotencyKey,
          }),
        }
      );

      setMessage(`Payment of ${usd(allocationsSumCents)} recorded. Receipt #${created.receiptNumber} issued.`);
      setPayInvoice(null);

      // Refresh profile (if open), section, and branch KPIs in parallel
      if (targetStuId && profile) {
        const refreshedProfile = await api<StudentProfileResponse>(
          `/api/v1/fees/collection/students/${targetStuId}/profile?academicYearId=${selectedYearId ?? ""}`
        );
        setProfile(refreshedProfile);
        const issued = refreshedProfile.payments.find((p) => p.id === created.id) ?? null;
        if (issued) setReceiptPreview(issued);
      }

      void loadHierarchy();
      setSummaryRefreshKey((k) => k + 1);
      if (selectedClassId) {
        void api<{ sections: SectionCardItem[] }>(
          `/api/v1/fees/collection/classes/${selectedClassId}/sections`
        ).then((r) => setSectionCards(r.sections));
      }
      if (selectedSectionId) {
        void loadSectionMonthlyOverview(selectedSectionId, step4Category);
        void loadSectionStudents(selectedSectionId, sectionPage, step4Month, step4Category);
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Could not record payment.");
    } finally {
      setSubmittingPayment(false);
    }
  }

  async function confirmReversePayment(e: React.FormEvent) {
    e.preventDefault();
    if (!reverseTarget || !profile || reverseReason.trim().length < 5) return;
    const requestedAmountCents = Math.round(Number(reverseAmountUsd || 0) * 100);
    if (requestedAmountCents <= 0 || requestedAmountCents > reverseTarget.amountCents) {
      setError("Reversal amount must be between $0.01 and the original payment amount.");
      return;
    }
    setReversing(true);
    setError("");
    setMessage("");
    try {
      await api("/api/v1/fees/reversal-requests", {
        method: "POST",
        body: JSON.stringify({
          paymentId: reverseTarget.id,
          requestedAmountCents,
          reason: reverseReason.trim(),
        }),
      });
      setMessage(
        `Reversal request (${usd(requestedAmountCents)}) submitted for approval (Exams, Fines & Reversals tab).`
      );
      setReverseTarget(null);
      setReverseReason("");
      await handleSelectStudent(profile.student.id);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Could not submit reversal request.");
    } finally {
      setReversing(false);
    }
  }

  async function handleSyncSectionFees() {
    if (!selectedSection) return;
    setSyncingSection(true);
    setError("");
    setMessage("");
    try {
      const res = await api<{ studentsChecked: number; invoicesCreated: number }>(
        `/api/v1/fees/collection/sections/${selectedSection.sectionId}/sync`,
        { method: "POST" }
      );
      setMessage(
        `Section ${selectedSection.name} synced with Fee Setup: ${res.invoicesCreated} new invoice(s) generated across ${res.studentsChecked} student(s).`
      );
      await handleSelectSection(selectedSection.sectionId);
      void loadHierarchy();
      setSummaryRefreshKey((k) => k + 1);
      if (selectedClassId) {
        void api<{ sections: SectionCardItem[] }>(
          `/api/v1/fees/collection/classes/${selectedClassId}/sections`
        ).then((r) => setSectionCards(r.sections));
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Could not sync section fees.");
    } finally {
      setSyncingSection(false);
    }
  }

  async function handleSubmitPlanChange(e: React.FormEvent) {
    e.preventDefault();
    if (!profile || planReason.trim().length < 5) return;
    setSubmittingPlan(true);
    setError("");
    setMessage("");
    try {
      await api("/api/v1/fee-approvals", {
        method: "POST",
        body: JSON.stringify({
          enrollmentId: profile.enrollment.id,
          ...(planStudentFeeId ? { studentFeeId: planStudentFeeId } : {}),
          requestType: planType,
          requestedPercent: planPercent ? Number(planPercent) : undefined,
          requestedAmountCents: planAmountUsd ? Math.round(Number(planAmountUsd) * 100) : undefined,
          reason: planReason.trim(),
        }),
      });
      setMessage("Fee plan / exemption request submitted for approval (Central Accountant → Super Admin).");
      setPlanModalOpen(false);
      setPlanStudentFeeId(null);
      setPlanReason("");
      setPlanPercent("");
      setPlanAmountUsd("");
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Could not submit fee plan request.");
    } finally {
      setSubmittingPlan(false);
    }
  }

  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    return students.filter((s) => {
      const matchSearch =
        !q ||
        `${s.name} ${s.permanentId} ${s.rollNumber} ${s.guardianName ?? ""} ${s.guardianPublicId ?? ""} ${s.guardianPhone ?? ""}`
          .toLowerCase()
          .includes(q);
      const matchStatus = studentStatusFilter === "ALL" || s.feeStatus === studentStatusFilter;
      return matchSearch && matchStatus;
    });
  }, [students, studentSearch, studentStatusFilter]);

  const stepLabels = [
    { num: 1, label: "Academic Year", value: selectedYear?.name },
    { num: 2, label: "Class", value: selectedClass?.label },
    { num: 3, label: "Section", value: selectedSection ? `Section ${selectedSection.name}` : undefined },
    { num: 4, label: "Student", value: profile?.student.name },
    { num: 5, label: "Financial Profile", value: profile ? usd(profile.summary.outstandingBalanceCents) : undefined },
  ];

  return (
    <div className="space-y-6">
      {/* Main Header & 4 Summary KPIs */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-5 sm:p-7 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-3 py-1 text-xs font-bold text-[#0F766E]">
                <Wallet className="h-3.5 w-3.5" />
                Guided Fee Collection
              </span>
              {hierarchy?.branch && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 border border-blue-200/80 px-3 py-1 text-xs font-bold text-blue-800">
                  <Building2 className="h-3.5 w-3.5 text-blue-600" />
                  {hierarchy.branch.name}
                </span>
              )}
              {currentUser?.role && (
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                  {currentUser.role === "ACCOUNTANT" ? "Branch Accountant" : currentUser.role.replace(/_/g, " ")}
                </span>
              )}
            </div>
            <h1 className="mt-2 text-2xl sm:text-3xl font-black tracking-tight text-slate-900">
              Fee Collection
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-slate-500">
              Manage student fee payments and collection records.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void loadHierarchy()}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 transition self-start sm:self-auto"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh Data
          </button>
        </div>

        {/* 4 Summary Cards */}
        <div className="mt-5 grid grid-cols-2 lg:grid-cols-4 gap-3 pt-5 border-t border-slate-100">
          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Total Expected</p>
            <p className="mt-1 text-xl sm:text-2xl font-black text-slate-900">
              {loadingHierarchy ? "..." : usd(hierarchy?.summary.totalExpectedCents)}
            </p>
          </div>
          <div className="rounded-2xl border border-emerald-200/70 bg-emerald-50/60 p-3.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">Total Collected</p>
            <p className="mt-1 text-xl sm:text-2xl font-black text-emerald-950">
              {loadingHierarchy ? "..." : usd(hierarchy?.summary.totalCollectedCents)}
            </p>
          </div>
          <div className="rounded-2xl border border-rose-200/70 bg-rose-50/60 p-3.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-rose-800">Outstanding Balance</p>
            <p className="mt-1 text-xl sm:text-2xl font-black text-rose-950">
              {loadingHierarchy ? "..." : usd(hierarchy?.summary.outstandingBalanceCents)}
            </p>
          </div>
          <div className="rounded-2xl border border-teal-200/80 bg-teal-50/60 p-3.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#0F766E]">Today&apos;s Collection</p>
            <p className="mt-1 text-xl sm:text-2xl font-black text-teal-950">
              {loadingHierarchy ? "..." : usd(hierarchy?.summary.todaysCollectionCents)}
            </p>
          </div>
        </div>
      </div>

      {/* Monthly & Yearly Financial Summary (School Admin & Accountant) */}
      <MonthlyYearlySummaryPanel refreshKey={summaryRefreshKey} />

      {/* Stepper Navigation */}
      <nav aria-label="Fee Collection Steps" className="rounded-2xl border border-slate-200/80 bg-white p-3 shadow-2xs">
        <ol className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {stepLabels.map((step) => {
            const isCurrent = currentStep === step.num;
            const isCompleted = currentStep > step.num;
            const canClick = isCompleted || isCurrent;
            if (step.num === 1) {
              return (
                <li key={step.num}>
                  <div
                    className={`w-full rounded-xl px-3 py-2 border transition flex items-center gap-2.5 ${
                      selectedYearId
                        ? "border-blue-200 bg-blue-50/50 text-blue-900"
                        : "border-[#0F766E] bg-teal-50/70 text-[#0F766E]"
                    }`}
                  >
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] font-black bg-blue-600 text-white">
                      1
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[10px] font-bold uppercase tracking-wider opacity-80">
                        {step.label}
                      </div>
                      <select
                        aria-label="Select Academic Year"
                        value={selectedYearId ?? ""}
                        onChange={(e) => {
                          if (e.target.value) handleSelectYear(e.target.value);
                        }}
                        disabled={loadingHierarchy || !hierarchy?.academicYears.length}
                        className="w-full bg-transparent text-xs font-bold text-slate-900 outline-none cursor-pointer truncate pr-1"
                      >
                        {!hierarchy?.academicYears.length ? (
                          <option value="">{loadingHierarchy ? "Loading..." : "No Years"}</option>
                        ) : (
                          hierarchy.academicYears.map((y) => (
                            <option key={y.id} value={y.id}>
                              {y.name}{y.isCurrent ? " (Current)" : ""}
                            </option>
                          ))
                        )}
                      </select>
                    </div>
                  </div>
                </li>
              );
            }
            return (
              <li key={step.num}>
                <button
                  type="button"
                  disabled={!canClick}
                  onClick={() => {
                    if (step.num === 2 && selectedYearId) {
                      setSelectedClassId(null);
                      setSelectedSectionId(null);
                      setSelectedStudentId(null);
                    } else if (step.num === 3 && selectedClassId) {
                      setSelectedSectionId(null);
                      setSelectedStudentId(null);
                    } else if (step.num === 4 && selectedSectionId) {
                      setSelectedStudentId(null);
                    }
                  }}
                  className={`w-full text-left rounded-xl px-3 py-2 border transition flex items-center gap-2.5 ${
                    isCurrent
                      ? "border-[#0F766E] bg-teal-50/70 text-[#0F766E]"
                      : isCompleted
                      ? "border-blue-200 bg-blue-50/50 text-blue-900 hover:bg-blue-50 cursor-pointer"
                      : "border-slate-100 bg-slate-50/50 text-slate-400 cursor-not-allowed"
                  }`}
                >
                  <span
                    className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] font-black ${
                      isCurrent
                        ? "bg-[#0F766E] text-white"
                        : isCompleted
                        ? "bg-blue-600 text-white"
                        : "bg-slate-200 text-slate-500"
                    }`}
                  >
                    {step.num}
                  </span>
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold uppercase tracking-wider opacity-80">
                      {step.label}
                    </div>
                    <div className="text-xs font-bold truncate">
                      {step.value || (isCurrent ? "Select..." : "Pending")}
                    </div>
                  </div>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      {message && (
        <div className="flex items-center justify-between rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs sm:text-sm font-semibold text-emerald-800">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
            <span>{message}</span>
          </div>
          <button type="button" onClick={() => setMessage("")} className="text-emerald-600 font-bold">×</button>
        </div>
      )}

      {error && (
        <div className="flex items-center justify-between rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs sm:text-sm font-semibold text-rose-700">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-5 w-5 shrink-0" />
            <span>{error}</span>
          </div>
          <button type="button" onClick={() => setError("")} className="text-rose-600 font-bold">×</button>
        </div>
      )}

      {/* STEP 1: SELECT ACADEMIC YEAR */}
      {currentStep === 1 && (
        <div className="rounded-3xl border border-slate-200/80 bg-white p-5 sm:p-6 shadow-xs space-y-4">
          <div className="flex items-center gap-2">
            <Calendar className="h-5 w-5 text-[#0F766E]" />
            <h2 className="text-lg font-black text-slate-900">Step 1: Select Academic Year</h2>
          </div>
          {loadingHierarchy ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-28 rounded-2xl bg-slate-100 animate-pulse" />
              ))}
            </div>
          ) : !hierarchy?.academicYears.length ? (
            <p className="py-10 text-center text-sm text-slate-400">
              No academic years configured for this branch yet.
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {hierarchy.academicYears.map((ay) => (
                <button
                  key={ay.id}
                  type="button"
                  onClick={() => handleSelectYear(ay.id)}
                  className="group text-left rounded-2xl border border-slate-200 bg-white p-5 hover:border-[#0F766E] hover:shadow-md transition cursor-pointer"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-lg font-black text-slate-900 group-hover:text-[#0F766E]">
                      {ay.name}
                    </span>
                    {ay.isCurrent && (
                      <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700">
                        ACTIVE YEAR
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 text-xs text-slate-500">
                    {new Date(ay.startDate).toLocaleDateString()} – {new Date(ay.endDate).toLocaleDateString()}
                  </p>
                  <div className="mt-4 flex items-center justify-between text-xs font-bold text-blue-600">
                    <span>{ay.classes.length} Classes</span>
                    <ChevronRight className="h-4 w-4 group-hover:translate-x-0.5 transition" />
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* STEP 2: SELECT CLASS */}
      {currentStep === 2 && selectedYear && (
        <div className="rounded-3xl border border-slate-200/80 bg-white p-5 sm:p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <GraduationCap className="h-5 w-5 text-[#0F766E]" />
              <h2 className="text-lg font-black text-slate-900">
                Step 2: Select Class ({selectedYear.name})
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setSelectedYearId(null)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back
            </button>
          </div>
          {!selectedYear.classes.length ? (
            <p className="py-10 text-center text-sm text-slate-400">No classes configured for {selectedYear.name}.</p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {selectedYear.classes.map((cls) => (
                <button
                  key={cls.id}
                  type="button"
                  onClick={() => void handleSelectClass(cls.id)}
                  className="group text-left rounded-2xl border border-slate-200 bg-white p-4 hover:border-[#0F766E] hover:shadow-md transition cursor-pointer"
                >
                  <div className="text-base font-black text-slate-900 group-hover:text-[#0F766E]">
                    {cls.label}
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    {cls.sectionCount} {cls.sectionCount === 1 ? "Section" : "Sections"}
                  </p>
                  <div className="mt-3 flex items-center justify-between text-xs font-bold text-blue-600">
                    <span>Open Sections</span>
                    <ChevronRight className="h-4 w-4 group-hover:translate-x-0.5 transition" />
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* STEP 3: SELECT SECTION */}
      {currentStep === 3 && selectedClass && (
        <div className="rounded-3xl border border-slate-200/80 bg-white p-5 sm:p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Layers className="h-5 w-5 text-[#0F766E]" />
              <h2 className="text-lg font-black text-slate-900">
                Step 3: Select Section ({selectedClass.label} · {selectedYear?.name})
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setSelectedClassId(null)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back
            </button>
          </div>

          {loadingSections ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-44 rounded-2xl bg-slate-100 animate-pulse" />
              ))}
            </div>
          ) : !sectionCards.length ? (
            <p className="py-10 text-center text-sm text-slate-400">No sections found for {selectedClass.label}.</p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {sectionCards.map((sec) => (
                <button
                  key={sec.sectionId}
                  type="button"
                  onClick={() => void handleSelectSection(sec.sectionId)}
                  className="group text-left rounded-2xl border border-slate-200 bg-white p-5 hover:border-[#0F766E] hover:shadow-md transition cursor-pointer space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-lg font-black text-slate-900 group-hover:text-[#0F766E]">
                        Section {sec.name}
                      </h3>
                      <p className="text-xs font-semibold text-slate-500">
                        {sec.studentCount} Enrolled {sec.studentCount === 1 ? "Student" : "Students"}
                      </p>
                    </div>
                    <span className="rounded-full bg-teal-50 px-2.5 py-1 text-xs font-black text-[#0F766E]">
                      {sec.progressPercent}%
                    </span>
                  </div>

                  {/* Progress Bar */}
                  <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#0F766E] transition-all"
                      style={{ width: `${sec.progressPercent}%` }}
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-1 text-xs">
                    <div>
                      <span className="text-[10px] font-bold uppercase text-slate-400 block">Expected</span>
                      <span className="font-bold text-slate-800">{usd(sec.expectedCents)}</span>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold uppercase text-emerald-600 block">Collected</span>
                      <span className="font-bold text-emerald-700">{usd(sec.collectedCents)}</span>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold uppercase text-rose-600 block">Balance</span>
                      <span className="font-bold text-rose-700">{usd(sec.outstandingCents)}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-100 text-[10px] font-bold">
                    <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-emerald-700">Paid: {sec.paidCount}</span>
                    <span className="rounded-md bg-amber-50 px-2 py-0.5 text-amber-700">Partial: {sec.partialCount}</span>
                    <span className="rounded-md bg-rose-50 px-2 py-0.5 text-rose-700">Unpaid: {sec.unpaidCount}</span>
                    {sec.freeCount > 0 && (
                      <span className="rounded-md bg-teal-50 px-2 py-0.5 text-[#0F766E]">Free: {sec.freeCount}</span>
                    )}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* STEP 4: SELECT STUDENT */}
      {currentStep === 4 && selectedSection && (
        <div className="rounded-3xl border border-slate-200/80 bg-white p-5 sm:p-6 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Users className="h-5 w-5 text-[#0F766E]" />
              <h2 className="text-lg font-black text-slate-900">
                Step 4: Select Student ({selectedClass?.label} · Section {selectedSection.name})
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2 self-start">
              {(currentUser?.role === "SCHOOL_ADMIN" || currentUser?.role === "SUPER_ADMIN") && (
                <button
                  type="button"
                  onClick={() => void handleSyncSectionFees()}
                  disabled={syncingSection}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-500 disabled:opacity-60"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncingSection ? "animate-spin" : ""}`} />
                  {syncingSection ? "Syncing..." : "Sync Section Fees"}
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedSectionId(null)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Back to Sections
              </button>
            </div>
          </div>

          {/* Annual Overview (Selected Academic Year & Class/Section) */}
          {annualSummary && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                  Annual Section Overview · {selectedYear?.name} ({selectedClass?.label} · {selectedSection.name})
                </span>
                <span className="text-[11px] font-semibold text-slate-500">
                  {annualSummary.totalInvoices} collectible invoice(s)
                </span>
              </div>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="rounded-2xl border border-blue-100 bg-blue-50/50 p-3.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-blue-700">Annual Expected Fees</div>
                  <div className="mt-1 text-xl font-black text-slate-900">{usd(annualSummary.expectedCents)}</div>
                </div>
                <div className="rounded-2xl border border-emerald-100 bg-emerald-50/50 p-3.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">Annual Collected Fees</div>
                  <div className="mt-1 text-xl font-black text-emerald-700">{usd(annualSummary.collectedCents)}</div>
                </div>
                <div className="rounded-2xl border border-rose-100 bg-rose-50/50 p-3.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-rose-700">Annual Outstanding</div>
                  <div className="mt-1 text-xl font-black text-rose-600">{usd(annualSummary.outstandingCents)}</div>
                </div>
                <div className="rounded-2xl border border-teal-100 bg-teal-50/50 p-3.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#0F766E]">Students w/ Obligations</div>
                  <div className="mt-1 text-xl font-black text-slate-900">
                    {annualSummary.studentsWithObligations}
                    <span className="text-xs font-semibold text-slate-500 ml-1">/ {annualSummary.totalEnrollments}</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Fee Category Filter */}
          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3 space-y-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 mr-1">Fee Category:</span>
              {[
                { key: "ALL", label: "All Categories" },
                { key: "TUITION", label: "Tuition Fee" },
                { key: "EXAM", label: "Examination Fee" },
                { key: "REGISTRATION", label: "Admission Fee" },
                { key: "DISCIPLINARY_FINE", label: "Disciplinary Fine" },
                { key: "EXTERNAL_TRANSFER", label: "External Transfer Fee" },
                { key: "OTHER", label: "Other Fees" },
              ].map((cat) => (
                <button
                  key={cat.key}
                  type="button"
                  onClick={() => {
                    const nextCat = cat.key as typeof step4Category;
                    setStep4Category(nextCat);
                    if (selectedSectionId) {
                      void loadSectionMonthlyOverview(selectedSectionId, nextCat);
                      void loadSectionStudents(selectedSectionId, 1, step4Month, nextCat);
                    }
                  }}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                    step4Category === cat.key
                      ? "bg-[#0F766E] text-white shadow-2xs"
                      : "bg-white border border-slate-200 text-slate-600 hover:bg-teal-50 hover:text-[#0F766E]"
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            {/* Section Monthly Overview (Chronological Academic Year Months) */}
            <div className="border-t border-slate-200/70 pt-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                  Monthly Collection Overview (Click a month to view &amp; collect)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setStep4Month("ALL");
                    if (selectedSectionId) void loadSectionStudents(selectedSectionId, 1, "ALL", step4Category);
                  }}
                  className={`rounded-lg px-3 py-1 text-[11px] font-bold transition cursor-pointer ${
                    step4Month === "ALL"
                      ? "bg-blue-600 text-white shadow-2xs"
                      : "bg-white border border-slate-200 text-slate-700 hover:bg-blue-50 hover:text-blue-700"
                  }`}
                >
                  All Months ({annualSummary?.totalEnrollments ?? sectionTotal} students)
                </button>
              </div>

              {loadingMonthlyOverview ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5">
                  {[1, 2, 3, 4].map((i) => (
                    <div key={i} className="h-28 rounded-xl bg-slate-200/60 animate-pulse" />
                  ))}
                </div>
              ) : monthlyOverview.length === 0 ? (
                <p className="text-xs text-slate-500 py-3">No monthly schedule configured for this academic year.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5">
                  {monthlyOverview.map((m) => {
                    const isSelected = step4Month === m.billingMonth;
                    const hasInvoices = m.invoiceCount > 0;
                    const pct = m.expectedCents > 0 ? Math.min(100, Math.round((m.collectedCents / m.expectedCents) * 100)) : 0;
                    return (
                      <button
                        key={m.key}
                        type="button"
                        onClick={() => {
                          setStep4Month(m.billingMonth);
                          if (selectedSectionId) void loadSectionStudents(selectedSectionId, 1, m.billingMonth, step4Category);
                        }}
                        className={`text-left rounded-xl border p-3 transition cursor-pointer ${
                          isSelected
                            ? "border-blue-600 bg-blue-50/70 ring-2 ring-blue-500/20 shadow-xs"
                            : hasInvoices
                              ? "border-slate-200 bg-white hover:border-blue-300 hover:bg-slate-50/60"
                              : "border-slate-200/70 bg-slate-50/50 hover:border-slate-300"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className={`text-xs font-black ${isSelected ? "text-blue-700" : "text-slate-900"}`}>
                            {m.billingMonth}
                          </span>
                          {hasInvoices ? (
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                              {pct}%
                            </span>
                          ) : (
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-400">
                              No Invoices
                            </span>
                          )}
                        </div>

                        {hasInvoices ? (
                          <>
                            <div className="mt-2 grid grid-cols-3 gap-1 text-[11px]">
                              <div>
                                <span className="block text-[9px] font-bold uppercase text-slate-400">Expected</span>
                                <span className="font-bold text-slate-800">{usd(m.expectedCents)}</span>
                              </div>
                              <div>
                                <span className="block text-[9px] font-bold uppercase text-emerald-600">Collected</span>
                                <span className="font-bold text-emerald-700">{usd(m.collectedCents)}</span>
                              </div>
                              <div>
                                <span className="block text-[9px] font-bold uppercase text-rose-500">Outstanding</span>
                                <span className="font-bold text-rose-600">{usd(m.outstandingCents)}</span>
                              </div>
                            </div>
                            <div className="mt-2 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                              <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${pct}%` }} />
                            </div>
                            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px] font-semibold text-slate-600">
                              <span>{m.expectedStudents} exp</span>
                              <span>·</span>
                              <span className="text-emerald-700">{m.fullyPaidStudents} paid</span>
                              <span>·</span>
                              <span className="text-amber-700">{m.partiallyPaidStudents} part</span>
                              <span>·</span>
                              <span className="text-rose-600">{m.unpaidStudents} unpaid</span>
                            </div>
                          </>
                        ) : (
                          <p className="mt-2 text-[11px] text-slate-400">No applicable invoices billed for this month.</p>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Selected Month Highlight Strip */}
          {step4Month !== "ALL" && (() => {
            const activeMonth = monthlyOverview.find((m) => m.billingMonth === step4Month);
            if (!activeMonth) return null;
            return (
              <div className="rounded-2xl border border-blue-200 bg-blue-50/60 p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-blue-700">Selected Month</span>
                  <h4 className="text-sm font-black text-slate-900">{activeMonth.billingMonth} — Student Collection Details</h4>
                </div>
                <div className="flex flex-wrap items-center gap-4 text-xs">
                  <div><span className="text-slate-500">Expected: </span><b className="text-slate-900">{usd(activeMonth.expectedCents)}</b></div>
                  <div><span className="text-slate-500">Collected: </span><b className="text-emerald-700">{usd(activeMonth.collectedCents)}</b></div>
                  <div><span className="text-slate-500">Outstanding: </span><b className="text-rose-600">{usd(activeMonth.outstandingCents)}</b></div>
                  <div className="text-[11px] text-slate-600">
                    {activeMonth.expectedStudents} Expected · {activeMonth.fullyPaidStudents} Paid · {activeMonth.partiallyPaidStudents} Partial · {activeMonth.unpaidStudents} Unpaid
                  </div>
                </div>
              </div>
            );
          })()}

          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
                placeholder="Search by student name, Permanent ID, Roll #, Guardian name or phone..."
                className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-9 pr-3 text-xs font-medium outline-none focus:bg-white focus:border-[#0F766E]"
              />
            </div>
            <select
              value={studentStatusFilter}
              onChange={(e) => setStudentStatusFilter(e.target.value)}
              className="h-10 rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-xs font-semibold text-slate-700 outline-none focus:bg-white focus:border-[#0F766E]"
            >
              <option value="ALL">All Fee Statuses</option>
              <option value="UNPAID">Unpaid</option>
              <option value="OVERDUE">Overdue</option>
              <option value="PARTIAL">Partial</option>
              <option value="PAID">Paid</option>
              <option value="WAIVED">Waived</option>
              <option value="FREE">Free Education</option>
            </select>
          </div>

          {loadingStudents ? (
            <div className="space-y-2">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-14 rounded-xl bg-slate-100 animate-pulse" />
              ))}
            </div>
          ) : !filteredStudents.length ? (
            <p className="py-10 text-center text-sm text-slate-400">
              {step4Month !== "ALL"
                ? `No students have applicable invoices for ${step4Month}.`
                : "No enrolled students match your filter."}
            </p>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto rounded-2xl border border-slate-200/80">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-[11px] font-bold uppercase text-slate-500 border-b border-slate-100">
                    <tr>
                      <th className="px-4 py-3">Roll #</th>
                      <th className="px-4 py-3">Student</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Expected Fee</th>
                      <th className="px-4 py-3">Discount / Waiver</th>
                      <th className="px-4 py-3">Net Due</th>
                      <th className="px-4 py-3">Paid</th>
                      <th className="px-4 py-3">Remaining</th>
                      <th className="px-4 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredStudents.map((s) => {
                      const allInvs = s.invoices ?? [];
                      const rowGross = s.grossCents ?? allInvs.reduce((acc, i) => acc + i.grossCents, 0);
                      const rowDiscount = s.discountCents ?? allInvs.reduce((acc, i) => acc + i.discountCents, 0);
                      const rowExpected = s.expectedCents;
                      const rowPaid = s.paidCents;
                      const rowOut = s.outstandingCents;
                      const rowStatus = s.feeStatus;
                      const firstUnpaid = allInvs.find((i) => i.outstandingCents > 0 && i.status !== "WAIVED" && i.status !== "CANCELLED") ?? null;
                      return (
                      <tr key={s.studentId} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-mono font-bold text-slate-500">#{s.rollNumber}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2.5">
                            {s.photoUrl ? (
                              <img src={s.photoUrl} alt={s.name} className="h-8 w-8 rounded-full object-cover border border-slate-200" />
                            ) : (
                              <div className="grid h-8 w-8 place-items-center rounded-full bg-blue-50 text-blue-700 font-bold text-xs">
                                {s.name.charAt(0)}
                              </div>
                            )}
                            <div>
                              <div className="font-bold text-slate-900">{s.name}</div>
                              <div className="font-mono text-[11px] text-slate-500">{s.permanentId}</div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${statusPill(rowStatus)}`}>
                            {rowStatus === "PARTIAL" ? "PARTIALLY_PAID" : rowStatus}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-semibold text-slate-700">{usd(rowGross)}</td>
                        <td className="px-4 py-3 font-semibold text-teal-700">{rowDiscount > 0 ? `-${usd(rowDiscount)}` : "$0"}</td>
                        <td className="px-4 py-3 font-bold text-slate-900">{usd(rowExpected)}</td>
                        <td className="px-4 py-3 font-semibold text-emerald-700">{usd(rowPaid)}</td>
                        <td className="px-4 py-3 font-black text-rose-600">{usd(rowOut)}</td>
                        <td className="px-4 py-3 text-right whitespace-nowrap space-x-1.5">
                          {!readOnly && firstUnpaid && (
                            <button
                              type="button"
                              onClick={() => openPaymentModal(firstUnpaid, s.studentId, s.name)}
                              className="inline-flex items-center gap-1 rounded-xl bg-[#0F766E] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-teal-700 cursor-pointer"
                            >
                              <CreditCard className="h-3.5 w-3.5" />
                              Collect Payment
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void handleSelectStudent(s.studentId)}
                            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                          >
                            Profile
                            <ChevronRight className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Cards */}
              <div className="grid gap-3 md:hidden">
                {filteredStudents.map((s) => {
                  const allInvs = s.invoices ?? [];
                  const rowGross = s.grossCents ?? allInvs.reduce((acc, i) => acc + i.grossCents, 0);
                  const rowDiscount = s.discountCents ?? allInvs.reduce((acc, i) => acc + i.discountCents, 0);
                  const rowExpected = s.expectedCents;
                  const rowPaid = s.paidCents;
                  const rowOut = s.outstandingCents;
                  const rowStatus = s.feeStatus;
                  const firstUnpaid = allInvs.find((i) => i.outstandingCents > 0 && i.status !== "WAIVED" && i.status !== "CANCELLED") ?? null;
                  return (
                  <div key={s.studentId} className="rounded-2xl border border-slate-200 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        <div className="grid h-9 w-9 place-items-center rounded-full bg-blue-50 text-blue-700 font-bold text-xs">
                          {s.name.charAt(0)}
                        </div>
                        <div>
                          <div className="font-bold text-slate-900 text-sm">{s.name}</div>
                          <div className="font-mono text-[11px] text-slate-500">
                            {s.permanentId} · Roll #{s.rollNumber}
                          </div>
                        </div>
                      </div>
                      <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusPill(rowStatus)}`}>
                        {rowStatus === "PARTIAL" ? "PARTIALLY_PAID" : rowStatus}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                      <div><span className="text-slate-400 block text-[10px]">Expected</span><b>{usd(rowGross)}</b></div>
                      <div><span className="text-teal-600 block text-[10px]">Discount</span><b className="text-teal-700">{usd(rowDiscount)}</b></div>
                      <div><span className="text-emerald-600 block text-[10px]">Paid</span><b className="text-emerald-700">{usd(rowPaid)}</b></div>
                      <div><span className="text-rose-600 block text-[10px]">Remaining</span><b className="text-rose-600">{usd(rowOut)}</b></div>
                    </div>
                    <div className="flex gap-2">
                      {!readOnly && firstUnpaid && (
                        <button
                          type="button"
                          onClick={() => openPaymentModal(firstUnpaid, s.studentId, s.name)}
                          className="flex-1 rounded-xl bg-[#0F766E] py-2 text-xs font-bold text-white cursor-pointer"
                        >
                          Collect Payment
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleSelectStudent(s.studentId)}
                        className="flex-1 rounded-xl border border-slate-200 py-2 text-xs font-bold text-slate-700 cursor-pointer"
                      >
                        Profile
                      </button>
                    </div>
                  </div>
                  );
                })}
              </div>

              {sectionTotal > 50 && (
                <div className="flex items-center justify-between pt-3 border-t border-slate-100 text-xs text-slate-600">
                  <span>Showing page {sectionPage} ({sectionTotal} total matching)</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={sectionPage <= 1}
                      onClick={() => selectedSectionId && void loadSectionStudents(selectedSectionId, sectionPage - 1, step4Month, step4Category)}
                      className="rounded-lg border border-slate-200 px-3 py-1 font-bold disabled:opacity-40"
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      disabled={sectionPage * 50 >= sectionTotal}
                      onClick={() => selectedSectionId && void loadSectionStudents(selectedSectionId, sectionPage + 1, step4Month, step4Category)}
                      className="rounded-lg border border-slate-200 px-3 py-1 font-bold disabled:opacity-40"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* STEP 5: STUDENT FINANCIAL PROFILE */}
      {currentStep === 5 && (
        <div className="space-y-5">
          {loadingProfile || !profile ? (
            <div className="h-64 rounded-3xl bg-white border border-slate-200 animate-pulse" />
          ) : (
            <>
              <div className="rounded-3xl border border-slate-200/80 bg-white p-5 sm:p-6 shadow-xs space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5">
                    {profile.student.photoUrl ? (
                      <img src={profile.student.photoUrl} alt={profile.student.name} className="h-14 w-14 rounded-2xl object-cover border border-slate-200" />
                    ) : (
                      <div className="grid h-14 w-14 place-items-center rounded-2xl bg-blue-50 text-blue-700 font-black text-xl">
                        <User className="h-7 w-7" />
                      </div>
                    )}
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-xl font-black text-slate-900">{profile.student.name}</h2>
                        <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${statusPill(profile.summary.paymentStatus)}`}>
                          {profile.summary.paymentStatus}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5 font-mono">
                        {profile.student.permanentId} · Roll #{profile.enrollment.rollNumber} · {profile.enrollment.academicYearName} · {profile.enrollment.classLabel} · Section {profile.enrollment.sectionName}
                      </p>
                      {profile.student.guardianName && (
                        <p className="text-xs text-slate-600 mt-0.5">
                          Guardian: <b>{profile.student.guardianName}</b> {profile.student.guardianPhone ? `(${profile.student.guardianPhone})` : ""}
                        </p>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setSelectedStudentId(null)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 self-start"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" /> Back to Student List
                  </button>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-4 border-t border-slate-100">
                  <div className="rounded-2xl bg-slate-50 p-3.5 border border-slate-200/70">
                    <span className="text-[10px] font-bold uppercase text-slate-500">Total Expected</span>
                    <div className="mt-1 text-xl font-black text-slate-900">{usd(profile.summary.totalExpectedCents)}</div>
                  </div>
                  <div className="rounded-2xl bg-emerald-50/70 p-3.5 border border-emerald-200/70">
                    <span className="text-[10px] font-bold uppercase text-emerald-700">Total Paid</span>
                    <div className="mt-1 text-xl font-black text-emerald-900">{usd(profile.summary.totalPaidCents)}</div>
                  </div>
                  <div className="rounded-2xl bg-rose-50/70 p-3.5 border border-rose-200/70">
                    <span className="text-[10px] font-bold uppercase text-rose-700">Outstanding Balance</span>
                    <div className="mt-1 text-xl font-black text-rose-900">{usd(profile.summary.outstandingBalanceCents)}</div>
                  </div>
                  <div className="rounded-2xl bg-teal-50/70 p-3.5 border border-teal-200/70">
                    <span className="text-[10px] font-bold uppercase text-[#0F766E]">Applicable Monthly Fee</span>
                    <div className="mt-1 text-xl font-black text-teal-950">
                      {profile.effectiveFeeStructure ? `$${profile.effectiveFeeStructure.monthlyFee}/mo` : "Not Configured"}
                    </div>
                  </div>
                </div>

                {(profile.arrangements.length > 0 || profile.invoices.some((i) => i.status === "WAIVED")) && (
                  <div className="rounded-2xl border border-teal-200 bg-teal-50/70 p-4 text-xs space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Sparkles className="h-4 w-4 text-[#0F766E]" />
                        <span className="font-black text-[#0F766E] uppercase tracking-wider text-[11px]">
                          Student Fee Obligation &amp; Exemption Status
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPlanModalOpen(true)}
                        className="rounded-lg border border-teal-300 bg-white px-2.5 py-1 text-[11px] font-bold text-[#0F766E] hover:bg-teal-50"
                      >
                        Request Fee Plan Change
                      </button>
                    </div>
                    {profile.arrangements.map((a) => {
                      const baseMo = profile.effectiveFeeStructure?.monthlyFee ?? 0;
                      let obligationText = "";
                      if (a.arrangementType === "FREE_EDUCATION" || a.arrangementType === "TEMP_FREE") {
                        obligationText = "FREE EDUCATION — $0.00 required from student (100% exempted).";
                      } else if (a.arrangementType === "PARTIAL_DISCOUNT") {
                        const discounted = a.discountPercent
                          ? Math.max(0, Math.round(baseMo * (1 - a.discountPercent / 100)))
                          : Math.max(0, baseMo - (a.discountAmount ?? 0));
                        obligationText = `PARTIAL DISCOUNT — Student pays $${discounted}/mo (instead of $${baseMo}/mo standard).`;
                      } else if (a.arrangementType === "SPECIAL_FEE") {
                        obligationText = `SPECIAL FEE — Student pays $${a.specialMonthlyFee ?? 0}/mo (instead of $${baseMo}/mo standard).`;
                      } else {
                        obligationText = `${a.arrangementType.replace(/_/g, " ")} — ${a.reason}`;
                      }
                      return (
                        <div key={a.id} className="rounded-xl bg-white border border-teal-200/80 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                          <div>
                            <div className="font-black text-teal-950">{obligationText}</div>
                            <div className="text-[11px] text-slate-600 mt-0.5">Reason: {a.reason}</div>
                          </div>
                          <div className="text-[10px] font-semibold text-slate-500">
                            From {new Date(a.effectiveFrom).toLocaleDateString()}
                            {a.effectiveTo ? ` to ${new Date(a.effectiveTo).toLocaleDateString()}` : ""}
                          </div>
                        </div>
                      );
                    })}
                    {profile.arrangements.length === 0 && (
                      <div className="rounded-xl bg-white border border-teal-200/80 p-3 font-semibold text-teal-950">
                        This student has waived invoice(s) marked at $0.00 due. Remaining active invoices are shown below.
                      </div>
                    )}
                  </div>
                )}

                {profile.arrangements.length === 0 && !profile.invoices.some((i) => i.status === "WAIVED") && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => setPlanModalOpen(true)}
                      className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
                    >
                      Request Free Education / Discount Plan
                    </button>
                  </div>
                )}
              </div>

              {/* Invoices Table */}
              <div className="rounded-3xl border border-slate-200/80 bg-white shadow-xs overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-100 flex items-center gap-2">
                  <FileText className="h-4 w-4 text-[#0F766E]" />
                  <h3 className="text-sm font-black text-slate-900">Invoices ({profile.invoices.length})</h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-[11px] font-bold uppercase text-slate-500 border-b border-slate-100">
                      <tr>
                        <th className="px-4 py-3">Invoice #</th>
                        <th className="px-4 py-3">Description</th>
                        <th className="px-4 py-3">Original</th>
                        <th className="px-4 py-3">Discount</th>
                        <th className="px-4 py-3">Paid</th>
                        <th className="px-4 py-3">Balance</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3 text-right">Collect</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {profile.invoices.length === 0 ? (
                        <tr><td colSpan={8} className="p-8 text-center text-slate-400">No invoices generated for this student yet.</td></tr>
                      ) : (
                        profile.invoices.map((inv) => (
                          <tr key={inv.id} className="hover:bg-slate-50/70">
                            <td className="px-4 py-3 font-mono font-bold text-slate-800">{inv.invoiceNumber || inv.id.slice(0, 8)}</td>
                            <td className="px-4 py-3">
                              <div className="font-bold text-slate-900">{inv.title}</div>
                              <div className="text-[10px] text-slate-500">{inv.type} {inv.billingMonth ? `· ${inv.billingMonth}` : ""}</div>
                            </td>
                            <td className="px-4 py-3 font-semibold">{usd(inv.grossCents)}</td>
                            <td className="px-4 py-3 text-teal-700 font-semibold">{usd(inv.discountCents)}</td>
                            <td className="px-4 py-3 text-emerald-700 font-semibold">{usd(inv.paidCents)}</td>
                            <td className="px-4 py-3 font-black text-rose-600">{usd(inv.outstandingCents)}</td>
                            <td className="px-4 py-3">
                              <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusPill(inv.status)}`}>{inv.status}</span>
                            </td>
                            <td className="px-4 py-3 text-right space-x-1.5">
                              {!inv.isCollectibleHere ? (
                                <span className="text-[11px] font-semibold text-slate-400">Transferred</span>
                              ) : readOnly ? (
                                <span className="text-[11px] font-semibold text-slate-400">Audit View</span>
                              ) : inv.outstandingCents > 0 && inv.status !== "WAIVED" ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => openPaymentModal(inv)}
                                    className="inline-flex items-center gap-1 rounded-xl bg-[#0F766E] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-teal-700"
                                  >
                                    <CreditCard className="h-3.5 w-3.5" />
                                    Record Payment
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setPlanStudentFeeId(inv.id);
                                      setPlanType("SPECIAL_DISCOUNT");
                                      setPlanModalOpen(true);
                                    }}
                                    className="inline-flex items-center rounded-lg border border-slate-200 px-2 py-1 text-[10px] font-bold text-slate-600 hover:bg-slate-50"
                                  >
                                    Request Waiver
                                  </button>
                                </>
                              ) : (
                                <span className="text-[11px] font-semibold text-emerald-600">Settled</span>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Payment History & Receipts */}
              <div className="rounded-3xl border border-slate-200/80 bg-white shadow-xs overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-100 flex items-center gap-2">
                  <Receipt className="h-4 w-4 text-[#0F766E]" />
                  <h3 className="text-sm font-black text-slate-900">Payment History &amp; Receipts ({profile.payments.length})</h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-[11px] font-bold uppercase text-slate-500 border-b border-slate-100">
                      <tr>
                        <th className="px-4 py-3">Receipt #</th>
                        <th className="px-4 py-3">Date</th>
                        <th className="px-4 py-3">Invoice</th>
                        <th className="px-4 py-3">Method &amp; Ref</th>
                        <th className="px-4 py-3">Collector</th>
                        <th className="px-4 py-3">Amount</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {profile.payments.length === 0 ? (
                        <tr><td colSpan={7} className="p-8 text-center text-slate-400">No payments recorded yet.</td></tr>
                      ) : (
                        profile.payments.map((p) => (
                          <tr key={p.id} className={p.voidedAt ? "bg-rose-50/40 opacity-75" : "hover:bg-slate-50/70"}>
                            <td className="px-4 py-3 font-mono font-bold text-slate-900">
                              {p.receiptNumber}
                              {p.voidedAt && <span className="ml-1.5 rounded bg-rose-100 px-1.5 py-0.5 text-[9px] text-rose-700">REVERSED</span>}
                            </td>
                            <td className="px-4 py-3 text-slate-600">{new Date(p.createdAt).toLocaleDateString()}</td>
                            <td className="px-4 py-3 font-semibold text-slate-700">{p.invoiceNumber}</td>
                            <td className="px-4 py-3">
                              <span className="font-bold text-slate-800">{p.paymentMethod}</span>
                              {p.transactionRef && <span className="ml-1 font-mono text-[11px] text-slate-500">#{p.transactionRef}</span>}
                            </td>
                            <td className="px-4 py-3 text-slate-600">{p.collectorName}</td>
                            <td className="px-4 py-3 font-black text-emerald-700">{usd(p.amountCents)}</td>
                            <td className="px-4 py-3 text-right space-x-1.5">
                              <button
                                type="button"
                                onClick={() => setReceiptPreview(p)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
                              >
                                <Printer className="h-3 w-3" /> Receipt
                              </button>
                              {!p.voidedAt && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReverseTarget(p);
                                    setReverseAmountUsd((p.amountCents / 100).toFixed(2));
                                    setReverseReason("");
                                  }}
                                  className="inline-flex items-center rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                                >
                                  Reverse
                                </button>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Permanent Financial History Across All Academic Years */}
              {profile.allYearsHistory && profile.allYearsHistory.length > 0 && (
                <div className="rounded-3xl border border-slate-200/80 bg-white shadow-xs overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-black text-slate-900">
                        Permanent Financial History (All Academic Years)
                      </h3>
                      <p className="text-[11px] text-slate-500">
                        Preserved under Permanent ID {profile.student.permanentId} across promotions, transfers, and Alumni status.
                      </p>
                    </div>
                    {profile.allYearsSummary && (
                      <div className="flex flex-wrap gap-2 text-[11px] font-bold">
                        <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-slate-700">
                          All-Time Expected: {usd(profile.allYearsSummary.totalExpectedCents)}
                        </span>
                        <span className="rounded-lg bg-emerald-50 px-2.5 py-1 text-emerald-700">
                          All-Time Paid: {usd(profile.allYearsSummary.totalPaidCents)}
                        </span>
                        <span className={`rounded-lg px-2.5 py-1 ${profile.allYearsSummary.outstandingBalanceCents > 0 ? "bg-rose-50 text-rose-700" : "bg-slate-100 text-slate-700"}`}>
                          All-Time Balance: {usd(profile.allYearsSummary.outstandingBalanceCents)}
                        </span>
                      </div>
                    )}
                  </div>
                  <div className="divide-y divide-slate-100">
                    {profile.allYearsHistory.map((yr) => (
                      <div key={`${yr.academicYearId}-${yr.classLabel}-${yr.sectionName}`} className="p-4 sm:p-5 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-extrabold text-slate-900">
                              {yr.academicYearName} · {yr.classLabel} · Section {yr.sectionName}
                            </span>
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                              {yr.enrollmentStatus}
                            </span>
                            <span className="text-[11px] text-slate-400">({yr.schoolName})</span>
                          </div>
                          <div className="flex items-center gap-3 text-xs">
                            <span className="text-slate-500">Expected: <strong className="text-slate-800">{usd(yr.expectedCents)}</strong></span>
                            <span className="text-emerald-700">Paid: <strong>{usd(yr.paidCents)}</strong></span>
                            <span className={yr.outstandingCents > 0 ? "text-rose-600" : "text-slate-700"}>
                              Balance: <strong>{usd(yr.outstandingCents)}</strong>
                            </span>
                          </div>
                        </div>
                        {yr.payments.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {yr.payments.map((p) => (
                              <span key={p.id} className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] ${p.voidedAt ? "border-rose-200 bg-rose-50 text-rose-600 line-through" : "border-slate-200 bg-slate-50 text-slate-700"}`}>
                                <span className="font-mono font-bold text-slate-500">#{p.receiptNumber}</span>
                                <span>{p.invoiceTitle}</span>
                                <strong className="text-emerald-700">{usd(p.amountCents)}</strong>
                                <span className="text-slate-400">({p.paymentMethod})</span>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {sectionTotal > 50 && (
                <div className="flex items-center justify-between pt-3 border-t border-slate-100 text-xs text-slate-600">
                  <span>Showing page {sectionPage} ({sectionTotal} total enrolled)</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={sectionPage <= 1}
                      onClick={() => selectedSectionId && void handleSelectSection(selectedSectionId, sectionPage - 1)}
                      className="rounded-lg border border-slate-200 px-3 py-1 font-bold disabled:opacity-40"
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      disabled={sectionPage * 50 >= sectionTotal}
                      onClick={() => selectedSectionId && void handleSelectSection(selectedSectionId, sectionPage + 1)}
                      className="rounded-lg border border-slate-200 px-3 py-1 font-bold disabled:opacity-40"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* STEP 6: RECORD PAYMENT MODAL */}
      {payInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4" onClick={() => setPayInvoice(null)}>
          <form
            onSubmit={submitPayment}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-black text-slate-900">Step 6: Record Payment</h3>
                <p className="text-xs text-slate-500">{payStudentName || profile?.student.name || "Student"} · {payInvoice.title}</p>
              </div>
              <button type="button" onClick={() => setPayInvoice(null)} className="text-slate-400 text-lg font-bold">×</button>
            </div>

            <div className="rounded-2xl bg-slate-50 p-3.5 text-xs space-y-1.5 border border-slate-200/70">
              <div className="flex justify-between">
                <span className="text-slate-500">Outstanding Before Payment:</span>
                <span className="font-black text-rose-600">{usd(payInvoice.outstandingCents)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Total Payment Entering:</span>
                <span className="font-black text-[#0F766E]">{usd(allocationsSumCents)}</span>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-1.5">
                <span className="font-bold text-slate-700">Outstanding After Payment:</span>
                <span className="font-black text-slate-900">{usd(remainingAfterPaymentCents)}</span>
              </div>
            </div>

            <label className="block text-xs font-bold text-slate-700">
              Amount Paying (USD) *
              <input
                type="number"
                min="0.01"
                step="0.01"
                max={(payInvoice.outstandingCents / 100).toFixed(2)}
                value={targetTotalUsd}
                onChange={(e) => {
                  const val = e.target.value;
                  setTargetTotalUsd(val);
                  if (allocations.length === 1) {
                    setAllocations([{ ...allocations[0], amountUsd: val }]);
                  }
                }}
                className="mt-1 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm font-black outline-none focus:border-[#0F766E]"
                required
              />
            </label>

            {allocations.length === 1 ? (
              <div className="space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="block text-xs font-bold text-slate-700">
                    Payment Method *
                    <select
                      value={allocations[0].paymentMethod}
                      onChange={(e) =>
                        setAllocations([{ ...allocations[0], paymentMethod: e.target.value as any }])
                      }
                      className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold outline-none focus:border-[#0F766E]"
                    >
                      <option value="CASH">USD Cash</option>
                      <option value="ZAAD">ZAAD</option>
                      <option value="EDAHAB">E-Dahab</option>
                      <option value="SAHAL">SAHAL</option>
                      <option value="BANK_TRANSFER">Bank Transfer</option>
                      <option value="OTHER">Other</option>
                    </select>
                  </label>
                  <label className="block text-xs font-bold text-slate-700">
                    Reference # (optional)
                    <input
                      type="text"
                      value={allocations[0].transactionRef}
                      onChange={(e) =>
                        setAllocations([{ ...allocations[0], transactionRef: e.target.value }])
                      }
                      placeholder="e.g. ZAAD / SAHAL Ref #"
                      className="mt-1 h-10 w-full rounded-xl border border-slate-200 px-3 text-xs outline-none focus:border-[#0F766E]"
                    />
                  </label>
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() =>
                      setAllocations((prev) => [
                        prev[0],
                        { paymentMethod: "ZAAD", amountUsd: "0.00", transactionRef: "" },
                      ])
                    }
                    className="text-[11px] font-bold text-[#0F766E] hover:underline"
                  >
                    + Split across multiple payment methods
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700">Split Payment Allocations</span>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        setAllocations([{ ...allocations[0], amountUsd: targetTotalUsd }])
                      }
                      className="text-[11px] font-semibold text-slate-500 hover:underline"
                    >
                      Single method
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setAllocations((prev) => [...prev, { paymentMethod: "ZAAD", amountUsd: "0.00", transactionRef: "" }])
                      }
                      className="text-xs font-bold text-[#0F766E] hover:underline"
                    >
                      + Add Method
                    </button>
                  </div>
                </div>
                {allocations.map((alloc, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center rounded-xl border border-slate-200 p-2 bg-slate-50/50">
                    <select
                      value={alloc.paymentMethod}
                      onChange={(e) =>
                        setAllocations((prev) =>
                          prev.map((a, i) => (i === idx ? { ...a, paymentMethod: e.target.value as any } : a))
                        )
                      }
                      className="col-span-4 h-9 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold"
                    >
                      <option value="CASH">USD Cash</option>
                      <option value="ZAAD">ZAAD</option>
                      <option value="EDAHAB">E-Dahab</option>
                      <option value="SAHAL">SAHAL</option>
                      <option value="BANK_TRANSFER">Bank Transfer</option>
                      <option value="OTHER">Other</option>
                    </select>
                    <input
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={alloc.amountUsd}
                      onChange={(e) =>
                        setAllocations((prev) =>
                          prev.map((a, i) => (i === idx ? { ...a, amountUsd: e.target.value } : a))
                        )
                      }
                      className="col-span-3 h-9 rounded-lg border border-slate-200 bg-white px-2 text-xs font-bold"
                      required
                    />
                    <input
                      type="text"
                      value={alloc.transactionRef}
                      onChange={(e) =>
                        setAllocations((prev) =>
                          prev.map((a, i) => (i === idx ? { ...a, transactionRef: e.target.value } : a))
                        )
                      }
                      placeholder="Ref #"
                      className="col-span-4 h-9 rounded-lg border border-slate-200 bg-white px-2 text-xs"
                    />
                    {allocations.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setAllocations((prev) => prev.filter((_, i) => i !== idx))}
                        className="col-span-1 text-rose-500 font-bold text-sm"
                      >
                        ×
                      </button>
                    )}
                  </div>
                ))}
                {!exceedsOutstanding && allocationsSumCents !== parsedTargetCents && (
                  <p className="text-[11px] font-semibold text-rose-600">
                    Split amounts ({usd(allocationsSumCents)}) must equal Total Payment ({usd(parsedTargetCents)}).
                  </p>
                )}
              </div>
            )}

            {exceedsOutstanding && (
              <p className="text-[11px] font-semibold text-rose-600">
                Payment ({usd(allocationsSumCents)}) cannot exceed Remaining Balance ({usd(payInvoice.outstandingCents)}).
              </p>
            )}

            <input
              type="text"
              value={paymentNote}
              onChange={(e) => setPaymentNote(e.target.value)}
              placeholder="Receipt note (optional)"
              className="h-10 w-full rounded-xl border border-slate-200 px-3 text-xs"
            />

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPayInvoice(null)}
                className="h-10 rounded-xl border border-slate-200 px-4 text-xs font-bold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingPayment || !allocationsMatchTotal}
                className="h-10 rounded-xl bg-[#0F766E] px-5 text-xs font-bold text-white hover:bg-teal-700 disabled:opacity-50"
              >
                {submittingPayment ? "Processing..." : "Confirm Payment & Issue Receipt"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Reverse Payment Confirmation Modal */}
      {reverseTarget && profile && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4" onClick={() => setReverseTarget(null)}>
          <form
            onSubmit={confirmReversePayment}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="grid h-9 w-9 place-items-center rounded-xl bg-rose-50 text-rose-600">
                  <AlertCircle className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">Reverse Payment</h3>
                  <p className="text-xs text-slate-500">Receipt #{reverseTarget.receiptNumber}</p>
                </div>
              </div>
              <button type="button" onClick={() => setReverseTarget(null)} className="text-slate-400 font-bold text-lg">×</button>
            </div>

            <div className="rounded-2xl bg-rose-50/70 border border-rose-200/80 p-3.5 text-xs space-y-1">
              <div className="flex justify-between"><span className="text-slate-600">Student:</span><b>{profile.student.name}</b></div>
              <div className="flex justify-between"><span className="text-slate-600">Invoice:</span><b>{reverseTarget.invoiceNumber}</b></div>
              <div className="flex justify-between"><span className="text-slate-600">Amount to Reverse:</span><b className="text-rose-700">{usd(reverseTarget.amountCents)}</b></div>
              <p className="pt-1.5 text-[11px] text-rose-700">
                Original receipt history is preserved. This posts an immutable reversal entry to the ledger and restores the student&apos;s balance.
              </p>
            </div>

            <label className="block text-xs font-bold text-slate-700">
              Reversal Amount (USD — Full or Partial) *
              <input
                type="number"
                min="0.01"
                step="0.01"
                max={(reverseTarget.amountCents / 100).toFixed(2)}
                value={reverseAmountUsd}
                onChange={(e) => setReverseAmountUsd(e.target.value)}
                className="mt-1 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm font-black outline-none focus:border-rose-500"
                required
              />
            </label>

            <label className="block text-xs font-bold text-slate-700">
              Reversal Reason *
              <textarea
                rows={3}
                value={reverseReason}
                onChange={(e) => setReverseReason(e.target.value)}
                placeholder="Explain why this payment is being reversed (min 5 characters)..."
                className="mt-1 w-full rounded-xl border border-slate-200 p-3 text-xs outline-none focus:border-rose-500"
                required
                minLength={5}
              />
            </label>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setReverseTarget(null)}
                className="h-10 rounded-xl border border-slate-200 px-4 text-xs font-bold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={reversing || reverseReason.trim().length < 5}
                className="h-10 rounded-xl bg-rose-600 px-5 text-xs font-bold text-white hover:bg-rose-500 disabled:opacity-50"
              >
                {reversing ? "Submitting..." : "Submit Reversal Request"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Request Fee Plan Change Modal */}
      {planModalOpen && profile && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4" onClick={() => setPlanModalOpen(false)}>
          <form
            onSubmit={handleSubmitPlanChange}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-black text-slate-900">Request Fee Plan / Exemption</h3>
                <p className="text-xs text-slate-500">{profile.student.name} · {profile.enrollment.classLabel}</p>
              </div>
              <button type="button" onClick={() => setPlanModalOpen(false)} className="text-slate-400 font-bold text-lg">×</button>
            </div>

            <label className="block text-xs font-bold text-slate-700">
              Plan / Exemption Type *
              <select
                value={planType}
                onChange={(e) => setPlanType(e.target.value as any)}
                className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold"
              >
                <option value="FREE_EDUCATION">Free Education (100% Exempt)</option>
                <option value="SPECIAL_DISCOUNT">Special Discount</option>
                <option value="INDIVIDUAL_DISCOUNT">Individual Discount</option>
              </select>
            </label>

            {planType !== "FREE_EDUCATION" && (
              <div className="grid grid-cols-2 gap-2.5">
                <label className="block text-xs font-bold text-slate-700">
                  Discount %
                  <input
                    type="number"
                    min="1"
                    max="100"
                    value={planPercent}
                    onChange={(e) => setPlanPercent(e.target.value)}
                    placeholder="e.g. 50"
                    className="mt-1 h-10 w-full rounded-xl border border-slate-200 px-3 text-xs"
                  />
                </label>
                <label className="block text-xs font-bold text-slate-700">
                  Or Amount (USD)
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    value={planAmountUsd}
                    onChange={(e) => setPlanAmountUsd(e.target.value)}
                    placeholder="e.g. 20"
                    className="mt-1 h-10 w-full rounded-xl border border-slate-200 px-3 text-xs"
                  />
                </label>
              </div>
            )}

            <label className="block text-xs font-bold text-slate-700">
              Reason *
              <textarea
                rows={3}
                value={planReason}
                onChange={(e) => setPlanReason(e.target.value)}
                placeholder="Explain why this fee plan or exemption is requested (min 5 chars)..."
                className="mt-1 w-full rounded-xl border border-slate-200 p-3 text-xs"
                required
                minLength={5}
              />
            </label>

            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setPlanModalOpen(false)} className="h-10 rounded-xl border border-slate-200 px-4 text-xs font-bold text-slate-600">
                Cancel
              </button>
              <button type="submit" disabled={submittingPlan} className="h-10 rounded-xl bg-[#0F766E] px-5 text-xs font-bold text-white hover:bg-teal-700 disabled:opacity-50">
                {submittingPlan ? "Submitting..." : "Submit for Approval"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Printable Receipt Modal */}
      {receiptPreview && profile && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4" onClick={() => setReceiptPreview(null)}>
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <DollarSign className="h-5 w-5 text-[#0F766E]" />
                <h3 className="text-base font-black text-slate-900">Official Payment Receipt</h3>
              </div>
              <button type="button" onClick={() => setReceiptPreview(null)} className="text-slate-400 font-bold text-lg">×</button>
            </div>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between"><span className="text-slate-500">Receipt #:</span><b className="font-mono">{receiptPreview.receiptNumber}</b></div>
              <div className="flex justify-between"><span className="text-slate-500">Student:</span><b>{profile.student.name} ({profile.student.permanentId})</b></div>
              <div className="flex justify-between"><span className="text-slate-500">Invoice:</span><b>{receiptPreview.invoiceNumber} — {receiptPreview.feeTitle}</b></div>
              <div className="flex justify-between"><span className="text-slate-500">Date:</span><b>{new Date(receiptPreview.createdAt).toLocaleString()}</b></div>
              <div className="flex justify-between"><span className="text-slate-500">Collector:</span><b>{receiptPreview.collectorName}</b></div>
              <div className="border-t border-slate-100 pt-2 space-y-1">
                {receiptPreview.allocations.map((a) => (
                  <div key={a.id} className="flex justify-between text-[11px]">
                    <span>{a.paymentMethod} {a.transactionRef ? `(#${a.transactionRef})` : ""}</span>
                    <b>{usd(a.amountCents)}</b>
                  </div>
                ))}
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-2 text-sm">
                <span className="font-bold">Total Paid:</span>
                <span className="font-black text-[#0F766E]">{usd(receiptPreview.amountCents)}</span>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white">
                <Printer className="h-3.5 w-3.5" /> Print Receipt
              </button>
              <button type="button" onClick={() => setReceiptPreview(null)} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700">
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
