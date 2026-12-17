# EMP – 50,000 Concurrent Users: Load Testing Strategy & Verification Protocol
**Document ID:** `EMP-50K-DOC-07`  
**Target:** 50,000 Authenticated Concurrent Users (5,000 Sustained / 10,000 Burst RPS)  
**System:** Education Management Platform (EMP)  
**Status:** Verification Protocol & Load Testing Specification  
**Author:** Principal Enterprise Architecture Team  

---

## 1. Executive Summary & Verification Governance

Supporting 50,000 concurrent users cannot be assumed through theoretical modeling alone; it must be empirically validated under realistic conditions.

This document defines the comprehensive load testing methodology, distributed traffic generation architecture, user persona distribution, test profiles (smoke, baseline, burst, stress, soak), and acceptance thresholds.

### Strict Non-Destructive Constraint:
* All load testing protocols described herein **must be executed exclusively against an isolated staging replica** configured identically to the production target architecture.
* **Zero load testing traffic will be sent to the live production database or Render/Vercel production environments.**

---

## 2. Distributed Load Generation Architecture

Generating **10,000 Requests Per Second (RPS)** across **50,000 Virtual Users (VUs)** exceeds the network socket and CPU capacity of a single load-generator machine.

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                   DISTRIBUTED LOAD GENERATION TOPOLOGY                      │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│                   [ Distributed Test Master (k6 / Grafana) ]                │
│                                       │                                     │
│         ┌─────────────────────────────┼─────────────────────────────┐       │
│         ▼                             ▼                             ▼       │
│  [ Load Agent 1 ]              [ Load Agent 2 ]              [ Load Agent 4 ]│
│  AWS c6i.4xlarge               AWS c6i.4xlarge               AWS c6i.4xlarge │
│  (12,500 VUs / 2,500 RPS)      (12,500 VUs / 2,500 RPS)      (12,500 VUs)   │
│         │                             │                             │       │
│         └─────────────────────────────┼─────────────────────────────┘       │
│                                       ▼                                     │
│                [ Staging Application Load Balancer (ALB) ]                  │
│                                       │                                     │
│                                       ▼                                     │
│                 [ Staging Stateless API Fleet (25 Pods) ]                   │
│                                       │                                     │
│                                       ▼                                     │
│                   [ PgBouncer + Aurora Staging Cluster ]                    │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

* **Load Engine:** Grafana k6 distributed runner.
* **Worker Cluster:** 4x `c6i.4xlarge` EC2 instances (16 vCPU, 32 GB RAM each) running in the same cloud region to eliminate external internet transit variability.
* **Capacity:** Each worker drives 12,500 VUs and ~2,500 RPS, aggregating to **50,000 VUs and 10,000 RPS**.

---

## 3. User Persona & Traffic Distribution Matrix

To replicate genuine academic platform usage, the 50,000 virtual users are partitioned into realistic behavioral profiles:

| User Persona | % of Total | Concurrent Users | Typical Workload & Endpoints |
| :--- | :--- | :--- | :--- |
| **Super Admin** | $1\%$ | $500$ users | Platform analytics, institution summaries, cross-branch audits (`/dashboard/summary`, `/schools`). |
| **School Admin** | $14\%$ | $7,000$ users | Student enrollments, class sectioning, fee collections, staff schedules (`/students`, `/fees`, `/staff`). |
| **Teachers** | $35\%$ | $17,500$ users | Morning attendance recording, exam score entry, student progress reviews (`/attendance`, `/results`). |
| **Parents & Students** | $50\%$ | $25,000$ users | Viewing attendance history, exam report cards, announcements, payment balances (`/announcements`, `/fees`). |

---

## 4. Test Scenarios & Execution Profiles

```
  VUs
  50,000 ┤                               ┌──────────────────────────┐ (50k Peak)
         │                              /                            \
  25,000 ┤              ┌──────────────┘                              \
         │             /                                               \
   5,000 ┤    ┌───────┘                                                 \
         └───┴───────────────────────────────────────────────────────────┴── Time
             Smoke      Ramp-Up       Sustained (5k RPS)     Burst (10k) Cooldown
```

### 4.1. Scenario 1: Smoke Test
* **Objective:** Verify pipeline connectivity, authentication token signing, and route accessibility.
* **Volume:** 50 VUs, 5 minutes duration.
* **Success Criteria:** $100\%$ HTTP 200/201 responses; zero 5xx errors.

### 4.2. Scenario 2: Baseline Load Test (5,000 RPS Sustained)
* **Objective:** Validate that the system comfortably sustains 50,000 concurrent users at typical think times.
* **Profile:** Ramp-up over 20 minutes from 1,000 to 50,000 VUs; hold steady state for 60 minutes.
* **Target Load:** 5,000 Requests Per Second.
* **Success Criteria:** $p95 \le 400\text{ ms}$, error rate $< 0.05\%$, database CPU $< 60\%$.

