import { useEffect, useState } from "react";
import {
  AlertCircle,
  Calendar,
  Check,
  CheckCircle2,
  DollarSign,
  Layers,
  Loader2,
  RefreshCw,
  Save,
  Settings2,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";
import { api } from "../lib/api";

interface ClassSetupItem {
  classGroupId: string;
  level: string;
  label: string;
  configured: boolean;
  monthlyFee: number;
  chargeableMonths: string[];
  chargeAdmissionMonth: boolean;
  dueDayOfMonth: number;
  annualExpected: number;
  activeEnrollmentsCount: number;
  existingInvoicesCount: number;
  updatedAt: string | null;
}

interface FeesSetupPayload {
  readOnly: boolean;
  school: { id: string; name: string };
  branches: Array<{ id: string; name: string }>;
  globalOverview?: Array<{
    branchId: string;
    branchName: string;
    configuredClasses: number;
    totalClasses: number;
  }>;
  academicYears: Array<{ id: string; name: string; startDate: string; endDate: string; isCurrent: boolean }>;
  selectedAcademicYearId: string | null;
  months: string[];
  classes: ClassSetupItem[];
}

const MONTH_LABELS: Record<string, string> = {
  JULY: "Jul",
  AUGUST: "Aug",
  SEPTEMBER: "Sep",
  OCTOBER: "Oct",
  NOVEMBER: "Nov",
  DECEMBER: "Dec",
  JANUARY: "Jan",
  FEBRUARY: "Feb",
  MARCH: "Mar",
  APRIL: "Apr",
  MAY: "May",
  JUNE: "Jun",
};

export function FeesSetupPanel() {
  const [data, setData] = useState<FeesSetupPayload | null>(null);
  const [schoolId, setSchoolId] = useState("");
  const [academicYearId, setAcademicYearId] = useState("");
  const [selectedClassId, setSelectedClassId] = useState("");
  const [monthlyFee, setMonthlyFee] = useState<number>(50);
  const [admissionFee, setAdmissionFee] = useState<number>(0);
  const [examFee, setExamFee] = useState<number>(0);
  const [chargeableMonths, setChargeableMonths] = useState<string[]>([]);
  const [chargeAdmissionMonth, setChargeAdmissionMonth] = useState(true);
  const [dueDayOfMonth, setDueDayOfMonth] = useState(5);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [applying, setApplying] = useState(false);
  const [confirmSaveOpen, setConfirmSaveOpen] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function loadSetup(nextSchoolId = schoolId, nextYearId = academicYearId) {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (nextSchoolId) params.set("schoolId", nextSchoolId);
      if (nextYearId) params.set("academicYearId", nextYearId);
      const res = await api<FeesSetupPayload>(`/api/v1/fees-setup?${params.toString()}`);
      setData(res);
      if (!nextSchoolId && res.school?.id) setSchoolId(res.school.id);
      if (!nextYearId && res.selectedAcademicYearId) setAcademicYearId(res.selectedAcademicYearId);

      const chosen =
        res.classes.find((c) => c.classGroupId === selectedClassId) || res.classes[0] || null;
      if (chosen) {
        selectClass(chosen);
      } else {
        setSelectedClassId("");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load fees setup.");
    } finally {
      setLoading(false);
    }
  }

  function selectClass(item: ClassSetupItem & { admissionFee?: number; examFee?: number }) {
    setSelectedClassId(item.classGroupId);
    setMonthlyFee(item.monthlyFee > 0 ? item.monthlyFee : 50);
    setAdmissionFee(item.admissionFee || 0);
    setExamFee(item.examFee || 0);
    setChargeableMonths(item.chargeableMonths);
    setChargeAdmissionMonth(item.chargeAdmissionMonth);
    setDueDayOfMonth(item.dueDayOfMonth || 5);
  }

  useEffect(() => {
    void loadSetup(schoolId, academicYearId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schoolId, academicYearId]);

  const selectedClass = data?.classes.find((c) => c.classGroupId === selectedClassId) || null;
  const isReadOnly = Boolean(data?.readOnly);
  const annualExpected = (monthlyFee > 0 ? monthlyFee : 0) * chargeableMonths.length;

  function toggleMonth(monthKey: string) {
    setChargeableMonths((prev) =>
      prev.includes(monthKey) ? prev.filter((m) => m !== monthKey) : [...prev, monthKey],
    );
  }

  async function executeSave() {
    if (!data?.selectedAcademicYearId || !selectedClass) return;
    if (!Number.isInteger(monthlyFee) || monthlyFee <= 0) {
      setError("Monthly fee must be a positive whole USD amount.");
      return;
    }
    if (chargeableMonths.length === 0) {
      setError("Select at least one chargeable month.");
      return;
    }

    setSaving(true);
    setError("");
    setMessage("");
    try {
      await api("/api/v1/fees-setup", {
        method: "PUT",
        body: JSON.stringify({
          schoolId: data.school.id,
          academicYearId: data.selectedAcademicYearId,
          classGroupId: selectedClass.classGroupId,
          monthlyFee,
          admissionFee,
          examFee,
          chargeableMonths,
          chargeAdmissionMonth,
          dueDayOfMonth,
        }),
      });
      setConfirmSaveOpen(false);
      setMessage(
        `Saved fee structure for ${selectedClass.label} ($${monthlyFee}/mo · ${chargeableMonths.length} chargeable months · $${annualExpected}/yr). Existing invoices remain unchanged.`,
      );
      await loadSetup(data.school.id, data.selectedAcademicYearId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save fee structure.");
    } finally {
      setSaving(false);
    }
  }

  async function handleApplyToEnrollments() {
    if (!data?.selectedAcademicYearId || !selectedClass) return;
    setApplying(true);
    setError("");
    setMessage("");
    try {
      const res = await api<{ enrollmentsProcessed: number; invoicesCreated: number }>("/api/v1/fees-setup/apply", {
        method: "POST",
        body: JSON.stringify({
          schoolId: data.school.id,
          academicYearId: data.selectedAcademicYearId,
          classGroupId: selectedClass.classGroupId,
        }),
      });
      setMessage(
        `Applied to ${res.enrollmentsProcessed} active enrollment(s) in ${selectedClass.label}: generated ${res.invoicesCreated} new monthly invoice(s) respecting admission dates.`,
      );
      await loadSetup(data.school.id, data.selectedAcademicYearId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not apply fee structure.");
    } finally {
      setApplying(false);
    }
  }

  if (loading && !data) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center">
        <Loader2 className="mx-auto h-6 w-6 animate-spin text-blue-600" />
        <p className="mt-2 text-xs font-medium text-slate-500">Loading Student Fees Setup...</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header & Academic Year Selector */}
      <section className="rounded-2xl border border-blue-200/80 bg-white p-4 sm:p-5 shadow-2xs">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-blue-700">
              <Settings2 className="h-3 w-3" />
              <span>Student Fees Setup · July – June</span>
            </div>
            <h2 className="mt-1.5 text-lg font-extrabold text-slate-900">
              Class Fee Structures &amp; Chargeable Months
            </h2>
            <p className="text-xs text-slate-500">
              Configure monthly fees and chargeable months per class and academic year. Updating configurations never alters existing invoices.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isReadOnly && data && data.branches.length > 0 ? (
              <select
                aria-label="Inspect Branch"
                value={schoolId}
                onChange={(e) => {
                  setSchoolId(e.target.value);
                  setAcademicYearId("");
                }}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800 outline-none focus:border-blue-500"
              >
                {data.branches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            ) : data?.school?.name ? (
              <span className="rounded-xl border border-blue-200 bg-blue-50/70 px-3 py-2 text-xs font-bold text-blue-800">
                Branch: {data.school.name}
              </span>
            ) : null}

            <select
              aria-label="Select Academic Year"
              value={academicYearId}
              onChange={(e) => setAcademicYearId(e.target.value)}
              className="rounded-xl border border-blue-200 bg-blue-50/50 px-3 py-2 text-xs font-bold text-blue-900 outline-none focus:border-blue-500"
            >
              {(data?.academicYears || []).map((y) => (
                <option key={y.id} value={y.id}>
                  {y.name} {y.isCurrent ? "(Current)" : ""}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => void loadSetup(schoolId, academicYearId)}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>
      </section>

      {isReadOnly && (
        <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-extrabold uppercase tracking-wider text-blue-800">
                Super Admin Global Oversight · Read-Only View
              </p>
              <p className="text-xs text-slate-600 mt-0.5">
                Class Fee Structures are configured and managed exclusively by each branch&apos;s School Admin. Select any branch below to inspect its configuration.
              </p>
            </div>
          </div>
          {data?.globalOverview && data.globalOverview.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
              {data.globalOverview.map((b) => (
                <button
                  key={b.branchId}
                  type="button"
                  onClick={() => {
                    setSchoolId(b.branchId);
                    setAcademicYearId("");
                  }}
                  className={`rounded-xl border p-2.5 text-left transition cursor-pointer ${
                    b.branchId === data.school.id
                      ? "border-blue-600 bg-white shadow-xs ring-1 ring-blue-500/20"
                      : "border-blue-100 bg-white/70 hover:bg-white"
                  }`}
                >
                  <p className="text-xs font-bold text-slate-900 truncate">{b.branchName}</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {b.configuredClasses} / {b.totalClasses} classes configured
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {message && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
            <span>{message}</span>
          </div>
          <button type="button" onClick={() => setMessage("")} className="cursor-pointer"><X className="h-3.5 w-3.5" /></button>
        </div>
      )}
      {error && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-800">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
            <span>{error}</span>
          </div>
          <button type="button" onClick={() => setError("")} className="cursor-pointer"><X className="h-3.5 w-3.5" /></button>
        </div>
      )}

      {!data || data.academicYears.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center space-y-2">
          <Calendar className="mx-auto h-7 w-7 text-slate-400" />
          <p className="text-sm font-bold text-slate-800">No Academic Years Configured</p>
          <p className="text-xs text-slate-500">Create an academic year (e.g. July 2026 – June 2027) under Academic Years first.</p>
        </div>
      ) : data.classes.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center space-y-2">
          <Layers className="mx-auto h-7 w-7 text-slate-400" />
          <p className="text-sm font-bold text-slate-800">No Classes in This Academic Year</p>
          <p className="text-xs text-slate-500">Add classes to this academic year before configuring monthly fee structures.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Left: Class Selector List */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">Select Class</h3>
            <div className="space-y-2">
              {data.classes.map((cls) => {
                const isSelected = cls.classGroupId === selectedClassId;
                return (
                  <button
                    key={cls.classGroupId}
                    type="button"
                    onClick={() => selectClass(cls)}
                    className={`w-full rounded-xl border p-3 text-left transition cursor-pointer ${
                      isSelected
                        ? "border-blue-600 bg-blue-50/70 ring-1 ring-blue-500/20"
                        : "border-slate-200/80 bg-white hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-xs text-slate-900">{cls.label}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          cls.configured
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : "bg-amber-50 text-amber-700 border border-amber-200"
                        }`}
                      >
                        {cls.configured ? `$${cls.monthlyFee}/mo` : "Not Configured"}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500">
                      {cls.chargeableMonths.length} chargeable months · Annual: ${cls.annualExpected.toLocaleString()}
                    </p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Right: Configuration Editor */}
          {selectedClass && (
            <section className="lg:col-span-2 rounded-2xl border border-blue-100 bg-white p-5 shadow-2xs space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">{selectedClass.label} — Fee Configuration</h3>
                  <p className="text-xs text-slate-500">
                    {selectedClass.activeEnrollmentsCount} active student(s) · {selectedClass.existingInvoicesCount} historical/open invoice(s)
                  </p>
                </div>
                <div className="rounded-xl bg-teal-50 border border-teal-200 px-3.5 py-2 text-right">
                  <p className="text-[10px] font-bold uppercase text-teal-700">Annual Expected Fee</p>
                  <p className="text-lg font-black text-teal-900">${annualExpected.toLocaleString()} / yr</p>
                </div>
              </div>

              {/* Monthly Fee, Admission Fee, Exam Fee & Due Day */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <label className="text-xs font-bold text-slate-700">
                  Monthly Fee (USD) *
                  <div className="relative mt-1">
                    <DollarSign className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                    <input
                      type="number"
                      min={1}
                      step={1}
                      disabled={isReadOnly}
                      value={monthlyFee}
                      onChange={(e) => setMonthlyFee(Math.max(0, Number(e.target.value)))}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2 pl-8 pr-3 text-sm font-bold text-slate-900 outline-none focus:border-blue-500 focus:bg-white disabled:opacity-60"
                    />
                  </div>
                </label>

                <label className="text-xs font-bold text-slate-700">
                  Admission Fee (USD)
                  <input
                    type="number"
                    min={0}
                    step={1}
                    disabled={isReadOnly}
                    value={admissionFee}
                    onChange={(e) => setAdmissionFee(Math.max(0, Number(e.target.value)))}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm font-bold text-slate-900 outline-none focus:border-blue-500 focus:bg-white disabled:opacity-60"
                  />
                </label>

                <label className="text-xs font-bold text-slate-700">
                  Exam Fee (USD)
                  <input
                    type="number"
                    min={0}
                    step={1}
                    disabled={isReadOnly}
                    value={examFee}
                    onChange={(e) => setExamFee(Math.max(0, Number(e.target.value)))}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm font-bold text-slate-900 outline-none focus:border-blue-500 focus:bg-white disabled:opacity-60"
                  />
                </label>

                <label className="text-xs font-bold text-slate-700">
                  Due Day (1–28)
                  <input
                    type="number"
                    min={1}
                    max={28}
                    disabled={isReadOnly}
                    value={dueDayOfMonth}
                    onChange={(e) => setDueDayOfMonth(Math.min(28, Math.max(1, Number(e.target.value))))}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm font-bold text-slate-900 outline-none focus:border-blue-500 focus:bg-white disabled:opacity-60"
                  />
                </label>
              </div>

              {/* July - June Chargeable Months */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-800">
                    Chargeable Months (July – June) · {chargeableMonths.length}/12 selected
                  </span>
                  {!isReadOnly && (
                    <div className="flex gap-2 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setChargeableMonths([...data.months])}
                        className="font-semibold text-blue-600 hover:underline cursor-pointer"
                      >
                        Select All 12
                      </button>
                      <button
                        type="button"
                        onClick={() => setChargeableMonths(["SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER", "JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE"])}
                        className="font-semibold text-slate-600 hover:underline cursor-pointer"
                      >
                        Sep–Jun (10 mo)
                      </button>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2">
                  {data.months.map((m) => {
                    const active = chargeableMonths.includes(m);
                    return (
                      <button
                        key={m}
                        type="button"
                        disabled={isReadOnly}
                        onClick={() => toggleMonth(m)}
                        className={`flex items-center justify-between rounded-xl border px-2.5 py-2 text-xs font-bold transition ${
                          isReadOnly ? "cursor-default" : "cursor-pointer"
                        } ${
                          active
                            ? "border-blue-600 bg-blue-600 text-white shadow-2xs"
                            : "border-slate-200 bg-slate-50 text-slate-500 hover:bg-slate-100"
                        }`}
                      >
                        <span>{MONTH_LABELS[m] || m}</span>
                        {active && <Check className="h-3 w-3 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Admission Month Rule */}
              <label className="flex items-start gap-2.5 rounded-xl border border-blue-100 bg-blue-50/40 p-3.5 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={isReadOnly}
                  checked={chargeAdmissionMonth}
                  onChange={(e) => setChargeAdmissionMonth(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300"
                />
                <div className="text-xs">
                  <p className="font-bold text-slate-900">Charge Student&apos;s Admission Month</p>
                  <p className="text-slate-600 mt-0.5">
                    New students are never charged for months before admission. When enabled, their admission month is included if it is a chargeable month.
                  </p>
                </div>
              </label>

              {/* Actions (SCHOOL_ADMIN only) */}
              {!isReadOnly && (
                <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    disabled={applying || !selectedClass.configured}
                    onClick={() => void handleApplyToEnrollments()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50 hover:bg-teal-100 px-3.5 py-2 text-xs font-bold text-teal-800 disabled:opacity-50 cursor-pointer"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>{applying ? "Generating..." : "Generate Missing Monthly Invoices"}</span>
                  </button>

                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => {
                      if (selectedClass.existingInvoicesCount > 0) {
                        setConfirmSaveOpen(true);
                      } else {
                        void executeSave();
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 px-4 py-2 text-xs font-bold text-white shadow-xs disabled:opacity-60 cursor-pointer"
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>{saving ? "Saving..." : "Save Fee Structure"}</span>
                  </button>
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {/* Confirmation Dialog before updating structure when existing invoices exist */}
      {confirmSaveOpen && selectedClass && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl border border-amber-200 space-y-4">
            <div className="flex items-start gap-3">
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-100 text-amber-700">
                <ShieldAlert className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Confirm Fee Structure Update</h3>
                <p className="text-xs text-slate-500">
                  {selectedClass.label} already has {selectedClass.existingInvoicesCount} existing invoice(s).
                </p>
              </div>
            </div>
            <p className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900">
              Updating this fee structure to <strong>${monthlyFee}/mo</strong> ({chargeableMonths.length} chargeable months) will apply only to future/newly generated invoices. Existing invoices and payment histories will remain completely unchanged.
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmSaveOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold cursor-pointer">
                Cancel
              </button>
              <button type="button" disabled={saving} onClick={() => void executeSave()} className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white cursor-pointer">
                {saving ? "Saving..." : "Confirm & Save"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
