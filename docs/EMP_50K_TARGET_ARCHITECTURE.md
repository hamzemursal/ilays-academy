# EMP – 50,000 Concurrent Users: Target Architecture Blueprint
**Document ID:** `EMP-50K-DOC-02`  
**Target:** 50,000 Authenticated Concurrent Users (5,000 Sustained / 10,000 Burst RPS)  
**System:** Education Management Platform (EMP)  
**Status:** Target Architecture Specification  
**Author:** Principal Enterprise Architecture Team  

---

## 1. Executive Summary & Design Principles

To support **50,000 authenticated concurrent users** with an initial sustained load of **5,000 Requests Per Second (RPS)** and a peak burst capacity of **10,000 RPS**, the Education Management Platform (EMP) must transition from its single-server deployment to an **enterprise-grade, decoupled, multi-tier cloud architecture**.

### Core Architecture Tenets:
1. **Stateless Compute:** No local filesystem or in-memory session persistence on API nodes; any node can satisfy any request.
2. **Read/Write Segregation (CQRS-lite):** Route mutations to the primary database and offload read-heavy dashboards and tables to read replicas.
3. **Aggressive Multi-Tier Caching:** Terminate 80%+ of repetitive read requests at the Redis cache layer before reaching PostgreSQL.
4. **Connection Multiplexing:** Decouple thousands of ephemeral HTTP connections from physical database connection slots via PgBouncer / RDS Proxy.
5. **Asynchronous Heavy Processing:** Offload CPU-intensive operations (DOCX generation, Excel bulk operations) to dedicated background worker queues.
6. **Zero-Trust Multi-Tenancy:** Enforce cryptographically verified organization and school boundaries across every layer.

---

## 2. High-Level Target Architecture Diagram

```
                                  [ 50,000 CONCURRENT CLIENTS ]
                            Web Browsers (Vite SPA) & Mobile Apps (Flutter)
                                                │
                                                ▼
                     ┌─────────────────────────────────────────────────────┐
                     │          CLOUDFLARE ENTERPRISE / AWS CLOUDFRONT     │
                     │  - Global Anycast CDN (Static Assets & Web Bundles) │
                     │  - Edge WAF (OWASP Top 10, DDoS Layer 3/4/7)        │
                     │  - TLS 1.3 Termination                              │
                     │  - Edge Rate Limiting (DDoS & Brute Force)          │
                     └──────────────────────────┬──────────────────────────┘
                                                │
                                    /api/* (Dynamic Calls)
                                                │
                                                ▼
                     ┌─────────────────────────────────────────────────────┐
                     │            APPLICATION LOAD BALANCER (ALB)          │
                     │  - Cross-AZ Round-Robin Distribution                │
                     │  - Health-Checked Target Groups (Shallow /health)    │
                     └──────────┬───────────────────────────────┬──────────┘
                                │                               │
                Auto-Scaled HTTP API Fleet           Dedicated Async Queue Fleet
                                │                               │
                                ▼                               ▼
       ┌─────────────────────────────────────────┐  ┌───────────────────────┐
       │     API CONTAINER FLEET (ECS / EKS)     │  │   BACKGROUND WORKERS  │
       │  - 25 to 60 Tasks (2 vCPU / 4 GB RAM)   │  │  - BullMQ Consumers   │
       │  - Express 5 + Gzip/Brotli Compression  │  │  - DOCX/PDF Generation│
       │  - Stateless JWT Claims Verification    │  │  - Excel Sheet Parsing│
       │  - Redis Token Bucket Rate Limiter      │  │  - Audit Log Flushes  │
       └────┬───────────────────────────────┬────┘  └───────────┬───────────┘
            │                               │                   │
            ▼                               ▼                   ▼
 ┌──────────────────────┐       ┌──────────────────────┐  ┌──────────────────┐
 │    REDIS CLUSTER     │       │     RDS PROXY /      │  │   AWS S3 / R2    │
 │  (AWS ElastiCache)   │       │      PGBOUNCER       │  │ (Object Storage) │
 │ - Session Blacklist  │       │ - Transaction Pool   │  │ - Student Docs   │
 │ - School Settings    │       │ - 10,000 Ingress Con │  │ - Conduct Files  │
 │ - Rate Limit Windows │       │ - 100 Physical Conn  │  │ - Cloudinary CDN │
 │ - BullMQ Job Broker  │       └──────────┬───────────┘  └──────────────────┘
 └──────────────────────┘                  │
                                           ▼
                 ┌──────────────────────────────────────────────────┐
                 │       AMAZON AURORA POSTGRESQL MULTI-AZ          │
                 │  ┌────────────────────┐  ┌─────────────────────┐ │
                 │  │ PRIMARY WRITER     │  │ 2x READ REPLICAS    │ │
                 │  │ (db.r6g.2xlarge)   ├──┤ (db.r6g.2xlarge)    │ │
                 │  │ - INSERT/UPDATE/DEL│  │ - Dashboard Queries │ │
                 │  │ - Row-Level Checks │  │ - Student Tables    │ │
                 │  └────────────────────┘  │ - Reports & Audits  │ │
                 │                          └─────────────────────┘ │
                 └──────────────────────────────────────────────────┘
```

