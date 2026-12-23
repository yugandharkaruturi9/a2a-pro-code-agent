// SPDX-License-Identifier: Apache-2.0
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { diagnose } from "./adapter.mjs";
import { fixtureProvider, fixtures, sampleClock } from "./fixtures.mjs";
const request = scenario => ({ correlationId: "case-001", intent: "inspect_replication", scenario });
const run = scenario => diagnose(request(scenario), { provider: fixtureProvider, now: sampleClock });
test("normal fixture: no concern observed, not failover authorization", () => {
  const r = run("healthy");
  assert.equal(r.correlationId, "case-001");
  assert.equal(r.status, "NO_CONCERN_OBSERVED");
  assert.equal(r.evidence.lagSeconds, 8);
  assert.equal(r.failoverAuthorization, false);
});
test("lag concern", () => assert.ok(run("degraded").reasons.includes("LAG_THRESHOLD_EXCEEDED")));
test("stale data", () => assert.deepEqual(run("stale").reasons, ["STALE_EVIDENCE"]));
test("missing lag", () => assert.equal(run("incomplete").status, "UNKNOWN"));
test("conflicting roles", () => assert.ok(run("conflicting").reasons.includes("ROLE_CONFLICT")));
test("unknown fixture", () => assert.equal(run("missing").status, "UNKNOWN"));
test("mutation, malformed requests and unexpected fields fail before reading", () => {
  const provider = () => { assert.fail("provider must not run"); };
  const deps = { provider, now: sampleClock };
  for (const req of [
    { ...request("healthy"), intent: "failover" },
    { ...request("healthy"), intent: "execute_shell" },
    { ...request("healthy"), intent: "promote_secondary" },
    { ...request("healthy"), command: "unexpected" },
    { ...request("healthy"), correlationId: "../bad" },
    null
  ]) assert.equal(diagnose(req, deps).status, "REJECTED");
});
test("future, invalid calendar timestamp, provider error fail closed", () => {
  for (const capturedAt of ["2030-01-01T00:00:21Z", "2030-02-31T00:00:00Z"]) {
    const r = diagnose(request("healthy"), { provider: () => ({ ...fixtures.healthy, capturedAt }), now: sampleClock });
    assert.equal(r.status, "UNKNOWN");
  }
  const r = diagnose(request("healthy"), { provider: () => { throw new Error("private detail"); }, now: sampleClock });
  assert.deepEqual(r.reasons, ["EVIDENCE_UNAVAILABLE"]);
});
test("threshold boundary passes; zero lag is valid", () => {
  for (const lagSeconds of [0, 30]) {
    const r = diagnose(request("healthy"), { provider: () => ({ ...fixtures.healthy, lagSeconds }), now: sampleClock });
    assert.equal(r.status, "NO_CONCERN_OBSERVED");
  }
});
test("concern and missing evidence are both surfaced", () => {
  const r = diagnose(request("healthy"), { provider: () => ({ ...fixtures.healthy, lagSeconds: null, replicationStatus: "ERROR" }), now: sampleClock });
  assert.equal(r.status, "CONCERN");
  assert.deepEqual(r.reasons, ["REPLICATION_NOT_ACTIVE", "LAG_UNAVAILABLE"]);
});
test("CLI cases, exit statuses and malformed JSON", () => {
  const cli = fileURLToPath(new URL("./cli.mjs", import.meta.url));
  for (const [input, code, status] of [
    [JSON.stringify(request("healthy")), 0, "NO_CONCERN_OBSERVED"],
    [JSON.stringify(request("degraded")), 1, "CONCERN"],
    [JSON.stringify(request("incomplete")), 1, "UNKNOWN"],
    [JSON.stringify({ ...request("healthy"), intent: "takeover" }), 2, "REJECTED"],
    ["{", 2, "REJECTED"],
    ["x".repeat(17000), 2, "REJECTED"]
  ]) {
    const p = spawnSync(process.execPath, [cli], { input, encoding: "utf8" });
    assert.equal(p.status, code);
    assert.equal(JSON.parse(p.stdout).status, status);
  }
});
