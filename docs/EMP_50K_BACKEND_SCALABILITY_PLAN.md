# EMP – 50,000 Concurrent Users: Backend Scalability Plan
**Document ID:** `EMP-50K-DOC-04`  
**Target:** 50,000 Authenticated Concurrent Users (5,000 Sustained / 10,000 Burst RPS)  
**System:** Education Management Platform (EMP) Node.js/Express API  
**Status:** Backend Architecture Specification  
**Author:** Principal Enterprise Architecture Team  

---

## 1. Executive Summary

To process **5,000 sustained Requests Per Second (RPS)** with burst peaks of **10,000 RPS** at a $p95 \le 500\text{ ms}$ latency target, the EMP backend must be transformed into a **purely stateless, horizontally auto-scaling micro-service / modular monolith fleet**.

This plan outlines the concrete refactoring of the Express API, the introduction of a distributed Redis caching layer, the offloading of CPU-bound DOCX and Excel tasks to an asynchronous BullMQ queue fleet, and the elimination of per-request database authentication hits.

---

## 2. Stateless Architecture & Horizontal Auto-Scaling

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                       STATELESS API FLEET TOPOLOGY                          │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│                  [ AWS Application Load Balancer (ALB) ]                    │
│                                     │                                       │
│          ┌──────────────────────────┼──────────────────────────┐            │
│          ▼                          ▼                          ▼            │
│  ┌───────────────┐          ┌───────────────┐          ┌───────────────┐    │
│  │ API Pod 1     │          │ API Pod 2     │          │ API Pod N     │    │
│  │ (2 vCPU/4 GB) │          │ (2 vCPU/4 GB) │          │ (Up to 40 Pod)│    │
│  │ - Express 5   │          │ - Express 5   │          │ - Express 5   │    │
│  │ - Compression │          │ - Compression │          │ - Compression │    │
│  │ - Stateless   │          │ - Stateless   │          │ - Stateless   │    │
│  └───────┬───────┘          └───────┬───────┘          └───────┬───────┘    │
│          │                          │                          │            │
│          └──────────────────────────┼──────────────────────────┘            │
│                                     ▼                                       │
│          ┌─────────────────────────────────────────────────────┐            │
│          │             SHARED STATELESS SERVICES               │            │
│          │  - Redis Cluster: Sessions, Rate Limiting & Caching │            │
│          │  - BullMQ Queue: Async DOCX, Excel & Reports        │            │
│          │  - S3 / R2 Bucket: Document & Attachment Storage    │            │
│          │  - PgBouncer: Multiplexed Database Pool             │            │
│          └─────────────────────────────────────────────────────┘            │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

### 2.1. Container Sizing & Auto-Scaling Policy
* **Base Unit:** Kubernetes Pod or AWS ECS Task sized at **2 vCPU, 4 GB RAM**.
* **Node Runtime Sizing:** Launch with `--max-old-space-size=3584` to prevent V8 garbage collection heap freezes under heavy I/O.
* **Auto-Scaling Metrics:**
  * **Target:** Target Tracking Scaling on ALB Request Count ($350\text{ requests/min per container}$) and Average Container CPU ($60\%$).
  * **Scale-Out Cooldown:** 60 seconds (rapid scale-out to absorb morning login bursts).
  * **Scale-In Cooldown:** 300 seconds (conservative scale-in to prevent flapping).
  * **Capacity Fleet:** Min 15 tasks (30 vCPU baseline) $\implies$ Max 40 tasks (80 vCPU at 10,000 RPS burst).

### 2.2. Removing Ephemeral Local Storage Dependency
* In `api/src/lib/files.ts`, remove `path.join(process.cwd(), "storage", ...)` and `writeFile()`.
* **Target Pattern:** S3 / Cloudflare R2 Pre-Signed Upload URLs:
  1. Client calls `POST /api/v1/documents/upload-url` with filename and MIME type.
  2. API generates an S3 pre-signed `PUT` URL with a 15-minute expiration and returns it.
  3. Client uploads the file binary directly to S3 / Cloudflare R2.
  4. Client notifies the API via `POST /api/v1/documents/confirm` to record metadata in PostgreSQL.
* **Result:** Zero file bytes touch the API container memory or disk, eliminating disk I/O bottlenecks and enabling immediate multi-pod scaling.

---

## 3. Authentication & Session Optimization (Zero-DB Auth)

### 3.1. The Critical Auth Refactor
Currently, `requireAuth` queries PostgreSQL on **100% of incoming API calls** (`prisma.user.findUnique`). Under 5,000 RPS, this submits 5,000 redundant SQL queries per second.

### 3.2. Stateless JWT Claims Implementation
Embed all authorization attributes inside the signed 15-minute JWT access token:
```typescript
export type AccessClaims = {
  sub: string;               // User ID
  role: UserRole;            // SUPER_ADMIN, SCHOOL_ADMIN, TEACHER, etc.
  schoolId: string | null;   // Active School
  orgId: string;             // Organization ID
  status: string;            // ACTIVE
  tokenVersion: number;      // Incremented on password reset or deactivation
};
```

