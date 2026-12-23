# Offline HANA replication diagnostic adapter prototype

**Provenance:** AI-assisted extension prepared for the repository owner's review. It is separate from the original SAP sample [btp-joule-a2a-pro-code-agent](https://github.com/SAP-samples/btp-joule-a2a-pro-code-agent), upstream snapshot `28a28833feea0a7333c343f093f11e37ec21f36d`. Original authorship, notices, license and upstream code remain intact. The new files use Apache-2.0 (see the repository LICENSE). This prototype and its synthetic tests are not evidence of independent human authorship, production deployment, an SAP certification, peer review or business impact.

## Purpose and boundary

A diagnostic agent should return structured evidence before anyone considers a change. This dependency-free Node.js 24 prototype receives a small JSON request, looks up an immutable synthetic fixture, evaluates the observation and returns reason codes with a correlation ID. It does not call HANA, Pacemaker, BTP, Joule, an LLM or even the network. It never executes a command, makes a change or authorizes failover.

```
A2A/agent tool caller (future integration)
             |
         strict input gate
             |
     in-memory evidence provider
             |
       deterministic evaluator
             |
    structured diagnostic response
             |
  human operator review (no action path)
```

This is a standalone adapter core, **not an A2A server, protocol-conformance test or Joule integration**.

## Run locally

With Node.js 24 (the upstream agent's documented Node major version), from this directory:

```sh
node --test adapter.test.mjs
printf '%s' '{"correlationId":"demo-001","intent":"inspect_replication","scenario":"healthy"}' | node cli.mjs
```

No installation, SAP account, environment variables or credentials are needed. For Windows PowerShell:

```powershell
'{"correlationId":"demo-001","intent":"inspect_replication","scenario":"healthy"}' | node cli.mjs
```

### Request and response

Required keys only: `correlationId` (1–64 ASCII letters, digits, underscores or hyphens), `intent` (exactly `inspect_replication`) and `scenario` (same identifier restrictions). Unsupported intents and additional keys are rejected without reading the fixture. The CLI limits input to 16 KiB.

Example response (healthy, with intentionally fixed synthetic clock):

```json
{
  "correlationId": "demo-001",
  "status": "NO_CONCERN_OBSERVED",
  "reasons": ["FIXTURE_CHECKS_PASSED"],
  "evidence": {
    "ageSeconds": 20,
    "primaryRole": "PRIMARY",
    "secondaryRole": "SECONDARY",
    "replicationStatus": "ACTIVE",
    "lagSeconds": 8,
    "maxLagSeconds": 30
  },
  "source": "synthetic-fixture",
  "execution": "none",
  "failoverAuthorization": false
}
```

| Fixture | Outcome | Reason |
|---|---|---|
| healthy | NO_CONCERN_OBSERVED | Fixture checks passed |
| degraded | CONCERN | Lag exceeds example threshold |
| stale | UNKNOWN | Stale evidence cannot establish current state |
| incomplete | UNKNOWN | Missing lag evidence |
| conflicting | CONCERN | Reported primary/secondary role conflict |

A concern takes precedence over incomplete fields, but both are reported in the reasons. Stale or future evidence produces UNKNOWN before classification. The example time and thresholds are deliberately synthetic and should not be treated as production recommendations. No observed concern does **not** establish health or failover readiness. Exit codes: 0 no concern observed, 1 concern or unknown, 2 rejected.

## Upstream integration seam (not implemented)

The imported upstream sample's [agent setup guide](../../a2a-agent/README.md) describes A2A JSON-RPC transport, CAP request handling, an executor, and tools registered in [srv/tools/tools.ts](../../a2a-agent/pro-code-agent/agent/srv/tools/tools.ts). [CustomRequestHandler.ts](../../a2a-agent/pro-code-agent/agent/srv/CustomRequestHandler.ts) validates push notification destinations before delegation.

For a future separate change, expose only the narrow inspection operation as a tool in that registry and map the authenticated request's trace identifier to this adapter's correlation ID. Do not route natural-language free text to arbitrary commands. Keep authorization, tenant isolation, trusted clock and evidence provenance at the boundary and preserve upstream push URL validation. Replace synthetic fixtures with a separately designed authorized, read-only evidence provider. Do not register a mutating tool alongside this diagnostic core. A schema/contract and A2A integration tests would be required to make claims about interoperability; this extension intentionally does not touch the upstream sales-order example.

## Actual verification and limitations

Local Node.js v24.24.0: `node --test adapter.test.mjs` executed 11 tests, all passed. The standalone CLI was invoked and emitted the structured healthy response above. Tests include stale/future observation timestamps, missing evidence, role conflict, lag limits, mutation rejection, provider errors, invalid JSON and oversized CLI input. No service was deployed or contacted. HANA replication state, cluster quorum/fencing, data-loss objectives, workload recovery, authorization, and A2A/Joule interoperability are not validated by these tests. Work with the owner to review, refine and test real requirements before considering broader use.
