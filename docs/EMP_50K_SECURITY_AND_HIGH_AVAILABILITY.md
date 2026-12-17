# EMP – 50,000 Concurrent Users: Security & High Availability Plan
**Document ID:** `EMP-50K-DOC-05`  
**Target:** 50,000 Authenticated Concurrent Users (5,000 Sustained / 10,000 Burst RPS)  
**System:** Education Management Platform (EMP)  
**Status:** Security, High Availability & Disaster Recovery Specification  
**Author:** Principal Enterprise Architecture Team  

---

## 1. Executive Summary

Operating an enterprise multi-tenant education platform at 50,000 authenticated concurrent users requires strict multi-tenant data isolation, defense-in-depth API security, **$99.9\%$ High Availability (maximum 43.8 minutes of downtime per month)**, and automated Disaster Recovery (DR) with a **Recovery Point Objective (RPO) $\le 5\text{ minutes}$** and **Recovery Time Objective (RTO) $\le 30\text{ minutes}$**.

This document outlines the multi-tenant security architecture, edge WAF defenses, zero-downtime rolling update mechanics, multi-availability zone failover topologies, and continuous automated backup strategies.

---

## 2. Multi-Tenant Data Isolation & Security Architecture

The platform supports multiple organizations and school branches across diverse geographic regions. Absolute cryptographic and logical tenant separation must be maintained across all 50,000 active sessions.

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                      TENANT ISOLATION DEFENSE-IN-DEPTH                      │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│  [ Client Request with JWT ] ──> Claims: { sub, role, schoolId, orgId }     │
│                                                   │                         │
│                                                   ▼                         │
│  [ Layer 1: Middleware Context ]  ──> Assert schoolId and orgId validity    │
│                                       Bind to req.tenantContext             │
│                                                   │                         │
│                                                   ▼                         │
│  [ Layer 2: Application Query ]   ──> Prisma query middleware automatically │
│                                       injects where: { schoolId } filters   │
│                                                   │                         │
│                                                   ▼                         │
│  [ Layer 3: Database Engine RLS ] ──> PostgreSQL Row-Level Security         │
│                                       enforces tenant boundary at storage   │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

### 2.1. Layer 1: Mandatory Tenant Context Middleware
Every protected route extracts and verifies the tenant context:
* If a `SCHOOL_ADMIN` attempts to access an endpoint with a route parameter or query string referencing another `schoolId`, the request is rejected with `HTTP 403 Forbidden` before querying the database.
* `SUPER_ADMIN` acting inside a campus uses a verified temporary delegation claim (`actingFromSuperAdmin: true`).

### 2.2. Layer 2: Prisma Multi-Tenant Enforcement Middleware
To prevent developer error from omitting `where: { schoolId }` in queries, a Prisma query extension enforces the school filter automatically across all tenant-scoped models (`Student`, `Teacher`, `AttendanceRecord`, `StudentFee`, `Payment`, `Exam`):
```typescript
prisma.$extends({
  query: {
    $allModels: {
      async findMany({ model, args, query }) {
        if (isTenantModel(model) && currentTenantSchoolId()) {
          args.where = { ...args.where, schoolId: currentTenantSchoolId() };
        }
        return query(args);
      },
    },
  },
});
```

### 2.3. Layer 3: PostgreSQL Row-Level Security (RLS)
As detailed in the Database Scalability Plan (`EMP_50K_DATABASE_SCALABILITY_PLAN.md`), the database engine enforces tenant boundaries independently of the application layer.

---

## 3. Edge Security, WAF & Zero-Trust Network

### 3.1. Edge Web Application Firewall (WAF)
Cloudflare Enterprise or AWS WAF is positioned ahead of the Application Load Balancer to inspect incoming HTTP requests before they reach the API containers:
1. **Managed Rule Groups:**
   - AWS Core Rule Set (CRS) / OWASP Top 10 protection against SQL injection, Cross-Site Scripting (XSS), and Remote Code Execution.
   - Known Bad Inputs & Bot Control rule groups to filter credential stuffing bots.