### 3.3. Distributed Token Revocation via Redis
Instead of querying PostgreSQL on every request, `requireAuth` verifies the cryptographic JWT signature and checks a fast in-memory Redis blacklist:
```typescript
export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const token = readSessionCookie(req);
  if (!token) return next(new HttpError(401, "Authentication is required."));

  try {
    const claims = readAccessToken(token); // Pure CPU cryptographic check (< 0.1ms)
    
    // Check if user or token was revoked in Redis (< 1ms)
    const isRevoked = await redis.exists(`revoked:user:${claims.sub}`);
    if (isRevoked) {
      return next(new HttpError(401, "Session has been revoked."));
    }

    req.authUser = {
      id: claims.sub,
      role: claims.role,
      schoolId: claims.schoolId,
      // ...
    };
    next();
  } catch {
    next(new HttpError(401, "Authentication is required."));
  }
}
```
**Impact:** Database queries for authentication drop from **5,000 QPS to 0 QPS**.

---

## 4. Asynchronous Task Queue Architecture (BullMQ)

### 4.1. The Event-Loop Blocking Hazard
In the current code, `generateTransferCertificateDocx` (`docx`), `generateStudentTranscriptDocx`, and `ExcelJS.Workbook().xlsx.load()` execute directly on the main thread. A single user generating a student transcript blocks the event loop for $400 - 1,200\text{ ms}$, stalling hundreds of other incoming requests.

### 4.2. Decoupled Worker Fleet Architecture
```
[ Client Request ] ──> [ Express API ] ──> Enqueue Job in BullMQ (Redis)
                             │
                             ▼ (Immediate 202 Accepted { jobId: "uuid" })
                       [ Client Polls /jobs/:jobId or SSE ]

[ BullMQ Redis Queue ] ──> [ Dedicated Worker Pods ] ──> Generate DOCX / Parse Excel
                                                          └──> Upload result to S3
                                                          └──> Mark Job "COMPLETED"
```

### 4.3. Job Queue Categorization:
1. **`exports-queue`:** DOCX Certificates, Academic Transcripts, Grade Report PDFs (Concurrency: 10 per worker).
2. **`imports-queue`:** Student batch enrollment Excel parsing and validation (Concurrency: 4 per worker).
3. **`notifications-queue`:** Automated parent SMS and email dispatches (Concurrency: 50 per worker).
4. **`audit-queue`:** Bulk ingestion of system audit events flushed to database in micro-batches of 100 rows.

---

## 5. Distributed Rate Limiting & Proxy Trust

### 5.1. Trust Proxy Configuration
In `api/src/app.ts`:
```typescript
// Enable trust proxy to parse X-Forwarded-For from Cloudflare / ALB
app.set("trust proxy", 1);
```

### 5.2. Redis Sliding Window Rate Limiter
Replace the in-memory `Map` in `api/src/middleware/rateLimit.ts` with a Redis Token Bucket / Sliding Window algorithm:
* **Public Login (`/api/v1/auth/login`):** 10 attempts per IP per 15 minutes.
* **Standard Authenticated API:** 300 requests per minute per user ID.
* **Heavy Report/Export Endpoints:** 10 requests per minute per user ID.

---

## 6. Web & Mobile API Performance Optimization

### 6.1. Response Payload Compression
Register Express compression middleware in `api/src/app.ts`:
```typescript
import compression from "compression";

app.use(compression({
  filter: (req, res) => {
    if (req.headers["x-no-compression"]) return false;
    return compression.filter(req, res);
  },
  threshold: 1024, // Compress responses larger than 1 KB
}));
```
* Reduces JSON payload size by **$75\% - 85\%$**, cutting server egress bandwidth from $350\text{ MB/s}$ to under $60\text{ MB/s}$ during 10,000 RPS burst.

### 6.2. Cursor-Based Pagination
Refactor high-volume listing endpoints (`/api/v1/students`, `/api/v1/attendance`, `/api/v1/fees`) from `skip`/`take` to cursor pagination:
```typescript
// Fast index seek instead of costly OFFSET scan:
const students = await prisma.student.findMany({
  take: 50,
  skip: cursor ? 1 : 0,
  cursor: cursor ? { id: cursor } : undefined,
  where: { schoolId },
  orderBy: { id: "asc" },
});
```

### 6.3. HTTP Caching & Conditional Requests for Mobile App
The Flutter mobile app (`mobile/lib/api/api_client.dart`) currently re-fetches static lists repeatedly.
* Enable `ETag` generation on all GET responses.
* Mobile app caches JSON locally and sends `If-None-Match: <etag>`.
* When data is unchanged, API returns **`HTTP 304 Not Modified` with 0 bytes payload**, eliminating redundant serialization and database load.
