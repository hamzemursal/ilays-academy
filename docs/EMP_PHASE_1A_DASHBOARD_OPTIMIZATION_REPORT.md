# EMP – Phase 1A: Dashboard SQL Optimization Report
**Document ID:** `EMP-PHASE-1A-REPORT-01`  
**Scope:** Phase 1A — Dashboard SQL Query Consolidation Only  
**System:** Education Management Platform (EMP)  
**Status:** Implementation Completed, Tested & Verified (Awaiting Phase 1B Authorization)  
**Author:** Principal Enterprise Architecture Team  

---

## 1. Executive Summary & Authorization Compliance

In accordance with the **Limited Phase 1A Implementation Authorization**, the scalar database queries powering the Super Admin Dashboard summary endpoint (`GET /api/v1/dashboard/summary` in `api/src/routes/dashboard.ts`) have been optimized.

### Strict Governance Compliance:
* **Scope Confined Exclusively to Phase 1A:**
  * **Zero modifications to Trust Proxy configuration.**
  * **Zero modifications to rate-limiter behavior.**
  * **Zero modifications to `connection_limit` or `DATABASE_URL`.**
  * **Zero package installations** (`package.json` and `package-lock.json` untouched).
  * **Zero database schema modifications or migrations.**
  * **Zero changes to attendance, student, finance, employee, or transfer business logic.**
  * **Zero deployment to production.**

---

## 2. Modified & Added Files

| File Path | Type | Action & Scope |
| :--- | :--- | :--- |
| `api/src/routes/dashboard.ts` | Source Code | **Modified.** Replaced 15 individual scalar count/sum queries with a single consolidated raw SQL subquery using explicit `::int` casting. |
| `api/src/dashboardOptimization.test.ts` | Test Suite | **Added.** Automated regression test suite verifying permissions (401/403/200), BigInt serialization, and mathematical equality against individual Prisma models. |

---

## 3. Implementation Details & Technical Guardrails

### 3.1. Consolidation Architecture
Previously, `api/src/routes/dashboard.ts` executed 17 concurrent operations in a single `Promise.all` block. 15 of these operations were purely scalar counts and sums that repeatedly checked out connections from the pool.

The optimized implementation consolidates all 15 scalar calculations into a **single, unified SQL query** executed via `prisma.$queryRaw`:

```typescript
type SummaryScalars = {
  organizations: number;
  schools: number;
  users: number;
  students: number;
  maleStudents: number;
  femaleStudents: number;
  teachers: number;
  staff: number;
  activeEnrollments: number;
  parents: number;
  paymentsAmount: number;
  pendingTransfers: number;
  totalSchoolAdmins: number;
  assignedSchoolAdmins: number;
  totalEmployees: number;
};

const [
  scalarRows,
  graduateRows,
  feeTotals,
] = await Promise.all([
  prisma.$queryRaw<SummaryScalars[]>`
    SELECT
      (SELECT COUNT(*)::int FROM "Organization") AS "organizations",
      (SELECT COUNT(*)::int FROM "School") AS "schools",
      (SELECT COUNT(*)::int FROM "User") AS "users",
      (SELECT COUNT(*)::int FROM "Student") AS "students",
      (SELECT COUNT(*)::int FROM "Student" WHERE "gender"::text = 'MALE') AS "maleStudents",
      (SELECT COUNT(*)::int FROM "Student" WHERE "gender"::text = 'FEMALE') AS "femaleStudents",
      (SELECT COUNT(*)::int FROM "Teacher") AS "teachers",
      (SELECT COUNT(*)::int FROM "StaffMember" WHERE "isActive" = true) AS "staff",
      (SELECT COUNT(*)::int FROM "Enrollment" WHERE "status"::text = 'ACTIVE') AS "activeEnrollments",
      (SELECT COUNT(*)::int FROM "Guardian") AS "parents",
      (SELECT COALESCE(SUM("amount"), 0)::int FROM "Payment" WHERE "voidedAt" IS NULL) AS "paymentsAmount",
      (SELECT COUNT(*)::int FROM "TransferRequest" WHERE "status"::text IN ('PENDING', 'WAITING_FOR_SECTION')) AS "pendingTransfers",
      (SELECT COUNT(*)::int FROM "SchoolAdmin") AS "totalSchoolAdmins",
      (SELECT COUNT(*)::int FROM "AdminSchool" WHERE "status"::text = 'ACTIVE') AS "assignedSchoolAdmins",
      (SELECT COUNT(*)::int FROM "Employee") AS "totalEmployees"
  `,
  prisma.alumniRecord.findMany({ select: { schoolId: true, studentId: true }, distinct: ["schoolId", "studentId"] }),
  prisma.studentFee.groupBy({ by: ["schoolId"], _sum: { amount: true, paidAmount: true } }),
]);
```

### 3.2. Preservation of Relational Datasets
As strictly mandated:
1. **`graduateRows`:** Preserved as a distinct query to provide the exact per-school graduate distribution in `graduatesBySchool` (line 115) and unique platform alumni count (line 190).
2. **`feeTotals`:** Preserved as a grouped query to calculate `feesBySchool` and `feesOutstanding` (lines 119–127).
3. **`schoolList`, `schoolRoles`, and `activeAdminSchools`:** Preserved in Block 2 completely untouched, guaranteeing that all campus admin profiles, active enrollments, and role breakdowns remain $100\%$ intact.

