import { useEffect, useState } from "react";
import { api, type SessionUser } from "../lib/api";
import { FeesSetupPanel } from "../components/FeesSetupPanel";
import { FeeApprovalsPanel, FeeLedgerReconciliationPanel } from "../components/FeesGovernancePanels";
import { ExamFinesReversalsPanel, OutstandingFeesPanel } from "../components/FeesExtraPanels";
import { GuidedFeeCollection } from "../components/GuidedFeeCollection";
import { MonthlyFeeStatusPanel } from "../components/MonthlyFeeStatusPanel";

export function FeesPage() {
  const [feesTab, setFeesTab] = useState<"BILLING" | "MONTHLY_STATUS" | "OUTSTANDING" | "EXAMS_FINES" | "APPROVALS" | "LEDGER" | "SETUP">("BILLING");
  const [currentUser, setCurrentUser] = useState<SessionUser | null>(null);

  useEffect(() => {
    api<SessionUser>("/api/v1/auth/me")
      .then((u) => {
        setCurrentUser(u);
        if (u?.isCentralAccountant) {
          setFeesTab("APPROVALS");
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
      <div className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-2xs w-fit">
        {!isCentralAccountant && (
          <>
            <button
              type="button"
              onClick={() => setFeesTab("BILLING")}
              className={`rounded-xl px-4 py-2 text-xs font-bold transition cursor-pointer ${
                feesTab === "BILLING" ? "bg-[#0F766E] text-white shadow-xs" : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              Fee Collection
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
          </>
        )}
        {canViewGovernance && (
          <>
            {!isCentralAccountant && (
              <button
                type="button"
                onClick={() => setFeesTab("OUTSTANDING")}
                className={`rounded-xl px-4 py-2 text-xs font-bold transition cursor-pointer ${
                  feesTab === "OUTSTANDING" ? "bg-[#0F766E] text-white shadow-xs" : "text-slate-600 hover:bg-slate-50"
                }`}
              >
                Outstanding Fees
              </button>
            )}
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
        <MonthlyFeeStatusPanel />
      ) : canViewGovernance && feesTab === "OUTSTANDING" ? (
        <OutstandingFeesPanel />
      ) : canViewGovernance && feesTab === "EXAMS_FINES" ? (
        <ExamFinesReversalsPanel currentUser={currentUser} />
      ) : canViewGovernance && feesTab === "APPROVALS" ? (
        <FeeApprovalsPanel currentUser={currentUser} />
      ) : canViewGovernance && feesTab === "LEDGER" ? (
        <FeeLedgerReconciliationPanel currentUser={currentUser} />
      ) : (
        <GuidedFeeCollection currentUser={currentUser} />
      )}
    </div>
  );
}
