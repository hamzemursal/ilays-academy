import { generateMonthlyInvoicesForEnrollment } from "../lib/feesSetup.js";
import { prisma } from "../lib/prisma.js";

function formatLocalMonthLabel(date: Date, timeZone: string): string {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: timeZone || "Africa/Mogadishu",
      month: "long",
      year: "numeric",
    }).formatToParts(date);
    const month = parts.find((p) => p.type === "month")?.value ?? "January";
    const year = parts.find((p) => p.type === "year")?.value ?? String(date.getUTCFullYear());
    return `${month} ${year}`;
  } catch {
    const m = date.toLocaleString("en-US", { month: "long", timeZone: "UTC" });
    return `${m} ${date.getUTCFullYear()}`;
  }
}

export async function runMonthlyFeeBilling(options?: {
  schoolId?: string;
  targetMonthLabel?: string;
  catchUp?: boolean;
  includeAnnualExam?: boolean;
  actorUserId?: string;
}) {
  const schools = await prisma.school.findMany({
    where: {
      isActive: true,
      ...(options?.schoolId ? { id: options.schoolId } : {}),
    },
    select: { id: true, organizationId: true, timezone: true, name: true },
  });

  const results = [];
  const now = new Date();

  for (const school of schools) {
    const billingMonth = options?.targetMonthLabel || formatLocalMonthLabel(now, school.timezone);
    let createdCount = 0;
    let skippedCount = 0;

    try {
      const enrollments = await prisma.enrollment.findMany({
        where: {
          schoolId: school.id,
          status: "ACTIVE",
          academicYear: { isCurrent: true },
        },
        select: { id: true },
      });

      for (const enr of enrollments) {
        const created = await prisma.$transaction((tx) =>
          generateMonthlyInvoicesForEnrollment(tx, {
            enrollmentId: enr.id,
            targetBillingMonth: options?.catchUp ? undefined : billingMonth,
            includeAnnualExam: false,
            actorUserId: options?.actorUserId ?? "SYSTEM_BILLING",
          })
        );
        if (created.length > 0) {
          createdCount += created.length;
        } else {
          skippedCount += 1;
        }
      }

      const run = await prisma.feeBillingRun.create({
        data: {
          organizationId: school.organizationId,
          schoolId: school.id,
          billingMonth,
          runType: options?.catchUp ? "CATCH_UP_MONTHLY" : "MONTHLY_TUITION",
          status: "COMPLETED",
          invoicesCreated: createdCount,
          invoicesSkipped: skippedCount,
          catchUpRun: Boolean(options?.catchUp),
          completedAt: new Date(),
        },
      });
      results.push(run);
    } catch (err: any) {
      const failedRun = await prisma.feeBillingRun.create({
        data: {
          organizationId: school.organizationId,
          schoolId: school.id,
          billingMonth,
          runType: options?.catchUp ? "CATCH_UP_MONTHLY" : "MONTHLY_TUITION",
          status: "FAILED",
          invoicesCreated: createdCount,
          invoicesSkipped: skippedCount,
          catchUpRun: Boolean(options?.catchUp),
          errorMessage: err?.message || "Billing run failed",
          completedAt: new Date(),
        },
      });
      results.push(failedRun);
    }
  }

  return results;
}

let schedulerStarted = false;

export function startMonthlyBillingScheduler() {
  if (schedulerStarted) return;
  schedulerStarted = true;

  // Run catch-up check shortly after startup (non-blocking) and every 6 hours
  setTimeout(() => {
    runMonthlyFeeBilling({ catchUp: false, includeAnnualExam: false }).catch((err) =>
      console.error("[MonthlyFeeBilling] startup check failed:", err)
    );
  }, 15_000).unref?.();

  setInterval(() => {
    runMonthlyFeeBilling({ catchUp: false, includeAnnualExam: false }).catch((err) =>
      console.error("[MonthlyFeeBilling] periodic run failed:", err)
    );
  }, 6 * 60 * 60 * 1000).unref?.();
}
