import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "./app.js";
import {
  computeCompetitionRanks,
  computeOfficialPeriodResult,
  selectTopWithTieCutoff,
} from "./lib/academicExcellence.js";
import type { TermAverage, YearAverage } from "./lib/examAverages.js";
import { prisma } from "./lib/prisma.js";
import { signAccessToken } from "./lib/tokens.js";

function cookieFor(user: { id: string; role: any; schoolId: string | null }) {
  return `emp_access=${signAccessToken({ sub: user.id, role: user.role, schoolId: user.schoolId })}`;
}

function makeTerm(term: "TERM_1" | "TERM_2", avg: number | null, publishedCount = 3, status: "final" | "provisional" | "unavailable" = "final"): TermAverage {
  return {
    term,
    label: term === "TERM_1" ? "Term 1" : "Term 2",
    examDate: null,
    subjectCount: publishedCount,
    publishedCount: status === "unavailable" ? 0 : publishedCount,
    pendingCount: 0,
    absentCount: 0,
    obtained: avg ?? 0,
    possible: 100,
    average: avg,
    status,
    subjects: [],
  };
}

function makeYear(avg: number | null): YearAverage {
  return { obtained: 0, possible: 100, average: avg, status: "final", subjectCount: 6, publishedCount: 6, pendingCount: 0 };
}

test("Academic Excellence Ranking Rules & Term Publishing Logic", async (t) => {
  await t.test("A. Competition ranking (1, 2, 2, 4) with no arbitrary 90% threshold", () => {
    const ranked = computeCompetitionRanks([
      { studentName: "Zaid", average: 72.5 },
      { studentName: "Amina", average: 88.0 },
      { studentName: "Bilal", average: 88.0 },
      { studentName: "Hodan", average: 94.5 },
    ]);
    assert.deepEqual(
      ranked.map((r) => ({ name: r.studentName, rank: r.rank, avg: r.average })),
      [
        { name: "Hodan", rank: 1, avg: 94.5 },
        { name: "Amina", rank: 2, avg: 88.0 },
        { name: "Bilal", rank: 2, avg: 88.0 },
        { name: "Zaid", rank: 4, avg: 72.5 },
      ],
    );
  });

  await t.test("B. Top 10 includes all students tied at the 10th position", () => {
    const items = Array.from({ length: 12 }, (_, i) => ({
      studentName: `Student ${String(i + 1).padStart(2, "0")}`,
      average: i >= 9 ? 80 : 99 - i,
    }));
    const ranked = computeCompetitionRanks(items);
    const top = selectTopWithTieCutoff(ranked, 10);
    // Positions 1..9 are unique (99..91), and positions 10, 11, 12 all tie at 80 (rank 10)
    assert.equal(top.length, 12);
    assert.equal(top[9].rank, 10);
    assert.equal(top[11].rank, 10);
  });

  await t.test("C. Term 1, Term 2, and Full Academic Year two-term publishing rule", () => {
    const t1Only = {
      term1: makeTerm("TERM_1", 92, 3, "final"),
      term2: makeTerm("TERM_2", null, 0, "unavailable"),
      overall: makeYear(92),
    };
    assert.deepEqual(computeOfficialPeriodResult(t1Only, "TERM_1"), { average: 92, status: "final" });
    assert.equal(computeOfficialPeriodResult(t1Only, "TERM_2"), null);
    assert.equal(computeOfficialPeriodResult(t1Only, "FULL_YEAR"), null, "FULL_YEAR must be null when only Term 1 is published");

    const bothTerms = {
      term1: makeTerm("TERM_1", 90, 3, "final"),
      term2: makeTerm("TERM_2", 95, 3, "final"),
      overall: makeYear(92.5),
    };
    assert.deepEqual(computeOfficialPeriodResult(bothTerms, "FULL_YEAR"), { average: 92.5, status: "final" });
  });
});

test("Academic Excellence API Endpoints & Role-Based Isolation", async (t) => {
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
    assert.ok(schoolAdmin?.schoolId, "Active SCHOOL_ADMIN required");
    const branchCookie = cookieFor({ id: schoolAdmin.id, role: "SCHOOL_ADMIN", schoolId: schoolAdmin.schoolId });

    const otherSchool = await prisma.school.findFirst({
      where: { id: { not: schoolAdmin.schoolId }, isActive: true },
    });

    await t.test("1. Super Admin receives Organization Academic Excellence (students & sections)", async () => {
      for (const period of ["TERM_1", "TERM_2", "FULL_YEAR"]) {
        const res = await fetch(`${base}/api/v1/dashboard/superadmin/academic-excellence?period=${period}`, {
          headers: { Cookie: superCookie },
        });
        assert.equal(res.status, 200);
        const body = await res.json();
        assert.equal(body.scope, "ORGANIZATION");
        assert.equal(body.period, period);
        assert.ok(Array.isArray(body.topAchievers));
        assert.ok(Array.isArray(body.topSections));
      }
    });

    await t.test("2. School Admin receives Branch Academic Excellence and is blocked from foreign branches & Super Admin", async () => {
      const saRes = await fetch(`${base}/api/v1/dashboard/superadmin/academic-excellence`, {
        headers: { Cookie: branchCookie },
      });
      assert.equal(saRes.status, 403);

      const branchRes = await fetch(`${base}/api/v1/dashboard/school/academic-excellence?period=TERM_1`, {
        headers: { Cookie: branchCookie },
      });
      assert.equal(branchRes.status, 200);
      const body = await branchRes.json();
      assert.equal(body.scope, "BRANCH");

      const foreignId = otherSchool?.id ?? "unauthorized-branch-xyz";
      const bypassRes = await fetch(
        `${base}/api/v1/dashboard/school/academic-excellence?branchId=${encodeURIComponent(foreignId)}`,
        { headers: { Cookie: branchCookie } },
      );
      assert.equal(bypassRes.status, 403);
    });

    await t.test("3. Section Top Achievers is scoped to the authorized section", async () => {
      const ownSection = await prisma.section.findFirst({
        where: { classGroup: { schoolId: schoolAdmin.schoolId! } },
        select: { id: true },
      });
      if (ownSection) {
        const res = await fetch(`${base}/api/v1/sections/${ownSection.id}/top-achievers?period=TERM_1&all=true`, {
          headers: { Cookie: branchCookie },
        });
        assert.equal(res.status, 200);
        const body = await res.json();
        assert.equal(body.scope, "SECTION");
        assert.equal(body.section.id, ownSection.id);
      }

      if (otherSchool) {
        const foreignSection = await prisma.section.findFirst({
          where: { classGroup: { schoolId: otherSchool.id } },
          select: { id: true },
        });
        if (foreignSection) {
          const res = await fetch(`${base}/api/v1/sections/${foreignSection.id}/top-achievers`, {
            headers: { Cookie: branchCookie },
          });
          assert.equal(res.status, 404);
        }
      }
    });
  } finally {
    server.close();
    await prisma.$disconnect();
  }
});
