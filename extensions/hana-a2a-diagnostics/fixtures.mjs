// SPDX-License-Identifier: Apache-2.0
// Synthetic examples, not observations of SAP infrastructure.
const baseline = {
  capturedAt: "2030-01-01T00:00:00Z",
  primary: "site-a", secondary: "site-b",
  primaryRole: "PRIMARY", secondaryRole: "SECONDARY",
  replicationStatus: "ACTIVE", lagSeconds: 8,
  maxLagSeconds: 30, maxAgeSeconds: 60
};
export const fixtures = Object.freeze({
  healthy: Object.freeze({ ...baseline }),
  degraded: Object.freeze({ ...baseline, lagSeconds: 90 }),
  stale: Object.freeze({ ...baseline, capturedAt: "2029-12-31T23:55:00Z" }),
  incomplete: Object.freeze({ ...baseline, lagSeconds: null }),
  conflicting: Object.freeze({ ...baseline, secondaryRole: "PRIMARY" })
});
export const sampleClock = () => Date.parse("2030-01-01T00:00:20Z");
export function fixtureProvider(scenario) {
  if (!Object.hasOwn(fixtures, scenario)) return null;
  return fixtures[scenario];
}
