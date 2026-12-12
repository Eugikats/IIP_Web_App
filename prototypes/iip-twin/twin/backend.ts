import { prepare } from "./domain";
// Answers the portal's /api calls in the browser. Actions the twin understands are in actions.ts. Anything else
// is read from the records, or applied to them in a plain way, and anything it cannot do is written to the
// activity list so it is never silently pretended.
import { db, load, note, put, patch, remove, save, uid, now } from "./store";
import { actions, documentContent } from "./actions";

export { useVersion } from "./store";

export type Reply = { status: number; body?: unknown; blob?: Blob };
export const json = (body: unknown, status = 200): Reply => ({ status, body });
export const fail = (message: string, status = 400): Reply => ({ status, body: { message } });

export type Request_ = { method: string; path: string; query: URLSearchParams; body: any; params: string[] };

async function readBody(body: unknown): Promise<any> {
  if (body == null) return {};
  if (body instanceof FormData) {
    const out: Record<string, any> = {};
    for (const [k, v] of body.entries()) out[k] = v;
    return out;
  }
  if (typeof body === "string") { try { return JSON.parse(body); } catch { return body; } }
  return body;
}

const ID = /^[0-9a-f]{8}-[0-9a-f-]{27}$/;
const idOf = (item: any) => item && typeof item === "object" ? Object.entries(item).find(([k, v]) => /(^id|Id)$/.test(k) && typeof v === "string")?.[0] : undefined;

function generic(method: string, path: string, body: any): Reply {
  const parts = path.split("/");
  const last = parts[parts.length - 1];
  const parent = parts.slice(0, -1).join("/");
  if (method === "DELETE") {
    if (db[parent] && Array.isArray(db[parent].b)) patch(parent, (list) => list.filter((x: any) => !Object.values(x).includes(last)));
    else if (db[path]) remove(path);
    else return missing(method, path);
    return json({});
  }
  if (db[path] && !Array.isArray(db[path].b) && typeof db[path].b === "object" && typeof body === "object") {
    patch(path, (current) => ({ ...current, ...body, updatedAt: now() }));
    return json(db[path].b);
  }
  if (db[path] && Array.isArray(db[path].b) && method === "POST") {
    const sample = db[path].b[0];
    const key = idOf(sample) ?? "id";
    const item = { ...(sample ? Object.fromEntries(Object.keys(sample).map((k) => [k, Array.isArray(sample[k]) ? [] : null])) : {}), ...body, [key]: uid(), createdAt: now(), updatedAt: now() };
    patch(path, (list) => [item, ...list]);
    return json(item, 201);
  }
  // One item of a recorded list, such as PUT /products/{id}.
  if (ID.test(last) && db[parent] && Array.isArray(db[parent].b)) {
    let found: any;
    patch(parent, (list) => list.map((x: any) => (Object.values(x).includes(last) ? (found = { ...x, ...body, updatedAt: now() }) : x)));
    if (found) return json(found);
  }
  return missing(method, path);
}

function missing(method: string, path: string): Reply {
  note(`Not built in the twin yet: ${method} ${path.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "(id)")}`, "missing");
  return fail("This action is not built in the twin yet. Tell Claude what it should do and it will be added.", 501);
}

export async function handle(method: string, url: string, rawBody: unknown): Promise<Reply> {
  const u = new URL(url, "http://twin");
  const path = u.pathname.replace(/\/+$/, "");
  const body = await readBody(rawBody);
  if (method === "GET") {
    const content = documentContent(path, u.searchParams);
    if (content) return content;
  }
  for (const [m, pattern, run] of actions) {
    const match = m === method && path.match(pattern);
    if (match) {
      const reply = await run({ method, path, query: u.searchParams, body, params: match.slice(1) });
      if (reply) { if (method !== "GET") save(); return reply; }
    }
  }
  if (method === "GET") {
    const hit = db[path + u.search] ?? db[path] ?? db[Object.keys(db).find((k) => k.startsWith(path + "?")) ?? ""];
    return hit ? { status: hit.s, body: hit.b } : fail("Nothing is recorded here yet.", 404);
  }
  const reply = generic(method, path, body);
  if (reply.status < 400) { save(); note(`${method} ${path.split("/").slice(3).join("/").replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "(id)")} applied to the records`); }
  return reply;
}

const toResponse = (r: Reply) =>
  r.blob
    ? new Response(r.blob, { status: r.status, headers: { "Content-Type": r.blob.type } })
    : new Response(r.status === 204 ? null : JSON.stringify(r.body ?? {}), { status: r.status, headers: { "Content-Type": "application/json" } });

const isApi = (url: string) => /^(https?:\/\/[^/]+)?\/api\//.test(url);

export async function startBackend() {
  if ((window as any).__IIP_RECORD) return; // tools/record.mjs talks to the real mock API
  await load();
  prepare();
  const realFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.startsWith("data:") || url.startsWith("blob:") || !isApi(url)) return realFetch(input, init);
    const request = input instanceof Request ? input : null;
    const body = init?.body ?? (request && request.method !== "GET" ? await request.clone().text() : undefined);
    await new Promise((r) => setTimeout(r, 120));
    return toResponse(await handle((init?.method ?? request?.method ?? "GET").toUpperCase(), url, body));
  };

  // Uploads use XMLHttpRequest so that they can show progress.
  const Real = window.XMLHttpRequest;
  window.XMLHttpRequest = function TwinRequest(this: any) {
    const real = new Real();
    let method = "GET";
    let target = "";
    const fake: any = {
      upload: {}, status: 0, readyState: 0, responseText: "", response: "", timeout: 0, withCredentials: false, responseType: "",
      open(m: string, url: string) { method = m.toUpperCase(); target = url; if (!isApi(url)) real.open(m, url); },
      setRequestHeader(k: string, v: string) { if (!isApi(target)) real.setRequestHeader(k, v); },
      getResponseHeader: (k: string) => (k.toLowerCase() === "content-type" ? "application/json" : null),
      getAllResponseHeaders: () => "content-type: application/json",
      abort() { fake.onabort?.(); },
      addEventListener(type: string, fn: any) { fake[`on${type}`] = fn; },
      send(body: any) {
        if (!isApi(target)) {
          real.onload = () => { Object.assign(fake, { status: real.status, readyState: 4, responseText: real.responseText, response: real.response }); fake.onload?.(); };
          real.onerror = () => fake.onerror?.();
          real.send(body);
          return;
        }
        void (async () => {
          fake.upload.onprogress?.({ lengthComputable: true, loaded: 40, total: 100 });
          await new Promise((r) => setTimeout(r, 350));
          fake.upload.onprogress?.({ lengthComputable: true, loaded: 100, total: 100 });
          const reply = await handle(method, target, body);
          fake.status = reply.status;
          fake.readyState = 4;
          fake.responseText = JSON.stringify(reply.body ?? {});
          fake.response = fake.responseType === "json" ? reply.body : fake.responseText;
          fake.onreadystatechange?.();
          fake.onload?.();
          fake.onloadend?.();
        })();
      },
    };
    return fake;
  } as any;
}
