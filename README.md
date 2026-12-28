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
  ECR --> Sign["Cosign Keyless Sign + SBOM Attest + Verify"]
  Sign --> GitOps["Commit immutable image@digest to k8s/rollout.yaml"]
  GitOps --> Rollout["Argo Rollouts Canary (10% -> 25% -> 50% -> 100%)"]
  Rollout <-->|"PromQL: error rate <= 5% and p95 latency <= 500ms"| Prom["Prometheus AnalysisTemplate"]
  Prom -->|"If SLO breached"| Rollback["Automatic Rollback to Stable"]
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
│   ├── analysis-template.yaml        # PromQL SLO checks: 5xx error ratio <= 5% and p95 latency <= 500ms
│   ├── kyverno-verify-image.yaml     # Admission gate: only run Cosign-signed sample-api images
│   └── service.yaml                  # Stable & Canary ClusterIP Services
└── tests/
    └── k6-canary-load.js             # k6 load test matching SLO thresholds
```

---

## Automated Canary Rollback Drill

1. **Healthy Canary (`ERROR_RATE=0`):** Argo Rollouts shifts `10%` → `25%`, runs `AnalysisTemplate` (5xx error ratio `<= 0.05`, p95 latency `<= 500ms`, 4 checks each), passes all checks, and promotes to `100%`.
2. **Faulty Canary (`ERROR_RATE=0.3`):** Deploy with `ERROR_RATE=0.3`, run `k6 run tests/k6-canary-load.js`. Once `failureLimit: 2` is hit, Argo Rollouts **automatically aborts** the canary and routes 100% of traffic back to `sample-api-stable`.

---

## Supply-chain flow

1. Build image locally, scan it with Trivy (`CRITICAL`/`HIGH`, `ignore-unfixed`).
2. Generate SPDX SBOM, push immutable tag to ECR, sign the digest with keyless Cosign.
3. Attach the SBOM to the image digest (`cosign attest --type spdxjson`) and verify the signature identity.
4. `bump-gitops` rewrites the image in `k8s/rollout.yaml` to `repository:tag@digest` and pushes the commit; Argo CD syncs it.
5. Kyverno (`k8s/kyverno-verify-image.yaml`) rejects unsigned `sample-api` pods at admission.

> Prerequisite: Argo Rollouts controller, Argo CD, Prometheus and Kyverno installed in the cluster.
> `k8s/rollout.yaml` ships with a placeholder ECR image; `bump-gitops` replaces it on the first main-branch build.

## Local Verification

```bash
cd app
npm test
```
