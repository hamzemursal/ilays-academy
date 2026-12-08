import assert from "node:assert/strict";
import test from "node:test";
import { applyExternalTerm1ToExamination, examinationFor, summarizeSubjects, summarizeYear, type ExamAverageInput, type EnrollmentScope } from "./lib/examAverages.js";

function subject(id: string, name: string, maxMarks: number, published: Partial<ExamAverageInput> = {}): ExamAverageInput {
  return {
    subjectId: id,
    name,
    maxMarks,
    published: false,
    absent: false,
    marks: null,
    ...published,
  };
}

test("partial results keep every assigned subject in the maximum", () => {
  const rows = [
    subject("s1", "One", 100, { published: true, marks: 100 }),
    subject("s2", "Two", 100, { published: true, marks: 100 }),
    ...Array.from({ length: 8 }, (_, index) => subject(`s${index + 3}`, `Subject ${index + 3}`, 100)),
  ];
  const term = summarizeSubjects("TERM_1", rows);
  assert.equal(term.subjectCount, 10);
  assert.equal(term.publishedCount, 2);
  assert.equal(term.pendingCount, 8);
  assert.equal(term.obtained, 200);
  assert.equal(term.possible, 1000);
  assert.equal(term.average, 20);
  assert.equal(term.status, "provisional");
  assert.equal(rows.filter((row) => !row.published).every((row) => row.marks === null), true);
});

test("complete results become a final average", () => {
  const term = summarizeSubjects("TERM_1", [
    subject("s1", "Biology", 100, { published: true, marks: 80 }),
    subject("s2", "Somali", 50, { published: true, marks: 40 }),
  ]);
  assert.equal(term.obtained, 120);
  assert.equal(term.possible, 150);
  assert.equal(term.average, 80);
  assert.equal(term.pendingCount, 0);
  assert.equal(term.status, "final");
});

test("different maximum marks stay in the denominator when unpublished", () => {
  const term = summarizeSubjects("TERM_2", [
    subject("s1", "Physics", 50, { published: true, marks: 40 }),
    subject("s2", "Chemistry", 80),
    subject("s3", "Arabic", 120),
  ]);
  assert.equal(term.obtained, 40);
  assert.equal(term.possible, 250);
  assert.equal(term.average, 16);
  assert.equal(term.status, "provisional");
});

test("overall average calculates (term1.average + term2.average) / 2 when both are final", () => {
  const term1 = summarizeSubjects("TERM_1", [
    subject("a", "One", 100, { published: true, marks: 80 }),
    subject("b", "Two", 100, { published: true, marks: 70 }),
  ]);
  const term2 = summarizeSubjects("TERM_2", [
    subject("c", "Three", 100, { published: true, marks: 90 }),
    subject("d", "Four", 100, { published: true, marks: 90 }),
  ]);
  // Term 1 avg = 150 / 200 = 75%
  // Term 2 avg = 180 / 200 = 90%
  // Annual avg = (75 + 90) / 2 = 82.5%
  const year = summarizeYear(term1, term2);
  assert.equal(term1.average, 75);
  assert.equal(term2.average, 90);
  assert.equal(year.average, 82.5);
  assert.equal(year.status, "final");
});

test("overall average remains provisional and null until both terms are finalized", () => {
  const term1 = summarizeSubjects("TERM_1", [
    subject("a", "One", 100, { published: true, marks: 80 }),
  ]);
  const term2 = summarizeSubjects("TERM_2", [
    subject("c", "Three", 100, { published: false, marks: null }),
  ]);
  const year = summarizeYear(term1, term2);
  assert.equal(term1.status, "final");
  assert.equal(term2.status, "provisional");
  assert.equal(year.status, "provisional");
  assert.equal(year.average, null);
});

