import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  BadgeDollarSign,
  Check,
  CheckCircle2,
  CreditCard,
  Edit3,
  Layers,
  Loader2,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Wallet,
  X,
} from "lucide-react";
import { api } from "../lib/api";

const MONTH_NAMES = [
  "JANUARY",
  "FEBRUARY",
  "MARCH",
  "APRIL",
  "MAY",
  "JUNE",
  "JULY",
  "AUGUST",
  "SEPTEMBER",
  "OCTOBER",
  "NOVEMBER",
  "DECEMBER",
] as const;

const MONTH_LABELS: Record<string, string> = {
  JULY: "July",
  AUGUST: "August",
  SEPTEMBER: "September",
  OCTOBER: "October",
  NOVEMBER: "November",
  DECEMBER: "December",
  JANUARY: "January",
  FEBRUARY: "February",
  MARCH: "March",
  APRIL: "April",
  MAY: "May",
  JUNE: "June",
};

const ALL_MONTHS = Object.keys(MONTH_LABELS);

function buildAcademicYearMonths(startIso?: string | null, endIso?: string | null) {
  if (!startIso || !endIso) {
    return ALL_MONTHS.map((key) => ({ key, label: MONTH_LABELS[key] || key }));
  }
  const start = new Date(startIso);
  const end = new Date(endIso);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return ALL_MONTHS.map((key) => ({ key, label: MONTH_LABELS[key] || key }));
  }
  const items: Array<{ key: string; label: string }> = [];
  let year = start.getUTCFullYear();
  let monthIdx = start.getUTCMonth();
  const endYear = end.getUTCFullYear();
  const endMonth = end.getUTCMonth();

  for (let i = 0; i < 18; i++) {
    const key = MONTH_NAMES[monthIdx];
    const prettyMonth = MONTH_LABELS[key] || key;
    items.push({ key, label: `${prettyMonth} ${year}` });
    if (year > endYear || (year === endYear && monthIdx >= endMonth)) break;
    monthIdx += 1;
    if (monthIdx >= 12) {
      monthIdx = 0;
      year += 1;
    }
  }
  return items.length > 0 ? items : ALL_MONTHS.map((key) => ({ key, label: MONTH_LABELS[key] || key }));
}