---

## 3. Capacity & Throughput Sizing Model

### 3.1. Workload Assumptions & Traffic Math
* **Concurrent Authenticated Users ($N$):** $50,000$ active users across Super Admin, School Admin, Teachers, Parents, and Students.
* **Average User Think Time:** A typical user executes an interactive action every 10 seconds ($0.1\text{ requests/sec}$).
* **Sustained API Throughput:**
  $$\text{Sustained RPS} = 50,000 \times 0.1 = 5,000 \text{ Requests Per Second}$$
* **Peak Burst Factor:** $2.0\times$ multiplier during morning attendance check-ins, end-of-term grade publications, and tuition fee deadlines:
  $$\text{Peak Burst RPS} = 5,000 \times 2.0 = 10,000 \text{ Requests Per Second}$$
* **Read-to-Write Ratio:** Approximately **$85\%$ Reads ($4,250 - 8,500\text{ RPS}$)** vs. **$15\%$ Writes ($750 - 1,500\text{ RPS}$)**.

### 3.2. Network & Payload Sizing
* **Average Uncompressed Response Payload:** $35\text{ KB}$ (JSON lists of students, classes, or attendance rows).
* **Average Compressed Response (Brotli/Gzip):** $\sim 5.5\text{ KB}$ (average $84\%$ compression ratio on JSON).
* **Network Egress Bandwidth at Peak (10,000 RPS):**
  $$\text{Bandwidth} = 10,000 \text{ req/s} \times 5.5 \text{ KB} = 55,000 \text{ KB/s} \approx 55 \text{ MB/s} = 440 \text{ Mbps}$$
  *Conclusion:* Modern cloud load balancers (AWS ALB) handle up to 40 Gbps, providing ample headroom.

### 3.3. Compute & Worker Sizing
* Benchmarks for Express 5 with Prisma on a modern cloud vCPU running I/O and lightweight JSON serialization yield **$150 \text{ to } 220\text{ RPS per vCPU}$** when database queries are cached or fast ($< 15\text{ ms}$).
* Target compute fleet calculation:
  * **Sustained Load (5,000 RPS):**
    $$\text{vCPUs Required} = \frac{5,000 \text{ RPS}}{180 \text{ RPS/vCPU}} \approx 28 \text{ vCPUs} \implies 14 \times \text{2-vCPU Tasks}$$
  * **Peak Burst Load (10,000 RPS):**
    $$\text{vCPUs Required} = \frac{10,000 \text{ RPS}}{180 \text{ RPS/vCPU}} \approx 56 \text{ vCPUs} \implies 28 \times \text{2-vCPU Tasks}$$
* **Target Container Spec:** AWS ECS Fargate or EKS Pods sized at **2 vCPU, 4 GB RAM** per container.
* **Auto-Scaling Policy:**
  * Baseline fleet: **15 tasks** (30 vCPUs, 60 GB RAM).
  * Auto-scaling bounds: Min 15 tasks, Max 40 tasks.
  * Trigger metric: Target ALB Request Count Per Target ($350\text{ req/min per task}$) and Average Target CPU Utilization ($60\%$).

---

## 4. Component Responsibilities & Boundary Definitions

### 4.1. Edge Tier: Cloudflare Enterprise / AWS CloudFront
* **Static Assets:** Serves all Vite bundle JS, CSS, SVG, and public school images from edge points of presence. Cache TTL: 1 year (immutable asset hashes).
* **Security & DDoS:** Edge Web Application Firewall (WAF) blocking SQL injection, XSS, and automated credential stuffing.
* **TLS Termination:** High-speed TLS 1.3 termination at edge; upstream connections to ALB use persistent HTTP/2 keep-alive.