### 3.3. PostgreSQL BigInt Serialization Elimination
* **The Hazard:** PostgreSQL `COUNT(*)` returns `BIGINT` (int8). Prisma `$queryRaw` maps this to JavaScript `BigInt` (e.g., `12n`), which causes Node's native `JSON.stringify` to throw a fatal runtime `TypeError: Do not know how to serialize a BigInt`.
* **The Solution:** Every scalar subquery in the SQL statement uses explicit PostgreSQL casting:
  * `COUNT(*)::int` for all counts.
  * `COALESCE(SUM("amount"), 0)::int` for payments.
  * Scalar results in TypeScript are wrapped with `Number(...)` before formatting the JSON response, guaranteeing standard 64-bit float numbers.

---

## 4. Query Count & Connection Pool Impact

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                    DASHBOARD SUMMARY QUERY COUNT COMPARISON                 │
├────────────────────────────┬─────────────────────────────┬──────────────────┤
│ Execution Stage            │ Before (Original Code)      │ After (Phase 1A) │
├────────────────────────────┼─────────────────────────────┼──────────────────┤
│ Block 1: Scalar Counts/Sums│ 15 individual Prisma queries│ 1 Raw SQL Query  │
│ Block 1: Relational Lists  │ 2 Prisma queries            │ 2 Prisma queries │
│ Block 2: School Breakdown  │ 3 Prisma queries            │ 3 Prisma queries │
├────────────────────────────┼─────────────────────────────┼──────────────────┤
│ TOTAL QUERIES PER REQUEST  │ 20 Database Queries         │ 6 Queries        │
│ Connection Pool Demand     │ Up to 17 concurrent slots   │ Max 3 conns      │
│ Round-Trip Reduction       │ Baseline                    │ 70% Reduction    │
└────────────────────────────┴─────────────────────────────┴──────────────────┘
```

---

## 5. Automated Regression Test Results

A dedicated test suite was implemented in `api/src/dashboardOptimization.test.ts` using Node.js built-in test runner (`node:test` and `node:assert/strict`).

### Execution Command:
```powershell
npx tsx --test api/src/dashboardOptimization.test.ts
```

### Test Suite Output:
```
▶ Phase 1A: Dashboard SQL Optimization & Regression Test Suite
  ✔ 1. Unauthenticated requests to /api/v1/dashboard/summary return 401 (109.8157ms)
  ✔ 2. Non-Super Admin roles (TEACHER, SCHOOL_ADMIN) receive 403 Forbidden (2154.949ms)
  ✔ 3. Super Admin receives 200 OK with all required fields & correct types (2105.3625ms)
  ✔ 4. Consolidated SQL values exactly match individual Prisma queries (2143.2502ms)
✔ Phase 1A: Dashboard SQL Optimization & Regression Test Suite (6531.2748ms)
ℹ tests 5
ℹ suites 0
ℹ pass 5
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 9101.3821
```

### Verification Assertions Passed:
1. **Security & RBAC:** Unauthenticated requests strictly return `HTTP 401`. Non-superadmin authenticated users (`SCHOOL_ADMIN`, `TEACHER`) strictly receive `HTTP 403 Forbidden`.
2. **BigInt Serialization:** `JSON.stringify(body)` executes cleanly without throwing any BigInt serialization errors. All 19 numeric fields (`organizations`, `schools`, `users`, `students`, `maleStudents`, `femaleStudents`, `teachers`, `staff`, `totalEmployees`, `schoolAdminsTotal`, `schoolAdminsAssigned`, `schoolAdminsUnassigned`, `parents`, `graduates`, `activeEnrollments`, `pendingTransfers`, `feesCollected`, `feesOutstanding`) verify as standard numbers.
3. **Mathematical Ground Truth:** Every consolidated metric was compared against individual, fresh `prisma.*.count()` and `prisma.payment.aggregate()` queries against the live database; **all 15 metrics matched with $100\%$ mathematical equality**.

### TypeScript Build Verification:
```powershell
.\api\node_modules\.bin\tsc.cmd -p api/tsconfig.json --noEmit
```
* **Status:** Clean exit code `0` (zero compilation errors, zero type mismatches).

---

## 6. Permissions & Multi-School Isolation Verification

* **Super Admin Exclusivity:** `dashboardRouter.get("/summary", requireAuth, requireRole("SUPER_ADMIN"), ...)` remains untouched.
* **Multi-School Isolation:** Campus-scoped administrators cannot access this platform-wide summary. Individual campus administrators access `/api/v1/dashboard/school`, which remains isolated to `user.schoolId`.
* **Campus List Breakdown:** The `schoolList` response payload continues to isolate each school's respective admin, active enrollments, fees collected, fees outstanding, alumni count, and staff counts exactly as before.

---

## 7. Step-by-Step Rollback Procedure

Should any unexpected behavior arise, Phase 1A can be rolled back via git:

1. **Revert the dashboard route modification:**
   ```powershell
   git checkout HEAD -- api/src/routes/dashboard.ts
   ```
2. **Remove the test file (if desired):**
   ```powershell
   Remove-Item api/src/dashboardOptimization.test.ts
   ```
3. **Verify Restoration:**
   ```powershell
   .\api\node_modules\.bin\tsc.cmd -p api/tsconfig.json --noEmit
   ```
* **Rollback Elapsed Time:** Under 30 seconds.

---

## 8. Current Status & Explicit Stop

* **Phase 1A Implementation:** **100% COMPLETE AND VERIFIED.**
* **Next Steps:** In accordance with your explicit instructions, execution has **STOPPED**.
* **Awaiting:** Your review and separate explicit authorization before proceeding with **Phase 1B**.
