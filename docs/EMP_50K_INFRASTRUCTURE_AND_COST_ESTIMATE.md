# EMP – 50,000 Concurrent Users: Infrastructure Sizing & Cost Estimate
**Document ID:** `EMP-50K-DOC-06`  
**Target:** 50,000 Authenticated Concurrent Users (5,000 Sustained / 10,000 Burst RPS)  
**System:** Education Management Platform (EMP) Infrastructure Layer  
**Status:** Infrastructure Sizing & Financial Model  
**Author:** Principal Enterprise Architecture Team  

---

## 1. Executive Summary

Supporting an enterprise-grade workload of **50,000 authenticated concurrent users**, **5,000 sustained Requests Per Second (RPS)**, and **10,000 burst RPS** with $99.9\%$ availability requires dedicated multi-availability zone cloud infrastructure.

This plan details the exact sizing specifications, cloud topology, component allocation, and an itemized monthly operating cost estimate using standard AWS commercial pricing. It also outlines architectural optimization strategies (Reserved Instances, Savings Plans, and Cloudflare R2 zero-egress storage) that reduce baseline infrastructure expenditure by **$35\% - 45\%$**.

---

## 2. Infrastructure Sizing & Compute Specifications

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                     AWS REFERENCE TOPOLOGY ALLOCATION                       │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│  [ Edge Tier ]       Cloudflare Enterprise / AWS CloudFront + WAF           │
│  [ Ingress Tier ]    AWS Application Load Balancer (Multi-AZ)               │
│  [ Compute Tier ]    AWS ECS Fargate Cluster (Auto-scaling: 15 to 40 tasks) │
│  [ Worker Tier ]     AWS ECS Fargate BullMQ Workers (4 dedicated tasks)     │
│  [ Cache Tier ]      AWS ElastiCache for Redis (cache.r6g.large, Multi-AZ)  │
│  [ DB Proxy ]        AWS RDS Proxy / PgBouncer Container Fleet (2 tasks)    │
│  [ Database Tier ]   Amazon Aurora PostgreSQL Multi-AZ (1 Writer + 2 Reps)  │
│  [ Storage Tier ]    Cloudflare R2 / AWS S3 (Standard + Glacier Archival)   │
│  [ Observability ]   Datadog / AWS CloudWatch + OpenTelemetry               │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

### 2.1. Compute Tier (API & Background Workers)
* **API Container Specifications:**
  - Runtime: Node.js 24 Alpine on AWS ECS Fargate or AWS EKS.
  - Resource Allocation per Task: **2 vCPU, 4 GB RAM**.
  - Baseline Fleet: **15 tasks** ($30\text{ vCPUs, } 60\text{ GB RAM}$) handling $5,000\text{ RPS}$ sustained.
  - Auto-Scaled Burst Fleet: **Up to 40 tasks** ($80\text{ vCPUs, } 160\text{ GB RAM}$) handling $10,000\text{ RPS}$ peak burst.
* **Background Worker Specifications:**
  - Resource Allocation: **4 tasks** ($2\text{ vCPU, } 4\text{ GB RAM}$ each).
  - Dedicated exclusively to BullMQ DOCX generation, Excel bulk operations, and audit log processing.

### 2.2. Distributed Caching Tier
* **Service:** AWS ElastiCache for Redis (Cluster Mode Enabled).
* **Node Type:** `cache.r6g.large` (2 nodes: 1 Primary + 1 Replica across different AZs).
* **Memory Headroom:** $13.07\text{ GB}$ per node, providing ample capacity for session revocation keys, sliding-window rate limit tokens, and pre-aggregated dashboard JSON blocks.

### 2.3. Database Tier
* **Engine:** Amazon Aurora PostgreSQL (Compatible with PostgreSQL 16).
* **Cluster Configuration:**
  - **1x Primary Writer Node:** `db.r6g.2xlarge` ($8\text{ vCPU, } 64\text{ GB RAM}$).
  - **2x Read Replica Nodes:** `db.r6g.2xlarge` ($8\text{ vCPU, } 64\text{ GB RAM}$ each) distributed across AZ-b and AZ-c.
  - **Storage:** Aurora I/O-Optimized distributed storage ($500\text{ GB}$ baseline, auto-expanding to $128\text{ TB}$).
