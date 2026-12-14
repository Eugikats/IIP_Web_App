// A customer sends a real file in the WhatsApp simulator: it goes onto the claim as the next document asked for, and how
// the file was made is checked on the way in.
import * as d from "../domain";
import { refreshScreens, save } from "../store";
import { chatFor, receive } from "../whatsapp";
import { inspect } from "./forensics";
import { attach } from "./fraud";
import { needsForm } from "./form";
import { readFile } from "./readfile";

/** The file as a picture, so it can be shown: the first page of a PDF, or the picture itself. */
async function pictureOf(file: File): Promise<string | null> {
  if (file.type.startsWith("image/")) return URL.createObjectURL(file);
  try {
    const pdfjs = await import("pdfjs-dist");
    (globalThis as any).pdfjsWorker ??= await import("pdfjs-dist/build/pdf.worker.min.mjs" as string);
    const page = await (await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise).getPage(1);
    const viewport = page.getViewport({ scale: 1.4 });
    const canvas = Object.assign(document.createElement("canvas"), { width: viewport.width, height: viewport.height });
    await page.render({ canvas, viewport } as any).promise;
    return canvas.toDataURL("image/jpeg", 0.85);
  } catch { return null; }
}

export async function sendFile(phone: string, file: File) {
  const id = chatFor(phone).state.claimId;
  if (!id) return;
  const next = d.missingDocuments(id).find((m) => !(m.documentType === "ClaimForm" && needsForm(id)));
  const verdict = await inspect(file, d.claim(id).incidentDate, `claim ${d.ref(id)}`);
  const picture = await pictureOf(file);
  const before = new Set(d.docsOf(id).map((x) => x.documentId));
  await receive(phone, { doc: { type: next?.documentType ?? "PhotoEvidence", label: file.name } });
  const added = d.docsOf(id).find((x) => !before.has(x.documentId));
  if (!added) return;
  added.originalFileName = file.name;
  // The total printed on a real estimate or bill replaces the made-up one.
  const text = /\.pdf$/i.test(file.name) ? await readFile(file).catch(() => "") : "";
  const total = text.match(/total[^\d\n]{0,24}(\d[\d,]{5,})/i)?.[1];
  const amount = added.fields?.find((f: any) => f.name === "amount");
  if (total && amount) Object.assign(amount, { extractedValue: `UGX ${total}`, effectiveValue: `UGX ${total}` });
  if (picture) d.pictures.set(added.documentId, picture);
  attach(id, added.documentId, verdict);
  save();
  refreshScreens();
}
