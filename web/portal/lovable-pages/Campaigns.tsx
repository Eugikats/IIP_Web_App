"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Plus, Upload } from "lucide-react";
import { GlassCard, SectionHeader } from "@/components/iip/Primitives";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select, Textarea } from "@/components/ui/Input";
import { StatusPill, type PillTone } from "@/components/ui/StatusPill";
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from "@/components/ui/Table";
import { EmptyStateSurface, ErrorStateSurface, LoadingSkeleton } from "@/components/ui/StateSurfaces";
import { useUI } from "@/context/UIStateContext";
import { readListFile } from "@/lib/acquisition/readSpreadsheet";
import {
  campaignAction,
  createCampaign,
  getCampaign,
  listCampaigns,
  previewCampaign,
  testCampaign,
  type Campaign,
  type CampaignDetail,
  type CampaignPreviewItem,
  type CampaignStatus,
  type CampaignValueSource,
  type RecipientStatus,
} from "@/lib/campaigns";
import { formatDateTime } from "@/lib/format";
import { listTemplates, previewOf, type MessageTemplate } from "@/lib/templates";

const CAMPAIGN_STATUS: Record<CampaignStatus, { label: string; tone: PillTone }> = {
  Draft: { label: "Ready to approve", tone: "neutral" },
  Sending: { label: "Sending", tone: "info" },
  Paused: { label: "Paused", tone: "warning" },
  Completed: { label: "Finished", tone: "success" },
  Cancelled: { label: "Cancelled", tone: "neutral" },
};

const RECIPIENT_STATUS: Record<RecipientStatus, { label: string; tone: PillTone }> = {
  Pending: { label: "Waiting", tone: "neutral" },
  Sent: { label: "Sent", tone: "info" },
  Delivered: { label: "Delivered", tone: "success" },
  Read: { label: "Read", tone: "success" },
  Failed: { label: "Failed", tone: "danger" },
  Skipped: { label: "Left out", tone: "warning" },
};

type View = { kind: "list" } | { kind: "new" } | { kind: "detail"; id: string };

export default function Campaigns() {
  const { roleDef } = useUI();
  const role = roleDef.key;
  const [view, setView] = useState<View>({ kind: "list" });

  return (
    <>
      <SectionHeader
        eyebrow="Customers · Communications"
        title="Campaigns"
        sub="Send an approved WhatsApp template to a list of people. You upload the list, check the words, test them on your own phone and approve. Kato then sends them a few at a time and answers anyone who replies."
      />
      {view.kind === "list" && <CampaignList role={role} onOpen={(id) => setView({ kind: "detail", id })} onNew={() => setView({ kind: "new" })} />}
      {view.kind === "new" && <NewCampaign role={role} onCancel={() => setView({ kind: "list" })} onCreated={(id) => setView({ kind: "detail", id })} />}
      {view.kind === "detail" && <CampaignView key={view.id} role={role} id={view.id} onBack={() => setView({ kind: "list" })} />}
    </>
  );
}

