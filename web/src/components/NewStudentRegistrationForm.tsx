import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  FileText,
  GraduationCap,
  Info,
  Loader2,
  Mail,
  MapPin,
  Phone,
  Plus,
  Save,
  Search,
  ShieldAlert,
  Trash2,
  Upload,
  UserRound,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { api } from "../lib/api";
import { RoleAvatarIcon } from "./AdminAvatar";

export type PlacementYear = {
  id: string;
  name: string;
  isCurrent: boolean;
  startDate?: string;
  endDate?: string;
  classes: Array<{
    id: string;
    level: string;
    label: string;
    sections: Array<{ id: string; name: string; studentsCount?: number }>;
  }>;
};

type GuardianHit = {
  id: string;
  publicId: string;
  firstName: string;
  lastName: string;
  phone: string;
  email: string | null;
  nationalId: string | null;
};

type StagedGuardian = {
  key: string;
  mode: "existing" | "new";
  id?: string;
  publicId?: string;
  firstName: string;
  lastName: string;
  relationship: "FATHER" | "MOTHER" | "GUARDIAN";
  phone: string;
  email: string;
  nationalId: string;
};

type StagedDocument = {
  key: string;
  kind: string;
  title: string;
  file: File;
};

type FeePreviewResponse = {
  configured: boolean;
  source: "CLASS_DEFAULT" | "SECTION_OVERRIDE" | null;
  monthlyFee: number;
  admissionFee: number;
  chargeAdmissionMonth: boolean;
  chargeableMonths: string[];
  dueDayOfMonth?: number;
  admissionMonthLabel: string;
  isAdmissionMonthBilled: boolean;
  requiresApproval: boolean;
  initialSchedule: Array<{
    monthKey: string;
    billingMonthLabel: string;
    dueDate: string;
    baseAmount: number;
    discountAmount: number;
    effectiveAmount: number;
    precedenceSource: string;
  }>;
  initialTuitionTotal: number;
  approvedSchedule: Array<{
    monthKey: string;
    billingMonthLabel: string;
    dueDate: string;
    baseAmount: number;
    discountAmount: number;
    effectiveAmount: number;
    precedenceSource: string;
  }>;
  approvedTuitionTotal: number;
};

type SavedDraft = {
  id: string;
  title: string;
  payload: Record<string, any>;
  updatedAt: string;
};

const DOCUMENT_KIND_LABELS: Record<string, string> = {
  BIRTH_CERTIFICATE: "Birth Certificate",
  NATIONAL_ID: "National ID / NIRA",
  TRANSFER_CERTIFICATE: "Transfer Certificate",
  PREVIOUS_SCHOOL: "Previous School Record",
  EDUCATION_CERTIFICATE: "Education Certificate",
  PASSPORT: "Passport",
  OTHER: "Other Document",
};

const PAYMENT_METHOD_OPTIONS = [
  ["CASH", "USD Cash"],
  ["ZAAD", "ZAAD"],
  ["EDAHAB", "E-Dahab"],
  ["SAHAL", "SAHAL"],
  ["BANK_TRANSFER", "Bank Transfer"],
  ["OTHER", "Other"],
] as const;

const fieldInputClass =
  "mt-1.5 w-full rounded-xl border border-slate-200/90 bg-slate-50/50 px-3.5 py-2.5 text-sm text-slate-900 shadow-2xs outline-none transition placeholder:text-slate-400 hover:bg-white focus:border-blue-500 focus:bg-white focus:ring-4 focus:ring-blue-500/10 disabled:bg-slate-100 disabled:text-slate-400";

function SectionCard({
  step,
  icon,
  title,
  subtitle,
  extra,
  children,
}: {
  step: number;
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  extra?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section
      id={`reg-section-${step}`}
      className="rounded-3xl border border-slate-200/80 bg-white p-5 sm:p-6 shadow-sm transition-shadow hover:shadow-md"
    >
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="flex items-start gap-3.5">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-blue-50 to-teal-50 text-blue-600 border border-blue-100/80 shadow-2xs">
            {icon}
          </span>
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-blue-50/90 border border-blue-100 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-blue-700">
                Step {step} of 5
              </span>
              <h3 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">{title}</h3>
            </div>
            <p className="mt-0.5 text-xs sm:text-sm text-slate-500">{subtitle}</p>
          </div>
        </div>
        {extra}
      </div>
      {children}
    </section>
  );
}