### 4.3. Scenario 3: Peak Burst Stress Test (10,000 RPS Spike)
* **Objective:** Simulate the morning bell attendance rush and exam publication surge.
* **Profile:** Instantaneous jump from 25,000 to 50,000 VUs within 120 seconds; maintain 10,000 RPS for 15 minutes.
* **Success Criteria:** $p95 \le 500\text{ ms}$, auto-scaler scales from 15 to 35 pods in $< 90\text{ seconds}$, zero dropped connections in PgBouncer.

### 4.4. Scenario 4: Breaking-Point Test
* **Objective:** Identify the absolute maximum capacity of the architecture by ramping traffic until failure.
* **Profile:** Incrementally increase load past 50,000 VUs up to 80,000 VUs (15,000+ RPS).
* **Observation:** Monitor which component degrades first (Redis memory, PgBouncer queue wait, or CPU saturation).

### 4.5. Scenario 5: Soak / Endurance Test
* **Objective:** Detect memory leaks, slow garbage collection growth, connection descriptor exhaustion, and disk bloat.
* **Profile:** Sustained 25,000 VUs (2,500 RPS) continuously for 12 hours.
* **Success Criteria:** Node.js container memory footprint remains flat; database connection pool returns to baseline during idle windows.

---

## 5. Complete Executable k6 Load Test Suite

Below is the production-grade k6 test script ready for execution in the staging environment:

```javascript
import http from 'k6/http';
import { check, group, sleep } from 'k6';
import { Rate } from 'k6/metrics';

// Custom failure metric
export const errorRate = new Rate('errors');

export const options = {
  scenarios: {
    enterprise_50k_load: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '5m', target: 5000 },    // Warm-up
        { duration: '15m', target: 25000 },  // Morning ramp
        { duration: '15m', target: 50000 },  // Full 50k concurrency
        { duration: '30m', target: 50000 },  // Sustained 5,000 RPS
        { duration: '5m', target: 60000 },   // Burst test (10,000 RPS)
        { duration: '10m', target: 0 },      // Graceful cooldown
      ],
      gracefulRampDown: '30s',
    },
  },
  thresholds: {
    http_req_duration: ['p(95)<500', 'p(99)<1200'], // SLA limits
    errors: ['rate<0.001'],                          // Less than 0.1% failure
  },
};

const BASE_URL = __ENV.TARGET_URL || 'https://staging-api.ilaysacademy.com';

// Mock pre-generated test user session tokens
const tokens = JSON.parse(open('./test-session-tokens.json'));

export default function () {
  const user = tokens[Math.floor(Math.random() * tokens.length)];
  const headers = {
    'Content-Type': 'application/json',
    'Cookie': `emp_access=${user.token}`,
    'X-Session-Key': user.sessionKey,
  };

  group('Student Listing & Academic Overview', function () {
    const res = http.get(`${BASE_URL}/api/v1/students?limit=25`, { headers });
    const success = check(res, {
      'status is 200': (r) => r.status === 200,
      'has student list': (r) => r.json('students') !== undefined,
    });
    errorRate.add(!success);
    sleep(Math.random() * 3 + 2); // 2-5s realistic user think time
  });

  group('Attendance Lookup & Verification', function () {
    const res = http.get(`${BASE_URL}/api/v1/attendance?date=today`, { headers });
    const success = check(res, {
      'status is 200': (r) => r.status === 200,
    });
    errorRate.add(!success);
    sleep(Math.random() * 4 + 3);
  });

  group('Announcements Feed', function () {
    const res = http.get(`${BASE_URL}/api/v1/announcements?status=PUBLISHED`, { headers });
    const success = check(res, {
      'status is 200': (r) => r.status === 200,
    });
    errorRate.add(!success);
    sleep(Math.random() * 5 + 5);
  });
}
```

---

## 6. Acceptance Criteria & Pass/Fail Gates

| Performance Metric | Threshold for Sign-Off | Hard Failure Condition |
| :--- | :--- | :--- |
| **Sustained Concurrency** | 50,000 active virtual users | Inability to maintain 50k VUs |
| **Sustained Throughput** | $\ge 5,000\text{ RPS}$ | $< 4,800\text{ RPS}$ |
| **Burst Peak Throughput** | $\ge 10,000\text{ RPS}$ | $< 9,000\text{ RPS}$ |
| **API Response Latency (p95)**| $\le 500\text{ ms}$ | $> 500\text{ ms}$ |
| **API Response Latency (p99)**| $\le 1,200\text{ ms}$ | $> 2,000\text{ ms}$ |
| **HTTP Error Rate** | $< 0.1\%$ ($< 1\text{ error per 1,000 req}$) | $\ge 0.5\%$ |
| **Database Pool Availability** | Zero connection timeouts (`P2024`) | Any `P2024` connection timeout |
| **Compute Auto-Scaling** | Scale-out in $< 90\text{ seconds}$ | Scale-out lagging $> 180\text{ seconds}$ |
