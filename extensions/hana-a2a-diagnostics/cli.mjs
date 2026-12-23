// SPDX-License-Identifier: Apache-2.0
import { diagnose } from "./adapter.mjs";
import { fixtureProvider, sampleClock } from "./fixtures.mjs";
import { stdin, stdout } from "node:process";
let bytes = 0;
const chunks = [];
for await (const chunk of stdin) {
  bytes += chunk.length;
  if (bytes > 16384) {
    stdout.write(JSON.stringify({ correlationId: null, status: "REJECTED", reasons: ["INPUT_TOO_LARGE"], execution: "none", failoverAuthorization: false }) + "\n");
    process.exit(2);
  }
  chunks.push(chunk);
}
let request;
try { request = JSON.parse(Buffer.concat(chunks).toString("utf8")); }
catch { request = null; }
const response = diagnose(request, { provider: fixtureProvider, now: sampleClock });
stdout.write(JSON.stringify(response, null, 2) + "\n");
process.exitCode = response.status === "NO_CONCERN_OBSERVED" ? 0 : response.status === "REJECTED" ? 2 : 1;