### 4.2. Routing & Ingress: Application Load Balancer (ALB)
* **Path-Based Routing:** Routes `/api/*` to the container target group and all other routes to static hosting.
* **Health Checking:** Polls `/api/v1/health` with a lightweight, non-database check every 10 seconds.
* **Cross-AZ Distribution:** Distributes incoming traffic evenly across 3 Availability Zones (AZ-a, AZ-b, AZ-c).

### 4.3. Application Tier: Stateless Express API Fleet
* **Process Management:** Runs Node.js 24 with Express 5.
* **Stateless Token Verification:** Validates incoming JWT tokens cryptographically using `jsonwebtoken` without database calls.
* **Distributed Rate Limiting:** Enforces rate limits using a Redis-backed Token Bucket algorithm.
* **Payload Compression:** Integrates Express `compression()` middleware to minimize egress payloads.
* **Trust Proxy Configuration:** Explicitly configures `app.set("trust proxy", 1)` to accurately extract client IPs from cloud headers.

### 4.4. Caching Tier: AWS ElastiCache for Redis Cluster
* **Session Token Blacklist:** Stores revoked access/refresh token signatures with automatic TTL expiration.
* **Static Metadata Cache:** Caches school metadata, academic years, grade levels, and staff categories with 1-hour TTL.
* **Dashboard Materialized Metrics:** Stores pre-aggregated school and superadmin dashboard statistics with 5-minute TTL.
* **Job Queue Transport:** Serves as the high-throughput Redis transport layer for BullMQ background workers.

### 4.5. Background Processing Tier: BullMQ Worker Fleet
* **Offloaded Tasks:**
  1. Transfer Certificate & Academic Transcript DOCX generation (`docx`).
  2. Bulk student enrollment spreadsheet parsing (`exceljs`).
  3. PDF report card batch generation.
  4. Audit log asynchronous persistence.
  5. Parent notification dispatches (Email & SMS).
* **API Pattern:** When a user requests a heavy export, the API enqueues the job and immediately returns `HTTP 202 Accepted` with a `jobId`. The client polls `/api/v1/jobs/:jobId` or listens via Server-Sent Events (SSE).

### 4.6. Database Tier: Amazon Aurora PostgreSQL with PgBouncer
* **Connection Pooling:** PgBouncer running in **transaction pooling mode**, accepting up to 10,000 client connections while maintaining 60–100 active connections to Aurora.
* **Primary Instance:** 1x `db.r6g.2xlarge` (8 vCPU, 64 GB RAM) dedicated to writes and immediate read-after-write queries.
* **Read Replica Pool:** 2x `db.r6g.2xlarge` (8 vCPU, 64 GB RAM each) serving all listing, reporting, search, and dashboard queries.

### 4.7. Storage Tier: AWS S3 / Cloudflare R2
* **Stateless Storage:** Student verification documents, transfer records, and conduct files are uploaded directly to S3/R2 via pre-signed upload URLs generated by the API.
* **Media Assets:** Profile pictures and institution logos remain backed by Cloudinary CDN.

---

## 5. Architectural Quality Attributes & SLA Targets

| Attribute | SLA Target | Enforcement Mechanism |
| :--- | :--- | :--- |
| **Availability** | $99.9\%$ uptime ($< 43.8\text{ min/month downtime}$) | Multi-AZ redundancy across ALB, ECS, Redis, and Aurora. |
| **p95 Latency** | $< 500\text{ ms}$ for authenticated API requests | Redis caching, query indexing, and PgBouncer connection reuse. |
| **p99 Latency** | $< 1,200\text{ ms}$ for heavy relational queries | Cursor-based pagination and Read Replica offloading. |
| **Throughput** | $5,000\text{ RPS sustained}$, $10,000\text{ RPS peak}$ | 15–40 auto-scaling ECS container tasks with HPA. |
| **Data Durability** | $99.999999999\%$ (11 9s) | Aurora 6-way storage replication across 3 AZs + automated daily S3 snapshots. |
| **RPO (Recovery Point)** | $< 5\text{ minutes}$ | Aurora continuous WAL archiving with Point-in-Time Recovery (PITR). |
| **RTO (Recovery Time)** | $< 30\text{ minutes}$ | Automated Multi-AZ failover and Infrastructure-as-Code (Terraform) rebuild. |
