"use client";

import { apiBaseUrl, scopedHeaders } from "@/lib/config";

export type CampaignStatus = "Draft" | "Sending" | "Paused" | "Completed" | "Cancelled";
export type RecipientStatus = "Pending" | "Sent" | "Delivered" | "Read" | "Failed" | "Skipped";

export type CampaignValueSource = { kind: "Column" | "Text"; value: string };

export type CampaignCounts = {
  total: number;
  pending: number;
  sent: number;
  delivered: number;
  read: number;
  failed: number;
  skipped: number;
  replied: number;
  attempted: number;
};

export type Campaign = {
  id: string;
  name: string;
  templateName: string;
  templateLanguage: string;
  status: CampaignStatus;
  note: string | null;
  nextSendAt: string | null;
  consentBasis: string;
  values: CampaignValueSource[];
  counts: CampaignCounts;
  createdBy: string;
  createdAt: string;
  startedBy: string | null;
  startedAt: string | null;
  completedAt: string | null;
  sourceFileName: string | null;
};

export type CampaignRecipient = {
  index: number;
  name: string;
  phone: string;
  status: RecipientStatus;
  reason: string | null;
  replied: boolean;
  updatedAt: string | null;
  attributes: Record<string, string>;
};

export type CampaignDetail = { campaign: Campaign; total: number; recipients: CampaignRecipient[] };
export type CampaignPreviewItem = { recipient: string; phone: string; text: string; skipped: boolean; reason: string | null };
export type CampaignTestResult = { sent: boolean; state: string; reason: string | null; text: string | null };

export type CampaignInput = {
  name: string;
  templateName: string;
  templateLanguage: string;
  values: CampaignValueSource[];
  consentBasis: string;
  sourceFileName: string | null;
  rows: { name: string; phone: string; attributes: Record<string, string> }[];
};

export type CampaignResult<T> = { ok: true; value: T } | { ok: false; error: string };

const NETWORK: CampaignResult<never> = { ok: false, error: "The service could not be reached. Check your connection and try again." };
const base = (role: string) => ({ "Content-Type": "application/json", ...scopedHeaders(role, "") });
const root = `${apiBaseUrl}/api/v1/campaigns`;

async function failure(response: Response, fallback: string): Promise<CampaignResult<never>> {
  try {
    const payload = (await response.json()) as { detail?: string; message?: string; errors?: Record<string, string[]> };
    const first = payload.errors ? Object.values(payload.errors).flat()[0] : null;
    return { ok: false, error: payload.detail || payload.message || first || fallback };
  } catch {
    return { ok: false, error: fallback };
  }
}

async function call<T>(role: string, url: string, init: RequestInit, fallback: string): Promise<CampaignResult<T>> {
  try {
    const response = await fetch(url, { ...init, headers: base(role) });
    return response.ok ? { ok: true, value: (await response.json()) as T } : failure(response, fallback);
  } catch {
    return NETWORK;
  }
}

export const listCampaigns = (role: string) => call<Campaign[]>(role, root, {}, "The campaigns could not be loaded.");

export const getCampaign = (role: string, id: string, options: { refresh?: boolean; status?: RecipientStatus | "All"; skip?: number; take?: number } = {}) => {
  const query = new URLSearchParams();
  if (options.refresh) query.set("refresh", "true");
  if (options.status && options.status !== "All") query.set("status", options.status);
  query.set("skip", String(options.skip ?? 0));
  query.set("take", String(options.take ?? 50));
  return call<CampaignDetail>(role, `${root}/${encodeURIComponent(id)}?${query}`, {}, "The campaign could not be loaded.");
};

export const createCampaign = (role: string, input: CampaignInput) =>
  call<Campaign>(role, root, { method: "POST", body: JSON.stringify(input) }, "The campaign could not be saved.");

export const previewCampaign = (role: string, id: string) =>
  call<CampaignPreviewItem[]>(role, `${root}/${encodeURIComponent(id)}/preview?take=5`, {}, "The preview could not be made.");

export const testCampaign = (role: string, id: string, phone: string) =>
  call<CampaignTestResult>(role, `${root}/${encodeURIComponent(id)}/test`, { method: "POST", body: JSON.stringify({ phone }) }, "The test message could not be sent.");

export const campaignAction = (role: string, id: string, action: "start" | "pause" | "cancel") =>
  call<Campaign>(role, `${root}/${encodeURIComponent(id)}/${action}`, { method: "POST" }, "That could not be done just now.");