* **Connection Multiplexing (RDS Proxy / PgBouncer):**
  - Multiplexes up to $10,000$ client connection sockets into $120$ persistent database connections.

### 2.4. Object Storage & Media
* **Student Documents & Attachments:** Cloudflare R2 or AWS S3 Standard ($1\text{ TB}$ baseline with zero egress fees via Cloudflare).
* **Media & Student Photos:** Cloudinary Enterprise Tier (existing integration maintained).

---

## 3. Itemized Monthly Operating Cost Estimate

The following financial projection models monthly expenses under sustained production operations (50,000 concurrent users):

| Infrastructure Component | AWS Service / Spec | Baseline Qty | On-Demand Cost | 1-Year Savings Plan Cost |
| :--- | :--- | :--- | :--- | :--- |
| **API Compute (Stateless)** | ECS Fargate (2 vCPU, 4GB RAM) | 15 tasks (avg) | $912.50 / mo | $593.10 / mo |
| **Worker Compute (Async)** | ECS Fargate (2 vCPU, 4GB RAM) | 4 tasks | $243.30 / mo | $158.15 / mo |
| **Application Load Balancer** | AWS ALB + LCUs | 1 ALB (Multi-AZ) | $165.00 / mo | $165.00 / mo |
| **Primary Database** | Aurora Postgres (`db.r6g.2xlarge`) | 1 instance | $788.40 / mo | $512.46 / mo |
| **Database Read Replicas** | Aurora Postgres (`db.r6g.2xlarge`) | 2 instances | $1,576.80 / mo | $1,024.92 / mo |
| **Database Storage & I/O** | Aurora I/O-Optimized (500 GB) | 500 GB | $112.50 / mo | $112.50 / mo |
| **RDS Proxy / PgBouncer** | AWS RDS Proxy | 3 instances | $180.00 / mo | $180.00 / mo |
| **Distributed Caching** | ElastiCache Redis (`cache.r6g.large`) | 2 nodes (Multi-AZ) | $268.60 / mo | $174.60 / mo |
| **Edge Security & CDN** | Cloudflare Pro / Enterprise | 1 domain | $200.00 / mo | $200.00 / mo |
| **Object Storage & Bandwidth** | Cloudflare R2 / AWS S3 (1 TB) | 1 TB storage | $15.00 / mo | $15.00 / mo |
| **Cloudinary Media** | Cloudinary Advanced Tier | 1 account | $99.00 / mo | $99.00 / mo |
| **Observability & Logging** | Datadog / CloudWatch + Sentry | Metrics & Traces | $350.00 / mo | $350.00 / mo |
| **TOTAL ESTIMATED BUDGET** | — | — | **$4,911.10 / mo** | **$3,584.73 / mo** |

---

## 4. Cost Optimization & Financial Efficiency Strategy

1. **Commitment Discounts (AWS Compute Savings Plans):**
   By committing to a 1-year Compute Savings Plan for baseline Fargate tasks and Aurora database instances, the platform achieves an immediate **$35\% - 38\%$ reduction in core infrastructure costs** (saving over $\$1,300$ per month).
2. **Cloudflare R2 for Zero-Egress Storage:**
   AWS S3 charges $\$0.09\text{ per GB}$ for internet data egress. Offloading student documents, exam transcripts, and report card downloads to Cloudflare R2 eliminates data egress fees entirely, saving an estimated $\$300 - \$600$ per month under high transfer volume.
3. **Aurora I/O-Optimized Pricing:**
   Traditional Aurora standard pricing charges $\$0.20\text{ per million I/O requests}$. At 15,000 QPS, standard I/O charges would exceed $\$700/\text{month}$. Adopting Aurora I/O-Optimized charges a flat rate on storage and eliminates per-request I/O billing completely.
4. **Targeted Auto-Scaling (Off-Hours Savings):**
   Educational traffic is diurnal (heavy from 7:00 AM to 6:00 PM; low overnight). The ECS auto-scaler will automatically scale the API fleet down from 15 tasks to 4 tasks between 10:00 PM and 6:00 AM, saving an additional $\$300/\text{month}$.
