# EMP Phase 1B – Revision 6 Checkpoint A1 Readiness Review
## Independent Read-Only Review of Fail-Closed Guard & DB-Free Test Scope

**Project:** Education Management Platform (EMP)  
**Branch:** `staging`  
**HEAD Commit:** `e708caf` (`e708cafe221ad2a56147af85087fef1f58b4f9f3`)  
**Reviewed Document:** `docs/EMP_PHASE_1B_LOCAL_GATE_B_IMPLEMENTATION_PLAN.md` (Revision 6)  
**Report Path:** `docs/EMP_PHASE_1B_LOCAL_GATE_B_A1_READINESS_REVIEW.md`  
**Review Date:** 2026-12-01  
**Mode:** STRICT READ-ONLY PLANNING REVIEW  

---

## 1. Files Inspected

1. `docs/EMP_PHASE_1B_LOCAL_GATE_B_IMPLEMENTATION_PLAN.md` (Revision 6)
2. `docs/EMP_PHASE_1B_EDUCATION_TEST_IMPLEMENTATION_DESIGN.md` (Revision 2)
3. `api/src/config.ts` (lines 1–24)
4. `api/src/lib/prisma.ts` (lines 1–3)
5. `api/node_modules/tsx/package.json` (lines 1–60)

---

## 2. Checkpoint A1 Scope & Isolation Verification

1. **Exact Two-File Scope (Verified):** Revision 6 Section 1 & Section 7 strictly limit Checkpoint A1 to:
   - `api/src/lib/localTestDbGuard.ts`
   - `api/src/localTestDbGuard.test.ts`
   *(Zero operational DB scripts—`provision`, `migrate`, `seed`, `start`, `run-local-gate-b`—are created in A1).*
2. **Zero DB / Prisma / `.env` Side Effects:**
   - `assertLocalEducationTestDb(env = process.env)` performs pure synchronous string/URI validation and throws a controlled `Error` on failure. It executes no SQL, creates/modifies no databases, and mutates no environment variables or files.
   - **Implementation Invariant for `assertConnectedDatabaseIsEducationTest`:** Because `localTestDbGuard.ts` also defines `assertConnectedDatabaseIsEducationTest(prisma)`, it **must** accept a structurally typed client (`{ $queryRaw: ... }`) rather than importing `../lib/prisma.js` or `@prisma/client`, keeping `localTestDbGuard.ts` 100% free of Prisma/DB runtime dependencies during A1.
3. **Zero `.env` / Dev / Prod Loading:**
   - Proposed A1 command: `node ./node_modules/tsx/dist/cli.mjs --test src/localTestDbGuard.test.ts` (from `api/`).
   - Because neither `localTestDbGuard.ts` nor `localTestDbGuard.test.ts` imports `api/src/config.ts` (`import "dotenv/config"` at `config.ts:1`) or `api/src/lib/prisma.ts`, running this command cannot read `.env` / `api/.env` or open any connection to `education` or `emp_test_restore_verify`.

---

## 3. Unit-Test Coverage Assessment

All 12 required rejection/acceptance cases are accounted for in the Revision 4–6 plan:
- Valid `localhost:5435/education_test` and `127.0.0.1:5435/education_test?schema=public` with `ALLOW_LOCAL_TEST_DB_MUTATIONS="true"`.
- Wrong database names (`education`, `emp_test_restore_verify`, `postgres`, `/education_test/`, `/education_test/extra`).
- Wrong hosts (`render.com`, `postgres`, IPv6 `[::1]`).
- Wrong or omitted ports (`5432`, `5434`, omitted port).
- Missing credentials (`emp@localhost...`, `localhost...`) and empty password (`emp:@localhost...`).
- URL fragments (`#fragment`), encoded components (`%5f`), traversal (`..`), backslashes (`\`), whitespace, and control characters.
- Query parameters outside the allowlist (`?schema=other`, `?sslmode=require`).
- Missing `ALLOW_LOCAL_TEST_DB_MUTATIONS` or incorrect values (`"false"`, `"1"`, `"TRUE"`).

---

## 4. Security Weaknesses & Required Implementation Guardrails

1. **WHATWG `new URL()` Whitespace/Control-Char Stripping:** `new URL()` silently strips leading/trailing ASCII whitespace and tabs/newlines. **Guardrail:** `assertLocalEducationTestDb()` must check raw `DATABASE_URL` with `/[\x00-\x20\x7f%\\]/` and `raw.includes("..")` **before** calling `new URL(raw)`.
2. **Zero Static `prisma` / `dotenv` Imports in A1 Files:** Ensure `localTestDbGuard.ts` and `localTestDbGuard.test.ts` contain zero imports of `prisma.js`, `@prisma/client`, `config.js`, or `dotenv`.
3. **Direct `tsx` CLI `--test` Flag Verification:** Direct `node ./node_modules/tsx/dist/cli.mjs --test ...` behavior on Windows will be confirmed empirically when A1 is authorized and executed.

---

## 5. Final Verdict

### **VERDICT: APPROVED FOR A1 AUTHORIZATION**

*(Checkpoint A1 is safe to authorize when the Project Owner is ready. Per strict instructions, A1 has **not** been implemented or executed.)*