test("overall average calculates provisional average when both terms have published results", () => {
  const term1 = summarizeSubjects("TERM_1", [
    subject("a", "Carabi", 100, { published: true, marks: 99 }),
    subject("b", "English", 100, { published: true, marks: 64 }),
    subject("c", "Somali", 100, { published: true, marks: 99 }),
    subject("d", "Suugaan", 100, { published: false, marks: null }),
  ]);
  const term2 = summarizeSubjects("TERM_2", [
    subject("a", "Carabi", 100, { published: true, marks: 65 }),
    subject("b", "English", 100, { published: true, marks: 67 }),
    subject("d", "Suugaan", 100, { published: false, marks: null }),
    subject("e", "Xisaab", 100, { published: true, marks: 67 }),
  ]);
  const year = summarizeYear(term1, term2);
  assert.equal(term1.average, 65.5);
  assert.equal(term1.status, "provisional");
  assert.equal(term2.average, 49.75);
  assert.equal(term2.status, "provisional");
  assert.equal(year.status, "provisional");
  assert.equal(year.average, 57.63);
});

test("an official absence yields 0 marks while keeping maxMarks in the denominator", () => {
  const term = summarizeSubjects("TERM_1", [
    subject("s1", "Biology", 100, { published: true, marks: 70 }),
    subject("s2", "Somali", 100, { published: true, absent: true, marks: null }),
  ]);
  assert.equal(term.obtained, 70);
  assert.equal(term.possible, 200);
  assert.equal(term.average, 35);
  assert.equal(term.absentCount, 1);
  assert.equal(term.pendingCount, 0);
  assert.equal(term.status, "final");
});

test("duplicate subject rows are counted once", () => {
  const term = summarizeSubjects("TERM_1", [
    subject("s1", "Biology", 100, { published: true, marks: 55 }),
    subject("s1", "Biology", 100, { published: true, marks: 55 }),
    subject("s2", "Physics", 100),
  ]);
  assert.equal(term.subjectCount, 2);
  assert.equal(term.obtained, 55);
  assert.equal(term.possible, 200);
  assert.equal(term.average, 27.5);
});

test("academic years do not share subjects or marks", () => {
  const first: EnrollmentScope = {
    id: "enr-2026",
    academicYearId: "year-2026",
    classGroupId: "form-2",
    sectionId: "section-b",
    sectionSubjectIds: ["biology", "physics"],
  };
  const second: EnrollmentScope = {
    id: "enr-2027",
    academicYearId: "year-2027",
    classGroupId: "form-3",
    sectionId: "section-b",
    sectionSubjectIds: ["chemistry"],
  };
  const exams = [
    {
      academicYearId: "year-2026",
      term: "TERM_1" as const,
      sectionIds: ["section-b"],
      subjects: [
        { id: "exam-bio", subjectId: "biology", classGroupId: "form-2", maxMarks: 100 },
        { id: "exam-phy", subjectId: "physics", classGroupId: "form-2", maxMarks: 100 },
        { id: "other-class", subjectId: "history", classGroupId: "form-4", maxMarks: 100 },
      ],
    },
    {
      academicYearId: "year-2027",
      term: "TERM_1" as const,
      sectionIds: ["section-b"],
      subjects: [
        { id: "exam-chem", subjectId: "chemistry", classGroupId: "form-3", maxMarks: 80 },
      ],
    },
  ];
  const names = new Map([["biology", "Biology"], ["physics", "Physics"], ["chemistry", "Chemistry"], ["history", "History"]]);
  const published = [{ enrollmentId: "enr-2026", examSubjectId: "exam-bio", marks: 100, isAbsent: false }];
  const older = examinationFor(first, exams, names, published);
  const newer = examinationFor(second, exams, names, published);
  assert.equal(older.term1.subjectCount, 2);
  assert.equal(older.term1.obtained, 100);
  assert.equal(older.term1.possible, 200);
  assert.equal(older.term1.average, 50);
  assert.equal(older.term2.status, "unavailable");
  assert.equal(newer.term1.subjectCount, 1);
  assert.equal(newer.term1.obtained, 0);
  assert.equal(newer.term1.possible, 80);
  assert.equal(newer.term1.average, 0);
  assert.equal(newer.overall.possible, 80);
});

test("a subject assigned to the class but not the section is excluded", () => {
  const enrollment: EnrollmentScope = {
    id: "enr",
    academicYearId: "year",
    classGroupId: "form-2",
    sectionId: "section-a",
    sectionSubjectIds: ["biology"],
  };
  const result = examinationFor(enrollment, [{
    academicYearId: "year",
    term: "TERM_1",
    sectionIds: ["section-a"],
    subjects: [
      { id: "bio", subjectId: "biology", classGroupId: "form-2", maxMarks: 100 },
      { id: "phy", subjectId: "physics", classGroupId: "form-2", maxMarks: 100 },
    ],
  }], new Map([["biology", "Biology"], ["physics", "Physics"]]), []);
  assert.deepEqual(result.term1.subjects.map((row) => row.name), ["Biology"]);
  assert.equal(result.term1.possible, 100);
});