export function NewStudentRegistrationForm() {
  const navigate = useNavigate();

  // Placement & Previous Schools
  const [placement, setPlacement] = useState<PlacementYear[]>([]);
  const [previousSchools, setPreviousSchools] = useState<Array<{ id: string; name: string; code: string }>>([]);
  const [yearId, setYearId] = useState("");
  const [classId, setClassId] = useState("");
  const [sectionId, setSectionId] = useState("");

  // Section 1: Student Information
  const [form, setForm] = useState({
    firstName: "",
    fatherName: "",
    grandfatherName: "",
    motherName: "",
    gender: "",
    dateOfBirth: "",
    admissionDate: new Date().toISOString().slice(0, 10),
    nationalId: "",
    email: "",
    phone: "",
    nationality: "",
    placeOfBirth: "",
    address: "",
    emergencyContactName: "",
    emergencyContactPhone: "",
  });
  const [admissionDateEdited, setAdmissionDateEdited] = useState(false);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState("");

  // Section 3: Parents & Guardians
  const [parentMode, setParentMode] = useState<"search" | "new" | "skip">("search");
  const [guardianQuery, setGuardianQuery] = useState("");
  const [guardianHits, setGuardianHits] = useState<GuardianHit[]>([]);
  const [newGuardian, setNewGuardian] = useState({
    firstName: "",
    lastName: "",
    relationship: "FATHER" as "FATHER" | "MOTHER" | "GUARDIAN",
    phone: "",
    email: "",
    nationalId: "",
  });
  const [searchRelationship, setSearchRelationship] = useState<"FATHER" | "MOTHER" | "GUARDIAN">("FATHER");
  const [stagedGuardians, setStagedGuardians] = useState<StagedGuardian[]>([]);

  // Section 4: Documents
  const [docKind, setDocKind] = useState("BIRTH_CERTIFICATE");
  const [docTitle, setDocTitle] = useState("");
  const [docFile, setDocFile] = useState<File | null>(null);
  const [stagedDocs, setStagedDocs] = useState<StagedDocument[]>([]);

  // Section 5: Fees & Admission
  const [arrangementType, setArrangementType] = useState<
    "NORMAL" | "FREE_EDUCATION" | "PARTIAL_DISCOUNT" | "SPECIAL_FEE"
  >("NORMAL");
  const [discountMode, setDiscountMode] = useState<"PERCENT" | "AMOUNT">("PERCENT");
  const [discountPercent, setDiscountPercent] = useState("");
  const [discountAmount, setDiscountAmount] = useState("");
  const [specialMonthlyFee, setSpecialMonthlyFee] = useState("");
  const [arrangementReason, setArrangementReason] = useState("");

  const [admissionFeeDecision, setAdmissionFeeDecision] = useState<"UNPAID" | "PAID_NOW" | "WAIVED">("UNPAID");
  const [admissionPaymentMethod, setAdmissionPaymentMethod] = useState<
    "CASH" | "ZAAD" | "EDAHAB" | "SAHAL" | "BANK_TRANSFER" | "OTHER"
  >("CASH");
  const [admissionTransactionRef, setAdmissionTransactionRef] = useState("");

  const [firstMonthDecision, setFirstMonthDecision] = useState<
    "CHARGE_FULL" | "WAIVE_FIRST_MONTH" | "SPECIAL_DISCOUNT"
  >("CHARGE_FULL");
  const [firstMonthPayMode, setFirstMonthPayMode] = useState<"UNPAID" | "FULL_NOW" | "PARTIAL_NOW">("UNPAID");
  const [firstMonthPayAmount, setFirstMonthPayAmount] = useState("");
  const [firstMonthPayMethod, setFirstMonthPayMethod] = useState<
    "CASH" | "ZAAD" | "EDAHAB" | "SAHAL" | "BANK_TRANSFER" | "OTHER"
  >("CASH");
  const [firstMonthPayRef, setFirstMonthPayRef] = useState("");
  const [firstMonthChargedAmount, setFirstMonthChargedAmount] = useState("");
  const [firstMonthReason, setFirstMonthReason] = useState("");

  const [feePreview, setFeePreview] = useState<FeePreviewResponse | null>(null);
  const [feePreviewLoading, setFeePreviewLoading] = useState(false);

  // Section 6: Previous School & Notes
  const [isTransfer, setIsTransfer] = useState(false);
  const [previousSchoolId, setPreviousSchoolId] = useState("");
  const [previousSchoolName, setPreviousSchoolName] = useState("");
  const [previous, setPrevious] = useState({ className: "", leavingYear: "", transferNo: "" });
  const [notes, setNotes] = useState("");

  // Drafts, Review & Submit state
  const [drafts, setDrafts] = useState<SavedDraft[]>([]);
  const [activeDraftId, setActiveDraftId] = useState<string | null>(null);
  const [draftsOpen, setDraftsOpen] = useState(false);
  const [draftBusy, setDraftBusy] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitKey] = useState(() => `reg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  const [error, setError] = useState("");
  const [bannerMsg, setBannerMsg] = useState("");

  const year = placement.find((item) => item.id === yearId);
  const classGroup = year?.classes.find((item) => item.id === classId);
  const sectionObj = classGroup?.sections.find((item) => item.id === sectionId);

  function loadDrafts() {
    api<{ drafts: SavedDraft[] }>("/api/v1/student-drafts")
      .then((res) => setDrafts(res.drafts ?? []))
      .catch(() => setDrafts([]));
  }

  useEffect(() => {
    api<Array<{ id: string; name: string; code: string }>>("/api/v1/previous-schools")
      .then(setPreviousSchools)
      .catch(() => setPreviousSchools([]));
    api<PlacementYear[]>("/api/v1/placement").then((years) => {
      setPlacement(years);
      const current = years.find((y) => y.isCurrent) ?? years[0];
      if (current) setYearId(current.id);
    });
    loadDrafts();
  }, []);

  useEffect(() => {
    if (!year || admissionDateEdited) return;
    const defaultDate =
      year.isCurrent === false && year.startDate
        ? year.startDate.slice(0, 10)
        : new Date().toISOString().slice(0, 10);
    setForm((current) => ({ ...current, admissionDate: defaultDate }));
  }, [year?.id, year?.isCurrent, year?.startDate, admissionDateEdited]);

  useEffect(() => {
    if (parentMode !== "search" || guardianQuery.trim().length < 2) {
      setGuardianHits([]);
      return;
    }
    const handle = setTimeout(() => {
      api<GuardianHit[]>(`/api/v1/guardians?q=${encodeURIComponent(guardianQuery)}`)
        .then(setGuardianHits)
        .catch(() => setGuardianHits([]));
    }, 250);
    return () => clearTimeout(handle);
  }, [guardianQuery, parentMode]);

  // Live Fee Preview from Phase 2 read-only endpoint
  useEffect(() => {
    if (!yearId || !sectionId) {
      setFeePreview(null);
      return;
    }
    let active = true;
    setFeePreviewLoading(true);
    const params = new URLSearchParams({
      academicYearId: yearId,
      sectionId,
      admissionDate: form.admissionDate || "",
      arrangementType,
    });
    if (classId) params.set("classGroupId", classId);
    if (arrangementType === "PARTIAL_DISCOUNT") {
      if (discountMode === "PERCENT" && discountPercent) params.set("discountPercent", discountPercent);
      if (discountMode === "AMOUNT" && discountAmount) params.set("discountAmount", discountAmount);
    }
    if (arrangementType === "SPECIAL_FEE" && specialMonthlyFee) {
      params.set("specialMonthlyFee", specialMonthlyFee);
    }

    api<FeePreviewResponse>(`/api/v1/placement/fee-preview?${params.toString()}`)
      .then((res) => {
        if (!active) return;
        setFeePreview(res);
        if (res.admissionFee <= 0 && admissionFeeDecision === "PAID_NOW") {
          setAdmissionFeeDecision("UNPAID");
        }
        if (!res.isAdmissionMonthBilled) {
          setFirstMonthDecision("CHARGE_FULL");
          setFirstMonthPayMode("UNPAID");
        }
      })
      .catch(() => {
        if (active) setFeePreview(null);
      })
      .finally(() => {
        if (active) setFeePreviewLoading(false);
      });
    return () => {
      active = false;
    };
  }, [
    yearId,
    classId,
    sectionId,
    form.admissionDate,
    arrangementType,
    discountMode,
    discountPercent,
    discountAmount,
    specialMonthlyFee,
  ]);

  function setField(key: keyof typeof form, value: string) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function addExistingGuardian(hit: GuardianHit) {
    if (stagedGuardians.some((g) => g.id === hit.id)) {
      setError("This parent is already added to this registration.");
      return;
    }
    setError("");
    setStagedGuardians((prev) => [
      ...prev,
      {
        key: `ex-${hit.id}`,
        mode: "existing",
        id: hit.id,
        publicId: hit.publicId,
        firstName: hit.firstName,
        lastName: hit.lastName,
        relationship: searchRelationship,
        phone: hit.phone,
        email: hit.email ?? "",
        nationalId: hit.nationalId ?? "",
      },
    ]);
    setGuardianQuery("");
    setGuardianHits([]);
  }

  function addNewGuardianToStage() {
    if (newGuardian.firstName.trim().length < 2 || newGuardian.lastName.trim().length < 2) {
      setError("Parent first name and last name (at least 2 characters) are required.");
      return;
    }
    setError("");
    setStagedGuardians((prev) => [
      ...prev,
      {
        key: `new-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        mode: "new",
        firstName: newGuardian.firstName.trim(),
        lastName: newGuardian.lastName.trim(),
        relationship: newGuardian.relationship,
        phone: newGuardian.phone.trim(),
        email: newGuardian.email.trim(),
        nationalId: newGuardian.nationalId.trim(),
      },
    ]);
    setNewGuardian({
      firstName: "",
      lastName: "",
      relationship: "MOTHER",
      phone: "",
      email: "",
      nationalId: "",
    });
  }

  function addDocumentToStage() {
    if (!docFile) return;
    if (docFile.size > 10 * 1024 * 1024) {
      setError("Document file exceeds the 10 MB limit.");
      return;
    }
    setError("");
    setStagedDocs((prev) => [
      ...prev,
      {
        key: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        kind: docKind,
        title: docTitle.trim() || docFile.name,
        file: docFile,
      },
    ]);
    setDocTitle("");
    setDocFile(null);
  }

  async function saveDraft() {
    setError("");
    setBannerMsg("");
    setDraftBusy(true);
    try {
      const payload = {
        form,
        yearId,
        classId,
        sectionId,
        parentMode,
        stagedGuardians: stagedGuardians.map(({ key, ...rest }) => rest),
        arrangementType,
        discountMode,
        discountPercent,
        discountAmount,
        specialMonthlyFee,
        arrangementReason,
        admissionFeeDecision,
        admissionPaymentMethod,
        admissionTransactionRef,
        firstMonthDecision,
        firstMonthPayMode,
        firstMonthPayAmount,
        firstMonthPayMethod,
        firstMonthPayRef,
        firstMonthChargedAmount,
        firstMonthReason,
        isTransfer,
        previousSchoolId,
        previousSchoolName,
        previous,
        notes,
      };
      const saved = await api<SavedDraft>("/api/v1/student-drafts", {
        method: "POST",
        body: JSON.stringify({
          id: activeDraftId ?? undefined,
          title: [form.firstName, form.fatherName, form.grandfatherName].filter(Boolean).join(" ") || undefined,
          payload,
        }),
      });
      setActiveDraftId(saved.id);
      setBannerMsg(`Draft "${saved.title}" saved. No Student ID or financial records were created.`);
      loadDrafts();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save draft.");
    } finally {
      setDraftBusy(false);
    }
  }

  function restoreDraft(draft: SavedDraft) {
    const p = draft.payload ?? {};
    setActiveDraftId(draft.id);
    if (p.form) setForm((cur) => ({ ...cur, ...p.form }));
    if (p.form?.admissionDate) setAdmissionDateEdited(true);
    if (typeof p.yearId === "string") setYearId(p.yearId);
    if (typeof p.classId === "string") setClassId(p.classId);
    if (typeof p.sectionId === "string") setSectionId(p.sectionId);
    if (p.parentMode) setParentMode(p.parentMode);
    if (Array.isArray(p.stagedGuardians)) {
      setStagedGuardians(
        p.stagedGuardians.map((g: any, idx: number) => ({ ...g, key: `res-${idx}-${Date.now()}` })),
      );
    }
    if (p.arrangementType) setArrangementType(p.arrangementType);
    if (p.discountMode) setDiscountMode(p.discountMode);
    if (p.discountPercent !== undefined) setDiscountPercent(p.discountPercent);
    if (p.discountAmount !== undefined) setDiscountAmount(p.discountAmount);
    if (p.specialMonthlyFee !== undefined) setSpecialMonthlyFee(p.specialMonthlyFee);
    if (p.arrangementReason !== undefined) setArrangementReason(p.arrangementReason);
    if (p.admissionFeeDecision) setAdmissionFeeDecision(p.admissionFeeDecision);
    if (p.admissionPaymentMethod) setAdmissionPaymentMethod(p.admissionPaymentMethod);
    if (p.admissionTransactionRef !== undefined) setAdmissionTransactionRef(p.admissionTransactionRef);
    if (p.firstMonthDecision) setFirstMonthDecision(p.firstMonthDecision);
    if (p.firstMonthPayMode) setFirstMonthPayMode(p.firstMonthPayMode);
    if (p.firstMonthPayAmount !== undefined) setFirstMonthPayAmount(p.firstMonthPayAmount);
    if (p.firstMonthPayMethod) setFirstMonthPayMethod(p.firstMonthPayMethod);
    if (p.firstMonthPayRef !== undefined) setFirstMonthPayRef(p.firstMonthPayRef);
    if (p.firstMonthChargedAmount !== undefined) setFirstMonthChargedAmount(p.firstMonthChargedAmount);
    if (p.firstMonthReason !== undefined) setFirstMonthReason(p.firstMonthReason);
    if (typeof p.isTransfer === "boolean") setIsTransfer(p.isTransfer);
    if (p.previousSchoolId !== undefined) setPreviousSchoolId(p.previousSchoolId);
    if (p.previousSchoolName !== undefined) setPreviousSchoolName(p.previousSchoolName);
    if (p.previous) setPrevious(p.previous);
    if (p.notes !== undefined) setNotes(p.notes);
    setDraftsOpen(false);
    setBannerMsg(`Resumed draft "${draft.title}".`);
  }

  async function deleteDraft(id: string) {
    try {
      await api(`/api/v1/student-drafts/${id}`, { method: "DELETE" });
      if (activeDraftId === id) setActiveDraftId(null);
      loadDrafts();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not delete draft.");
    }
  }

  function validateBeforeReviewOrSubmit(): string | null {
    if (form.firstName.trim().length < 2 || form.fatherName.trim().length < 2 || form.grandfatherName.trim().length < 2) {
      return "First name, Father's name, and Grandfather's name are required (min 2 characters each).";
    }
    if (!form.gender) return "Please select student gender.";
    if (!form.dateOfBirth) return "Date of birth is required.";
    if (!form.admissionDate) return "Admission date is required.";
    if (form.admissionDate < form.dateOfBirth) {
      return "Admission date cannot be earlier than the student's date of birth.";
    }
    if (!yearId || !classId || !sectionId) {
      return "Academic Year, Class / Form, and Section are mandatory.";
    }
    if (parentMode === "new" && newGuardian.firstName.trim() && newGuardian.lastName.trim() && stagedGuardians.length === 0) {
      // Allow seamless single new guardian even if user didn't click "+ Add Guardian"
    }
    if (
      firstMonthDecision === "CHARGE_FULL" &&
      feePreview?.isAdmissionMonthBilled &&
      firstMonthPayMode === "PARTIAL_NOW"
    ) {
      const amt = Number(firstMonthPayAmount);
      const maxFee = feePreview.monthlyFee;
      if (!Number.isFinite(amt) || amt <= 0) {
        return "Enter a valid partial payment amount greater than $0.";
      }
      if (amt >= maxFee) {
        return `Partial payment must be less than the full monthly tuition ($${maxFee}). Choose Full Payment instead.`;
      }
    }
    return null;
  }

  const firstMonthSlot = useMemo(() => {
    if (!feePreview?.isAdmissionMonthBilled) return null;
    return (
      feePreview.initialSchedule.find(
        (s) => s.billingMonthLabel.toLowerCase() === feePreview.admissionMonthLabel.toLowerCase(),
      ) ?? null
    );
  }, [feePreview]);

  const effectiveFirstMonthPaidDollars = useMemo(() => {
    if (!firstMonthSlot || firstMonthDecision !== "CHARGE_FULL") return 0;
    if (firstMonthPayMode === "FULL_NOW") return firstMonthSlot.effectiveAmount;
    if (firstMonthPayMode === "PARTIAL_NOW") return Math.max(0, Number(firstMonthPayAmount) || 0);
    return 0;
  }, [firstMonthSlot, firstMonthDecision, firstMonthPayMode, firstMonthPayAmount]);

  async function executeCreateStudent() {
    if (submitting) return;
    const validationErr = validateBeforeReviewOrSubmit();
    if (validationErr) {
      setError(validationErr);
      setReviewOpen(false);
      return;
    }

    setSubmitting(true);
    setError("");
    try {
      const allGuardians = [...stagedGuardians];
      if (parentMode === "new" && newGuardian.firstName.trim().length >= 2 && newGuardian.lastName.trim().length >= 2) {
        allGuardians.push({
          key: "inline-new",
          mode: "new",
          ...newGuardian,
        });
      }

      const guardiansPayload =
        parentMode === "skip" && allGuardians.length === 0
          ? []
          : allGuardians.map((g) =>
              g.mode === "existing"
                ? { id: g.id, relationship: g.relationship }
                : {
                    firstName: g.firstName,
                    lastName: g.lastName,
                    relationship: g.relationship,
                    phone: g.phone,
                    email: g.email,
                    nationalId: g.nationalId,
                  },
            );

      const localPhone = form.phone.trim();
      const phone = localPhone ? (localPhone.startsWith("+") ? localPhone : `+252${localPhone.replace(/\s/g, "")}`) : "";

      let firstMonthPaymentPayload: Record<string, any> | null = null;
      if (
        firstMonthDecision === "CHARGE_FULL" &&
        firstMonthSlot &&
        firstMonthPayMode !== "UNPAID" &&
        effectiveFirstMonthPaidDollars > 0
      ) {
        firstMonthPaymentPayload = {
          amountCents: Math.round(effectiveFirstMonthPaidDollars * 100),
          paymentMethod: firstMonthPayMethod,
          transactionRef: firstMonthPayRef.trim() || undefined,
          idempotencyKey: `${submitKey}-fmp`,
        };
      }

      const created = await api<{ id: string; permanentId: string }>("/api/v1/students", {
        method: "POST",
        body: JSON.stringify({
          firstName: form.firstName.trim(),
          fatherName: form.fatherName.trim(),
          grandfatherName: form.grandfatherName.trim(),
          motherName: form.motherName.trim() || undefined,
          gender: form.gender,
          dateOfBirth: form.dateOfBirth,
          admissionDate: form.admissionDate,
          nationalId: form.nationalId.trim(),
          email: form.email.trim(),
          phone,
          nationality: form.nationality.trim(),
          placeOfBirth: form.placeOfBirth.trim(),
          address: form.address.trim(),
          emergencyContactName: form.emergencyContactName.trim(),
          emergencyContactPhone: form.emergencyContactPhone.trim(),
          academicYearId: yearId,
          sectionId,
          guardians: guardiansPayload,
          firstMonthPayment: firstMonthPaymentPayload,
          previousSchoolId: isTransfer ? previousSchoolId : "",
          previousSchoolName: isTransfer ? previousSchoolName.trim() : "",
          previousClass: isTransfer ? previous.className : "",
          leavingYear: isTransfer ? previous.leavingYear : "",
          transferCertificateNo: isTransfer ? previous.transferNo : "",
          notes: notes.trim(),
          feeSetup: {
            arrangementType,
            discountPercent:
              arrangementType === "PARTIAL_DISCOUNT" && discountMode === "PERCENT" && discountPercent
                ? Number(discountPercent)
                : null,
            discountAmount:
              arrangementType === "PARTIAL_DISCOUNT" && discountMode === "AMOUNT" && discountAmount
                ? Number(discountAmount)
                : null,
            specialMonthlyFee:
              arrangementType === "SPECIAL_FEE" && specialMonthlyFee !== ""
                ? Number(specialMonthlyFee)
                : null,
            arrangementReason: arrangementReason.trim() || undefined,
            admissionFeeDecision,
            admissionPaymentMethod: admissionFeeDecision === "PAID_NOW" ? admissionPaymentMethod : undefined,
            admissionTransactionRef:
              admissionFeeDecision === "PAID_NOW" ? admissionTransactionRef.trim() || undefined : undefined,
            firstMonthDecision: feePreview?.isAdmissionMonthBilled ? firstMonthDecision : "CHARGE_FULL",
            firstMonthChargedAmount:
              firstMonthDecision === "SPECIAL_DISCOUNT" && firstMonthChargedAmount !== ""
                ? Number(firstMonthChargedAmount)
                : null,
            firstMonthReason: firstMonthReason.trim() || undefined,
          },
        }),
      });

      const sessionKey = sessionStorage.getItem("emp_session") ?? "";
      const headers = sessionKey ? { "X-Session-Key": sessionKey } : undefined;

      if (photoFile) {
        const body = new FormData();
        body.append("file", photoFile);
        await fetch(`/api/v1/students/${created.id}/photo`, {
          method: "POST",
          credentials: "include",
          headers,
          body,
        }).catch(() => {});
      }

      for (const doc of stagedDocs) {
        const docBody = new FormData();
        docBody.append("file", doc.file);
        docBody.append("kind", doc.kind);
        docBody.append("title", doc.title);
        await fetch(`/api/v1/students/${created.id}/documents`, {
          method: "POST",
          credentials: "include",
          headers,
          body: docBody,
        }).catch(() => {});
      }

      if (activeDraftId) {
        await api(`/api/v1/student-drafts/${activeDraftId}`, { method: "DELETE" }).catch(() => {});
      }

      navigate(`/school/students/${created.id}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not register the student.");
      setReviewOpen(false);
    } finally {
      setSubmitting(false);
    }
  }

  const fullNamePreview = [form.firstName, form.fatherName, form.grandfatherName].filter(Boolean).join(" ") || "New Student";
  const futureMonthsCount = Math.max(
    0,
    (feePreview?.initialSchedule.length ?? 0) - (feePreview?.isAdmissionMonthBilled ? 1 : 0),
  );

  return (
    <div className="mx-auto max-w-7xl space-y-5 pb-12">
      {/* Top Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-blue-600">Student Admissions</p>
          <h2 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-slate-950">Add New Student</h2>
          <p className="mt-1 text-xs sm:text-sm text-slate-500">
            Complete all 6 sections below. Permanent Student ID and roll number are assigned automatically upon creation.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setDraftsOpen((p) => !p)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 cursor-pointer"
          >
            <FileText className="h-4 w-4 text-teal-600" />
            <span>Drafts ({drafts.length})</span>
          </button>
          <button
            type="button"
            disabled={draftBusy}
            onClick={() => void saveDraft()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50 px-3.5 py-2 text-xs font-semibold text-teal-800 shadow-2xs hover:bg-teal-100 disabled:opacity-60 cursor-pointer"
          >
            <Save className="h-4 w-4" />
            <span>{draftBusy ? "Saving..." : activeDraftId ? "Update Draft" : "Save Draft"}</span>
          </button>
          <Link
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-blue-600 shadow-2xs hover:bg-slate-50"
            to="/school/students"
          >
            <ArrowLeft className="h-4 w-4" /> Back to Students
          </Link>
        </div>
      </div>

      {/* Saved Drafts Panel */}
      {draftsOpen && (
        <div className="rounded-2xl border border-teal-200 bg-teal-50/40 p-4 shadow-xs">
          <div className="flex items-center justify-between pb-2 border-b border-teal-100">
            <p className="text-sm font-bold text-slate-900">Saved Registration Drafts</p>
            <button type="button" onClick={() => setDraftsOpen(false)} className="text-xs font-semibold text-slate-500 hover:text-slate-800">
              Close
            </button>
          </div>
          {drafts.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500">No saved drafts yet. Click "Save Draft" anytime to pause and resume later.</p>
          ) : (
            <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {drafts.map((d) => (
                <div key={d.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-900">{d.title}</p>
                    <p className="text-[11px] text-slate-400">{new Date(d.updatedAt).toLocaleString()}</p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => restoreDraft(d)}
                      className="rounded-lg bg-blue-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-blue-500 cursor-pointer"
                    >
                      Resume
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteDraft(d.id)}
                      className="rounded-lg border border-rose-200 bg-rose-50 p-1.5 text-rose-600 hover:bg-rose-100 cursor-pointer"
                      title="Delete draft"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {bannerMsg && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm font-medium text-teal-900">
          <span className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-teal-600 shrink-0" /> {bannerMsg}</span>
          <button type="button" onClick={() => setBannerMsg("")} className="text-teal-700 hover:text-teal-900"><X className="h-4 w-4" /></button>
        </div>
      )}

      {error && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800">
          <span className="flex items-center gap-2"><AlertCircle className="h-4 w-4 text-rose-600 shrink-0" /> {error}</span>
          <button type="button" onClick={() => setError("")} className="text-rose-700 hover:text-rose-900"><X className="h-4 w-4" /></button>
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void executeCreateStudent();
        }}
        className="space-y-5 max-w-5xl mx-auto"
      >
        <div className="space-y-5 min-w-0">
          {/* SECTION 1: STUDENT INFORMATION */}
          <SectionCard
            step={1}
            icon={<UserRound className="h-5 w-5" />}
            title="Student Information"
            subtitle="Photo, full 3-part names, gender, birth details, and contact information."
          >
            <div className="space-y-5">
              {/* Top Row: Compact Profile Photo (Optional) + Clear Gender Tick Cards */}
              <div className="grid gap-4 lg:grid-cols-12 items-center">
                <div className="lg:col-span-6 rounded-2xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {photoPreviewUrl ? (
                      <img src={photoPreviewUrl} alt="Preview" className="h-9 w-9 rounded-xl object-cover border border-slate-200 shadow-2xs" />
                    ) : (
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white text-blue-600 border border-slate-200">
                        <UserRound className="h-4 w-4" />
                      </span>
                    )}
                    <p className="truncate text-xs font-semibold text-slate-800">
                      {photoFile ? photoFile.name : (
                        <>Profile Photo <span className="font-normal text-slate-400">(optional)</span></>
                      )}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {photoPreviewUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          URL.revokeObjectURL(photoPreviewUrl);
                          setPhotoPreviewUrl("");
                          setPhotoFile(null);
                        }}
                        className="rounded-lg border border-rose-200 bg-white px-2 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-blue-200 bg-white px-3 py-1.5 text-xs font-bold text-blue-700 hover:bg-blue-50 shadow-2xs transition">
                      <Upload className="h-3.5 w-3.5" /> {photoPreviewUrl ? "Change" : "Upload"}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0] ?? null;
                          if (file && file.size > 5 * 1024 * 1024) {
                            setError("Profile photo must be 5MB or smaller.");
                            return;
                          }
                          if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
                          setPhotoFile(file);
                          setPhotoPreviewUrl(file ? URL.createObjectURL(file) : "");
                        }}
                      />
                    </label>
                  </div>
                </div>

                {/* Gender Tick Selector */}
                <div className="lg:col-span-6 rounded-2xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <span className="text-xs font-bold text-slate-800 shrink-0">
                    Gender <span className="text-rose-500">*</span>
                  </span>
                  <div className="grid grid-cols-2 gap-2 flex-1 max-w-xs">
                    {(
                      [
                        { value: "MALE", label: "Male" },
                        { value: "FEMALE", label: "Female" },
                      ] as const
                    ).map((g) => {
                      const active = form.gender === g.value;
                      return (
                        <button
                          key={g.value}
                          type="button"
                          onClick={() => setField("gender", g.value)}
                          className={`flex items-center justify-between rounded-xl border-2 px-3 py-2 text-xs font-bold transition cursor-pointer ${
                            active
                              ? "border-blue-600 bg-blue-600 text-white shadow-xs"
                              : "border-slate-300 bg-white text-slate-800 hover:border-blue-400 hover:bg-blue-50/50"
                          }`}
                        >
                          <span>{g.label}</span>
                          <span
                            className={`grid h-4 w-4 place-items-center rounded-full border-2 ${
                              active
                                ? "border-white bg-white text-blue-600"
                                : "border-slate-400 bg-white text-transparent"
                            }`}
                          >
                            <Check className="h-2.5 w-2.5 stroke-[3]" />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Full Names (Student 3-Part Name in 1 row + Mother's Full Name below) */}
              <div className="rounded-2xl border border-slate-200/80 bg-slate-50/40 p-4 space-y-3.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-blue-700">
                  Student &amp; Mother Full Names
                </p>
                <div className="grid gap-3.5 sm:grid-cols-3">
                  <label className="text-xs font-semibold text-slate-700">
                    First Name <span className="text-rose-500">*</span>
                    <input className={fieldInputClass} placeholder="e.g. Axmed" value={form.firstName} onChange={(e) => setField("firstName", e.target.value)} required />
                  </label>
                  <label className="text-xs font-semibold text-slate-700">
                    Father&apos;s Name <span className="text-rose-500">*</span>
                    <input className={fieldInputClass} placeholder="e.g. Maxamed" value={form.fatherName} onChange={(e) => setField("fatherName", e.target.value)} required />
                  </label>
                  <label className="text-xs font-semibold text-slate-700">
                    Grandfather&apos;s Name <span className="text-rose-500">*</span>
                    <input className={fieldInputClass} placeholder="e.g. Faarax" value={form.grandfatherName} onChange={(e) => setField("grandfatherName", e.target.value)} required />
                  </label>
                </div>
                <label className="block text-xs font-semibold text-slate-700">
                  Mother&apos;s Full Name <span className="text-[11px] font-normal text-slate-400">(Optional — 3 names)</span>
                  <input className={fieldInputClass} placeholder="e.g. Aamina Xasan Axmed" value={form.motherName} onChange={(e) => setField("motherName", e.target.value)} />
                </label>
              </div>

              {/* Birth, Admission, Identity & Contact Details */}
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <label className="text-xs font-semibold text-slate-700">
                  Date of Birth <span className="text-rose-500">*</span>
                  <input className={fieldInputClass} type="date" value={form.dateOfBirth} onChange={(e) => setField("dateOfBirth", e.target.value)} required />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Place of Birth <span className="font-normal text-slate-400">(optional)</span>
                  <input className={fieldInputClass} placeholder="e.g. Lascanod / Hargeisa" value={form.placeOfBirth} onChange={(e) => setField("placeOfBirth", e.target.value)} />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Admission Date <span className="text-rose-500">*</span>
                  <input
                    className={fieldInputClass}
                    type="date"
                    value={form.admissionDate}
                    onChange={(e) => {
                      setAdmissionDateEdited(true);
                      setField("admissionDate", e.target.value);
                    }}
                    required
                  />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Phone Number <span className="font-normal text-slate-400">(optional)</span>
                  <span className="mt-1.5 flex overflow-hidden rounded-xl border border-slate-200 bg-white focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/15">
                    <span className="inline-flex items-center border-r border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-600">+252</span>
                    <input className="w-full px-3 py-2.5 text-sm text-slate-900 outline-none" placeholder="63..." value={form.phone} onChange={(e) => setField("phone", e.target.value)} />
                  </span>
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Student Portal Email <span className="font-normal text-slate-400">(optional)</span>
                  <input className={fieldInputClass} type="email" placeholder="student@ilays.so" value={form.email} onChange={(e) => setField("email", e.target.value)} />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  NIRA / National ID <span className="font-normal text-slate-400">(optional)</span>
                  <input className={fieldInputClass} placeholder="Enter NIRA number" value={form.nationalId} onChange={(e) => setField("nationalId", e.target.value)} />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Nationality <span className="font-normal text-slate-400">(optional)</span>
                  <input className={fieldInputClass} placeholder="e.g. Somali" value={form.nationality} onChange={(e) => setField("nationality", e.target.value)} />
                </label>
                <label className="text-xs font-semibold text-slate-700 sm:col-span-2">
                  Home Address <span className="font-normal text-slate-400">(optional)</span>
                  <input className={fieldInputClass} placeholder="District / neighborhood" value={form.address} onChange={(e) => setField("address", e.target.value)} />
                </label>
              </div>

              {/* Other Responsible / Emergency Contact */}
              <div className="rounded-2xl border border-slate-200/80 bg-slate-50/40 p-4 space-y-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  Other Responsible / Emergency Contact <span className="font-normal normal-case text-slate-400">(optional)</span>
                </p>
                <div className="grid gap-3.5 sm:grid-cols-2">
                  <label className="text-xs font-semibold text-slate-700">
                    Responsible Person Full Name
                    <input className={fieldInputClass} placeholder="e.g. Xasan Cali Maxamed" value={form.emergencyContactName} onChange={(e) => setField("emergencyContactName", e.target.value)} />
                  </label>
                  <label className="text-xs font-semibold text-slate-700">
                    Emergency Contact Phone
                    <input className={fieldInputClass} placeholder="+252 63..." value={form.emergencyContactPhone} onChange={(e) => setField("emergencyContactPhone", e.target.value)} />
                  </label>
                </div>
              </div>
            </div>
          </SectionCard>

          {/* SECTION 2: ACADEMIC PLACEMENT */}
          <SectionCard
            step={2}
            icon={<GraduationCap className="h-5 w-5" />}
            title="Academic Placement"
            subtitle="Academic Year, Class, and Section are mandatory for registration."
          >
            <div className="grid gap-4 sm:grid-cols-3">
              <label className="text-xs font-semibold text-slate-700">
                Academic Year <span className="text-rose-500">*</span>
                <select
                  className={fieldInputClass}
                  value={yearId}
                  onChange={(e) => {
                    setYearId(e.target.value);
                    setClassId("");
                    setSectionId("");
                  }}
                  required
                >
                  <option value="">Select year</option>
                  {placement.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}{item.isCurrent ? " (Current)" : ""}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Class / Form <span className="text-rose-500">*</span>
                <select
                  className={fieldInputClass}
                  value={classId}
                  onChange={(e) => {
                    setClassId(e.target.value);
                    setSectionId("");
                  }}
                  required
                >
                  <option value="">Select class</option>
                  {year?.classes.map((item) => (
                    <option key={item.id} value={item.id}>{item.label}</option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Section <span className="text-rose-500">*</span>
                <select
                  className={fieldInputClass}
                  value={sectionId}
                  onChange={(e) => setSectionId(e.target.value)}
                  required
                  disabled={!classId}
                >
                  <option value="">Select section</option>
                  {classGroup?.sections.map((item) => (
                    <option key={item.id} value={item.id}>Section {item.name}</option>
                  ))}
                </select>
              </label>
            </div>
          </SectionCard>

          {/* SECTION 3: PARENT & GUARDIANS */}
          <SectionCard
            step={3}
            icon={<Users className="h-5 w-5" />}
            title="Parent & Guardians"
            subtitle="Link existing parents, add new guardians (multiple supported), or skip for now."
            extra={
              <span className="rounded-full bg-blue-50 border border-blue-200 px-2.5 py-0.5 text-xs font-bold text-blue-700">
                {stagedGuardians.length} Linked
              </span>
            }
          >
            <div className="grid gap-3 sm:grid-cols-3">
              {([
                ["search", "Link Existing Parent", "Search org directory", <Search className="h-4 w-4" />],
                ["new", "Add New Parent", "Create & link guardian", <Plus className="h-4 w-4" />],
                ["skip", "Skip for Now", "Attach parent later", <X className="h-4 w-4" />],
              ] as const).map(([mode, title, caption, icon]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setParentMode(mode)}
                  className={`flex items-center gap-3 rounded-2xl border px-3.5 py-3 text-left transition cursor-pointer ${
                    parentMode === mode ? "border-blue-500 bg-blue-50/70" : "border-slate-200 bg-white hover:bg-slate-50"
                  }`}
                >
                  <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${parentMode === mode ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-500"}`}>
                    {icon}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-bold text-slate-900">{title}</span>
                    <span className="block text-[11px] text-slate-500">{caption}</span>
                  </span>
                </button>
              ))}
            </div>

            {parentMode === "search" && (
              <div className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-slate-50/50 p-4">
                <div className="grid gap-3 sm:grid-cols-[1fr_180px]">
                  <label className="text-xs font-semibold text-slate-700">
                    Search Existing Parent
                    <input
                      className={fieldInputClass}
                      placeholder="Type name, phone, email, or PAR-ID..."
                      value={guardianQuery}
                      onChange={(e) => setGuardianQuery(e.target.value)}
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-700">
                    Relationship
                    <select
                      className={fieldInputClass}
                      value={searchRelationship}
                      onChange={(e) => setSearchRelationship(e.target.value as any)}
                    >
                      <option value="FATHER">Father</option>
                      <option value="MOTHER">Mother</option>
                      <option value="GUARDIAN">Guardian</option>
                    </select>
                  </label>
                </div>
                {guardianHits.length > 0 && (
                  <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
                    {guardianHits.map((hit) => (
                      <div key={hit.id} className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-slate-50">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900">{hit.firstName} {hit.lastName}</p>
                          <p className="text-xs text-slate-500">{hit.publicId} · {hit.phone}{hit.email ? ` · ${hit.email}` : ""}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => addExistingGuardian(hit)}
                          className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 cursor-pointer"
                        >
                          + Add
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {parentMode === "new" && (
              <div className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-slate-50/50 p-4">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <label className="text-xs font-semibold text-slate-700">
                    First Name <span className="text-rose-500">*</span>
                    <input className={fieldInputClass} value={newGuardian.firstName} onChange={(e) => setNewGuardian({ ...newGuardian, firstName: e.target.value })} />
                  </label>
                  <label className="text-xs font-semibold text-slate-700">
                    Last Name <span className="text-rose-500">*</span>
                    <input className={fieldInputClass} value={newGuardian.lastName} onChange={(e) => setNewGuardian({ ...newGuardian, lastName: e.target.value })} />
                  </label>
                  <label className="text-xs font-semibold text-slate-700">
                    Relationship
                    <select className={fieldInputClass} value={newGuardian.relationship} onChange={(e) => setNewGuardian({ ...newGuardian, relationship: e.target.value as any })}>
                      <option value="FATHER">Father</option>
                      <option value="MOTHER">Mother</option>
                      <option value="GUARDIAN">Guardian</option>
                    </select>
                  </label>
                  <label className="text-xs font-semibold text-slate-700">
                    Phone (optional)
                    <input className={fieldInputClass} value={newGuardian.phone} onChange={(e) => setNewGuardian({ ...newGuardian, phone: e.target.value })} />
                  </label>
                  <label className="text-xs font-semibold text-slate-700">
                    Email (optional)
                    <input className={fieldInputClass} type="email" value={newGuardian.email} onChange={(e) => setNewGuardian({ ...newGuardian, email: e.target.value })} />
                  </label>
                  <label className="text-xs font-semibold text-slate-700">
                    NIRA (optional)
                    <input className={fieldInputClass} value={newGuardian.nationalId} onChange={(e) => setNewGuardian({ ...newGuardian, nationalId: e.target.value })} />
                  </label>
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={addNewGuardianToStage}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-500 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Guardian to List
                  </button>
                </div>
              </div>
            )}

            {parentMode === "skip" && stagedGuardians.length === 0 && (
              <p className="mt-4 rounded-xl bg-slate-50 px-4 py-3 text-xs text-slate-500">
                Guardian linking skipped. You can link parents anytime from the Student Profile.
              </p>
            )}

            {stagedGuardians.length > 0 && (
              <div className="mt-4 space-y-2">
                {stagedGuardians.map((g) => (
                  <div key={g.key} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5">
                    <div className="flex items-center gap-3">
                      <span className="h-9 w-9 overflow-hidden rounded-full border border-slate-200">
                        <RoleAvatarIcon role="PARENT" className="h-full w-full" />
                      </span>
                      <div>
                        <p className="text-sm font-bold text-slate-900">
                          {g.firstName} {g.lastName}
                          <span className="ml-2 rounded-md bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700">{g.relationship}</span>
                          {g.mode === "new" && <span className="ml-1.5 rounded-md bg-teal-50 px-2 py-0.5 text-[10px] font-bold text-teal-700">New</span>}
                        </p>
                        <p className="text-xs text-slate-500">{[g.publicId, g.phone, g.email].filter(Boolean).join(" · ") || "No contact info"}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setStagedGuardians((prev) => prev.filter((item) => item.key !== g.key))}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-100 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Remove
                    </button>
                  </div>
                ))}
              </div>
            )}
          </SectionCard>

          {/* SECTION 4: FEES & ADMISSION */}
          <SectionCard
            step={4}
            icon={<Wallet className="h-5 w-5" />}
            title="Fees & Admission"
            subtitle="Authoritative section fee setup, one-time admission fee, first-month tuition, and monthly billing schedule."
          >
            {/* A. Read-Only Section Fee Configuration */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  1. Section Fee Configuration (Read-Only)
                </span>
                {feePreviewLoading ? (
                  <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading fee setup...
                  </span>
                ) : feePreview?.configured ? (
                  <span className="rounded-full bg-teal-50 border border-teal-200 px-2.5 py-0.5 text-[11px] font-bold text-teal-800">
                    {feePreview.source === "SECTION_OVERRIDE" ? "Section Override" : "Class Default"}
                  </span>
                ) : null}
              </div>

              {!sectionId ? (
                <p className="mt-2 text-xs text-slate-500">Select an Academic Year, Class, and Section above to load fee rules.</p>
              ) : feePreview && !feePreview.configured ? (
                <div className="mt-2 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                  <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
                  <span>No Class Fee Structure is configured for this class and academic year. Registration will proceed without auto-generating invoices.</span>
                </div>
              ) : feePreview ? (
                <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-xl bg-white p-2.5 border border-slate-200/80">
                    <p className="text-[11px] text-slate-500">Monthly Tuition</p>
                    <p className="text-base font-bold text-slate-900">${feePreview.monthlyFee}/mo</p>
                  </div>
                  <div className="rounded-xl bg-white p-2.5 border border-slate-200/80">
                    <p className="text-[11px] text-slate-500">Admission Fee</p>
                    <p className="text-base font-bold text-slate-900">${feePreview.admissionFee}</p>
                  </div>
                  <div className="rounded-xl bg-white p-2.5 border border-slate-200/80">
                    <p className="text-[11px] text-slate-500">Chargeable Months</p>
                    <p className="text-base font-bold text-slate-900">{feePreview.chargeableMonths.length} months</p>
                  </div>
                  <div className="rounded-xl bg-white p-2.5 border border-slate-200/80">
                    <p className="text-[11px] text-slate-500">{feePreview.admissionMonthLabel}</p>
                    <p className={`text-xs font-bold mt-1 ${feePreview.isAdmissionMonthBilled ? "text-emerald-700" : "text-amber-700"}`}>
                      {feePreview.isAdmissionMonthBilled ? "Billed at admission" : "Not billed (excluded)"}
                    </p>
                  </div>
                </div>
              ) : null}
            </div>

            {/* B. One-Time Admission Fee */}
            <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  2. One-Time Admission Fee {feePreview ? `($${feePreview.admissionFee})` : ""}
                </span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-xs font-semibold text-slate-700">
                  Admission Fee Decision
                  <select
                    className={fieldInputClass}
                    value={admissionFeeDecision}
                    onChange={(e) => setAdmissionFeeDecision(e.target.value as any)}
                  >
                    <option value="UNPAID">Unpaid (Create Outstanding Invoice)</option>
                    <option value="PAID_NOW" disabled={!feePreview?.configured || (feePreview?.admissionFee ?? 0) <= 0}>
                      Paid Now (Record Payment & Issue Receipt)
                    </option>
                    <option value="WAIVED">Waived / Exempted ($0 Charge)</option>
                  </select>
                </label>
                {admissionFeeDecision === "PAID_NOW" && (
                  <>
                    <label className="text-xs font-semibold text-slate-700">
                      Payment Method
                      <select
                        className={fieldInputClass}
                        value={admissionPaymentMethod}
                        onChange={(e) => setAdmissionPaymentMethod(e.target.value as any)}
                      >
                        {PAYMENT_METHOD_OPTIONS.map(([val, lbl]) => (
                          <option key={val} value={val}>{lbl}</option>
                        ))}
                      </select>
                    </label>
                    <label className="text-xs font-semibold text-slate-700 sm:col-span-2">
                      Transaction Reference # (Optional)
                      <input
                        className={fieldInputClass}
                        placeholder="Mobile money / bank reference"
                        value={admissionTransactionRef}
                        onChange={(e) => setAdmissionTransactionRef(e.target.value)}
                      />
                    </label>
                  </>
                )}
              </div>
            </div>

            {/* C. First-Month Tuition */}
            <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  3. First-Month Tuition ({feePreview?.admissionMonthLabel || "Admission Month"})
                </span>
                {firstMonthDecision !== "CHARGE_FULL" && (
                  <span className="rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[10px] font-bold text-amber-800">
                    PENDING APPROVAL
                  </span>
                )}
              </div>

              {feePreview && !feePreview.isAdmissionMonthBilled ? (
                <div className="flex items-start gap-2 rounded-xl border border-blue-200 bg-blue-50/70 p-3 text-xs text-blue-900">
                  <Info className="h-4 w-4 shrink-0 text-blue-600 mt-0.5" />
                  <span>
                    <strong>{feePreview.admissionMonthLabel}</strong> is not chargeable for this section
                    {!feePreview.chargeAdmissionMonth ? " (admission-month billing is disabled)" : ""}.
                    No first-month tuition invoice will be generated for {feePreview.admissionMonthLabel}; regular billing starts on the next chargeable month.
                  </span>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="text-xs font-semibold text-slate-700">
                      First-Month Decision
                      <select
                        className={fieldInputClass}
                        value={firstMonthDecision}
                        onChange={(e) => {
                          const next = e.target.value as any;
                          setFirstMonthDecision(next);
                          if (next !== "CHARGE_FULL") setFirstMonthPayMode("UNPAID");
                        }}
                      >
                        <option value="CHARGE_FULL">Charge Full Monthly Tuition</option>
                        <option value="WAIVE_FIRST_MONTH">Waive First Month (Pending Approval)</option>
                        <option value="SPECIAL_DISCOUNT">Reduced First Month Fee (Pending Approval)</option>
                      </select>
                    </label>

                    {firstMonthDecision === "CHARGE_FULL" && firstMonthSlot && (
                      <label className="text-xs font-semibold text-slate-700">
                        First-Month Payment Collection
                        <select
                          className={fieldInputClass}
                          value={firstMonthPayMode}
                          onChange={(e) => setFirstMonthPayMode(e.target.value as any)}
                        >
                          <option value="UNPAID">Leave Unpaid (Collect Later in Finance)</option>
                          <option value="FULL_NOW">Record Full Payment Now (${firstMonthSlot.effectiveAmount})</option>
                          <option value="PARTIAL_NOW">Record Partial Payment Now</option>
                        </select>
                      </label>
                    )}
                  </div>

                  {firstMonthDecision === "CHARGE_FULL" && firstMonthSlot && firstMonthPayMode !== "UNPAID" && (
                    <div className="grid gap-3 rounded-xl border border-teal-200 bg-teal-50/40 p-3.5 sm:grid-cols-3">
                      <label className="text-xs font-semibold text-slate-700">
                        Amount Received (USD) <span className="text-rose-500">*</span>
                        <input
                          type="number"
                          min="1"
                          max={firstMonthPayMode === "PARTIAL_NOW" ? Math.max(1, firstMonthSlot.effectiveAmount - 1) : firstMonthSlot.effectiveAmount}
                          className={fieldInputClass}
                          disabled={firstMonthPayMode === "FULL_NOW"}
                          value={firstMonthPayMode === "FULL_NOW" ? String(firstMonthSlot.effectiveAmount) : firstMonthPayAmount}
                          onChange={(e) => setFirstMonthPayAmount(e.target.value)}
                          placeholder={`e.g. ${Math.max(1, Math.floor(firstMonthSlot.effectiveAmount / 2))}`}
                          required
                        />
                      </label>
                      <label className="text-xs font-semibold text-slate-700">
                        Payment Method
                        <select
                          className={fieldInputClass}
                          value={firstMonthPayMethod}
                          onChange={(e) => setFirstMonthPayMethod(e.target.value as any)}
                        >
                          {PAYMENT_METHOD_OPTIONS.map(([val, lbl]) => (
                            <option key={val} value={val}>{lbl}</option>
                          ))}
                        </select>
                      </label>
                      <label className="text-xs font-semibold text-slate-700">
                        Reference # (Optional)
                        <input
                          className={fieldInputClass}
                          placeholder="Mobile money / bank ref"
                          value={firstMonthPayRef}
                          onChange={(e) => setFirstMonthPayRef(e.target.value)}
                        />
                      </label>
                      <p className="text-xs font-semibold text-teal-900 sm:col-span-3">
                        Invoice: ${firstMonthSlot.effectiveAmount} · Paying now: ${effectiveFirstMonthPaidDollars} · Remaining balance:{" "}
                        <span className="font-bold">
                          ${Math.max(0, firstMonthSlot.effectiveAmount - effectiveFirstMonthPaidDollars)}
                        </span>
                      </p>
                    </div>
                  )}

                  {firstMonthDecision === "SPECIAL_DISCOUNT" && (
                    <label className="block text-xs font-semibold text-slate-700">
                      First Month Charged Amount (USD) <span className="text-rose-500">*</span>
                      <input
                        type="number"
                        min="0"
                        className={fieldInputClass}
                        placeholder="e.g. 25"
                        value={firstMonthChargedAmount}
                        onChange={(e) => setFirstMonthChargedAmount(e.target.value)}
                        required
                      />
                    </label>
                  )}

                  {firstMonthDecision !== "CHARGE_FULL" && (
                    <label className="block text-xs font-semibold text-slate-700">
                      Waiver / Discount Reason <span className="text-rose-500">*</span>
                      <input
                        className={fieldInputClass}
                        placeholder="e.g. Joined mid-month"
                        value={firstMonthReason}
                        onChange={(e) => setFirstMonthReason(e.target.value)}
                        required
                      />
                    </label>
                  )}
                </div>
              )}
            </div>

            {/* D. Future Monthly Tuition & Special Arrangements */}
            <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  4. Future Monthly Tuition & Fee Arrangement
                </span>
                {feePreview?.requiresApproval && (
                  <span className="rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[10px] font-bold text-amber-800">
                    REQUIRES CENTRAL ACCOUNTANT & SUPER ADMIN APPROVAL
                  </span>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-xs font-semibold text-slate-700">
                  Student Fee Plan
                  <select
                    className={fieldInputClass}
                    value={arrangementType}
                    onChange={(e) => setArrangementType(e.target.value as any)}
                  >
                    <option value="NORMAL">Normal Section Fee (Standard Schedule)</option>
                    <option value="FREE_EDUCATION">Free Education (100% Exempt)</option>
                    <option value="PARTIAL_DISCOUNT">Partial Discount (Reduced Monthly Fee)</option>
                    <option value="SPECIAL_FEE">Special Monthly Fee</option>
                  </select>
                </label>

                {arrangementType === "PARTIAL_DISCOUNT" && (
                  <div>
                    <span className="text-xs font-semibold text-slate-700 block">Discount Input Mode</span>
                    <div className="mt-1.5 flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setDiscountMode("PERCENT");
                          setDiscountAmount("");
                        }}
                        className={`flex-1 rounded-xl border py-2.5 text-xs font-bold cursor-pointer ${
                          discountMode === "PERCENT" ? "border-blue-500 bg-blue-50 text-blue-700" : "border-slate-200 text-slate-600"
                        }`}
                      >
                        Percentage (%)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDiscountMode("AMOUNT");
                          setDiscountPercent("");
                        }}
                        className={`flex-1 rounded-xl border py-2.5 text-xs font-bold cursor-pointer ${
                          discountMode === "AMOUNT" ? "border-blue-500 bg-blue-50 text-blue-700" : "border-slate-200 text-slate-600"
                        }`}
                      >
                        Fixed USD ($)
                      </button>
                    </div>
                  </div>
                )}

                {arrangementType === "PARTIAL_DISCOUNT" && discountMode === "PERCENT" && (
                  <label className="text-xs font-semibold text-slate-700">
                    Discount Percentage (%)
                    <input type="number" min="1" max="100" className={fieldInputClass} placeholder="e.g. 50" value={discountPercent} onChange={(e) => setDiscountPercent(e.target.value)} required />
                  </label>
                )}

                {arrangementType === "PARTIAL_DISCOUNT" && discountMode === "AMOUNT" && (
                  <label className="text-xs font-semibold text-slate-700">
                    Fixed Monthly Discount (USD)
                    <input type="number" min="1" className={fieldInputClass} placeholder="e.g. 20" value={discountAmount} onChange={(e) => setDiscountAmount(e.target.value)} required />
                  </label>
                )}

                {arrangementType === "SPECIAL_FEE" && (
                  <label className="text-xs font-semibold text-slate-700">
                    Special Monthly Fee (USD)
                    <input type="number" min="0" className={fieldInputClass} placeholder="e.g. 30" value={specialMonthlyFee} onChange={(e) => setSpecialMonthlyFee(e.target.value)} required />
                  </label>
                )}

                {arrangementType !== "NORMAL" && (
                  <label className="text-xs font-semibold text-slate-700 sm:col-span-2">
                    Arrangement Reason
                    <input className={fieldInputClass} placeholder="e.g. Orphan scholarship / Staff child" value={arrangementReason} onChange={(e) => setArrangementReason(e.target.value)} />
                  </label>
                )}
              </div>

              {feePreview?.requiresApproval && (
                <p className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900">
                  <strong>Pending Approval:</strong> Initial invoices are created at standard rates ($
                  {feePreview.initialTuitionTotal}) until Central Accountant and Super Admin approve. Upon final approval, eligible unpaid balances automatically adjust to ${feePreview.approvedTuitionTotal}.
                </p>
              )}
            </div>
          </SectionCard>

          {/* SECTION 5: PREVIOUS SCHOOL & NOTES */}
          <SectionCard
            step={5}
            icon={<BookOpen className="h-5 w-5" />}
            title="Previous School & Additional Notes"
            subtitle="Optional transfer history and administrative notes."
            extra={
              <button
                type="button"
                className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer"
                onClick={() => {
                  setIsTransfer((current) => !current);
                  setPreviousSchoolId("");
                  setPreviousSchoolName("");
                  setPrevious({ className: "", leavingYear: "", transferNo: "" });
                }}
              >
                <span className={`relative h-5 w-9 rounded-full transition ${isTransfer ? "bg-blue-600" : "bg-slate-200"}`}>
                  <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition ${isTransfer ? "left-4" : "left-0.5"}`} />
                </span>
                Transfer student
              </button>
            }
          >
            {isTransfer ? (
              <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <label className="text-xs font-semibold text-slate-700">
                  EMP Branch School (if internal)
                  <select className={fieldInputClass} value={previousSchoolId} onChange={(e) => setPreviousSchoolId(e.target.value)}>
                    <option value="">External / Outside ilays</option>
                    {previousSchools.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  External School Name
                  <input className={fieldInputClass} placeholder="e.g. Al-Noor Academy" value={previousSchoolName} onChange={(e) => setPreviousSchoolName(e.target.value)} disabled={Boolean(previousSchoolId)} />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Last Class / Form
                  <input className={fieldInputClass} placeholder="e.g. Class 5" value={previous.className} onChange={(e) => setPrevious({ ...previous, className: e.target.value })} />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Leaving Year
                  <input className={fieldInputClass} placeholder="e.g. 2025" value={previous.leavingYear} onChange={(e) => setPrevious({ ...previous, leavingYear: e.target.value })} />
                </label>
                <label className="text-xs font-semibold text-slate-700 sm:col-span-2">
                  Transfer Certificate No.
                  <input className={fieldInputClass} placeholder="Optional" value={previous.transferNo} onChange={(e) => setPrevious({ ...previous, transferNo: e.target.value })} />
                </label>
              </div>
            ) : (
              <p className="mb-3 text-xs text-slate-400">Turn on "Transfer student" only if the student is transferring from another school.</p>
            )}

            <label className="block text-xs font-semibold text-slate-700">
              Administrative Notes (optional)
              <textarea
                className={`${fieldInputClass} min-h-20`}
                maxLength={500}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Additional notes..."
              />
            </label>
          </SectionCard>
        </div>

        {/* CLEAN BOTTOM ACTION BAR (No cramped right sidebar) */}
        <div className="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <div className="flex items-center gap-2.5">
              {photoPreviewUrl ? (
                <img src={photoPreviewUrl} alt="" className="h-10 w-10 rounded-xl object-cover border border-slate-200" />
              ) : (
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-blue-50 text-xs font-black text-blue-700">
                  {(form.firstName[0] ?? "N").toUpperCase()}
                  {(form.fatherName[0] ?? "S").toUpperCase()}
                </span>
              )}
              <div>
                <p className="font-bold text-slate-900 text-sm">{fullNamePreview}</p>
                <p className="text-[11px] text-slate-500">
                  {year?.name || "—"} · {classGroup ? classGroup.label : "Class not selected"}
                  {sectionObj ? ` (Sec ${sectionObj.name})` : ""} · {stagedGuardians.length} guardian(s)
                  {feePreview?.configured
                    ? ` · Expected Total: $${(admissionFeeDecision === "WAIVED" ? 0 : feePreview.admissionFee) + feePreview.initialTuitionTotal}`
                    : ""}
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                const err = validateBeforeReviewOrSubmit();
                if (err) {
                  setError(err);
                  return;
                }
                setError("");
                setReviewOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 px-4 py-2.5 text-xs font-bold text-blue-700 transition cursor-pointer"
            >
              <Eye className="h-3.5 w-3.5" />
              <span>Preview &amp; Review</span>
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-teal-600 px-5 py-2.5 text-xs sm:text-sm font-bold text-white shadow-sm hover:from-blue-500 hover:to-teal-500 disabled:opacity-50 transition cursor-pointer"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <ClipboardCheck className="h-4 w-4" />}
              <span>{submitting ? "Creating Student..." : "Create Student"}</span>
            </button>
          </div>
        </div>
      </form>

      {/* CLEAN BLUE SINGLE-CARD VIEW & REVIEW MODAL */}
      {reviewOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          onClick={() => !submitting && setReviewOpen(false)}
        >
          <div
            className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-3xl bg-white shadow-2xl border border-blue-100"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Clean Blue Header */}
            <div className="bg-blue-600 px-6 py-5 text-white flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                {photoPreviewUrl ? (
                  <img src={photoPreviewUrl} alt={fullNamePreview} className="h-14 w-14 rounded-2xl object-cover ring-2 ring-white/60 shadow-sm" />
                ) : (
                  <div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-white/20 text-base font-black text-white ring-1 ring-white/30">
                    {(form.firstName[0] ?? "N").toUpperCase()}
                    {(form.fatherName[0] ?? "S").toUpperCase()}
                  </div>
                )}
                <div>
                  <span className="inline-flex items-center rounded-full bg-white/20 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                    Student Registration Preview
                  </span>
                  <h3 className="mt-1 text-lg sm:text-xl font-extrabold text-white">{fullNamePreview}</h3>
                  <p className="text-xs text-blue-100 mt-0.5">
                    {form.gender === "FEMALE" ? "Female" : "Male"} · DOB: {form.dateOfBirth || "—"}
                    {form.placeOfBirth ? ` · Born in ${form.placeOfBirth}` : ""}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !submitting && setReviewOpen(false)}
                className="rounded-xl p-2 text-white/80 hover:bg-white/15 hover:text-white cursor-pointer transition"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Single Structured Card Body */}
            <div className="p-6 space-y-5 text-xs">
              <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100">
                {/* 1. Identity & Family */}
                <div className="p-4 space-y-2.5">
                  <p className="text-[11px] font-extrabold uppercase tracking-wider text-blue-700">
                    1. Identity &amp; Family
                  </p>
                  <dl className="grid grid-cols-1 sm:grid-cols-3 gap-x-4 gap-y-2.5">
                    <div>
                      <dt className="text-[11px] text-slate-500">Student Full Name</dt>
                      <dd className="font-bold text-slate-900 mt-0.5">{fullNamePreview}</dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-slate-500">Mother&apos;s Full Name</dt>
                      <dd className="font-bold text-slate-900 mt-0.5">{form.motherName.trim() || "Not provided"}</dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-slate-500">Gender &amp; DOB</dt>
                      <dd className="font-bold text-slate-900 mt-0.5">{form.gender === "FEMALE" ? "Female" : "Male"} · {form.dateOfBirth || "—"}</dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-slate-500">Place of Birth</dt>
                      <dd className="font-bold text-slate-900 mt-0.5">{form.placeOfBirth.trim() || "—"}</dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-slate-500">Nationality</dt>
                      <dd className="font-bold text-slate-900 mt-0.5">{form.nationality.trim() || "—"}</dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-slate-500">NIRA / National ID</dt>
                      <dd className="font-bold text-slate-900 mt-0.5 font-mono">{form.nationalId.trim() || "—"}</dd>
                    </div>
                  </dl>
                </div>

                {/* 2. Contact & Emergency */}
                <div className="p-4 space-y-2.5">
                  <p className="text-[11px] font-extrabold uppercase tracking-wider text-blue-700">
                    2. Contact &amp; Responsible Person
                  </p>
                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2.5">
                    <div>
                      <dt className="text-[11px] text-slate-500">Phone Number</dt>
                      <dd className="font-bold text-slate-900 mt-0.5">{form.phone.trim() ? `+252 ${form.phone.trim()}` : "Not provided"}</dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-slate-500">Portal Email</dt>
                      <dd className="font-bold text-slate-900 mt-0.5">{form.email.trim() || "Not provided"}</dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-slate-500">Home Address</dt>
                      <dd className="font-bold text-slate-900 mt-0.5">{form.address.trim() || "Not provided"}</dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-slate-500">Other Responsible / Emergency Contact</dt>
                      <dd className="font-bold text-slate-900 mt-0.5">
                        {form.emergencyContactName.trim()
                          ? `${form.emergencyContactName.trim()}${form.emergencyContactPhone.trim() ? ` (${form.emergencyContactPhone.trim()})` : ""}`
                          : "None recorded"}
                      </dd>
                    </div>
                  </dl>
                </div>

                {/* 3. Academic Placement & Guardians */}
                <div className="p-4 space-y-2.5">
                  <p className="text-[11px] font-extrabold uppercase tracking-wider text-blue-700">
                    3. Academic Placement &amp; Guardians
                  </p>
                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2.5">
                    <div>
                      <dt className="text-[11px] text-slate-500">Year, Class &amp; Section</dt>
                      <dd className="font-bold text-slate-900 mt-0.5">{year?.name || "—"} · {classGroup?.label || "—"} (Section {sectionObj?.name || "—"})</dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-slate-500">Admission Date</dt>
                      <dd className="font-bold text-slate-900 mt-0.5">{form.admissionDate || "—"}</dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-slate-500">Linked Parents / Guardians ({stagedGuardians.length})</dt>
                      <dd className="font-bold text-slate-900 mt-0.5">
                        {stagedGuardians.length > 0
                          ? stagedGuardians.map((g) => `${g.firstName} ${g.lastName} (${g.relationship})`).join(", ")
                          : "None linked"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-slate-500">Previous School</dt>
                      <dd className="font-bold text-slate-900 mt-0.5">
                        {isTransfer ? (previousSchoolName || previousSchools.find((s) => s.id === previousSchoolId)?.name || "Transfer") : "None"}
                      </dd>
                    </div>
                  </dl>
                </div>

                {/* 4. Fees & Admission Decision */}
                <div className="p-4 bg-blue-50/40 space-y-2.5 rounded-b-2xl">
                  <p className="text-[11px] font-extrabold uppercase tracking-wider text-blue-700">
                    4. Fees &amp; Admission Summary
                  </p>
                  <dl className="grid grid-cols-1 sm:grid-cols-3 gap-x-4 gap-y-2.5">
                    <div>
                      <dt className="text-[11px] text-slate-500">Admission Fee</dt>
                      <dd className="font-bold text-slate-900 mt-0.5">
                        ${admissionFeeDecision === "WAIVED" ? 0 : (feePreview?.admissionFee ?? 0)} ({admissionFeeDecision})
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-slate-500">First Month ({feePreview?.admissionMonthLabel || "—"})</dt>
                      <dd className="font-bold text-slate-900 mt-0.5">
                        {firstMonthSlot ? `$${firstMonthSlot.effectiveAmount} · ${firstMonthDecision}` : "Not billed"}
                        {effectiveFirstMonthPaidDollars > 0 ? ` (Paying $${effectiveFirstMonthPaidDollars})` : ""}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-slate-500">Fee Arrangement</dt>
                      <dd className="font-bold text-blue-800 mt-0.5">
                        {arrangementType}{feePreview?.requiresApproval ? " (Pending Approval)" : ""}
                      </dd>
                    </div>
                  </dl>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <p className="text-xs text-slate-500">
                  Review the details above. Click <strong>Back &amp; Edit</strong> if you need to correct anything.
                </p>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => setReviewOpen(false)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" /> Back &amp; Edit
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void executeCreateStudent()}
                    className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-blue-500 disabled:opacity-50 cursor-pointer"
                  >
                    {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                    <span>{submitting ? "Creating Student..." : "Confirm & Create Student"}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
