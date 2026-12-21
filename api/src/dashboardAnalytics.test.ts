import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "./app.js";
import { prisma } from "./lib/prisma.js";
import { signAccessToken } from "./lib/tokens.js";

function cookieFor(user: { id: string; role: any; schoolId: string | null }) {
  return `emp_access=${signAccessToken({ sub: user.id, role: user.role, schoolId: user.schoolId })}`;
}

test("Super Admin & Branch Dashboard Analytics + Strict Data Isolation", async (t) => {
  const app = createApp();
  const server = app.listen(0);
  const port = (server.address() as any).port;
  const base = `http://localhost:${port}`;

  try {
    const superAdmin = await prisma.user.findFirst({ where: { role: "SUPER_ADMIN", status: "ACTIVE" } });
    assert.ok(superAdmin, "Active SUPER_ADMIN required");
    const superCookie = cookieFor({ id: superAdmin.id, role: "SUPER_ADMIN", schoolId: null });

    const schoolAdmin = await prisma.user.findFirst({
      where: { role: "SCHOOL_ADMIN", status: "ACTIVE", schoolId: { not: null } },
    });
    assert.ok(schoolAdmin?.schoolId, "Active SCHOOL_ADMIN with branch required");
    const branchCookie = cookieFor({ id: schoolAdmin.id, role: "SCHOOL_ADMIN", schoolId: schoolAdmin.schoolId });

    const otherSchool = await prisma.school.findFirst({
      where: { id: { not: schoolAdmin.schoolId }, isActive: true },
    });

    await t.test("1. Super Admin receives organization-wide analytics", async () => {
      const res = await fetch(`${base}/api/v1/dashboard/superadmin/analytics?period=MONTHLY`, {
        headers: { Cookie: superCookie },
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.scope, "ORGANIZATION");
      assert.ok(body.summary.students.total >= 0);
      assert.ok(body.summary.branches.total >= 1);
      assert.ok(Array.isArray(body.financial.paymentMethods));
      assert.equal(body.financial.paymentMethods.length, 6);
      assert.ok(body.financial.totals.collectionRate >= 0 && body.financial.totals.collectionRate <= 100);
      assert.ok(Array.isArray(body.branchAnalytics));
    });

    await t.test("2. School Admin is blocked (403) from Super Admin analytics", async () => {
      const res = await fetch(`${base}/api/v1/dashboard/superadmin/analytics`, {
        headers: { Cookie: branchCookie },
      });
      assert.equal(res.status, 403);
    });

    await t.test("3. School Admin receives strictly branch-scoped analytics", async () => {
      const res = await fetch(`${base}/api/v1/dashboard/school/analytics?period=MONTHLY`, {
        headers: { Cookie: branchCookie },
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.scope, "BRANCH");
      assert.equal(body.schoolId, schoolAdmin.schoolId);
      assert.ok(body.summary.students.total >= 0);
      assert.ok(Array.isArray(body.financial.paymentMethods));
      assert.equal(body.financial.paymentMethods.length, 6);
    });

    await t.test("4. School Admin requesting another branchId is rejected with 403", async () => {
      const foreignId = otherSchool?.id ?? "unauthorized-branch-id-xyz";
      const res = await fetch(`${base}/api/v1/dashboard/school/analytics?branchId=${encodeURIComponent(foreignId)}`, {
        headers: { Cookie: branchCookie },
      });
      assert.equal(res.status, 403);
    });

    await t.test("5. Teacher and Accountant cannot access Super Admin or School Admin analytics", async () => {
      const teacher = await prisma.user.findFirst({ where: { role: "TEACHER", status: "ACTIVE" } });
      if (teacher) {
        const tc = cookieFor({ id: teacher.id, role: "TEACHER", schoolId: teacher.schoolId });
        assert.equal((await fetch(`${base}/api/v1/dashboard/superadmin/analytics`, { headers: { Cookie: tc } })).status, 403);
        assert.equal((await fetch(`${base}/api/v1/dashboard/school/analytics`, { headers: { Cookie: tc } })).status, 403);
      }

      const acct = await prisma.user.findFirst({ where: { role: "ACCOUNTANT", status: "ACTIVE" } });
      if (acct) {
        const ac = cookieFor({ id: acct.id, role: "ACCOUNTANT", schoolId: acct.schoolId });
        assert.equal((await fetch(`${base}/api/v1/dashboard/superadmin/analytics`, { headers: { Cookie: ac } })).status, 403);
        assert.equal((await fetch(`${base}/api/v1/dashboard/school/analytics`, { headers: { Cookie: ac } })).status, 403);
      }
    });
  } finally {
    server.close();
    await prisma.$disconnect();
  }
});