test("soft-removed exam subject (status: REMOVED) is excluded from term subjects and average", () => {
  const enrollment: EnrollmentScope = {
    id: "enr",
    academicYearId: "year",
    classGroupId: "form-2",
    sectionId: "section-a",
    sectionSubjectIds: ["biology", "physics"],
  };
  const result = examinationFor(enrollment, [{
    academicYearId: "year",
    term: "TERM_1",
    sectionIds: ["section-a"],
    subjects: [
      { id: "bio", subjectId: "biology", classGroupId: "form-2", maxMarks: 100, status: "ACTIVE" },
      { id: "phy", subjectId: "physics", classGroupId: "form-2", maxMarks: 100, status: "REMOVED" },
    ],
  }], new Map([["biology", "Biology"], ["physics", "Physics"]]), [
    { enrollmentId: "enr", examSubjectId: "bio", marks: 90, isAbsent: false },
    { enrollmentId: "enr", examSubjectId: "phy", marks: 50, isAbsent: false },
  ]);
  assert.equal(result.term1.subjectCount, 1);
  assert.deepEqual(result.term1.subjects.map((row) => row.name), ["Biology"]);
  assert.equal(result.term1.obtained, 90);
  assert.equal(result.term1.possible, 100);
  assert.equal(result.term1.average, 90);
});

test("external Term 1 marks combine with Ilays Term 2 for Annual Average even with different subjects", () => {
  const term1School = summarizeSubjects("TERM_1", [
    subject("suugaan", "Suugaan", 100),
    subject("it", "IT", 100),
  ]);
  const term2School = summarizeSubjects("TERM_2", [
    subject("suugaan", "Suugaan", 100, { published: true, marks: 75 }),
    subject("it", "IT", 100, { published: true, marks: 85 }),
    subject("bio", "Biology", 100, { published: true, marks: 80 }),
    subject("hist", "History", 100, { published: true, marks: 80 }),
  ]);
  const base = { term1: term1School, term2: term2School, overall: summarizeYear(term1School, term2School) };
  const combined = applyExternalTerm1ToExamination(base, [
    { id: "e1", subject: "Somali", marksObtained: 70, maxMarks: 100, originSchool: "Previous School A", term: "TERM_1", isVerified: true },
    { id: "e2", subject: "Mathematics", marksObtained: 80, maxMarks: 100, originSchool: "Previous School A", term: "TERM_1", isVerified: true },
    { id: "e3", subject: "English", marksObtained: 90, maxMarks: 100, originSchool: "Previous School A", term: "TERM_1", isVerified: true },
  ], true);

  assert.equal(combined.term1.average, 80);
  assert.equal(combined.term1.source, "EXTERNAL");
  assert.equal(combined.term2.average, 80);
  assert.equal(combined.overall.average, 80);
  assert.equal(combined.overall.evaluationBasis, "FULL_YEAR");
});

test("external student without Term 1 marks does not get 0% or a fake Annual Average", () => {
  const term1School = summarizeSubjects("TERM_1", [
    subject("taariikh", "taariikh", 100),
    subject("xisaab", "xisaab", 100),
  ]);
  const term2School = summarizeSubjects("TERM_2", [
    subject("taariikh", "taariikh", 100, { published: true, marks: 56 }),
    subject("xisaab", "xisaab", 100, { published: true, marks: 98 }),
  ]);
  const base = { term1: term1School, term2: term2School, overall: summarizeYear(term1School, term2School) };
  const resolved = applyExternalTerm1ToExamination(base, [], true);

  assert.equal(resolved.term1.notProvided, true);
  assert.equal(resolved.term1.average, null);
  assert.equal(resolved.term2.average, 77);
  assert.equal(resolved.overall.average, null);
  assert.equal(resolved.overall.evaluationBasis, "TERM_2_ONLY");
});
