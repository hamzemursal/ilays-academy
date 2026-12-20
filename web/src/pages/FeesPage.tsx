import { useEffect, useState } from "react";
import { api, type SessionUser } from "../lib/api";
import { FeesSetupPanel } from "../components/FeesSetupPanel";
import { FeeApprovalsPanel, FeeLedgerReconciliationPanel } from "../components/FeesGovernancePanels";
import { ExamFinesReversalsPanel, OutstandingFeesPanel } from "../components/FeesExtraPanels";
import { GuidedFeeCollection } from "../components/GuidedFeeCollection";
import { MonthlyFeeStatusPanel } from "../components/MonthlyFeeStatusPanel";

type FeeBranchOption = { id: string; name: string; code: string };

export function FeesPage() {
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
        }
      })
      .catch(() => {});
  }, []);

  const isCentralAccountant = Boolean(currentUser?.isCentralAccountant);
  const canConfigureSetup = currentUser?.role === "SCHOOL_ADMIN" || currentUser?.role === "SUPER_ADMIN";
  const canViewGovernance =
    currentUser?.role === "SCHOOL_ADMIN" ||
    currentUser?.role === "SUPER_ADMIN" ||
    currentUser?.role === "ACCOUNTANT";

  return (
    <div className="space-y-6">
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
            schoolId={isCentralAccountant ? selectedSchoolId : undefined}
          />
        )
      ) : canViewGovernance && feesTab === "OUTSTANDING" ? (
        <OutstandingFeesPanel
          key={selectedSchoolId || "all"}
          schoolId={isCentralAccountant ? selectedSchoolId || undefined : undefined}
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
      ) : (
        <GuidedFeeCollection
          key={selectedSchoolId || "default"}
          currentUser={currentUser}
          schoolId={isCentralAccountant ? selectedSchoolId : undefined}
          readOnly={isCentralAccountant}
        />
      )}
    </div>
  );
}
