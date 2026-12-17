# EMP – 50,000 Concurrent Users: Database Scalability Plan
**Document ID:** `EMP-50K-DOC-03`  
**Target:** 50,000 Authenticated Concurrent Users (5,000 Sustained / 10,000 Burst RPS)  
**System:** Education Management Platform (EMP) Database Layer  
**Status:** Database Architecture Specification  
**Author:** Principal Enterprise Architecture Team  

---

## 1. Executive Summary

At 50,000 authenticated concurrent users, the database tier will face a sustained query load of **15,000 to 25,000 Queries Per Second (QPS)** across transactional mutations, operational lookups, and reporting aggregations. 

Directly exposing PostgreSQL to this volume without connection pooling and read/write splitting will lead to immediate database failure:
1. PostgreSQL creates a separate operating system process for each connection, consuming $\sim 10\text{ MB}$ of RAM per connection. Ten thousand direct connections would require **100 GB of RAM purely to maintain idle connection sockets**.
2. Un-cached aggregate queries (such as the 17-query dashboard storm) will cause catastrophic table lock contention and disk I/O saturation.

This plan details the database scaling architecture, PgBouncer pooling configuration, read/write segregation, indexing enhancements, table partitioning, and Row-Level Security (RLS) policies required to support 50,000 concurrent users with sub-50ms database response times.

---

## 2. Connection Pooling & PgBouncer Topology

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                    CONNECTION MULTIPLEXING ARCHITECTURE                     │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│   [ 25 - 60 API Containers ]       Each container: pool_size = 20           │
│   (Up to 1,200 incoming app connections)                                    │
│             │                                                               │
│             ▼                                                               │
│   ┌────────────────────────────────────────────────────────┐                │
│   │               AWS RDS PROXY / PGBOUNCER                │                │
│   │  - Mode: transaction                                   │                │
│   │  - Max Client Connections: 10,000                      │                │
│   │  - Server Connection Pool: 80 - 120                    │                │
│   │  - Idle Timeout: 15s                                   │                │
│   └───────────────┬────────────────────────┬───────────────┘                │
│                   │ (80 Write Conns)       │ (120 Read Conns)               │
│                   ▼                        ▼                                │
│       ┌──────────────────────┐  ┌──────────────────────┐                    │
│       │ AURORA WRITER MASTER │  │ 2x AURORA READ REPS  │                    │
│       │ (db.r6g.2xlarge)     │  │ (db.r6g.2xlarge)     │                    │
│       │ max_connections = 300│  │ max_connections = 300│                    │
│       └──────────────────────┘  └──────────────────────┘                    │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

### 2.1. PgBouncer Configuration Parameters
To ensure zero connection exhaustion under 10,000 burst RPS:
* **Pool Mode:** `transaction` (connections are returned to the pool the instant a transaction or single query completes).
* **`max_client_conn`:** `10000` (allows up to 10,000 concurrent client socket connections).
* **`default_pool_size`:** `80` (active physical connections maintained to the primary database).
* **`reserve_pool_size`:** `20` (burst connections reserved for sudden traffic spikes).
* **`server_idle_timeout`:** `30s` (reclaims idle database backends).

### 2.2. Prisma ORM Compatibility Configuration
When running Prisma with PgBouncer in transaction mode:
1. Append `&pgbouncer=true` to the `DATABASE_URL` connection string:
   ```env
   DATABASE_URL="postgresql://user:pass@pgbouncer-host:6432/education?schema=public&pgbouncer=true&connection_limit=20"
   ```
2. Disable Prisma's prepared statement caching to prevent prepared statement collisions across transaction-pooled connections.

---

## 3. Read/Write Split Topology (CQRS-Lite Pattern)

Approximately **$85\%$ of EMP database traffic consists of read queries** (viewing student lists, verifying attendance, checking grades, viewing announcements). Routing these reads away from the primary writer node is critical to protecting write transaction throughput.

### 3.1. Aurora Cluster Topology
* **Primary Writer Node (`db.r6g.2xlarge`):**
  - Dedicated exclusively to `INSERT`, `UPDATE`, `DELETE`, and explicit write transactions.
  - Guaranteed zero lock contention from long-running export queries.
* **Read Replica Pool (2x `db.r6g.2xlarge`):**
  - Load-balanced via the Aurora Reader Endpoint DNS.
  - Dedicated to `findMany`, `count`, `groupBy`, and reporting queries.
  - Asynchronous replication lag in Aurora is typically under **$15\text{ ms}$** across AZs.

### 3.2. Prisma Client Read/Write Split Implementation Pattern
In `api/src/lib/prisma.ts`, configure Prisma extensions to automatically route queries based on the operation type:

```typescript
import { PrismaClient } from "@prisma/client";

const primaryPrisma = new PrismaClient({
  datasources: { db: { url: process.env.DATABASE_URL_WRITER } },
});

const replicaPrisma = new PrismaClient({
  datasources: { db: { url: process.env.DATABASE_URL_READER } },
});

// Dynamic router: routes read operations to replicas and mutations to writer
export const prisma = primaryPrisma.$extends({
  query: {
    $allModels: {
      async findUnique({ args, query }) {
        return replicaPrisma.$allModels.findUnique({ args, query });
      },
      async findMany({ args, query }) {
        return replicaPrisma.$allModels.findMany({ args, query });
      },
      async count({ args, query }) {
        return replicaPrisma.$allModels.count({ args, query });
      },
      // Mutations automatically fall through to primaryPrisma
    },
  },
});
```

---

## 4. Query Optimization & Eliminating the Dashboard Storm

