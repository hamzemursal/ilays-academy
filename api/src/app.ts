import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import { config } from "./config.js";
import { errorHandler } from "./middleware/error.js";
import { academicRouter } from "./routes/academic.js";
import { attendanceRouter } from "./routes/attendance.js";
import { parentsRouter } from "./routes/parents.js";
import { promotionRouter } from "./routes/promotion.js";
import { authRouter } from "./routes/auth.js";
import { superadminRecoveryRouter } from "./routes/superadminRecovery.js";
import { superadminInvitationPublicRouter, superadminManagementRouter } from "./routes/superadminManagement.js";
import { dashboardRouter } from "./routes/dashboard.js";
import { studentsRouter } from "./routes/students.js";
import { studentDraftsRouter } from "./routes/studentDrafts.js";
import { resultsRouter } from "./routes/results.js";
import { teachersRouter } from "./routes/teachers.js";
import { teacherPortalRouter } from "./routes/teacherPortal.js";
import { announcementsRouter } from "./routes/announcements.js";
import { auditRouter } from "./routes/audit.js";
import { documentsRouter } from "./routes/documents.js";
import { officialDocumentsRouter } from "./routes/officialDocuments.js";
import { feeApprovalsRouter } from "./routes/feeApprovals.js";
import { feesRouter } from "./routes/fees.js";
import { feesExtendedRouter } from "./routes/feesExtended.js";
import { feesSetupRouter } from "./routes/feesSetup.js";
import { ledgerRouter } from "./routes/ledger.js";
import { portalFeesRouter } from "./routes/portalFees.js";
import { reconciliationRouter } from "./routes/reconciliation.js";
import { reportsRouter } from "./routes/reports.js";
import { searchRouter } from "./routes/search.js";
import { staffRouter } from "./routes/staff.js";
import { staffPositionsRouter } from "./routes/staffPositions.js";
import { schoolSettingsRouter } from "./routes/schoolSettings.js";
import { superadminRouter } from "./routes/superadmin.js";
import { employeeManagementRouter } from "./routes/employeeManagement.js";
import { unifiedEmployeesRouter } from "./routes/unifiedEmployees.js";
import { transfersRouter } from "./routes/transfers.js";
import { conductRouter } from "./routes/conduct.js";
import { notificationsRouter } from "./routes/notifications.js";
import { branchAssignmentRouter } from "./routes/branchAssignments.js";
import { visitorsRouter } from "./routes/visitors.js";
import { employeeSchedulesRouter } from "./routes/employeeSchedules.js";
import { employeeOperationsRouter } from "./routes/employeeOperations.js";
import { createIpVolumeLimiter, createAccountAuthLimiter } from "./middleware/rateLimit.js";

export function createApp() {
  const app = express();
  app.set("trust proxy", 1);
  app.disable("x-powered-by");

  // Production security headers
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "SAMEORIGIN");
    res.setHeader("X-XSS-Protection", "0");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    if (config.cookieSecure) {
      res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    }
    next();
  });

  app.use(
    cors({
      origin: config.webOrigin,
      credentials: true,
      allowedHeaders: ["Content-Type", "X-Session-Key"],
    }),
  );
  // Phase 1B: Tier 1 – IP Request Volume Limiter (Pre-Body-Parsing)
  // Evaluated BEFORE express.json() to protect JSON parsing from volumetric request flooding.
  // Provisional baseline: 300 requests / 15 minutes (subject to staging telemetry calibration)
  const authIpLimiter = createIpVolumeLimiter({
    windowMs: 15 * 60 * 1000,
    max: 300,
  });
  app.use("/api/v1/auth/login", authIpLimiter);
  app.use("/api/v1/auth/set-password", authIpLimiter);
  app.use("/api/v1/auth/superadmin/recovery", authIpLimiter);

  app.use(express.json({ limit: "1mb" }));
  app.use(cookieParser());
  app.get("/api/v1/health", (_req, res) => {
    res.json({ ok: true });
  });

  // Phase 1B: Tier 2 – Targeted Failed Authentication Limiter (Post-Body-Parsing)
  // Evaluated AFTER express.json() so req.body.email is safely parsed.
  // Uses dedicated endpoint namespaces to prevent cross-route interference.
  const loginAccountLimiter = createAccountAuthLimiter({
    endpointName: "login",
    authWindowMs: 15 * 60 * 1000,
    authMax: 10,
  });
  const setPasswordAccountLimiter = createAccountAuthLimiter({
    endpointName: "set-password",
    authWindowMs: 15 * 60 * 1000,
    authMax: 10,
  });
  const superAdminRecoveryLimiter = createAccountAuthLimiter({
    endpointName: "superadmin-recovery",
    authWindowMs: 15 * 60 * 1000,
    authMax: 10,
  });
  app.use("/api/v1/auth/login", loginAccountLimiter);
  app.use("/api/v1/auth/set-password", setPasswordAccountLimiter);
  app.use("/api/v1/auth/superadmin/recovery", superAdminRecoveryLimiter);
  app.use("/api/v1/auth/superadmin/invitation", superAdminRecoveryLimiter);

  app.use("/api/v1/auth", authRouter);
  app.use("/api/v1/auth", superadminRecoveryRouter);
  app.use("/api/v1/auth", superadminInvitationPublicRouter);
  app.use("/api/v1/dashboard", dashboardRouter);
  app.use("/api/v1", attendanceRouter);
  app.use("/api/v1", parentsRouter);
  app.use("/api/v1", promotionRouter);
  app.use("/api/v1", resultsRouter);
  app.use("/api/v1", academicRouter);
  app.use("/api/v1", studentsRouter);
  app.use("/api/v1", studentDraftsRouter);
  app.use("/api/v1", teachersRouter);
  app.use("/api/v1", teacherPortalRouter);
  app.use("/api/v1", transfersRouter);
  app.use("/api/v1", feesRouter);
  app.use("/api/v1", feesExtendedRouter);
  app.use("/api/v1", feesSetupRouter);
  app.use("/api/v1", portalFeesRouter);
  app.use("/api/v1", ledgerRouter);
  app.use("/api/v1", feeApprovalsRouter);
  app.use("/api/v1", reconciliationRouter);
  app.use("/api/v1", staffRouter);
  app.use("/api/v1", staffPositionsRouter);
  app.use("/api/v1", announcementsRouter);
  app.use("/api/v1", reportsRouter);
  app.use("/api/v1", documentsRouter);
app.use("/api/v1", officialDocumentsRouter);
  app.use("/api/v1", searchRouter);
  app.use("/api/v1", auditRouter);
  app.use("/api/v1", schoolSettingsRouter);
  app.use("/api/v1", superadminRouter);
  app.use("/api/v1", superadminManagementRouter);
  app.use("/api/v1", employeeManagementRouter);
  app.use("/api/v1", unifiedEmployeesRouter);
  app.use("/api/v1", branchAssignmentRouter);
  app.use("/api/v1", visitorsRouter);
  app.use("/api/v1", employeeSchedulesRouter);
  app.use("/api/v1", employeeOperationsRouter);
  app.use("/api/v1", conductRouter);
  app.use("/api/v1", notificationsRouter);
  app.use(errorHandler);
  return app;
}
