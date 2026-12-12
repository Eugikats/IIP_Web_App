// Fetches the per-claim answers that a screen asks for late, for every claim, and adds them to data/fixtures.json.
import fs from "node:fs";
import path from "node:path";
import { here } from "./serve.mjs";
const headers = { "X-Tenant-Id": "tenant-demo", "X-Workspace-Id": "workspace-operations", "x-demo-role": "Admin", "x-demo-user-id": "local-admin", "X-User-Id": "local-admin" };
const file = path.join(here, "data/fixtures.json");
const fx = JSON.parse(fs.readFileSync(file, "utf8"));
const patterns = ["/api/v1/cases/{c}/product-stages", "/api/v1/document-types/upload-options?caseId={c}", "/api/v1/cases/{c}/assessment", "/api/v1/cases/{c}/fields", "/api/v1/cases/{c}/authenticity", "/api/v1/cases/{c}/field-proposals", "/api/v1/cases/{c}/privacy-consent", "/api/v1/cases/{c}/status-options", "/api/v1/compliance/cases/{c}/claims-pack/history", "/api/v1/cases/{c}/claim-link", "/api/v1/cases/{c}/summary"];
let added = 0;
for (const claim of fx["/api/v1/claims"].b) {
  await Promise.all(patterns.map(async (p) => {
    const key = p.replace("{c}", claim.claimId);
    const r = await fetch("http://localhost:5167" + key, { headers });
    if (!(r.headers.get("content-type") || "").includes("json") || r.status >= 500) return;
    fx[key] = { s: r.status, b: await r.json() };
    added++;
  }));
}
fs.writeFileSync(file, JSON.stringify(fx));
console.log("added", added);
const c = fx["/api/v1/claims"].b.find((x) => x.status === "ReadyForReview").claimId;
for (const p of patterns) console.log(p.split("/{c}").pop(), JSON.stringify(fx[p.replace("{c}", c)]).slice(0, 420));