export function ClassFeeOverviewCard({ classGroupId }: { classGroupId: string }) {
  const [data, setData] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [editOpen, setEditOpen] = useState(false);
  const [monthlyFee, setMonthlyFee] = useState(50);
  const [admissionFee, setAdmissionFee] = useState(0);
  const [examFee, setExamFee] = useState(0);
  const [months, setMonths] = useState<string[]>([...ALL_MONTHS]);
  const [chargeAdmissionMonth, setChargeAdmissionMonth] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function load() {
    setLoading(true);
    try {
      const res = await api<any>(`/api/v1/fees-setup/classes/${classGroupId}`);
      setData(res);
      if (res.classFeeSetup) {
        setMonthlyFee(res.classFeeSetup.monthlyFee);
        setAdmissionFee(res.classFeeSetup.admissionFee || 0);
        setExamFee(res.classFeeSetup.examFee || 0);
        setMonths(res.classFeeSetup.chargeableMonths || [...ALL_MONTHS]);
        setChargeAdmissionMonth(res.classFeeSetup.chargeAdmissionMonth ?? true);
      }
    } catch {
      // Silently skip if user role doesn't have fees-setup access
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [classGroupId]);

  async function saveClassFee(e: FormEvent) {
    e.preventDefault();
    if (!data?.classGroup) return;
    setSaving(true);
    setError("");
    try {
      await api("/api/v1/fees-setup", {
        method: "PUT",
        body: JSON.stringify({
          schoolId: data.classGroup.schoolId,
          academicYearId: data.classGroup.academicYearId,
          classGroupId: data.classGroup.id,
          monthlyFee,
          admissionFee,
          examFee,
          chargeableMonths: months,
          chargeAdmissionMonth,
        }),
      });
      setMessage("Class Fee Setup updated. Existing historical invoices remain unchanged.");
      setEditOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save class fee setup.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="rounded-2xl border border-blue-100 bg-white p-4 shadow-2xs flex items-center gap-2 text-xs text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin text-blue-600" /> Loading applicable Class Fee Setup...
      </div>
    );
  }
  if (!data) return null;

  const setup = data.classFeeSetup;

  return (
    <section className="rounded-2xl border border-teal-200/80 bg-gradient-to-r from-teal-50/50 via-white to-blue-50/40 p-4 sm:p-5 shadow-2xs space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 border border-teal-200 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-teal-700">
            <Wallet className="h-3 w-3" />
            <span>Class Fee Overview · {data.classGroup.academicYearName}</span>
          </div>
          <h2 className="mt-1 text-base font-extrabold text-slate-900">
            {setup
              ? `Monthly Tuition: $${setup.monthlyFee}/mo · Annual Expected: $${setup.annualExpected.toLocaleString()}/yr`
              : "No Class Fee Structure Configured Yet"}
          </h2>
          {setup && (
            <p className="text-xs text-slate-600 mt-0.5">
              Admission Fee: <strong>${setup.admissionFee || 0}</strong> · Exam Fee: <strong>${setup.examFee || 0}</strong> · {setup.chargeableMonths.length} chargeable months · All sections inherit this setup by default.
            </p>
          )}
        </div>

        {!data.readOnly && (
          <button
            type="button"
            onClick={() => setEditOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F766E] hover:bg-teal-700 px-3.5 py-2 text-xs font-bold text-white shadow-2xs cursor-pointer"
          >
            <Edit3 className="h-3.5 w-3.5" />
            <span>{setup ? "Edit Class Fee Setup" : "Configure Class Fee"}</span>
          </button>
        )}
      </div>

      {message && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-emerald-600" /> {message}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 text-rose-600" /> {error}
        </div>
      )}

      {editOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/60 p-4">
          <form onSubmit={saveClassFee} className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl border border-teal-200 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">Class {data.classGroup.label} — Fee Setup</h3>
              <button type="button" onClick={() => setEditOpen(false)} className="text-slate-400 cursor-pointer"><X className="h-4 w-4" /></button>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <label className="text-xs font-bold text-slate-700">
                Monthly Fee ($)
                <input type="number" min={1} required value={monthlyFee} onChange={(e) => setMonthlyFee(Number(e.target.value))} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold" />
              </label>
              <label className="text-xs font-bold text-slate-700">
                Admission Fee ($)
                <input type="number" min={0} value={admissionFee} onChange={(e) => setAdmissionFee(Number(e.target.value))} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold" />
              </label>
              <label className="text-xs font-bold text-slate-700">
                Exam Fee ($)
                <input type="number" min={0} value={examFee} onChange={(e) => setExamFee(Number(e.target.value))} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold" />
              </label>
            </div>
            <div>
              <p className="text-xs font-bold text-slate-700 mb-1.5">Chargeable Months ({months.length}/12)</p>
              <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5">
                {ALL_MONTHS.map((m) => {
                  const active = months.includes(m);
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMonths((prev) => active ? prev.filter((x) => x !== m) : [...prev, m])}
                      className={`rounded-lg border px-2 py-1.5 text-[11px] font-bold cursor-pointer ${active ? "bg-blue-600 text-white border-blue-600" : "bg-slate-50 text-slate-500 border-slate-200"}`}
                    >
                      {MONTH_LABELS[m]}
                    </button>
                  );
                })}
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
              <input type="checkbox" checked={chargeAdmissionMonth} onChange={(e) => setChargeAdmissionMonth(e.target.checked)} />
              <span>Charge student&apos;s admission month</span>
            </label>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button type="button" onClick={() => setEditOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold cursor-pointer">Cancel</button>
              <button type="submit" disabled={saving || months.length === 0} className="rounded-xl bg-[#0F766E] px-4 py-2 text-xs font-bold text-white cursor-pointer">
                {saving ? "Saving..." : "Save Class Setup"}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}

export function SectionFeeOverviewPanel({ sectionId }: { sectionId: string }) {
  const [data, setData] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [overrideOpen, setOverrideOpen] = useState(false);
  const [ovMonthlyFee, setOvMonthlyFee] = useState<string>("");
  const [ovReason, setOvReason] = useState("");
  const [savingOv, setSavingOv] = useState(false);

  // Student Individual Fee Arrangement modal
  const [arrTarget, setArrTarget] = useState<any | null>(null);
  const [arrType, setArrType] = useState("PARTIAL_DISCOUNT");
  const [arrPercent, setArrPercent] = useState<number>(25);
  const [arrSpecialFee, setArrSpecialFee] = useState<number>(20);
  const [arrReason, setArrReason] = useState("");
  const [savingArr, setSavingArr] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  // Section-level Fee Filter, Search & Direct Collect Modal
  const [feeFilter, setFeeFilter] = useState("ALL");
  const [feeSearch, setFeeSearch] = useState("");
  const [collectTarget, setCollectTarget] = useState<{ student: any; invoices: any[] } | null>(null);
  const [collectInvoiceId, setCollectInvoiceId] = useState("");
  const [collectAmountUsd, setCollectAmountUsd] = useState("");
  const [collectMethod, setCollectMethod] = useState<"CASH" | "ZAAD" | "EDAHAB" | "SAHAL" | "BANK_TRANSFER" | "OTHER">("CASH");
  const [collectRef, setCollectRef] = useState("");
  const [collectNote, setCollectNote] = useState("");
  const [collecting, setCollecting] = useState(false);

  function filterInvoicesForStudent(st: any) {
    const invs: any[] = st.invoices ?? [];
    if (feeFilter === "ALL") return invs;
    if (feeFilter === "EXAM" || feeFilter === "REGISTRATION") {
      return invs.filter((inv) => inv.type === feeFilter);
    }
    if (feeFilter === "OTHER") {
      return invs.filter((inv) => !["TUITION", "EXAM", "REGISTRATION"].includes(inv.type));
    }
    return invs.filter((inv) => inv.type === "TUITION" && (inv.billingMonth || "").trim().toUpperCase().startsWith(feeFilter));
  }

  function openCollectModal(st: any) {
    const matching = filterInvoicesForStudent(st);
    const unpaidPool = matching.filter((i) => i.outstandingCents > 0 && i.status !== "WAIVED");
    const allUnpaid = (st.invoices ?? []).filter((i: any) => i.outstandingCents > 0 && i.status !== "WAIVED");
    const choices = unpaidPool.length > 0 ? unpaidPool : allUnpaid;
    if (choices.length === 0) return;
    setCollectTarget({ student: st, invoices: choices });
    setCollectInvoiceId(choices[0].id);
    setCollectAmountUsd((choices[0].outstandingCents / 100).toFixed(2));
    setCollectMethod("CASH");
    setCollectRef("");
    setCollectNote("");
    setErr("");
  }

  async function submitCollectPayment(e: FormEvent) {
    e.preventDefault();
    if (!collectTarget || !collectInvoiceId) return;
    const amountCents = Math.round(Number(collectAmountUsd || 0) * 100);
    if (!Number.isFinite(amountCents) || amountCents <= 0) {
      setErr("Enter a valid payment amount greater than $0.00.");
      return;
    }
    setCollecting(true);
    setErr("");
    setMsg("");
    try {
      const res = await api<{ receiptNumber: string }>(`/api/v1/fees/${collectInvoiceId}/payments`, {
        method: "POST",
        body: JSON.stringify({
          allocations: [{ paymentMethod: collectMethod, amountCents, transactionRef: collectRef.trim() || null }],
          note: collectNote.trim() || undefined,
          idempotencyKey: `sec_${collectInvoiceId}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        }),
      });
      setMsg(`Payment of $${(amountCents / 100).toFixed(2)} collected for ${collectTarget.student.name}. Receipt #${res.receiptNumber}`);
      setCollectTarget(null);
      await load();
    } catch (caught) {
      setErr(caught instanceof Error ? caught.message : "Could not record payment.");
    } finally {
      setCollecting(false);
    }
  }

  async function load() {
    setLoading(true);
    try {
      const res = await api<any>(`/api/v1/fees-setup/sections/${sectionId}`);
      setData(res);
      setOvMonthlyFee(res.sectionOverride?.monthlyFee != null ? String(res.sectionOverride.monthlyFee) : "");
      setOvReason(res.sectionOverride?.reason || "");
    } catch {
      // ignore if role doesn't access fees-setup
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sectionId]);

  async function saveOverride(e: FormEvent) {
    e.preventDefault();
    setSavingOv(true);
    setErr("");
    try {
      await api(`/api/v1/fees-setup/sections/${sectionId}`, {
        method: "PUT",
        body: JSON.stringify({
          monthlyFee: ovMonthlyFee.trim() ? Number(ovMonthlyFee) : null,
          reason: ovReason.trim() || undefined,
        }),
      });
      setMsg("Section fee override saved without altering historical invoices.");
      setOverrideOpen(false);
      await load();
    } catch (caught) {
      setErr(caught instanceof Error ? caught.message : "Could not save section override.");
    } finally {
      setSavingOv(false);
    }
  }

  async function resetOverride() {
    setSavingOv(true);
    setErr("");
    try {
      await api(`/api/v1/fees-setup/sections/${sectionId}`, {
        method: "PUT",
        body: JSON.stringify({ resetToClassDefault: true }),
      });
      setMsg("Section reset to inherit Class default fee setup.");
      setOverrideOpen(false);
      await load();
    } catch (caught) {
      setErr(caught instanceof Error ? caught.message : "Could not reset section override.");
    } finally {
      setSavingOv(false);
    }
  }

  async function saveArrangement(e: FormEvent) {
    e.preventDefault();
    if (!arrTarget) return;
    setSavingArr(true);
    setErr("");
    try {
      await api(`/api/v1/enrollments/${arrTarget.enrollmentId}/fee-arrangement`, {
        method: "POST",
        body: JSON.stringify({
          arrangementType: arrType,
          discountPercent: arrType === "PARTIAL_DISCOUNT" ? arrPercent : null,
          specialMonthlyFee: arrType === "SPECIAL_FEE" ? arrSpecialFee : null,
          reason: arrReason.trim(),
        }),
      });
      setMsg(`Approved ${arrType.replaceAll("_", " ")} arrangement for ${arrTarget.name}.`);
      setArrTarget(null);
      setArrReason("");
      await load();
    } catch (caught) {
      setErr(caught instanceof Error ? caught.message : "Could not save arrangement.");
    } finally {
      setSavingArr(false);
    }
  }

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-500 flex items-center gap-2">
        <Loader2 className="h-4 w-4 animate-spin text-teal-600" /> Loading Section Financial Overview...
      </div>
    );
  }
  if (!data) return null;

  return (
    <section className="rounded-2xl border border-teal-200/80 bg-white p-4 sm:p-5 shadow-2xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 border border-teal-200 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-teal-700">
            <Layers className="h-3 w-3" />
            <span>Section Financial Overview · {data.section.classLabel} ({data.section.name})</span>
          </div>
          <p className="mt-1 text-xs text-slate-600">
            Effective Monthly Fee: <strong className="text-slate-900">${data.effectiveConfig?.monthlyFee ?? 0}/mo</strong>{" "}
            <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
              {data.sectionOverride ? "Section Override Active" : "Inherited from Class Default"}
            </span>
          </p>
        </div>

        {!data.readOnly && (
          <button
            type="button"
            onClick={() => setOverrideOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50 hover:bg-teal-100 px-3 py-1.5 text-xs font-bold text-teal-800 cursor-pointer"
          >
            <Edit3 className="h-3.5 w-3.5" />
            <span>{data.sectionOverride ? "Edit Section Override" : "Optional Section Override"}</span>
          </button>
        )}
      </div>

      {msg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">{msg}</div>
      )}
      {err && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800">{err}</div>
      )}

      {/* Month & Category Select + Search */}
      {(() => {
        const yearMonths = buildAcademicYearMonths(
          data.section?.academicYearStartDate,
          data.section?.academicYearEndDate,
        );
        return (
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
            <div className="flex items-center gap-2 sm:w-64 shrink-0">
              <label
                htmlFor={`section-fee-filter-${sectionId}`}
                className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 shrink-0"
              >
                Month / Fee:
              </label>
              <select
                id={`section-fee-filter-${sectionId}`}
                value={feeFilter}
                onChange={(e) => setFeeFilter(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 outline-none focus:border-[#0F766E] cursor-pointer"
              >
                <option value="ALL">All Months & Fees</option>
                <optgroup label={`Academic Year Months (${data.section?.academicYearName ?? ""})`}>
                  {yearMonths.map((m, idx) => (
                    <option key={`${m.key}-${idx}`} value={m.key}>
                      {m.label}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Other Fee Categories">
                  <option value="EXAM">Examination Fees</option>
                  <option value="REGISTRATION">Admission Fee</option>
                  <option value="OTHER">Other Fees & Fines</option>
                </optgroup>
              </select>
            </div>

            <div className="relative flex-1">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={feeSearch}
                onChange={(e) => setFeeSearch(e.target.value)}
                placeholder="Search student name, Permanent ID, Roll #, or phone..."
                className="w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-800 outline-none focus:border-[#0F766E]"
              />
            </div>
          </div>
        );
      })()}

      {(() => {
        const q = feeSearch.trim().toLowerCase();
        const visibleStudents = data.students.filter((st: any) => {
          if (!q) return true;
          const hay = `${st.name} ${st.permanentId} #${st.rollNumber} ${st.guardian?.name ?? ""} ${st.guardian?.phone ?? ""}`.toLowerCase();
          return hay.includes(q);
        });
        if (visibleStudents.length === 0) {
          return <p className="text-xs text-slate-500 py-4 text-center">No students match your search in this section.</p>;
        }
        return (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-100 bg-slate-50/80 text-[10px] font-bold uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2">Roll / ID</th>
                <th className="px-3 py-2">Student &amp; Guardian</th>
                <th className="px-3 py-2">Applicable Fee</th>
                <th className="px-3 py-2">Adjustment</th>
                <th className="px-3 py-2">{feeFilter === "ALL" ? "Expected / Paid" : `${feeFilter} Expected / Paid`}</th>
                <th className="px-3 py-2">Balance &amp; Status</th>
                <th className="px-3 py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleStudents.map((st: any) => {
                const scopedInvoices = filterInvoicesForStudent(st);
                const scopedExpected = feeFilter === "ALL"
                  ? st.totalExpected
                  : scopedInvoices.reduce((s: number, i: any) => s + Math.round((i.netCents ?? 0) / 100), 0);
                const scopedPaid = feeFilter === "ALL"
                  ? st.totalPaid
                  : scopedInvoices.reduce((s: number, i: any) => s + Math.round((i.paidCents ?? 0) / 100), 0);
                const scopedBalance = feeFilter === "ALL"
                  ? st.outstandingBalance
                  : scopedInvoices.reduce((s: number, i: any) => s + Math.round((i.outstandingCents ?? 0) / 100), 0);
                const scopedStatus = feeFilter === "ALL"
                  ? st.paymentStatus
                  : scopedInvoices.length === 0
                    ? "NOT_BILLED"
                    : scopedBalance === 0
                      ? "PAID"
                      : scopedPaid > 0
                        ? "PARTIAL"
                        : "UNPAID";
                const hasUnpaid =
                  feeFilter === "ALL"
                    ? (st.invoices ?? []).some((i: any) => i.outstandingCents > 0 && i.status !== "WAIVED")
                    : scopedInvoices.some((i: any) => i.outstandingCents > 0 && i.status !== "WAIVED");
                return (
                <tr key={st.enrollmentId} className="hover:bg-teal-50/20">
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    <span className="font-bold text-slate-900">#{st.rollNumber}</span>
                    <p className="font-mono text-[10px] text-blue-700">{st.permanentId}</p>
                  </td>
                  <td className="px-3 py-2.5">
                    <Link to={`/school/students/${st.studentId}`} className="font-bold text-slate-900 hover:text-blue-600">
                      {st.name}
                    </Link>
                    <p className="text-[10px] text-slate-500">
                      {st.guardian ? `${st.guardian.name} (${st.guardian.phone})` : "No guardian linked"}
                    </p>
                  </td>
                  <td className="px-3 py-2.5 font-bold text-slate-800">${st.applicableMonthlyFee}/mo</td>
                  <td className="px-3 py-2.5">
                    {st.adjustment ? (
                      <span className="rounded-md bg-violet-50 border border-violet-200 px-2 py-0.5 text-[10px] font-bold text-violet-700">
                        {st.adjustment.arrangementType.replaceAll("_", " ")}
                      </span>
                    ) : (
                      <span className="text-[10px] text-slate-400">Standard</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5">
                    <span className="font-semibold text-slate-800">${scopedExpected}</span>
                    <span className="text-slate-400"> / </span>
                    <span className="font-semibold text-emerald-700">${scopedPaid}</span>
                    <p className="text-[10px] text-slate-400">
                      {feeFilter === "ALL" ? `${st.invoicesCount} inv · ${st.paymentsCount} pmt` : `${scopedInvoices.length} inv`}
                    </p>
                  </td>
                  <td className="px-3 py-2.5">
                    <span className={`font-bold ${scopedBalance > 0 ? "text-rose-600" : "text-emerald-700"}`}>
                      ${scopedBalance}
                    </span>
                    <p className="text-[10px] font-semibold text-slate-500">{scopedStatus}</p>
                  </td>
                  <td className="px-3 py-2.5 text-right whitespace-nowrap space-x-1">
                    {!data.readOnly && hasUnpaid ? (
                      <button
                        type="button"
                        onClick={() => openCollectModal(st)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#0F766E] hover:bg-teal-700 px-2.5 py-1 text-[10px] font-bold text-white shadow-2xs cursor-pointer"
                      >
                        <CreditCard className="h-3 w-3" /> Collect Fee
                      </button>
                    ) : scopedStatus === "PAID" ? (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 border border-emerald-200 px-2 py-1 text-[10px] font-bold text-emerald-700">
                        <CheckCircle2 className="h-3 w-3" /> Paid
                      </span>
                    ) : null}
                    {!data.readOnly && (
                      <button
                        type="button"
                        onClick={() => setArrTarget(st)}
                        className="rounded-lg border border-violet-200 bg-violet-50 hover:bg-violet-100 px-2 py-1 text-[10px] font-bold text-violet-700 cursor-pointer"
                      >
                        Adjust Fee
                      </button>
                    )}
                    <Link
                      to={`/school/students/${st.studentId}`}
                      className="inline-block rounded-lg border border-blue-200 bg-blue-50 px-2 py-1 text-[10px] font-bold text-blue-700"
                    >
                      Profile
                    </Link>
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        );
      })()}

      {/* Direct Collect Fee Modal */}
      {collectTarget && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/60 p-4">
          <form onSubmit={submitCollectPayment} className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl border border-teal-200 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2 py-0.5 text-[10px] font-bold text-[#0F766E]">
                  <CreditCard className="h-3 w-3" /> Direct Fee Collection
                </span>
                <h3 className="mt-1 text-base font-bold text-slate-900">{collectTarget.student.name}</h3>
                <p className="text-[11px] text-slate-500 font-mono">{collectTarget.student.permanentId}</p>
              </div>
              <button type="button" onClick={() => setCollectTarget(null)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>

            <label className="block text-xs font-bold text-slate-700">
              Select Invoice
              <select
                value={collectInvoiceId}
                onChange={(e) => {
                  const id = e.target.value;
                  setCollectInvoiceId(id);
                  const found = collectTarget.invoices.find((i) => i.id === id);
                  if (found) setCollectAmountUsd((found.outstandingCents / 100).toFixed(2));
                }}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
              >
                {collectTarget.invoices.map((inv) => (
                  <option key={inv.id} value={inv.id}>
                    {inv.title} ({inv.invoiceNumber}) — Due ${(inv.outstandingCents / 100).toFixed(2)}
                  </option>
                ))}
              </select>
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="block text-xs font-bold text-slate-700">
                Amount (USD)
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={collectAmountUsd}
                  onChange={(e) => setCollectAmountUsd(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                  required
                />
              </label>
              <label className="block text-xs font-bold text-slate-700">
                Payment Method
                <select
                  value={collectMethod}
                  onChange={(e) => setCollectMethod(e.target.value as any)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
                >
                  <option value="CASH">Cash (USD)</option>
                  <option value="ZAAD">ZAAD</option>
                  <option value="EDAHAB">E-Dahab</option>
                  <option value="SAHAL">SAHAL</option>
                  <option value="BANK_TRANSFER">Bank Transfer</option>
                  <option value="OTHER">Other</option>
                </select>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="block text-xs font-bold text-slate-700">
                Transaction Ref (Optional)
                <input
                  type="text"
                  value={collectRef}
                  onChange={(e) => setCollectRef(e.target.value)}
                  placeholder="e.g. ZAAD-9821"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </label>
              <label className="block text-xs font-bold text-slate-700">
                Receipt Note (Optional)
                <input
                  type="text"
                  value={collectNote}
                  onChange={(e) => setCollectNote(e.target.value)}
                  placeholder="Optional note..."
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button type="button" onClick={() => setCollectTarget(null)} className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold cursor-pointer">
                Cancel
              </button>
              <button type="submit" disabled={collecting} className="rounded-xl bg-[#0F766E] hover:bg-teal-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-50 cursor-pointer">
                {collecting ? "Recording..." : "Record Payment"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Optional Section Override Modal */}
      {overrideOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/60 p-4">
          <form onSubmit={saveOverride} className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl border border-teal-200 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Section {data.section.name} Fee Override</h3>
              <button type="button" onClick={() => setOverrideOpen(false)} className="text-slate-400 cursor-pointer"><X className="h-4 w-4" /></button>
            </div>
            <label className="block text-xs font-bold text-slate-700">
              Override Monthly Fee ($) (leave blank to inherit Class default ${data.classFeeSetup?.monthlyFee ?? 0})
              <input type="number" min={1} value={ovMonthlyFee} onChange={(e) => setOvMonthlyFee(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold" />
            </label>
            <label className="block text-xs font-bold text-slate-700">
              Reason
              <input value={ovReason} onChange={(e) => setOvReason(e.target.value)} placeholder="Reason for section override..." className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs" />
            </label>
            <div className="flex items-center justify-between pt-2 border-t border-slate-100">
              {data.sectionOverride ? (
                <button type="button" onClick={() => void resetOverride()} className="inline-flex items-center gap-1 text-xs font-bold text-rose-600 hover:underline cursor-pointer">
                  <RotateCcw className="h-3.5 w-3.5" /> Reset to Class Default
                </button>
              ) : <span />}
              <div className="flex gap-2">
                <button type="button" onClick={() => setOverrideOpen(false)} className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold cursor-pointer">Cancel</button>
                <button type="submit" disabled={savingOv} className="rounded-xl bg-[#0F766E] px-4 py-1.5 text-xs font-bold text-white cursor-pointer">Save</button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Individual Student Fee Arrangement Modal */}
      {arrTarget && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/60 p-4">
          <form onSubmit={saveArrangement} className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl border border-violet-200 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">Student Fee Arrangement</h3>
                <p className="text-xs text-slate-500">{arrTarget.name} ({arrTarget.permanentId})</p>
              </div>
              <button type="button" onClick={() => setArrTarget(null)} className="text-slate-400 cursor-pointer"><X className="h-4 w-4" /></button>
            </div>

            <label className="block text-xs font-bold text-slate-700">
              Arrangement Type
              <select value={arrType} onChange={(e) => setArrType(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold">
                <option value="FREE_EDUCATION">Fully Free Education (100%)</option>
                <option value="PARTIAL_DISCOUNT">Partial Discount (%)</option>
                <option value="SPECIAL_FEE">Special Monthly Fee ($)</option>
                <option value="TEMP_FREE">Temporary Free Education</option>
                <option value="WAIVER">Approved Waiver</option>
              </select>
            </label>

            {arrType === "PARTIAL_DISCOUNT" && (
              <label className="block text-xs font-bold text-slate-700">
                Discount Percentage (1–100%)
                <input type="number" min={1} max={100} required value={arrPercent} onChange={(e) => setArrPercent(Number(e.target.value))} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold" />
              </label>
            )}

            {arrType === "SPECIAL_FEE" && (
              <label className="block text-xs font-bold text-slate-700">
                Special Monthly Fee ($)
                <input type="number" min={0} required value={arrSpecialFee} onChange={(e) => setArrSpecialFee(Number(e.target.value))} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold" />
              </label>
            )}

            <label className="block text-xs font-bold text-slate-700">
              Approval Reason *
              <input required value={arrReason} onChange={(e) => setArrReason(e.target.value)} placeholder="e.g. Orphan scholarship / sibling discount" className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs" />
            </label>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button type="button" onClick={() => setArrTarget(null)} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold cursor-pointer">Cancel</button>
              <button type="submit" disabled={savingArr} className="rounded-xl bg-violet-600 px-4 py-2 text-xs font-bold text-white cursor-pointer">
                {savingArr ? "Saving..." : "Approve Arrangement"}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}

export function StudentFinancialProfilePanel({ studentId }: { studentId: string }) {
  const [data, setData] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    api<any>(`/api/v1/students/${studentId}/financial-profile`)
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [studentId]);

  if (loading || !data || !data.enrollment) return null;

  return (
    <section className="rounded-2xl border border-teal-200/80 bg-gradient-to-r from-teal-50/40 via-white to-blue-50/40 p-4 sm:p-5 shadow-2xs space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 border border-teal-200 px-2.5 py-0.5 text-[10px] font-bold uppercase text-teal-700">
            <ShieldCheck className="h-3 w-3" /> Student Financial Profile
          </span>
          <p className="mt-1 text-xs text-slate-600">
            {data.enrollment.schoolName} · {data.enrollment.classLabel} ({data.enrollment.sectionName}) · {data.enrollment.academicYearName}
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs">
          <span>Expected: <strong>${data.summary.totalExpected}</strong></span>
          <span>Paid: <strong className="text-emerald-700">${data.summary.totalPaid}</strong></span>
          <span>Balance: <strong className={data.summary.outstandingBalance > 0 ? "text-rose-600" : "text-emerald-700"}>${data.summary.outstandingBalance}</strong></span>
        </div>
      </div>

      {data.arrangements.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {data.arrangements.map((a: any) => (
            <span key={a.id} className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold ${a.isActive ? "bg-violet-50 border-violet-200 text-violet-800" : "bg-slate-50 border-slate-200 text-slate-500"}`}>
              <UserCheck className="inline h-3 w-3 mr-1" />
              {a.arrangementType.replaceAll("_", " ")} {a.isActive ? "(Active)" : "(Inactive)"} — {a.reason}
            </span>
          ))}
        </div>
      )}
    </section>
  );
}
