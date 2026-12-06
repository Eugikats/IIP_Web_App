"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ImagePlus, Plus, RefreshCw, Upload } from "lucide-react";
import { GlassCard, SectionHeader } from "@/components/iip/Primitives";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select, Textarea } from "@/components/ui/Input";
import { SideDrawer } from "@/components/ui/SideDrawer";
import { StatusPill, type PillTone } from "@/components/ui/StatusPill";
import {
  EmptyFilteredStateSurface,
  ErrorStateSurface,
  LoadingSkeleton,
  StateSurfaceShell,
} from "@/components/ui/StateSurfaces";
import { useUI } from "@/context/UIStateContext";
import {
  EMPTY_EDIT,
  decideTemplate,
  deleteTemplate,
  editOf,
  importTemplates,
  listTemplates,
  loadHeaderImage,
  previewOf,
  saveTemplateDraft,
  submitTemplate,
  syncTemplates,
  uploadHeaderImage,
  type MessageTemplate,
  type TemplateLinkButton,
  type TemplateCategory,
  type TemplateEdit,
  type TemplateStatus,
} from "@/lib/templates";

const STATUS: Record<TemplateStatus, { label: string; tone: PillTone }> = {
  Draft: { label: "Draft", tone: "neutral" },
  AwaitingApproval: { label: "Waiting for WhatsApp", tone: "warning" },
  Approved: { label: "Approved", tone: "success" },
  Rejected: { label: "Rejected", tone: "danger" },
  Paused: { label: "Paused", tone: "warning" },
};

const keyOf = (template: Pick<MessageTemplate, "name" | "language">) => `${template.name}:${template.language}`;