2. **Rate Limiting at Edge:**
   - IP-level burst limit: 100 requests per 10 seconds per IP (blocks Layer 7 HTTP flood attacks).
   - Login endpoint protection: 5 failed attempts per IP per 5 minutes triggers Cloudflare Turnstile CAPTCHA.

### 3.2. Secrets Management & Zero-Trust
* Eliminate plaintext production `.env` files.
* All database credentials, JWT secrets, Cloudinary API keys, and third-party webhook tokens are mounted as environment variables at container startup from **AWS Secrets Manager** or **HashiCorp Vault**.
* Secrets are automatically rotated every 90 days with zero downtime.

---

## 4. High Availability (99.9% SLO) Architecture

To achieve $99.9\%$ availability ($< 43.8\text{ min/month}$ downtime), no single failure of a physical server, rack, switch, or entire datacenter can disrupt service.

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                          MULTI-AZ CLUSTER TOPOLOGY                          │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│                  [ Route 53 Multi-AZ Anycast DNS ]                          │
│                                     │                                       │
│                  [ AWS Application Load Balancer ]                          │
│                     Cross-AZ Multi-Zone Active                              │
│                                     │                                       │
│        ┌────────────────────────────┼────────────────────────────┐          │
│        ▼                            ▼                            ▼          │
│  [ US-EAST-1A ]               [ US-EAST-1B ]               [ US-EAST-1C ]   │
│  - 8x API Pods                - 8x API Pods                - 8x API Pods    │
│  - 2x Worker Pods             - 2x Worker Pods             - 2x Worker Pods │
│  - Aurora Writer Master       - Aurora Read Replica 1      - Aurora Replica │
│  - Redis Master Shard         - Redis Replica Shard        - Redis Witness  │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

### 4.1. Zero-Downtime Rolling Deployments
When deploying new API releases:
* **Deployment Strategy:** Rolling Update with **Maximum Surge = $25\%$** and **Minimum Healthy = $100\%$**.
* **Kubernetes / ECS Lifecycle Probes:**
  - **Liveness Probe:** `GET /api/v1/health/live` (lightweight event-loop check; restarts container if hung).
  - **Readiness Probe:** `GET /api/v1/health/ready` (verifies Redis ping and database query; ALB does not route traffic until ready returns 200).
* **Graceful Connection Draining:**
  Upon receiving `SIGTERM`, Express stops accepting new connections, waits 15 seconds for in-flight requests to complete, flushes database pools, and exits cleanly (`process.exit(0)`).

### 4.2. Database Automated Multi-AZ Failover
* Aurora PostgreSQL maintains a shared distributed storage layer replicated **6 ways across 3 availability zones**.
* If the primary writer node suffers a hardware crash, Aurora automatically promotes a read replica to primary writer in **under 30 seconds**.
* The API connection pool automatically reconnects via the Aurora Cluster Endpoint without requiring container reboots.

---

## 5. Disaster Recovery (DR) & Business Continuity Plan

### 5.1. Recovery Metrics
* **RPO (Recovery Point Objective):** $\le 5\text{ minutes}$ (maximum potential data loss in a catastrophic datacenter destruction event).
* **RTO (Recovery Time Objective):** $\le 30\text{ minutes}$ (maximum duration to restore full operational capability).

### 5.2. Backup & Replication Protocols
1. **Continuous WAL Archiving (Point-in-Time Recovery):**
   PostgreSQL Write-Ahead Logs (WAL) are continuously streamed to an S3 bucket with 11 9s durability. Database state can be restored to any exact second within the last 35 days.
2. **Automated Cross-Region S3 Replication:**
   Daily database snapshots and uploaded student documents are asynchronously copied from the primary AWS region (e.g., `us-east-1`) to a disaster recovery region (e.g., `eu-west-1`).
3. **Infrastructure as Code (Terraform):**
   The entire cloud environment (VPC, subnets, ALB, ECS cluster, Redis, Aurora, PgBouncer) is codified in Terraform. In the event of an entire cloud region failure, the standby infrastructure can be provisioned in the secondary region in under 20 minutes via automated CI/CD pipeline.

### 5.3. Disaster Recovery Validation Drills
* Quarterly automated failover simulations in a non-production staging environment.
* Automated verification test restoring a snapshot to an isolated sandbox every Sunday night to confirm backup integrity.