### 4.1. Refactoring `GET /api/v1/dashboard/summary`
The current implementation issues 17 parallel `count()` and `aggregate()` queries, scanning millions of rows repeatedly. 

**Target Solution: Two-Tier Optimization Strategy**
1. **Tier 1: Redis Summary Cache (5-Minute TTL):**
   Since institutional totals (total schools, total employees, historical alumni) do not fluctuate second-by-second, cache the serialized summary object in Redis:
   ```typescript
   const CACHE_KEY = "dashboard:superadmin:summary";
   const cached = await redis.get(CACHE_KEY);
   if (cached) return res.json(JSON.parse(cached));
   ```
2. **Tier 2: PostgreSQL Materialized View:**
   Create a single database materialized view that aggregates all metrics in one pre-calculated row:
   ```sql
   CREATE MATERIALIZED VIEW mv_platform_summary AS
   SELECT 
     (SELECT COUNT(*) FROM "Organization") AS total_organizations,
     (SELECT COUNT(*) FROM "School") AS total_schools,
     (SELECT COUNT(*) FROM "User") AS total_users,
     (SELECT COUNT(*) FROM "Student") AS total_students,
     (SELECT COUNT(*) FROM "Student" WHERE gender = 'MALE') AS total_male_students,
     (SELECT COUNT(*) FROM "Student" WHERE gender = 'FEMALE') AS total_female_students,
     (SELECT COUNT(*) FROM "Teacher") AS total_teachers,
     (SELECT COUNT(*) FROM "StaffMember" WHERE "isActive" = true) AS total_staff,
     (SELECT COUNT(*) FROM "Enrollment" WHERE status = 'ACTIVE') AS active_enrollments,
     (SELECT COALESCE(SUM(amount), 0) FROM "Payment" WHERE "voidedAt" IS NULL) AS total_collected_fees;

   -- Fast, non-blocking refresh via cron worker every 5 minutes:
   REFRESH MATERIALIZED VIEW CONCURRENTLY mv_platform_summary;
   ```
   **Result:** Replaces 17 sequential table scans with a **single $1\text{ ms}$ index scan**.

---

## 5. Comprehensive Indexing Strategy

An audit of the Prisma schema reveals missing compound indexes on frequently filtered foreign key combinations. Under 50,000 concurrent users, the absence of these indexes triggers sequential table scans that exhaust database CPU.

### Priority Compound Indexes to Add:

```sql
-- 1. High-frequency attendance rollups (Daily morning check-in rush)
CREATE INDEX CONCURRENTLY idx_attendance_school_date_status 
ON "AttendanceRecord" ("schoolId", "date", "status");

-- 2. Student listing by school and active enrollment
CREATE INDEX CONCURRENTLY idx_enrollment_school_status_class 
ON "Enrollment" ("schoolId", "status", "classGroupId", "sectionId");

-- 3. Student fee collection and outstanding balance lookups
CREATE INDEX CONCURRENTLY idx_student_fee_school_status 
ON "StudentFee" ("schoolId", "status");

-- 4. User authentication lookup by email and status (login acceleration)
CREATE INDEX CONCURRENTLY idx_user_email_status 
ON "User" ("email", "status");

-- 5. Audit log queries filtered by school and timestamp
CREATE INDEX CONCURRENTLY idx_audit_school_created 
ON "AuditLog" ("schoolId", "createdAt" DESC);

-- 6. Transfer request queue monitoring
CREATE INDEX CONCURRENTLY idx_transfer_schools_status 
ON "TransferRequest" ("fromSchoolId", "toSchoolId", "status");
```

---

## 6. Table Partitioning for High-Growth Datasets

In an educational enterprise with 50,000 concurrent users, high-volume transactional tables grow rapidly:
* `AttendanceRecord`: $\sim 50,000 \text{ records/day} \implies 18.2 \text{ million rows/year}$.
* `AuditLog`: $\sim 200,000 \text{ events/day} \implies 73 \text{ million rows/year}$.
* `Payment` & `StudentFee`: $\sim 500,000 \text{ records/year}$.

Unpartitioned tables of this size cause B-tree indexes to outgrow server RAM, resulting in severe disk paging delays.

### Partitioning Plan:
1. **`AttendanceRecord` Table:**
   - **Strategy:** Range Partitioning by Academic Term or Year (`academicYearId` / `date`).
   - **Benefit:** Queries for today's attendance only scan the current month's partition, reducing I/O by $95\%$.
2. **`AuditLog` Table:**
   - **Strategy:** Monthly Range Partitioning on `createdAt`.
   - **Archival Policy:** Detach and archive partitions older than 12 months to Amazon S3 Glacier; drop old partitions instantly without table vacuum overhead.

---

## 7. Multi-School Data Isolation & Row-Level Security (RLS)

To enforce strict multi-tenant isolation at the database engine level (preventing cross-school data leaks even in the event of an application logic defect), PostgreSQL **Row-Level Security (RLS)** will be enabled.

### Implementation Pattern:
```sql
-- 1. Enable RLS on core multi-tenant tables
ALTER TABLE "Student" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "StudentFee" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AttendanceRecord" ENABLE ROW LEVEL SECURITY;

-- 2. Define policy checking session context
CREATE POLICY school_isolation_policy ON "Student"
FOR ALL
USING (
  "schoolId" = NULLIF(current_setting('app.current_school_id', true), '')::text
  OR current_setting('app.is_super_admin', true) = 'true'
);
```
Before executing tenant queries, the database connection executes:
`SET LOCAL app.current_school_id = 'school_xyz';` ensuring that queries physically cannot return rows belonging to another campus.
