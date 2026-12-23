// SPDX-License-Identifier: Apache-2.0
const safeId = value => typeof value === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(value);
const isSeconds = value => Number.isFinite(value) && value >= 0;
const safeSite = value => typeof value === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(value);
const isoUtc = value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(value);
const validRole = value => ["PRIMARY", "SECONDARY"].includes(value);
const allowedKeys = new Set(["correlationId", "intent", "scenario"]);

function result(correlationId, status, reasons, evidence = null) {
  return {
    correlationId, status, reasons, evidence,
    source: "synthetic-fixture",
    execution: "none",
    failoverAuthorization: false
  };
}

/**
 * Offline diagnostic core. provider is an in-memory fixture lookup.
 * No network, shell or mutation hooks are available.
 */
export function diagnose(request, { provider, now }) {
  const id = safeId(request?.correlationId) ? request.correlationId : null;
  if (!request || typeof request !== "object" || Array.isArray(request) || !id) {
    return result(id, "REJECTED", ["INVALID_REQUEST"]);
  }
  // Fail closed: explicit allow-list, not natural language parsing.
  if (request.intent !== "inspect_replication") {
    return result(id, "REJECTED", ["INTENT_NOT_READ_ONLY"]);
  }
  if (!Object.keys(request).every(key => allowedKeys.has(key)) || !safeId(request.scenario)) {
    return result(id, "REJECTED", ["INVALID_REQUEST"]);
  }
  let snapshot, current;
  try {
    snapshot = provider(request.scenario);
    current = now();
  } catch {
    return result(id, "UNKNOWN", ["EVIDENCE_UNAVAILABLE"]);
  }
  if (!snapshot) return result(id, "UNKNOWN", ["EVIDENCE_UNAVAILABLE"]);
  const captured = isoUtc(snapshot.capturedAt) ? Date.parse(snapshot.capturedAt) : NaN;
  if (!Number.isFinite(current) || !Number.isFinite(captured) ||
      new Date(captured).toISOString() !== snapshot.capturedAt.replace("Z", ".000Z") ||
      !isSeconds(snapshot.maxAgeSeconds)) {
    return result(id, "UNKNOWN", ["INVALID_EVIDENCE_TIME"]);
  }
  const age = (current - captured) / 1000;
  if (age < 0 || age > snapshot.maxAgeSeconds) {
    return result(id, "UNKNOWN", [age < 0 ? "FUTURE_EVIDENCE" : "STALE_EVIDENCE"]);
  }

  const evidence = {
    ageSeconds: age,
    primaryRole: validRole(snapshot.primaryRole) ? snapshot.primaryRole : null,
    secondaryRole: validRole(snapshot.secondaryRole) ? snapshot.secondaryRole : null,
    replicationStatus: ["ACTIVE", "INACTIVE", "ERROR"].includes(snapshot.replicationStatus)
      ? snapshot.replicationStatus : null,
    lagSeconds: isSeconds(snapshot.lagSeconds) ? snapshot.lagSeconds : null,
    maxLagSeconds: isSeconds(snapshot.maxLagSeconds) ? snapshot.maxLagSeconds : null
  };
  const unknown = [], concerns = [];
  if (!safeSite(snapshot.primary) || !safeSite(snapshot.secondary)) unknown.push("MISSING_SITE_IDENTITY");
  else if (snapshot.primary === snapshot.secondary) concerns.push("SITE_IDENTITY_CONFLICT");
  if (!evidence.primaryRole || !evidence.secondaryRole) unknown.push("ROLE_UNAVAILABLE");
  else if (evidence.primaryRole !== "PRIMARY" || evidence.secondaryRole !== "SECONDARY")
    concerns.push("ROLE_CONFLICT");
  if (!evidence.replicationStatus) unknown.push("REPLICATION_STATUS_UNAVAILABLE");
  else if (evidence.replicationStatus !== "ACTIVE") concerns.push("REPLICATION_NOT_ACTIVE");
  if (evidence.lagSeconds === null || evidence.maxLagSeconds === null) unknown.push("LAG_UNAVAILABLE");
  else if (evidence.lagSeconds > evidence.maxLagSeconds) concerns.push("LAG_THRESHOLD_EXCEEDED");
  if (concerns.length) return result(id, "CONCERN", [...concerns, ...unknown], evidence);
  if (unknown.length) return result(id, "UNKNOWN", unknown, evidence);
  return result(id, "NO_CONCERN_OBSERVED", ["FIXTURE_CHECKS_PASSED"], evidence);
}
