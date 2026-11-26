import React, { useEffect, useState } from "react";
import {
  CreditCard,
  Plus,
  Wallet,
  CheckCircle2,
  AlertCircle,
  Receipt,
  Search,
  DollarSign,
  User,
  ArrowRight,
  Building2,
} from "lucide-react";
import { api, type SessionUser } from "../lib/api";

type Fee = {
  id: string;
  title: string;
  type: string;
  amount: number;
  paidAmount: number;
  balance: number;
  status: string;
  year: string;
  student: string;
  permanentId: string;
  payments: Array<{ id: string; receiptNumber: string; amount: number; createdAt?: string }>;
};

type StudentRow = {
  id: string;
  permanentId: string;
  name: string;
  enrollmentId: string | null;
};

export function FeesPage() {
  const [fees, setFees] = useState<Fee[]>([]);
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [currentUser, setCurrentUser] = useState<SessionUser | null>(null);
  const [enrollmentId, setEnrollmentId] = useState("");
  const [type, setType] = useState("TUITION");
  const [title, setTitle] = useState("Term tuition");
  const [amount, setAmount] = useState(100);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [showAddForm, setShowAddForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Quick payment dialog
  const [paymentTarget, setPaymentTarget] = useState<Fee | null>(null);
  const [payAmount, setPayAmount] = useState<number>(50);
  const [paying, setPaying] = useState(false);

  async function load() {
    const [feeRows, studentRows] = await Promise.all([
      api<Fee[]>("/api/v1/fees"),
      api<{ students: StudentRow[] }>("/api/v1/students"),
    ]);
    setFees(feeRows);
    setStudents(studentRows.students);
    const first = studentRows.students.find((student) => student.enrollmentId)?.enrollmentId ?? "";
    setEnrollmentId((current) => current || first);
  }

  useEffect(() => {
    load().catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not load fees."));
    api<SessionUser>("/api/v1/auth/me").then(setCurrentUser).catch(() => {});
  }, []);

  async function createFee(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setMessage("");
    setSubmitting(true);
    try {
      await api("/api/v1/fees", {
        method: "POST",
        body: JSON.stringify({ enrollmentId, type, title, amount: Number(amount) }),
      });
      setMessage("Fee assigned successfully.");
      setShowAddForm(false);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not create the fee.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!paymentTarget || payAmount <= 0) return;
    setPaying(true);
    setError("");
    setMessage("");
    try {
      const payment = await api<{ receiptNumber: string }>(`/api/v1/fees/${paymentTarget.id}/payments`, {
        method: "POST",
        body: JSON.stringify({ amount: Number(payAmount) }),
      });
      setMessage(`Payment of $${payAmount} recorded successfully. Receipt #${payment.receiptNumber}`);
      setPaymentTarget(null);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not record payment.");
    } finally {
      setPaying(false);
    }
  }

  const filteredFees = fees.filter((f) => {
    const matchSearch =
      !searchQuery.trim() ||
      `${f.student} ${f.permanentId} ${f.title} ${f.type}`.toLowerCase().includes(searchQuery.toLowerCase());
    const matchStatus = statusFilter === "ALL" || f.status === statusFilter;
    return matchSearch && matchStatus;
  });

  const totalCollected = fees.reduce((sum, f) => sum + f.paidAmount, 0);
  const totalOutstanding = fees.reduce((sum, f) => sum + f.balance, 0);

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="rounded-3xl border border-slate-100 bg-white p-5 sm:p-7 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-2 rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-600">
                <Wallet className="h-3.5 w-3.5" />
                Tuition & Fee Operations
              </div>
              {currentUser?.school?.name && (
                <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200/80 px-3 py-1 text-xs font-bold text-emerald-800">
                  <Building2 className="h-3.5 w-3.5 text-emerald-600" />
                  <span>Laanta: {currentUser.school.name}</span>
                </div>
              )}
            </div>
            <h1 className="mt-2 text-2xl sm:text-3xl font-black tracking-tight text-slate-900">
              Fee Collections & Billing
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-slate-500">
              Assign fees, record student payments, issue receipts, and track collection balances.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowAddForm((prev) => !prev)}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-xs hover:bg-blue-500 transition active:scale-95"
          >
            <Plus className="h-4 w-4 shrink-0" />
            <span>{showAddForm ? "Close Form" : "Assign New Fee"}</span>
          </button>
        </div>

        {/* 2 Quick KPI Badges */}
        <div className="mt-5 grid grid-cols-2 gap-3 pt-5 border-t border-slate-100">
          <div className="flex items-center gap-3 rounded-2xl bg-emerald-50/60 p-3 sm:p-3.5 border border-emerald-100/80">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-100 text-emerald-700">
              <DollarSign className="h-5 w-5" />
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">Total Collected</p>
              <p className="text-xl sm:text-2xl font-black text-emerald-950 mt-0.5">${totalCollected.toLocaleString()}</p>
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-2xl bg-rose-50/60 p-3 sm:p-3.5 border border-rose-100/80">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-rose-100 text-rose-700">
              <Wallet className="h-5 w-5" />
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-rose-800">Total Outstanding</p>
              <p className="text-xl sm:text-2xl font-black text-rose-950 mt-0.5">${totalOutstanding.toLocaleString()}</p>
            </div>
          </div>
        </div>
      </div>

      {message && (
        <div className="flex items-center justify-between rounded-2xl bg-emerald-50 border border-emerald-200 p-4 text-xs sm:text-sm font-medium text-emerald-800">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
            <span>{message}</span>
          </div>
          <button type="button" onClick={() => setMessage("")} className="text-emerald-500 hover:text-emerald-700">×</button>
        </div>
      )}

      {error && (
        <div className="flex items-center justify-between rounded-2xl bg-rose-50 border border-rose-200 p-4 text-xs sm:text-sm font-medium text-rose-700">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-5 w-5 shrink-0" />
            <span>{error}</span>
          </div>
          <button type="button" onClick={() => setError("")} className="text-rose-500 hover:text-rose-700">×</button>
        </div>
      )}

      {/* Add Fee Form */}
      {showAddForm && (
        <form onSubmit={createFee} className="rounded-3xl border border-blue-100 bg-white p-5 sm:p-6 shadow-sm space-y-4 animate-in fade-in">
          <div className="border-b border-slate-100 pb-3">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <CreditCard className="h-4 w-4 text-blue-600" />
              Assign Student Fee
            </h2>
            <p className="text-xs text-slate-500">Select an enrolled student, fee category, description, and amount.</p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="text-xs font-semibold text-slate-700">
              Student *
              <select
                className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-xs sm:text-sm text-slate-900 font-medium focus:bg-white focus:border-blue-600 outline-none"
                value={enrollmentId}
                onChange={(event) => setEnrollmentId(event.target.value)}
                required
              >
                {students.filter((student) => student.enrollmentId).map((student) => (
                  <option key={student.id} value={student.enrollmentId!}>{student.name} · {student.permanentId}</option>
                ))}
              </select>
            </label>

            <label className="text-xs font-semibold text-slate-700">
              Fee Type *
              <select
                className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-xs sm:text-sm text-slate-900 font-medium focus:bg-white focus:border-blue-600 outline-none"
                value={type}
                onChange={(event) => setType(event.target.value)}
              >
                {["TUITION", "REGISTRATION", "TRANSPORT", "EXAM", "UNIFORM", "BOOKS", "OTHER"].map((item) => (
                  <option key={item} value={item}>{item}</option>
                ))}
              </select>
            </label>

            <label className="text-xs font-semibold text-slate-700">
              Fee Title / Term *
              <input
                className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-xs sm:text-sm text-slate-900 font-medium focus:bg-white focus:border-blue-600 outline-none"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                required
              />
            </label>

            <label className="text-xs font-semibold text-slate-700">
              Amount ($) *
              <input
                className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-xs sm:text-sm text-slate-900 font-medium focus:bg-white focus:border-blue-600 outline-none"
                type="number"
                min="1"
                value={amount}
                onChange={(event) => setAmount(Number(event.target.value))}
                required
              />
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="h-10 rounded-xl border border-slate-200 px-4 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="h-10 rounded-xl bg-blue-600 px-5 text-xs font-semibold text-white hover:bg-blue-500 shadow-xs"
            >
              {submitting ? "Saving..." : "Create Fee"}
            </button>
          </div>
        </form>
      )}

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-3 shadow-xs">
        <div className="flex flex-1 flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by student, ID, fee type..."
              className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-9 pr-3 text-xs font-medium text-slate-900 outline-none focus:bg-white focus:border-blue-600"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-10 rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-xs font-medium text-slate-700 outline-none focus:bg-white focus:border-blue-600"
          >
            <option value="ALL">All Status</option>
            <option value="UNPAID">Unpaid Only</option>
            <option value="PARTIAL">Partial Only</option>
            <option value="PAID">Fully Paid</option>
          </select>
        </div>

        <div className="text-xs font-semibold text-slate-500 shrink-0 text-right sm:text-left">
          {filteredFees.length} records
        </div>
      </div>

      {/* Fees Data Table */}
      <div className="overflow-x-auto rounded-3xl border border-slate-200/80 bg-white shadow-xs">
        <table className="w-full text-left text-sm text-slate-700">
          <thead className="bg-slate-50/80 text-xs font-semibold text-slate-500 uppercase tracking-wider border-b border-slate-100">
            <tr>
              <th className="px-4 py-3 whitespace-nowrap">Student</th>
              <th className="px-4 py-3 whitespace-nowrap">Fee Item</th>
              <th className="px-4 py-3 whitespace-nowrap">Year</th>
              <th className="px-4 py-3 whitespace-nowrap">Total</th>
              <th className="px-4 py-3 whitespace-nowrap">Paid</th>
              <th className="px-4 py-3 whitespace-nowrap">Balance</th>
              <th className="px-4 py-3 whitespace-nowrap">Status</th>
              <th className="px-4 py-3 text-right whitespace-nowrap">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredFees.map((fee) => (
              <tr key={fee.id} className="hover:bg-slate-50/70 transition">
                <td className="px-4 py-3.5 whitespace-nowrap">
                  <div className="font-bold text-slate-900">{fee.student}</div>
                  <div className="font-mono text-xs text-slate-500">{fee.permanentId}</div>
                </td>
                <td className="px-4 py-3.5 whitespace-nowrap">
                  <div className="font-semibold text-slate-800">{fee.title}</div>
                  <span className="inline-block rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                    {fee.type}
                  </span>
                </td>
                <td className="px-4 py-3.5 whitespace-nowrap text-xs text-slate-600">
                  {fee.year}
                </td>
                <td className="px-4 py-3.5 whitespace-nowrap font-semibold text-slate-900">
                  ${fee.amount.toLocaleString()}
                </td>
                <td className="px-4 py-3.5 whitespace-nowrap font-semibold text-emerald-700">
                  ${fee.paidAmount.toLocaleString()}
                </td>
                <td className="px-4 py-3.5 whitespace-nowrap">
                  <span className={`font-black ${fee.balance > 0 ? "text-rose-600" : "text-slate-400"}`}>
                    ${fee.balance.toLocaleString()}
                  </span>
                </td>
                <td className="px-4 py-3.5 whitespace-nowrap">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                      fee.status === "PAID"
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        : fee.status === "PARTIAL"
                          ? "bg-amber-50 text-amber-700 border border-amber-200"
                          : "bg-rose-50 text-rose-700 border border-rose-200"
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        fee.status === "PAID"
                          ? "bg-emerald-500"
                          : fee.status === "PARTIAL"
                            ? "bg-amber-500"
                            : "bg-rose-500"
                      }`}
                    />
                    {fee.status}
                  </span>
                </td>
                <td className="px-4 py-3.5 text-right whitespace-nowrap">
                  {fee.status !== "PAID" && fee.status !== "WAIVED" ? (
                    <button
                      type="button"
                      onClick={() => {
                        setPaymentTarget(fee);
                        setPayAmount(fee.balance);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white shadow-2xs hover:bg-blue-500 transition"
                    >
                      <Receipt className="h-3.5 w-3.5" />
                      <span>Collect</span>
                    </button>
                  ) : (
                    <span className="text-xs text-slate-400 font-medium">Settled</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!filteredFees.length ? (
          <p className="p-8 text-center text-sm text-slate-400">No fee records found.</p>
        ) : null}
      </div>

      {/* Record Payment Dialog */}
      {paymentTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4 animate-in fade-in"
          onClick={() => setPaymentTarget(null)}
        >
          <form
            onSubmit={handleConfirmPayment}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-50 text-emerald-600">
                  <Receipt className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Record Fee Payment</h3>
                  <p className="text-xs text-slate-500">{paymentTarget.student} · {paymentTarget.title}</p>
                </div>
              </div>
              <button type="button" onClick={() => setPaymentTarget(null)} className="text-slate-400 hover:text-slate-600 text-lg">×</button>
            </div>

            <div className="rounded-2xl bg-slate-50 p-3.5 text-xs space-y-1.5 border border-slate-100">
              <div className="flex justify-between">
                <span className="text-slate-500">Total Fee:</span>
                <span className="font-bold text-slate-900">${paymentTarget.amount}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Already Paid:</span>
                <span className="font-bold text-emerald-700">${paymentTarget.paidAmount}</span>
              </div>
              <div className="flex justify-between border-t border-slate-200/80 pt-1.5">
                <span className="font-bold text-slate-700">Remaining Balance:</span>
                <span className="font-extrabold text-rose-600">${paymentTarget.balance}</span>
              </div>
            </div>

            <label className="block text-xs font-semibold text-slate-700">
              Payment Amount ($) *
              <input
                type="number"
                min="1"
                max={paymentTarget.balance}
                value={payAmount}
                onChange={(e) => setPayAmount(Number(e.target.value))}
                className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 text-sm font-bold text-slate-900 outline-none focus:bg-white focus:border-blue-600"
                required
              />
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPaymentTarget(null)}
                className="h-10 rounded-xl border border-slate-200 px-4 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={paying}
                className="h-10 rounded-xl bg-emerald-600 px-5 text-xs font-semibold text-white hover:bg-emerald-500 shadow-xs"
              >
                {paying ? "Recording..." : "Save Payment & Issue Receipt"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