function CampaignList({ role, onOpen, onNew }: { role: string; onOpen: (id: string) => void; onNew: () => void }) {
  const [campaigns, setCampaigns] = useState<Campaign[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    const result = await listCampaigns(role);
    if (!result.ok) {
      setCampaigns(null);
      setError(result.error);
      return;
    }
    setCampaigns(result.value);
  }, [role]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <>
      {campaigns && campaigns.length > 0 && (
        <div className="mb-3 flex justify-end">
          <Button variant="primary" icon={<Plus className="h-4 w-4" aria-hidden="true" />} onClick={onNew}>
            New campaign
          </Button>
        </div>
      )}

      {!campaigns && !error && (
        <GlassCard>
          <LoadingSkeleton rows={4} />
        </GlassCard>
      )}
      {error && (
        <GlassCard>
          <ErrorStateSurface title="The campaigns could not be loaded" message={error} onRetry={() => void load()} />
        </GlassCard>
      )}
      {campaigns && campaigns.length === 0 && (
        <GlassCard>
          <EmptyStateSurface
            title="No campaigns yet"
            message="A campaign sends one approved template to everyone on a list you upload. Start with a spreadsheet of names and phone numbers."
            action={{ label: "New campaign", onClick: onNew }}
          />
        </GlassCard>
      )}
      {campaigns && campaigns.length > 0 && (
        <Table label="Campaigns">
          <TableHead>
            <tr>
              <TableHeaderCell>Campaign</TableHeaderCell>
              <TableHeaderCell>Status</TableHeaderCell>
              <TableHeaderCell numeric>People</TableHeaderCell>
              <TableHeaderCell numeric>Delivered</TableHeaderCell>
              <TableHeaderCell numeric>Replied</TableHeaderCell>
              <TableHeaderCell>Created</TableHeaderCell>
            </tr>
          </TableHead>
          <TableBody>
            {campaigns.map((campaign) => (
              <TableRow key={campaign.id}>
                <TableCell>
                  <button type="button" onClick={() => onOpen(campaign.id)} className="dls-focus-outline text-left">
                    <span className="block font-semibold text-dls-text-primary">{campaign.name}</span>
                    <span className="block font-mono text-[12px] text-dls-text-muted">{campaign.templateName}</span>
                  </button>
                </TableCell>
                <TableCell>
                  <StatusPill tone={CAMPAIGN_STATUS[campaign.status].tone} label={CAMPAIGN_STATUS[campaign.status].label} />
                </TableCell>
                <TableCell numeric>{campaign.counts.total}</TableCell>
                <TableCell numeric>{campaign.counts.delivered + campaign.counts.read}</TableCell>
                <TableCell numeric>{campaign.counts.replied}</TableCell>
                <TableCell>{formatDateTime(campaign.createdAt)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// New campaign: list, template, values, consent. Nothing is sent from here; saving only checks and keeps the campaign.
// ---------------------------------------------------------------------------------------------------------------------

type ParsedList = { fileName: string; headers: string[]; rows: string[][] };

const norm = (heading: string) => heading.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

function guessPhone(headers: string[]): number {
  return headers.findIndex((heading) => ["phone", "mobile", "msisdn", "tel", "contact", "whatsapp"].some((hint) => norm(heading).includes(hint)));
}

function guessName(headers: string[]): number {
  const exact = headers.findIndex((heading) => ["name", "full name", "customer name", "client name"].includes(norm(heading)));
  if (exact >= 0) return exact;
  return headers.findIndex((heading) => {
    const words = norm(heading).split(" ");
    return words.includes("name") && !words.some((word) => ["id", "no", "number", "ref", "code"].includes(word));
  });
}

function NewCampaign({ role, onCancel, onCreated }: { role: string; onCancel: () => void; onCreated: (id: string) => void }) {
  const [list, setList] = useState<ParsedList | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [nameColumn, setNameColumn] = useState(-1);
  const [phoneColumn, setPhoneColumn] = useState(-1);
  const [templates, setTemplates] = useState<MessageTemplate[] | null>(null);
  const [templatesError, setTemplatesError] = useState<string | null>(null);
  const [templateKey, setTemplateKey] = useState("");
  const [sources, setSources] = useState<{ kind: "Column" | "Text"; value: string }[]>([]);
  const [campaignName, setCampaignName] = useState("");
  const [consent, setConsent] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let live = true;
    void listTemplates(role).then((result) => {
      if (!live) return;
      if (result.ok) setTemplates(result.value.filter((template) => template.isSendable));
      else setTemplatesError(result.error);
    });
    return () => {
      live = false;
    };
  }, [role]);

  const template = templates?.find((item) => `${item.name}:${item.language}` === templateKey) ?? null;

  function chooseTemplate(key: string, headers: string[] | undefined = list?.headers) {
    setTemplateKey(key);
    const chosen = templates?.find((item) => `${item.name}:${item.language}` === key);
    if (!chosen) {
      setSources([]);
      return;
    }
    // A value named like a column (customer_name and a "Customer name" column) is joined up without asking.
    setSources(
      chosen.parameters.map((parameter) => {
        const match = (headers ?? []).find((heading) => norm(heading) === norm(parameter));
        return match ? { kind: "Column" as const, value: match } : { kind: "Column" as const, value: "" };
      }),
    );
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    setFileError(null);
    try {
      const rows = await readListFile(file);
      if (rows.length < 2) throw new Error("The file needs a heading row and at least one person.");
      const headers = rows[0].map((heading, index) => heading.trim() || `Column ${index + 1}`);
      setList({ fileName: file.name, headers, rows: rows.slice(1) });
      setNameColumn(guessName(headers));
      setPhoneColumn(guessPhone(headers));
      if (!campaignName) setCampaignName(file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "));
      if (templateKey) chooseTemplate(templateKey, headers);
    } catch (reason) {
      setList(null);
      setFileError(reason instanceof Error ? reason.message : "That file could not be read.");
    } finally {
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  const tooMany = (list?.rows.length ?? 0) > 5000;
  const valuesReady = template !== null && sources.length === template.parameters.length && sources.every((source) => source.value.trim().length > 0);
  const consentReady = consent.trim().length >= 20;
  const ready = list !== null && !tooMany && phoneColumn >= 0 && template !== null && valuesReady && consentReady && campaignName.trim().length > 0;

  const sample = useMemo(() => {
    if (!list || !template) return null;
    const row = list.rows[0] ?? [];
    const values = sources.map((source, index) => {
      const given = source.kind === "Text" ? source.value : source.value ? row[list.headers.indexOf(source.value)] ?? "" : "";
      return given.trim() || `[${template.parameters[index] ?? index + 1}]`;
    });
    return previewOf({ body: template.body, parameters: template.parameters, examples: values });
  }, [list, template, sources]);

  async function onSave() {
    if (!list || !template) return;
    setBusy(true);
    setError(null);
    const result = await createCampaign(role, {
      name: campaignName.trim(),
      templateName: template.name,
      templateLanguage: template.language,
      values: sources.map((source): CampaignValueSource => ({ kind: source.kind, value: source.value.trim() })),
      consentBasis: consent.trim(),
      sourceFileName: list.fileName,
      rows: list.rows.map((row) => ({
        name: nameColumn >= 0 ? (row[nameColumn] ?? "").trim() : "",
        phone: (row[phoneColumn] ?? "").trim(),
        attributes: Object.fromEntries(list.headers.map((heading, index) => [heading, (row[index] ?? "").trim()])),
      })),
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onCreated(result.value.id);
  }

  return (
    <div className="flex flex-col gap-4">
      <button type="button" onClick={onCancel} className="dls-focus-outline inline-flex w-fit items-center gap-1.5 text-[13px] text-dls-text-secondary hover:text-dls-text-primary">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> All campaigns
      </button>

      <GlassCard>
        <h2 className="text-[15px] font-bold text-dls-text-primary">1. Upload the people</h2>
        <p className="mt-1 text-[13px] text-dls-text-secondary">
          A CSV or Excel file with a heading row. One row per person: their name, their WhatsApp number with the country code, and any other columns the message may use, such as a product or a date. Up to 5,000 people. The file is read on this computer and nothing is saved until you press Save below.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <input ref={fileInput} type="file" accept=".csv,.xlsx" className="sr-only" aria-label="Choose the list of people" onChange={(event) => void onFile(event.target.files?.[0])} />
          <Button variant="secondary" icon={<Upload className="h-4 w-4" aria-hidden="true" />} onClick={() => fileInput.current?.click()}>
            {list ? "Choose another file" : "Choose a file"}
          </Button>
          {list && <span className="text-[13px] text-dls-text-secondary">{list.fileName}: {list.rows.length} {list.rows.length === 1 ? "person" : "people"}</span>}
        </div>
        {fileError && <p className="mt-2 text-[13px] text-dls-danger-text" role="alert">{fileError}</p>}
        {tooMany && <p className="mt-2 text-[13px] text-dls-danger-text" role="alert">This list has more than 5,000 people. Split it into smaller lists.</p>}

        {list && (
          <div className="mt-4 flex flex-col gap-3">
            <div className="grid gap-3 md:grid-cols-2">
              <Field label="Which column holds the name?" htmlFor="cmp-name-col">
                <Select id="cmp-name-col" value={nameColumn} onChange={(event) => setNameColumn(Number(event.target.value))}>
                  <option value={-1}>There is no name column</option>
                  {list.headers.map((heading, index) => <option key={index} value={index}>{heading}</option>)}
                </Select>
              </Field>
              <Field label="Which column holds the phone number?" htmlFor="cmp-phone-col">
                <Select id="cmp-phone-col" value={phoneColumn} onChange={(event) => setPhoneColumn(Number(event.target.value))}>
                  <option value={-1}>Choose a column</option>
                  {list.headers.map((heading, index) => <option key={index} value={index}>{heading}</option>)}
                </Select>
              </Field>
            </div>
            <Table label="First rows of the list">
              <TableHead>
                <tr>{list.headers.slice(0, 6).map((heading, index) => <TableHeaderCell key={index}>{heading}</TableHeaderCell>)}</tr>
              </TableHead>
              <TableBody>
                {list.rows.slice(0, 4).map((row, rowIndex) => (
                  <TableRow key={rowIndex}>
                    {list.headers.slice(0, 6).map((_, index) => <TableCell key={index}>{row[index] ?? ""}</TableCell>)}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </GlassCard>

      <GlassCard>
        <h2 className="text-[15px] font-bold text-dls-text-primary">2. Choose the message</h2>
        <p className="mt-1 text-[13px] text-dls-text-secondary">Only templates WhatsApp has approved can be sent. Design and publish one under Message templates.</p>
        {!templates && !templatesError && <div className="mt-3"><LoadingSkeleton rows={2} /></div>}
        {templatesError && <p className="mt-3 text-[13px] text-dls-danger-text" role="alert">{templatesError}</p>}
        {templates && templates.length === 0 && (
          <p className="mt-3 text-[13px] text-dls-text-secondary" role="status">
            No template is approved yet, so nothing can be sent. Publish one under Admin, Message templates, then refresh it from WhatsApp.
          </p>
        )}
        {templates && templates.length > 0 && (
          <div className="mt-3 flex flex-col gap-3">
            <Field label="Template" htmlFor="cmp-template">
              <Select id="cmp-template" value={templateKey} onChange={(event) => chooseTemplate(event.target.value)}>
                <option value="">Choose a template</option>
                {templates.map((item) => <option key={`${item.name}:${item.language}`} value={`${item.name}:${item.language}`}>{item.name} ({item.category})</option>)}
              </Select>
            </Field>
            {template && template.parameters.length > 0 && (
              <fieldset className="flex flex-col gap-2 rounded-dls-card border border-dls-border-subtle p-3">
                <legend className="px-1 text-[12.5px] font-semibold text-dls-text-primary">Where each value comes from</legend>
                {template.parameters.map((parameter, index) => (
                  <div key={index} className="grid items-center gap-2 md:grid-cols-[10rem_11rem_1fr]">
                    <span className="text-[13px] text-dls-text-secondary"><span className="font-mono text-dls-text-muted">{`{{${index + 1}}}`}</span> {parameter}</span>
                    <Select
                      aria-label={`Source of value ${index + 1}`}
                      value={sources[index]?.kind ?? "Column"}
                      onChange={(event) => setSources(sources.map((source, i) => (i === index ? { kind: event.target.value as "Column" | "Text", value: "" } : source)))}
                    >
                      <option value="Column">A column of the list</option>
                      <option value="Text">The same words for everyone</option>
                    </Select>
                    {sources[index]?.kind === "Text" ? (
                      <Input aria-label={`Words for value ${index + 1}`} value={sources[index]?.value ?? ""} onChange={(event) => setSources(sources.map((source, i) => (i === index ? { ...source, value: event.target.value } : source)))} />
                    ) : (
                      <Select aria-label={`Column for value ${index + 1}`} value={sources[index]?.value ?? ""} disabled={!list} onChange={(event) => setSources(sources.map((source, i) => (i === index ? { ...source, value: event.target.value } : source)))}>
                        <option value="">{list ? "Choose a column" : "Upload the list first"}</option>
                        {(list?.headers ?? []).map((heading) => <option key={heading} value={heading}>{heading}</option>)}
                        {list && nameColumn >= 0 && !list.headers.some((heading) => norm(heading) === "first name") && (
                          <option value="First name">First name (taken from the name)</option>
                        )}
                      </Select>
                    )}
                  </div>
                ))}
              </fieldset>
            )}
            {template && (
              <div>
                <p className="mb-1 text-[12px] font-bold uppercase tracking-[0.12em] text-dls-text-muted">The first person would read</p>
                <div className="max-w-[360px] whitespace-pre-wrap rounded-dls-card border border-dls-border-subtle bg-dls-bg-page px-3.5 py-3 text-[13.5px] leading-relaxed text-dls-text-primary">
                  {sample ?? template.body}
                </div>
              </div>
            )}
          </div>
        )}
      </GlassCard>

      <GlassCard>
        <h2 className="text-[15px] font-bold text-dls-text-primary">3. Say why these people can be messaged</h2>
        <p className="mt-1 text-[13px] text-dls-text-secondary">
          For example: the customers agreed to receive offers from us on WhatsApp when they opened their account. This is kept with every message sent. Anyone who has asked not to be contacted is left out automatically.
        </p>
        <div className="mt-3 flex flex-col gap-3">
          <Field label="Campaign name" htmlFor="cmp-title">
            <Input id="cmp-title" value={campaignName} onChange={(event) => setCampaignName(event.target.value)} />
          </Field>
          <Field label="Why they may be messaged" hint="At least 20 characters." htmlFor="cmp-consent">
            <Textarea id="cmp-consent" rows={3} value={consent} onChange={(event) => setConsent(event.target.value)} />
          </Field>
        </div>
      </GlassCard>

      {error && <p className="text-[13px] text-dls-danger-text" role="alert">{error}</p>}
      <div className="flex gap-2">
        <Button variant="primary" disabled={!ready || busy} onClick={() => void onSave()}>
          {busy ? "Saving" : "Save and check the list"}
        </Button>
        <Button variant="ghost" disabled={busy} onClick={onCancel}>Cancel</Button>
      </div>
      <p className="text-[12.5px] text-dls-text-muted">Saving sends nothing. You will see how many people can be messaged and the first few messages before you approve.</p>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// One campaign: preview, test, approve, then watch it send.
// ---------------------------------------------------------------------------------------------------------------------

const FILTERS: { key: RecipientStatus | "All"; label: string }[] = [
  { key: "All", label: "Everyone" },
  { key: "Pending", label: "Waiting" },
  { key: "Sent", label: "Sent" },
  { key: "Delivered", label: "Delivered" },
  { key: "Read", label: "Read" },
  { key: "Failed", label: "Failed" },
  { key: "Skipped", label: "Left out" },
];

const PAGE = 50;

function CampaignView({ role, id, onBack }: { role: string; id: string; onBack: () => void }) {
  const [detail, setDetail] = useState<CampaignDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<RecipientStatus | "All">("All");
  const [page, setPage] = useState(0);
  const [preview, setPreview] = useState<CampaignPreviewItem[] | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [testPhone, setTestPhone] = useState("");
  const [testNote, setTestNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  const load = useCallback(
    async (refresh: boolean) => {
      const result = await getCampaign(role, id, { refresh, status: filter, skip: page * PAGE, take: PAGE });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setError(null);
      setDetail(result.value);
    },
    [role, id, filter, page],
  );

  useEffect(() => {
    void load(false);
  }, [load]);

  const status = detail?.campaign.status;
  useEffect(() => {
    if (status !== "Sending") return;
    const timer = window.setInterval(() => void load(true), 8000);
    return () => window.clearInterval(timer);
  }, [status, load]);

  useEffect(() => {
    let live = true;
    void previewCampaign(role, id).then((result) => {
      if (!live) return;
      if (result.ok) setPreview(result.value);
      else setPreviewError(result.error);
    });
    return () => {
      live = false;
    };
  }, [role, id]);

  async function act(action: "start" | "pause" | "cancel") {
    setBusy(true);
    setActionError(null);
    const result = await campaignAction(role, id, action);
    setBusy(false);
    setConfirming(false);
    if (!result.ok) {
      setActionError(result.error);
      return;
    }
    await load(false);
  }

  async function onTest() {
    setBusy(true);
    setTestNote(null);
    const result = await testCampaign(role, id, testPhone.trim());
    setBusy(false);
    if (!result.ok) {
      setTestNote(result.error);
      return;
    }
    setTestNote(result.value.sent ? "Sent. Check that phone, then come back to approve." : result.value.reason ?? "WhatsApp did not accept the test message.");
  }

  if (error && !detail) {
    return (
      <GlassCard>
        <ErrorStateSurface title="The campaign could not be loaded" message={error} onRetry={() => void load(false)} />
      </GlassCard>
    );
  }
  if (!detail) {
    return (
      <GlassCard>
        <LoadingSkeleton rows={5} />
      </GlassCard>
    );
  }

  const { campaign } = detail;
  const counts = campaign.counts;
  const canStart = campaign.status === "Draft" || campaign.status === "Paused";
  const open = campaign.status === "Draft" || campaign.status === "Paused" || campaign.status === "Sending";
  const sendable = counts.pending;
  const tiles: { key: RecipientStatus | "All"; label: string; value: number }[] = [
    { key: "All", label: "People", value: counts.total },
    { key: "Pending", label: "Waiting", value: counts.pending },
    { key: "Sent", label: "Sent", value: counts.sent },
    { key: "Delivered", label: "Delivered", value: counts.delivered },
    { key: "Read", label: "Read", value: counts.read },
    { key: "Failed", label: "Failed", value: counts.failed },
    { key: "Skipped", label: "Left out", value: counts.skipped },
  ];
  const pages = Math.max(1, Math.ceil(detail.total / PAGE));

  return (
    <div className="flex flex-col gap-4">
      <button type="button" onClick={onBack} className="dls-focus-outline inline-flex w-fit items-center gap-1.5 text-[13px] text-dls-text-secondary hover:text-dls-text-primary">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> All campaigns
      </button>

      <GlassCard>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-[17px] font-bold text-dls-text-primary">{campaign.name}</h2>
            <p className="mt-0.5 text-[13px] text-dls-text-secondary">
              Template <span className="font-mono">{campaign.templateName}</span>
              {campaign.sourceFileName ? ` · from ${campaign.sourceFileName}` : ""} · created {formatDateTime(campaign.createdAt)}
            </p>
          </div>
          <StatusPill tone={CAMPAIGN_STATUS[campaign.status].tone} label={CAMPAIGN_STATUS[campaign.status].label} />
        </div>

        {campaign.note && <p className="mt-3 text-[13px] text-dls-text-secondary" role="status">{campaign.note}</p>}
        {campaign.status === "Sending" && (
          <p className="mt-3 text-[13px] text-dls-text-secondary" role="status">
            Kato is sending, a few at a time. This page refreshes itself. {campaign.nextSendAt ? `The next batch is due ${formatDateTime(campaign.nextSendAt)}.` : ""}
          </p>
        )}
        {campaign.startedBy && (
          <p className="mt-1 text-[12.5px] text-dls-text-muted">Approved by {campaign.startedBy} on {formatDateTime(campaign.startedAt)}.</p>
        )}

        <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
          {tiles.map((tile) => (
            <button
              key={tile.key}
              type="button"
              onClick={() => { setFilter(tile.key); setPage(0); }}
              aria-pressed={filter === tile.key}
              className={`dls-focus-outline rounded-dls-card border px-3 py-2 text-left ${filter === tile.key ? "border-dls-primary" : "border-dls-border-subtle hover:border-dls-border-strong"}`}
            >
              <dt className="text-[12px] text-dls-text-secondary">{tile.label}</dt>
              <dd className="text-[20px] font-bold tabular-nums text-dls-text-primary">{tile.value}</dd>
            </button>
          ))}
        </dl>
        {counts.replied > 0 && <p className="mt-2 text-[13px] text-dls-text-secondary">{counts.replied} {counts.replied === 1 ? "person has" : "people have"} replied. Their replies are in the Inbox, where Kato answers them.</p>}

        {actionError && <p className="mt-3 text-[13px] text-dls-danger-text" role="alert">{actionError}</p>}

        {open && (
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-dls-border-subtle pt-3">
            {canStart && !confirming && (
              <Button variant="primary" disabled={busy || sendable === 0} onClick={() => setConfirming(true)}>
                {campaign.status === "Paused" ? "Resume sending" : "Approve and start sending"}
              </Button>
            )}
            {canStart && confirming && (
              <span className="flex flex-wrap items-center gap-2 text-[13px] text-dls-text-primary">
                {sendable} {sendable === 1 ? "person" : "people"} will be messaged between 07:00 and 20:00 East Africa time. This is recorded against your name.
                <Button variant="primary" disabled={busy} onClick={() => void act("start")}>Yes, send</Button>
                <Button variant="ghost" disabled={busy} onClick={() => setConfirming(false)}>Not yet</Button>
              </span>
            )}
            {campaign.status === "Sending" && <Button variant="secondary" disabled={busy} onClick={() => void act("pause")}>Pause</Button>}
            {!confirming && <Button variant="destructive" disabled={busy} onClick={() => void act("cancel")}>Cancel the campaign</Button>}
          </div>
        )}
        {campaign.status === "Draft" && sendable === 0 && (
          <p className="mt-3 text-[13px] text-dls-danger-text" role="alert">Nobody on this list can be messaged. See the people marked Left out below.</p>
        )}
      </GlassCard>

      {campaign.status === "Draft" && (
        <GlassCard>
          <h3 className="text-[15px] font-bold text-dls-text-primary">Check the words, then test them</h3>
          {previewError && <p className="mt-2 text-[13px] text-dls-danger-text" role="alert">{previewError}</p>}
          {preview && preview.length === 0 && <p className="mt-2 text-[13px] text-dls-text-secondary">There is no one to preview.</p>}
          {preview && preview.length > 0 && (
            <ul className="mt-3 flex flex-col gap-2" aria-label="The first messages">
              {preview.map((item, index) => (
                <li key={index} className="max-w-[460px] rounded-dls-card border border-dls-border-subtle bg-dls-bg-page px-3.5 py-2.5">
                  <p className="text-[12px] text-dls-text-muted">To {item.recipient} ({item.phone})</p>
                  {item.skipped ? <p className="text-[13px] text-dls-warning-text">Left out: {item.reason}</p> : <p className="whitespace-pre-wrap text-[13.5px] text-dls-text-primary">{item.text}</p>}
                </li>
              ))}
            </ul>
          )}
          <div className="mt-4 flex flex-wrap items-end gap-3">
            <Field label="Test it on your own phone" hint="The first person's message is sent to this number. It does not count as one of the list." htmlFor="cmp-test">
              <Input id="cmp-test" placeholder="+256700000000" value={testPhone} onChange={(event) => setTestPhone(event.target.value)} />
            </Field>
            <Button variant="secondary" disabled={busy || testPhone.trim().length < 8} onClick={() => void onTest()}>Send me a test</Button>
          </div>
          {testNote && <p className="mt-2 text-[13px] text-dls-text-secondary" role="status">{testNote}</p>}
        </GlassCard>
      )}

      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[15px] font-bold text-dls-text-primary">People</h3>
          <label className="flex items-center gap-2 text-[13px] text-dls-text-secondary">
            Show
            <Select aria-label="Filter people by status" value={filter} onChange={(event) => { setFilter(event.target.value as RecipientStatus | "All"); setPage(0); }}>
              {FILTERS.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}
            </Select>
          </label>
        </div>
        {detail.recipients.length === 0 ? (
          <GlassCard>
            {filter === "All"
              ? <EmptyStateSurface title="No one on this list" message="This campaign has no people." />
              : <EmptyStateSurface title="No one matches this filter" message="Nobody on this campaign has that status." action={{ label: "Show everyone", onClick: () => setFilter("All") }} />}
          </GlassCard>
        ) : (
          <>
            <Table label="People in this campaign">
              <TableHead>
                <tr>
                  <TableHeaderCell>Name</TableHeaderCell>
                  <TableHeaderCell>Phone</TableHeaderCell>
                  <TableHeaderCell>Status</TableHeaderCell>
                  <TableHeaderCell>Note</TableHeaderCell>
                </tr>
              </TableHead>
              <TableBody>
                {detail.recipients.map((person) => (
                  <TableRow key={person.index}>
                    <TableCell>{person.name || "No name"}</TableCell>
                    <TableCell>{person.phone}</TableCell>
                    <TableCell>
                      <span className="flex flex-wrap items-center gap-1.5">
                        <StatusPill tone={RECIPIENT_STATUS[person.status].tone} label={RECIPIENT_STATUS[person.status].label} />
                        {person.replied && <StatusPill tone="info" label="Replied" />}
                      </span>
                    </TableCell>
                    <TableCell>{person.reason ?? ""}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {pages > 1 && (
              <div className="mt-2 flex items-center justify-between text-[13px] text-dls-text-secondary">
                <span>Page {page + 1} of {pages}</span>
                <span className="flex gap-2">
                  <Button variant="secondary" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</Button>
                  <Button variant="secondary" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Next</Button>
                </span>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