export default function Templates() {
  const { roleDef } = useUI();
  const role = roleDef.key;

  const [templates, setTemplates] = useState<MessageTemplate[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"All" | TemplateStatus>("All");
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    const result = await listTemplates(role);
    if (!result.ok) {
      setTemplates(null);
      setLoadError(result.error);
      return;
    }
    setTemplates(result.value);
  }, [role]);

  useEffect(() => {
    void load();
  }, [load]);

  const visible = useMemo(() => (templates ?? []).filter((template) => filter === "All" || template.status === filter), [templates, filter]);
  const open = templates?.find((template) => keyOf(template) === openKey) ?? null;
  const approved = (templates ?? []).filter((template) => template.isSendable).length;
  const canPublish = (templates ?? []).some((template) => template.canPublish);

  async function onSync() {
    setSyncing(true);
    setNotice(null);
    const result = await syncTemplates(role);
    setSyncing(false);
    if (!result.ok) {
      setNotice(result.error);
      return;
    }
    const { updated, imported, skipped, message } = result.value;
    setNotice(
      message && !result.value.ok
        ? message
        : `Checked with WhatsApp: ${updated} updated, ${imported} added` + (skipped > 0 ? `, ${skipped} left out because they use named values` : "") + ".",
    );
    await load();
  }

  function replace(updated: MessageTemplate) {
    setTemplates((current) => (current ?? []).map((item) => (keyOf(item) === keyOf(updated) ? updated : item)));
  }

  async function onImport(file: File | undefined) {
    if (!file) return;
    setNotice(null);
    try {
      const parsed = JSON.parse(await file.text()) as unknown;
      const list = Array.isArray(parsed) ? parsed : (parsed as { templates?: unknown[] }).templates;
      if (!Array.isArray(list)) throw new Error("shape");
      const result = await importTemplates(role, list);
      if (!result.ok) {
        setNotice(result.error);
        return;
      }
      setNotice(
        `${result.value.stored} template(s) imported.` +
          (result.value.refused.length > 0 ? ` Not imported: ${result.value.refused.join(" ")}` : ""),
      );
      await load();
    } catch {
      setNotice("That file could not be read. It should be a JSON list of templates, each with name, language, category, status, purpose, body, parameters and buttons.");
    } finally {
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  return (
    <>
      <SectionHeader
        eyebrow="Admin · Channels"
        title="Message templates"
        sub="The opening words WhatsApp lets you send to someone who has not written in the last 24 hours. Design a template here, publish it to WhatsApp, and it can be used in a campaign once WhatsApp approves it."
      />

      {templates && !canPublish && (
        <div className="mb-3">
          <GlassCard>
            <p className="px-1 text-[13.5px] text-dls-text-secondary" role="status">
              Publishing to WhatsApp: Not configured. Connect your WhatsApp Business account under Channels and a template can be sent to WhatsApp for approval from this page. Until then, a template is recorded here and published by hand in Meta.
            </p>
          </GlassCard>
        </div>
      )}

      {templates && approved === 0 && (
        <div className="mb-3">
          <GlassCard>
            <p className="px-1 text-[13.5px] text-dls-text-secondary" role="status">
              No template is approved yet. Until WhatsApp approves one, nothing can be sent to someone who has not written in during the last 24 hours.
            </p>
          </GlassCard>
        </div>
      )}

      {notice && (
        <div className="mb-3">
          <GlassCard>
            <p className="px-1 text-[13.5px] text-dls-text-secondary" role="status">{notice}</p>
          </GlassCard>
        </div>
      )}

      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-[13px] text-dls-text-secondary">
          Show
          <Select aria-label="Filter by status" value={filter} onChange={(event) => setFilter(event.target.value as "All" | TemplateStatus)}>
            <option value="All">All templates</option>
            {(Object.keys(STATUS) as TemplateStatus[]).map((status) => (
              <option key={status} value={status}>{STATUS[status].label}</option>
            ))}
          </Select>
        </label>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" icon={<RefreshCw className="h-4 w-4" aria-hidden="true" />} disabled={syncing || !canPublish} onClick={() => void onSync()}>
            {syncing ? "Asking WhatsApp" : "Refresh from WhatsApp"}
          </Button>
          <input ref={fileInput} type="file" accept="application/json,.json" className="sr-only" aria-label="Import templates from a file" onChange={(event) => void onImport(event.target.files?.[0])} />
          <Button variant="secondary" icon={<Upload className="h-4 w-4" aria-hidden="true" />} onClick={() => fileInput.current?.click()}>
            Import templates
          </Button>
          <Button variant="primary" icon={<Plus className="h-4 w-4" aria-hidden="true" />} onClick={() => setCreating(true)}>
            New template
          </Button>
        </div>
      </div>

      {!templates && !loadError && (
        <GlassCard>
          <LoadingSkeleton rows={5} />
        </GlassCard>
      )}

      {loadError && (
        <GlassCard>
          <ErrorStateSurface title="The templates could not be loaded" message={loadError} onRetry={() => void load()} />
        </GlassCard>
      )}

      {templates && visible.length === 0 && (
        <StateSurfaceShell>
          <EmptyFilteredStateSurface onClear={() => setFilter("All")} />
        </StateSurfaceShell>
      )}

      {templates && visible.length > 0 && (
        <StateSurfaceShell>
          <ul className="divide-y divide-dls-border-subtle" aria-label="Message templates">
            {visible.map((template) => (
              <li key={keyOf(template)}>
                <button
                  type="button"
                  onClick={() => setOpenKey(keyOf(template))}
                  className="dls-focus-outline flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3 text-left hover:bg-dls-bg-page"
                >
                  <span className="min-w-0">
                    <span className="block font-mono text-[13px] font-semibold text-dls-text-primary">{template.name}</span>
                    <span className="block text-[12.5px] text-dls-text-secondary">{template.purpose}</span>
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="text-[12px] text-dls-text-muted">{template.category} · {template.language}</span>
                    <StatusPill tone={STATUS[template.status].tone} label={STATUS[template.status].label} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </StateSurfaceShell>
      )}

      <SideDrawer open={creating} title="New template" description="Write it, check the preview, then publish it to WhatsApp." onClose={() => setCreating(false)}>
        {creating && (
          <TemplateDetail
            key="new"
            template={null}
            role={role}
            canPublish={canPublish}
            onChanged={(created) => {
              setTemplates((current) => [...(current ?? []).filter((item) => keyOf(item) !== keyOf(created)), created]);
              setCreating(false);
              setOpenKey(keyOf(created));
            }}
            onRemoved={() => setCreating(false)}
          />
        )}
      </SideDrawer>

      <SideDrawer open={open !== null} title={open?.name ?? ""} description={open?.purpose} onClose={() => setOpenKey(null)}>
        {open && (
          <TemplateDetail
            key={keyOf(open)}
            template={open}
            role={role}
            canPublish={open.canPublish}
            onChanged={replace}
            onRemoved={() => {
              setTemplates((current) => (current ?? []).filter((item) => keyOf(item) !== keyOf(open)));
              setOpenKey(null);
            }}
          />
        )}
      </SideDrawer>
    </>
  );
}

const LANGUAGES = [
  { code: "en", label: "English" },
  { code: "sw", label: "Swahili" },
  { code: "lg", label: "Luganda" },
];

const NAME_RULE = /^[a-z][a-z0-9_]*$/;

function placeholderCount(body: string): number {
  const numbers = Array.from(body.matchAll(/\{\{(\d+)\}\}/g)).map((match) => Number(match[1]));
  return numbers.length === 0 ? 0 : Math.max(...numbers);
}

function resized<T>(list: T[], length: number, fill: T): T[] {
  return Array.from({ length }, (_, index) => list[index] ?? fill);
}

function TemplateDetail({
  template,
  role,
  canPublish,
  onChanged,
  onRemoved,
}: {
  template: MessageTemplate | null;
  role: string;
  canPublish: boolean;
  onChanged: (updated: MessageTemplate) => void;
  onRemoved: () => void;
}) {
  const isNew = template === null;
  const [editing, setEditing] = useState(isNew);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [reason, setReason] = useState("");
  const [name, setName] = useState(template?.name ?? "");
  const [language, setLanguage] = useState(template?.language ?? "en");
  const [draft, setDraft] = useState<TemplateEdit>(template ? editOf(template) : EMPTY_EDIT);
  const [pictureUrl, setPictureUrl] = useState<string | null>(null);
  const [pictureBusy, setPictureBusy] = useState(false);
  const picture = useRef<HTMLInputElement>(null);

  const current = template;
  const assetId = editing ? draft.headerAssetId : current?.headerAssetId ?? null;

  useEffect(() => {
    let url: string | null = null;
    let cancelled = false;
    if (assetId) {
      void loadHeaderImage(role, assetId).then((loaded) => {
        if (cancelled) {
          if (loaded) URL.revokeObjectURL(loaded);
          return;
        }
        url = loaded;
        setPictureUrl(loaded);
      });
    } else {
      setPictureUrl(null);
    }
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [assetId, role]);

  async function run(action: () => Promise<{ ok: true; value: MessageTemplate } | { ok: false; error: string }>) {
    setBusy(true);
    setError(null);
    const result = await action();
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return false;
    }
    onChanged(result.value);
    return true;
  }

  async function onPicture(file: File | undefined) {
    if (!file) return;
    setPictureBusy(true);
    setError(null);
    const result = await uploadHeaderImage(role, file);
    setPictureBusy(false);
    if (picture.current) picture.current.value = "";
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setDraft((value) => ({ ...value, headerAssetId: result.value }));
  }

  function setBody(body: string) {
    const count = placeholderCount(body);
    setDraft((value) => ({
      ...value,
      body,
      parameters: resized(value.parameters, count, ""),
      examples: resized(value.examples, count, ""),
    }));
  }

  function setLink(index: number, change: Partial<TemplateLinkButton>) {
    setDraft((value) => ({ ...value, linkButtons: value.linkButtons.map((link, i) => (i === index ? { ...link, ...change } : link)) }));
  }

  const shown = editing
    ? { body: draft.body, parameters: draft.parameters, examples: draft.examples, headerText: draft.headerText, footer: draft.footer, headerFormat: draft.headerFormat, buttons: draft.buttons, linkButtons: draft.linkButtons }
    : {
        body: current?.body ?? "",
        parameters: current?.parameters ?? [],
        examples: current?.examples ?? [],
        headerText: current?.headerText ?? "",
        footer: current?.footer ?? "",
        headerFormat: current?.headerFormat ?? "None",
        buttons: current?.buttons ?? [],
        linkButtons: current?.linkButtons ?? [],
      };

  const nameProblem = isNew && name.length > 0 && !NAME_RULE.test(name) ? "Use lower case letters, numbers and underscores, starting with a letter." : null;
  const status = current ? STATUS[current.status] : STATUS.Draft;
  const count = placeholderCount(draft.body);

  return (
    <div className="flex flex-col gap-4">
      {current && (
        <div className="flex flex-wrap items-center gap-2">
          <StatusPill tone={status.tone} label={status.label} />
          <span className="text-[12.5px] text-dls-text-muted">{current.category} · {current.language}</span>
          {current.providerTemplateId && <span className="text-[12.5px] text-dls-text-muted">Published to WhatsApp</span>}
        </div>
      )}

      <div>
        <p className="mb-1.5 text-[12px] font-bold uppercase tracking-[0.12em] text-dls-text-muted">What the customer will read</p>
        <div className="max-w-[340px] overflow-hidden rounded-dls-card border border-dls-border-subtle bg-dls-bg-page">
          {shown.headerFormat === "Image" && (
            <div className="flex h-36 items-center justify-center border-b border-dls-border-subtle bg-dls-surface-sunken text-[12.5px] text-dls-text-muted">
              {pictureUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={pictureUrl} alt="The picture at the top of the message" className="h-full w-full object-cover" />
              ) : (
                "No picture chosen yet"
              )}
            </div>
          )}
          <div className="px-3.5 py-3 text-[13.5px] leading-relaxed text-dls-text-primary">
            {shown.headerFormat === "Text" && shown.headerText && (
              <p className="mb-1 font-semibold">{previewOf(shown, shown.headerText)}</p>
            )}
            <p className="whitespace-pre-wrap">{shown.body ? previewOf(shown) : "The words will appear here."}</p>
            {shown.footer && <p className="mt-2 text-[12px] text-dls-text-muted">{shown.footer}</p>}
          </div>
          {(shown.buttons.length > 0 || shown.linkButtons.length > 0) && (
            <div className="flex flex-col divide-y divide-dls-border-subtle border-t border-dls-border-subtle text-center text-[13px] text-dls-primary" aria-label="Buttons">
              {shown.buttons.map((label) => <span key={`q-${label}`} className="px-3 py-2">{label}</span>)}
              {shown.linkButtons.map((link, index) => (
                <span key={`l-${index}`} className="px-3 py-2">{link.label || (link.kind === "Phone" ? "Call us" : "Open link")}</span>
              ))}
            </div>
          )}
        </div>
        <p className="mt-1.5 text-[12px] text-dls-text-muted">Example values only. Nothing is sent from this page.</p>
      </div>

      {!editing && current && current.parameters.length > 0 && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[13px]">
          {current.parameters.map((value, index) => (
            <div key={`${index}-${value}`} className="contents">
              <dt className="font-mono text-dls-text-muted">{`{{${index + 1}}}`}</dt>
              <dd className="text-dls-text-secondary">{value}</dd>
            </div>
          ))}
        </dl>
      )}

      {current?.decisionNote && (
        <p className="text-[13px] text-dls-text-secondary">
          <span className="font-semibold text-dls-text-primary">
            {current.status === "Rejected" ? "WhatsApp said: " : "Note on the decision: "}
          </span>
          {current.decisionNote}
        </p>
      )}

      {current && current.status === "Rejected" && !editing && (
        <p className="text-[12.5px] text-dls-text-muted">
          WhatsApp keeps the name of a rejected template. To try again, make a new template with a new name.
        </p>
      )}

      {current && current.problems.length > 0 && !editing && current.isEditable && (
        <p className="text-[13px] text-dls-danger-text" role="alert">{current.problems[0]}</p>
      )}

      {editing && (
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            const target = { name: current?.name ?? name, language: current?.language ?? language };
            void run(() => saveTemplateDraft(role, target, { ...draft, parameters: draft.parameters.map((value) => value.trim()), examples: draft.examples.map((value) => value.trim()) })).then((saved) => {
              if (saved && !isNew) setEditing(false);
            });
          }}
        >
          {isNew && (
            <div className="flex flex-col gap-3">
              <Field label="Name" hint="Lower case letters, numbers and underscores. It cannot change later." htmlFor="tpl-name" error={nameProblem ?? undefined}>
                <Input id="tpl-name" value={name} invalid={nameProblem !== null} onChange={(event) => setName(event.target.value.trim().toLowerCase().replace(/\s+/g, "_"))} />
              </Field>
              <Field label="Language" htmlFor="tpl-language">
                <Select id="tpl-language" value={language} onChange={(event) => setLanguage(event.target.value)}>
                  {LANGUAGES.map((item) => <option key={item.code} value={item.code}>{item.label}</option>)}
                </Select>
              </Field>
            </div>
          )}
          <Field label="What it is for" htmlFor="tpl-purpose">
            <Input id="tpl-purpose" value={draft.purpose} onChange={(event) => setDraft({ ...draft, purpose: event.target.value })} />
          </Field>
          <Field label="Kind" hint="Marketing for an offer. Utility for something about a policy or claim they already have." htmlFor="tpl-category">
            <Select id="tpl-category" value={draft.category} onChange={(event) => setDraft({ ...draft, category: event.target.value as TemplateCategory })}>
              <option value="Marketing">Marketing (an offer)</option>
              <option value="Utility">Utility (about something they already have)</option>
            </Select>
          </Field>

          <Field label="Top of the message" htmlFor="tpl-header">
            <Select id="tpl-header" value={draft.headerFormat} onChange={(event) => setDraft({ ...draft, headerFormat: event.target.value as TemplateEdit["headerFormat"] })}>
              <option value="None">Nothing</option>
              <option value="Text">A heading</option>
              <option value="Image">A picture</option>
            </Select>
          </Field>
          {draft.headerFormat === "Text" && (
            <Field label="Heading" hint="Up to 60 characters. It cannot hold a value." htmlFor="tpl-header-text">
              <Input id="tpl-header-text" maxLength={60} value={draft.headerText} onChange={(event) => setDraft({ ...draft, headerText: event.target.value })} />
            </Field>
          )}
          {draft.headerFormat === "Image" && (
            <div className="flex flex-wrap items-center gap-3">
              <input ref={picture} type="file" accept="image/jpeg,image/png" className="sr-only" aria-label="Choose the picture" onChange={(event) => void onPicture(event.target.files?.[0])} />
              <Button variant="secondary" icon={<ImagePlus className="h-4 w-4" aria-hidden="true" />} disabled={pictureBusy} onClick={() => picture.current?.click()}>
                {draft.headerAssetId ? "Choose another picture" : "Choose a picture"}
              </Button>
              <span className="text-[12.5px] text-dls-text-muted">JPEG or PNG, up to 4 MB. WhatsApp reviews this picture with the words.</span>
            </div>
          )}

          <Field label="Words" hint="Use {{1}}, {{2}} where a value goes. It cannot start or end with one. Up to 1024 characters." htmlFor="tpl-body">
            <Textarea id="tpl-body" rows={6} value={draft.body} onChange={(event) => setBody(event.target.value)} />
          </Field>

          {count > 0 && (
            <fieldset className="flex flex-col gap-2 rounded-dls-card border border-dls-border-subtle p-3">
              <legend className="px-1 text-[12.5px] font-semibold text-dls-text-primary">What each value is</legend>
              <p className="text-[12.5px] text-dls-text-muted">WhatsApp asks for an example of each value when it reviews the template.</p>
              {Array.from({ length: count }, (_, index) => (
                <div key={index} className="flex flex-col gap-1.5 border-t border-dls-border-subtle pt-2 first:border-t-0 first:pt-0">
                  <span className="font-mono text-[13px] text-dls-text-muted">{`{{${index + 1}}}`}</span>
                  <Input
                    aria-label={`What value ${index + 1} is`}
                    placeholder="What it is, e.g. customer_name"
                    value={draft.parameters[index] ?? ""}
                    onChange={(event) => setDraft({ ...draft, parameters: resized(draft.parameters, count, "").map((value, i) => (i === index ? event.target.value : value)) })}
                  />
                  <Input
                    aria-label={`Example for value ${index + 1}`}
                    placeholder="An example, e.g. Eugene"
                    value={draft.examples[index] ?? ""}
                    onChange={(event) => setDraft({ ...draft, examples: resized(draft.examples, count, "").map((value, i) => (i === index ? event.target.value : value)) })}
                  />
                </div>
              ))}
            </fieldset>
          )}

          <Field label="Small print at the bottom" hint="Optional. Up to 60 characters, no values." htmlFor="tpl-footer">
            <Input id="tpl-footer" maxLength={60} value={draft.footer} onChange={(event) => setDraft({ ...draft, footer: event.target.value })} />
          </Field>
          <Field label="Reply buttons" hint="Up to three, separated by commas. The customer taps one to answer." htmlFor="tpl-buttons">
            <Input
              id="tpl-buttons"
              value={draft.buttons.join(", ")}
              onChange={(event) => setDraft({ ...draft, buttons: event.target.value.split(",").map((part) => part.trim()).filter(Boolean) })}
            />
          </Field>

          <fieldset className="flex flex-col gap-2 rounded-dls-card border border-dls-border-subtle p-3">
            <legend className="px-1 text-[12.5px] font-semibold text-dls-text-primary">Link and call buttons</legend>
            {draft.linkButtons.map((link, index) => (
              <div key={index} className="flex flex-col gap-1.5 border-t border-dls-border-subtle pt-2 first:border-t-0 first:pt-0">
                <Select aria-label="Button kind" value={link.kind} onChange={(event) => setLink(index, { kind: event.target.value as TemplateLinkButton["kind"] })}>
                  <option value="Url">Open a link</option>
                  <option value="Phone">Call a number</option>
                </Select>
                <Input aria-label="Button label" placeholder="Label, up to 25 characters" maxLength={25} value={link.label} onChange={(event) => setLink(index, { label: event.target.value })} />
                <Input
                  aria-label={link.kind === "Phone" ? "Phone number" : "Link"}
                  placeholder={link.kind === "Phone" ? "+256700000000" : "https://"}
                  value={link.value}
                  onChange={(event) => setLink(index, { value: event.target.value })}
                />
                <Button variant="destructive" onClick={() => setDraft({ ...draft, linkButtons: draft.linkButtons.filter((_, i) => i !== index) })}>Remove</Button>
              </div>
            ))}
            {draft.linkButtons.length < 3 && (
              <div>
                <Button variant="secondary" onClick={() => setDraft({ ...draft, linkButtons: [...draft.linkButtons, { kind: "Url", label: "", value: "" }] })}>
                  Add a button
                </Button>
              </div>
            )}
            <p className="text-[12.5px] text-dls-text-muted">At most two links and one phone number. Links must start with https.</p>
          </fieldset>

          {error && <p className="text-[13px] text-dls-danger-text" role="alert">{error}</p>}

          <div className="flex gap-2">
            <Button type="submit" variant="primary" disabled={busy || (isNew && (name.length === 0 || nameProblem !== null))}>
              Save draft
            </Button>
            <Button variant="ghost" disabled={busy} onClick={() => (isNew ? onRemoved() : setEditing(false))}>Cancel</Button>
          </div>
        </form>
      )}

      {rejecting && current && (
        <div className="flex flex-col gap-2">
          <Field label="Why did WhatsApp reject it?" htmlFor="tpl-reason">
            <Textarea id="tpl-reason" rows={3} value={reason} onChange={(event) => setReason(event.target.value)} />
          </Field>
          <div className="flex gap-2">
            <Button variant="secondary" disabled={busy || reason.trim().length === 0} onClick={() => void run(() => decideTemplate(role, current, "Rejected", reason)).then((done) => done && setRejecting(false))}>
              Record the rejection
            </Button>
            <Button variant="ghost" onClick={() => setRejecting(false)}>Cancel</Button>
          </div>
        </div>
      )}

      {!editing && error && <p className="text-[13px] text-dls-danger-text" role="alert">{error}</p>}

      {!editing && !rejecting && current && (
        <div className="flex flex-wrap items-center gap-2 border-t border-dls-border-subtle pt-3">
          {current.isEditable && (
            <>
              <Button variant="secondary" disabled={busy} onClick={() => setEditing(true)}>Edit the draft</Button>
              {canPublish ? (
                <Button variant="primary" disabled={busy || current.problems.length > 0} onClick={() => void run(() => submitTemplate(role, current))}>
                  {busy ? "Sending to WhatsApp" : "Publish to WhatsApp"}
                </Button>
              ) : (
                <Button variant="primary" disabled={busy || current.problems.length > 0} onClick={() => void run(() => submitTemplate(role, current))}>
                  Mark as submitted to WhatsApp
                </Button>
              )}
            </>
          )}
          {!canPublish && current.status === "AwaitingApproval" && (
            <>
              <Button variant="primary" disabled={busy} onClick={() => void run(() => decideTemplate(role, current, "Approved", ""))}>
                WhatsApp approved it
              </Button>
              <Button variant="secondary" disabled={busy} onClick={() => setRejecting(true)}>WhatsApp rejected it</Button>
            </>
          )}
          {current.status === "AwaitingApproval" && canPublish && (
            <p className="text-[13px] text-dls-text-secondary">Sent to WhatsApp. Choose Refresh from WhatsApp on the list to see its decision.</p>
          )}
          {current.status === "Approved" && !canPublish && (
            <Button variant="secondary" disabled={busy} onClick={() => void run(() => decideTemplate(role, current, "Paused", "Paused by an administrator."))}>
              Pause this template
            </Button>
          )}
          {current.status === "Paused" && !canPublish && (
            <Button variant="secondary" disabled={busy} onClick={() => void run(() => decideTemplate(role, current, "Approved", "Resumed by an administrator."))}>
              Resume this template
            </Button>
          )}
          {!current.isStandardDraft && !confirmRemove && (
            <Button variant="destructive" disabled={busy} onClick={() => setConfirmRemove(true)}>Remove this template</Button>
          )}
          {confirmRemove && (
            <span className="flex flex-wrap items-center gap-2 text-[13px] text-dls-text-secondary">
              {canPublish && current.providerTemplateId ? "This also removes it from WhatsApp." : "This removes it from the list."}
              <Button
                variant="secondary"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  const result = await deleteTemplate(role, current);
                  setBusy(false);
                  if (!result.ok) {
                    setError(result.error);
                    setConfirmRemove(false);
                    return;
                  }
                  onRemoved();
                }}
              >
                Remove it
              </Button>
              <Button variant="ghost" onClick={() => setConfirmRemove(false)}>Keep it</Button>
            </span>
          )}
        </div>
      )}
    </div>
  );
}
