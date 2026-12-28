# DevSecOps CI/CD & Automated Canary Rollback (`devsecops-argo-rollouts`)

End-to-end **DevSecOps & SRE** reference project demonstrating **Shift-Left Security** (Trivy, SPDX SBOM, Cosign Keyless Signing, AWS OIDC) paired with **Progressive Delivery & Automated Rollback** (**Argo Rollouts**, **Prometheus `AnalysisTemplate`**, and **k6** load testing).

---

## Architecture

```mermaid
flowchart LR
  Push["git push main"] --> Test["Unit Tests + Trivy FS Scan"]
  Test --> Build["Multi-Stage Non-Root Docker Build"]
  Build --> ImgScan["Trivy Image Scan (CRITICAL/HIGH) + SPDX SBOM"]
  ImgScan -->|"Keyless AWS OIDC"| ECR["AWS ECR (Immutable Tag + SHA256)"]
  ECR --> Sign["Cosign Keyless OIDC Sign"]
  Sign --> GitOps["Update GitOps Repo"]
  GitOps --> Rollout["Argo Rollouts Canary (10% -> 25% -> 50% -> 100%)"]
  Rollout <-->|"PromQL Error Rate < 5%"| Prom["Prometheus AnalysisTemplate"]
  Prom -->|"If > 5% 5xx"| Rollback["Automatic Rollback to Stable"]
```

---

## Repository Structure

```text
devsecops-argo-rollouts/
├── .github/workflows/devsecops.yml   # Tests -> Trivy FS/Image -> SBOM -> OIDC ECR Push -> Cosign -> GitOps
├── app/
│   ├── Dockerfile                    # Multi-stage Alpine, non-root USER 10001, HEALTHCHECK
│   ├── package.json
│   └── src/
│       ├── server.js                 # /health, /metrics (Prometheus), /api/v1/orders (ERROR_RATE chaos toggle)
│       └── server.test.js            # Native node:test unit tests
├── k8s/
│   ├── rollout.yaml                  # Argo Rollouts Canary (10% -> 25% -> 50% -> 100%) + hardened securityContext
│   ├── analysis-template.yaml        # PromQL SLO check (5xx error ratio <= 5%)
│   └── service.yaml                  # Stable & Canary ClusterIP Services
└── tests/
    └── k6-canary-load.js             # k6 load test matching SLO thresholds
```

---

## Automated Canary Rollback Drill

1. **Healthy Canary (`ERROR_RATE=0`):** Argo Rollouts shifts `10%` → `25%`, runs `AnalysisTemplate` (`rate(http_requests_errors_total[1m]) / rate(http_requests_total[1m]) <= 0.05`), passes all 4 checks, and promotes to `100%`.
2. **Faulty Canary (`ERROR_RATE=0.3`):** Deploy with `ERROR_RATE=0.3`, run `k6 run tests/k6-canary-load.js`. Once `failureLimit: 2` is hit, Argo Rollouts **automatically aborts** the canary and routes 100% of traffic back to `sample-api-stable`.

---

## Local Verification

```bash
cd app
npm test
```
