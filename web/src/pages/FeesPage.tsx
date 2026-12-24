import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, type SessionUser } from "../lib/api";
import { FeesSetupPanel } from "../components/FeesSetupPanel";
import { FeeApprovalsPanel, FeeLedgerReconciliationPanel } from "../components/FeesGovernancePanels";
import { ExamFinesReversalsPanel, OutstandingFeesPanel } from "../components/FeesExtraPanels";
import { GuidedFeeCollection } from "../components/GuidedFeeCollection";
import { MonthlyFeeStatusPanel } from "../components/MonthlyFeeStatusPanel";

type FeeBranchOption = { id: string; name: string; code: string };

export function FeesPage() {
  const [searchParams] = useSearchParams();
  const [feesTab, setFeesTab] = useState<"BILLING" | "MONTHLY_STATUS" | "OUTSTANDING" | "EXAMS_FINES" | "APPROVALS" | "LEDGER" | "SETUP">("BILLING");
  const [currentUser, setCurrentUser] = useState<SessionUser | null>(null);
  const [branches, setBranches] = useState<FeeBranchOption[]>([]);
  const [selectedSchoolId, setSelectedSchoolId] = useState<string>("");

  useEffect(() => {
    api<SessionUser>("/api/v1/auth/me")
      .then((u) => {
        setCurrentUser(u);
        if (u?.isCentralAccountant) {
          setFeesTab("APPROVALS");
          api<FeeBranchOption[]>("/api/v1/fees/branches")
            .then((list) => {
              setBranches(list);
              if (list.length > 0) setSelectedSchoolId(list[0].id);
            })
            .catch(() => {});
        } else if (u?.role === "STAFF") {
          api<{ assignments?: Array<{ schoolId: string; schoolName: string; responsibility: string }> }>("/api/v1/staff-portal/my-profile")
            .then((res) => {
              const seen = new Set<string>();
              const list: FeeBranchOption[] = [];
              for (const a of res?.assignments || []) {
                if ((a.responsibility === "ACCOUNTING" || a.responsibility === "FINANCE") && !seen.has(a.schoolId)) {
                  seen.add(a.schoolId);
                  list.push({ id: a.schoolId, name: a.schoolName, code: "" });
                }
              }
              setBranches(list);
              const requested = searchParams.get("schoolId");
              if (requested && list.some((b) => b.id === requested)) {
                setSelectedSchoolId(requested);
              } else if (list.length > 0) {
                setSelectedSchoolId(list[0].id);
              }
            })
            .catch(() => {});
        }
      })
      .catch(() => {});
  }, [searchParams]);

  const isCentralAccountant = Boolean(currentUser?.isCentralAccountant);
  const isStaffAccountant = currentUser?.role === "STAFF";
  const canConfigureSetup = currentUser?.role === "SCHOOL_ADMIN" || currentUser?.role === "SUPER_ADMIN";
  const canViewGovernance =
    currentUser?.role === "SCHOOL_ADMIN" ||
    currentUser?.role === "SUPER_ADMIN" ||
    currentUser?.role === "ACCOUNTANT" ||
    isStaffAccountant;

  return (
    <div className="space-y-6">
      {isStaffAccountant && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200/80 bg-gradient-to-r from-emerald-50/80 via-teal-50/50 to-white px-4 py-3 shadow-2xs">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center rounded-full bg-emerald-600 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
              Branch Accounting Duty
            </span>
            <span className="text-xs font-semibold text-slate-700">
              {branches.length > 1
                ? "Select an authorized branch to collect fees and view balances."
                : "Managing fees for your authorized branch."}
            </span>
          </div>
          {branches.length > 0 && (
            <div className="flex items-center gap-2">
              <label htmlFor="staff-branch-select" className="text-xs font-bold text-slate-600">
                Branch:
              </label>
              <select
                id="staff-branch-select"
                value={selectedSchoolId}
                onChange={(e) => setSelectedSchoolId(e.target.value)}
                className="h-9 rounded-xl border border-emerald-200 bg-white px-3 text-xs font-bold text-slate-800 outline-none focus:border-emerald-500"
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}

      {isCentralAccountant && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-200/80 bg-gradient-to-r from-indigo-50/80 via-blue-50/60 to-white px-4 py-3 shadow-2xs">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center rounded-full bg-indigo-600 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
              Central Accountant
            </span>
            <span className="text-xs font-semibold text-slate-700">
              Select a school branch to inspect student fee lists, monthly status, and balances (Read-Only Audit).
            </span>
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="central-branch-select" className="text-xs font-bold text-slate-600">
              School Branch:
            </label>
            <select
              id="central-branch-select"
              value={selectedSchoolId}
              onChange={(e) => setSelectedSchoolId(e.target.value)}
              className="h-9 rounded-xl border border-indigo-200 bg-white px-3 text-xs font-bold text-slate-800 outline-none focus:border-indigo-500"
            >
              {branches.length === 0 ? (
                <option value="">No branches available</option>
              ) : (
                branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.code})
                  </option>
                ))
              )}
            </select>
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-2xs w-fit">
        <button
          type="button"
          onClick={() => setFeesTab("BILLING")}
          className={`rounded-xl px-4 py-2 text-xs font-bold transition cursor-pointer ${
            feesTab === "BILLING" ? "bg-[#0F766E] text-white shadow-xs" : "text-slate-600 hover:bg-slate-50"
          }`}
        >
          {isCentralAccountant ? "Student Fee Lookup" : "Fee Collection"}
        </button>
        <button
          type="button"
          onClick={() => setFeesTab("MONTHLY_STATUS")}
          className={`rounded-xl px-4 py-2 text-xs font-bold transition cursor-pointer ${
            feesTab === "MONTHLY_STATUS" ? "bg-[#0F766E] text-white shadow-xs" : "text-slate-600 hover:bg-slate-50"
          }`}
        >
          Monthly Fee Status
        </button>
        {canViewGovernance && (
          <>
            <button
              type="button"
              onClick={() => setFeesTab("OUTSTANDING")}
              className={`rounded-xl px-4 py-2 text-xs font-bold transition cursor-pointer ${
                feesTab === "OUTSTANDING" ? "bg-[#0F766E] text-white shadow-xs" : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              Outstanding Fees
            </button>
            <button
              type="button"
              onClick={() => setFeesTab("EXAMS_FINES")}
              className={`rounded-xl px-4 py-2 text-xs font-bold transition cursor-pointer ${
                feesTab === "EXAMS_FINES" ? "bg-[#0F766E] text-white shadow-xs" : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              Exams, Fines &amp; Reversals
            </button>
            <button
              type="button"
              onClick={() => setFeesTab("APPROVALS")}
              className={`rounded-xl px-4 py-2 text-xs font-bold transition cursor-pointer ${
                feesTab === "APPROVALS" ? "bg-[#0F766E] text-white shadow-xs" : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              Approvals &amp; Overrides
            </button>
            <button
              type="button"
              onClick={() => setFeesTab("LEDGER")}
              className={`rounded-xl px-4 py-2 text-xs font-bold transition cursor-pointer ${
                feesTab === "LEDGER" ? "bg-[#0F766E] text-white shadow-xs" : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              Ledger &amp; Reconciliation
            </button>
          </>
        )}
        {canConfigureSetup && (
          <button
            type="button"
            onClick={() => setFeesTab("SETUP")}
            className={`rounded-xl px-4 py-2 text-xs font-bold transition cursor-pointer ${
              feesTab === "SETUP" ? "bg-blue-600 text-white shadow-xs" : "text-slate-600 hover:bg-slate-50"
            }`}
          >
            Student Fees Setup
          </button>
        )}
      </div>

      {canConfigureSetup && feesTab === "SETUP" ? (
        <FeesSetupPanel />
      ) : feesTab === "MONTHLY_STATUS" ? (
        isCentralAccountant && !selectedSchoolId ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
            Select a school branch above to view monthly fee status.
          </div>
        ) : (
          <MonthlyFeeStatusPanel
            key={selectedSchoolId || "default"}
            schoolId={isCentralAccountant || isStaffAccountant ? selectedSchoolId || undefined : undefined}
          />
        )
      ) : canViewGovernance && feesTab === "OUTSTANDING" ? (
        <OutstandingFeesPanel
          key={selectedSchoolId || "all"}
          schoolId={isCentralAccountant || isStaffAccountant ? selectedSchoolId || undefined : undefined}
        />
      ) : canViewGovernance && feesTab === "EXAMS_FINES" ? (
        <ExamFinesReversalsPanel currentUser={currentUser} />
      ) : canViewGovernance && feesTab === "APPROVALS" ? (
        <FeeApprovalsPanel currentUser={currentUser} />
      ) : canViewGovernance && feesTab === "LEDGER" ? (
        <FeeLedgerReconciliationPanel currentUser={currentUser} />
      ) : isCentralAccountant && !selectedSchoolId ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
          Select a school branch above to inspect student fees and payment history.
        </div>
      ) : isStaffAccountant && !selectedSchoolId ? (
        <div className="rounded-2xl border border-dashed border-amber-200 bg-amber-50/50 p-8 text-center text-xs font-semibold text-amber-800">
          You do not currently have an active Accounting or Finance assignment at any branch.
        </div>
      ) : (
        <GuidedFeeCollection
          key={selectedSchoolId || "default"}
          currentUser={currentUser}
          schoolId={isCentralAccountant || isStaffAccountant ? selectedSchoolId || undefined : undefined}
          readOnly={isCentralAccountant}
        />
      )}
    </div>
  );
}
