using System.Text.Json;
using System.Text.RegularExpressions;
using System.Text.Json.Serialization;
using InsuranceIntelligence.Application.Workspaces;
using InsuranceIntelligence.Domain.Common;
using InsuranceIntelligence.Domain.Integrations;

namespace InsuranceIntelligence.Application.Templates;

/// <summary>
/// A workspace's catalogue of message templates. A workspace starts with the standard drafts; its people edit a draft,
/// submit it, and record WhatsApp's decision. Until real provider sync exists the decision is recorded by a person, and
/// the record says so. Every write names who made it, and a template that WhatsApp approved is never edited in place.
/// </summary>
public sealed class TemplateCatalogService(IWorkspaceRecordStore store, IWhatsAppTemplateProvider? provider = null)
{
    public const string Kind = "template";
    public const string AssetKind = "template-asset";
    public const int MaxPictureBytes = 4 * 1024 * 1024;

    /// <summary>Whether this workspace can publish to WhatsApp. When it cannot, a submit only marks the template and a
    /// person publishes it in Meta by hand, and the screen says so.</summary>
    public bool CanPublish(TenantScope scope) => provider?.IsConnected(scope) == true;

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() },
    };

    public async Task<IReadOnlyList<MessageTemplate>> ListAsync(TenantScope scope, CancellationToken cancellationToken = default)
    {
        var stored = (await store.ListAsync(scope, Kind, 1000, cancellationToken))
            .Select(record => Read(record.PayloadJson))
            .Where(template => template is not null)
            .Select(template => template!)
            .ToDictionary(template => template.Key, StringComparer.Ordinal);

        // The standard drafts are shown until the workspace has its own of the same name and language, so a fresh
        // workspace is never empty and nothing has to be seeded before it can be used.
        foreach (var standard in DefaultTemplates.All)
        {
            stored.TryAdd(standard.Key, standard);
        }

        return stored.Values.OrderBy(template => template.Name, StringComparer.Ordinal).ThenBy(template => template.Language, StringComparer.Ordinal).ToArray();
    }

    public async Task<MessageTemplate?> GetAsync(TenantScope scope, string name, string language, CancellationToken cancellationToken = default)
    {
        var key = MessageTemplate.KeyOf(name, language);
        var record = await store.GetAsync(scope, Kind, key, cancellationToken);
        if (record is not null && Read(record.PayloadJson) is { } template)
        {
            return template;
        }

        return DefaultTemplates.All.FirstOrDefault(standard => standard.Key == key);
    }

    /// <summary>The approved template for this name, preferring the customer's language and falling back to English.
    /// Null when none is approved, which is the honest answer for a new workspace.</summary>
    public async Task<MessageTemplate?> FindSendableAsync(TenantScope scope, string name, string language, CancellationToken cancellationToken = default)
    {
        foreach (var code in new[] { language, DefaultTemplates.Language }.Distinct(StringComparer.OrdinalIgnoreCase))
        {
            var template = await GetAsync(scope, name, code, cancellationToken);
            if (template is { IsSendable: true })
            {
                return template;
            }
        }

        return null;
    }

    /// <summary>Creates or edits a draft. Refuses to change a template that is awaiting a decision or approved.</summary>
    public async Task<MessageTemplate> SaveDraftAsync(
        TenantScope scope, MessageTemplate edit, string actorId, CancellationToken cancellationToken = default)
    {
        var clean = Clean(edit) with { Status = TemplateStatus.Draft, UpdatedAt = DateTimeOffset.UtcNow, UpdatedBy = actorId, DecisionNote = null, DecidedAt = null };
        RequireValid(clean);
        var existing = await GetAsync(scope, clean.Name, clean.Language, cancellationToken);
        if (existing is not null && !existing.IsEditable && existing.UpdatedAt != DateTimeOffset.UnixEpoch)
        {
            throw TemplateException.Conflict(
                existing.Status == TemplateStatus.Approved
                    ? "An approved template cannot be edited, because WhatsApp approved those exact words. Make a new template with a new name."
                    : "This template is waiting for WhatsApp's decision and cannot be edited now.");
        }

        await Save(scope, clean, cancellationToken);
        return clean;
    }

    /// <summary>Sends a draft to WhatsApp for approval and locks it until WhatsApp decides. A workspace with no WhatsApp
    /// connection can only mark the draft as submitted, for a person to publish in Meta by hand.</summary>
    public async Task<MessageTemplate> SubmitAsync(TenantScope scope, string name, string language, string actorId, CancellationToken cancellationToken = default)
    {
        var template = await RequireAsync(scope, name, language, cancellationToken);
        if (!template.IsEditable)
        {
            throw TemplateException.Conflict("Only a draft or a rejected template can be submitted.");
        }

        RequireValid(template);
        var now = DateTimeOffset.UtcNow;
        if (provider is null || !provider.IsConnected(scope))
        {
            var marked = template with { Status = TemplateStatus.AwaitingApproval, UpdatedAt = now, UpdatedBy = actorId, DecisionNote = null, DecidedAt = null, SubmittedAt = now };
            await Save(scope, marked, cancellationToken);
            return marked;
        }

        if (template.Category == TemplateCategory.Authentication)
        {
            throw TemplateException.Invalid("Verification code templates are created in Meta Business Manager, which has its own form for them.");
        }

        byte[]? sample = null;
        string? sampleType = null;
        if (template.HasImageHeader)
        {
            var asset = await GetAssetAsync(scope, template.HeaderAssetId!, cancellationToken)
                ?? throw TemplateException.Invalid("The header picture is missing. Add it again.");
            (sample, sampleType) = (asset.Bytes, asset.ContentType);
        }

        var result = await provider.SubmitAsync(scope, ToSpec(template, sample, sampleType), cancellationToken);
        if (!result.Accepted)
        {
            throw TemplateException.Invalid(result.SafeError ?? "WhatsApp did not accept the template.");
        }

        var status = FromProviderStatus(result.Status);
        var submitted = template with
        {
            Status = status == TemplateStatus.Draft ? TemplateStatus.AwaitingApproval : status,
            UpdatedAt = now,
            UpdatedBy = actorId,
            DecisionNote = null,
            DecidedAt = status is TemplateStatus.Approved ? now : null,
            SubmittedAt = now,
            ProviderTemplateId = result.ProviderTemplateId,
        };
        await Save(scope, submitted, cancellationToken);
        return submitted;
    }

    /// <summary>Asks WhatsApp what it decided about each template and brings the catalogue in line: statuses and reasons
    /// change on templates already submitted, and templates that exist in the WhatsApp account but not here are added.</summary>
    public async Task<TemplateSyncResult> SyncAsync(TenantScope scope, string actorId, CancellationToken cancellationToken = default)
    {
        if (provider is null || !provider.IsConnected(scope))
        {
            return new TemplateSyncResult(false, 0, 0, 0, "WhatsApp is not connected for this workspace.");
        }

        var listed = await provider.ListAsync(scope, cancellationToken);
        if (!listed.Ok && listed.Templates.Count == 0)
        {
            return new TemplateSyncResult(false, 0, 0, 0, listed.SafeError);
        }

        int updated = 0, imported = 0, skipped = 0;
        var now = DateTimeOffset.UtcNow;
        foreach (var remote in listed.Templates)
        {
            var language = NormaliseLanguage(remote.Language);
            var local = await GetAsync(scope, remote.Name, language, cancellationToken);
            var status = FromProviderStatus(remote.Status);
            if (local is null || local.UpdatedAt == DateTimeOffset.UnixEpoch)
            {
                // Named placeholders ({{customer}}) cannot be filled in by number, so those are left in WhatsApp.
                if (string.IsNullOrWhiteSpace(remote.Body) || Regex.IsMatch(remote.Body, @"\{\{[a-zA-Z_]"))
                {
                    skipped++;
                    continue;
                }

                var count = Regex.Matches(remote.Body, @"\{\{(\d+)\}\}").Select(match => match.Value).Distinct().Count();
                var brought = new MessageTemplate(
                    remote.Name.ToLowerInvariant(), language, ParseCategory(remote.Category), status == TemplateStatus.Draft ? TemplateStatus.AwaitingApproval : status,
                    "Brought in from WhatsApp", remote.Body.Trim(), Enumerable.Range(1, count).Select(index => $"value_{index}").ToArray(), [], now, actorId,
                    remote.RejectedReason, status is TemplateStatus.Approved or TemplateStatus.Rejected ? now : null)
                {
                    ProviderTemplateId = remote.Id,
                    SubmittedAt = now,
                    Footer = remote.Footer,
                };
                if (brought.Problems().Count > 0)
                {
                    skipped++;
                    continue;
                }

                await Save(scope, brought, cancellationToken);
                imported++;
                continue;
            }

            if (local.Status == TemplateStatus.Draft)
            {
                continue;
            }

            var next = status == TemplateStatus.Draft ? local.Status : status;
            var note = next == TemplateStatus.Rejected ? remote.RejectedReason ?? local.DecisionNote ?? "WhatsApp rejected this template." : local.DecisionNote;
            if (next == local.Status && local.ProviderTemplateId == remote.Id && note == local.DecisionNote)
            {
                continue;
            }

            await Save(scope, local with
            {
                Status = next,
                UpdatedAt = now,
                UpdatedBy = actorId,
                DecisionNote = note,
                DecidedAt = next is TemplateStatus.Approved or TemplateStatus.Rejected or TemplateStatus.Paused ? now : local.DecidedAt,
                ProviderTemplateId = remote.Id ?? local.ProviderTemplateId,
            }, cancellationToken);
            updated++;
        }

        return new TemplateSyncResult(true, updated, imported, skipped, listed.Ok ? null : listed.SafeError);
    }

    /// <summary>Removes a template. One that was published is removed from WhatsApp too, so the name is free again.</summary>
    public async Task DeleteAsync(TenantScope scope, string name, string language, CancellationToken cancellationToken = default)
    {
        var template = await RequireAsync(scope, name, language, cancellationToken);
        if (template.UpdatedAt == DateTimeOffset.UnixEpoch)
        {
            throw TemplateException.Conflict("A standard template cannot be removed. It stays as a draft until you change it.");
        }

        if (template.ProviderTemplateId is not null && provider is not null && provider.IsConnected(scope))
        {
            var removed = await provider.DeleteAsync(scope, template.Name, cancellationToken);
            if (!removed.Ok)
            {
                throw TemplateException.Invalid(removed.SafeError ?? "WhatsApp did not remove the template.");
            }
        }

        await store.DeleteAsync(scope, Kind, template.Key, cancellationToken);
    }

    public sealed record TemplateAsset(string AssetId, string ContentType, byte[] Bytes);

    /// <summary>Keeps a header picture for the workspace. Only a JPEG or PNG within the size WhatsApp accepts is kept.</summary>
    public async Task<string> SaveAssetAsync(TenantScope scope, byte[] bytes, CancellationToken cancellationToken = default)
    {
        if (bytes.Length == 0)
        {
            throw TemplateException.Invalid("The picture is empty.");
        }

        if (bytes.Length > MaxPictureBytes)
        {
            throw TemplateException.Invalid("The picture is larger than 4 MB. Choose a smaller one.");
        }

        var contentType = SniffPicture(bytes) ?? throw TemplateException.Invalid("The header picture must be a JPEG or a PNG.");
        var assetId = Guid.NewGuid().ToString("N");
        await store.SaveAsync(scope, AssetKind, assetId, JsonSerializer.Serialize(new { contentType, data = Convert.ToBase64String(bytes) }, Json), cancellationToken);
        return assetId;
    }

    public async Task<TemplateAsset?> GetAssetAsync(TenantScope scope, string assetId, CancellationToken cancellationToken = default)
    {
        var record = await store.GetAsync(scope, AssetKind, assetId, cancellationToken);
        if (record is null)
        {
            return null;
        }

        try
        {
            using var document = JsonDocument.Parse(record.PayloadJson);
            return new TemplateAsset(
                assetId, document.RootElement.GetProperty("contentType").GetString() ?? "image/jpeg",
                Convert.FromBase64String(document.RootElement.GetProperty("data").GetString() ?? string.Empty));
        }
        catch (Exception exception) when (exception is JsonException or FormatException or KeyNotFoundException)
        {
            return null;
        }
    }

    private static string? SniffPicture(byte[] bytes) =>
        bytes.Length > 3 && bytes[0] == 0xFF && bytes[1] == 0xD8 ? "image/jpeg"
        : bytes.Length > 8 && bytes[0] == 0x89 && bytes[1] == 0x50 && bytes[2] == 0x4E && bytes[3] == 0x47 ? "image/png"
        : null;

    public static WhatsAppTemplateSpec ToSpec(MessageTemplate template, byte[]? sample, string? sampleType)
    {
        var buttons = template.Buttons.Select(label => new WhatsAppTemplateButtonSpec("QUICK_REPLY", label.Trim(), null))
            .Concat((template.LinkButtons ?? []).Select(link => link.Kind == TemplateLinkButton.Url
                ? new WhatsAppTemplateButtonSpec("URL", link.Label.Trim(), link.Value.Trim())
                : new WhatsAppTemplateButtonSpec("PHONE_NUMBER", link.Label.Trim(), link.Value.Trim())))
            .ToArray();
        return new WhatsAppTemplateSpec(
            template.Name,
            MetaLanguage(template.Language),
            template.Category.ToString().ToUpperInvariant(),
            template.HasImageHeader ? "IMAGE" : template.HasTextHeader ? "TEXT" : null,
            template.HasTextHeader ? template.HeaderTextValue?.Trim() : null,
            sample,
            sampleType,
            template.Body,
            template.PlaceholderCount > 0 ? template.ExampleValues() : [],
            string.IsNullOrWhiteSpace(template.Footer) ? null : template.Footer.Trim(),
            buttons);
    }

    /// <summary>WhatsApp writes a language with a capital region (en_US); the catalogue keeps everything lower case.</summary>
    public static string MetaLanguage(string language)
    {
        var parts = language.Trim().Replace('-', '_').Split('_', 2);
        return parts.Length == 2 ? $"{parts[0].ToLowerInvariant()}_{parts[1].ToUpperInvariant()}" : parts[0].ToLowerInvariant();
    }

    private static string NormaliseLanguage(string language) => language.Trim().Replace('-', '_').ToLowerInvariant();

    private static TemplateStatus FromProviderStatus(string? status) => (status ?? string.Empty).ToUpperInvariant() switch
    {
        "APPROVED" => TemplateStatus.Approved,
        "REJECTED" => TemplateStatus.Rejected,
        "PAUSED" or "DISABLED" => TemplateStatus.Paused,
        "PENDING" or "IN_APPEAL" or "PENDING_DELETION" or "PENDING_REVIEW" => TemplateStatus.AwaitingApproval,
        _ => TemplateStatus.Draft,
    };

    private static TemplateCategory ParseCategory(string? value) => (value ?? string.Empty).ToUpperInvariant() switch
    {
        "MARKETING" => TemplateCategory.Marketing,
        "AUTHENTICATION" => TemplateCategory.Authentication,
        _ => TemplateCategory.Utility,
    };

    /// <summary>Records what WhatsApp decided. Until the provider reports it automatically, a person enters it, and the
    /// record carries who and when.</summary>
    public async Task<MessageTemplate> RecordDecisionAsync(
        TenantScope scope, string name, string language, TemplateStatus decision, string? note, string actorId, CancellationToken cancellationToken = default)
    {
        if (decision is not (TemplateStatus.Approved or TemplateStatus.Rejected or TemplateStatus.Paused))
        {
            throw TemplateException.Invalid("A decision is approved, rejected or paused.");
        }

        var template = await RequireAsync(scope, name, language, cancellationToken);
        if (template.Status is TemplateStatus.Draft)
        {
            throw TemplateException.Conflict("Submit the template to WhatsApp before recording its decision.");
        }

        var cleanNote = string.IsNullOrWhiteSpace(note) ? null : note.Trim();
        if (decision == TemplateStatus.Rejected && cleanNote is null)
        {
            throw TemplateException.Invalid("Say why WhatsApp rejected it, so the next draft can fix that.");
        }

        var now = DateTimeOffset.UtcNow;
        var decided = template with { Status = decision, UpdatedAt = now, UpdatedBy = actorId, DecisionNote = cleanNote, DecidedAt = now };
        await Save(scope, decided, cancellationToken);
        return decided;
    }

    /// <summary>Loads templates the owner supplies (for example ones already approved by WhatsApp). The status in the file
    /// is kept, because the file is the record of what WhatsApp decided. Returns how many were stored and what was refused.</summary>
    public async Task<TemplateImportResult> ImportAsync(
        TenantScope scope, IReadOnlyList<MessageTemplate> templates, string actorId, CancellationToken cancellationToken = default)
    {
        var stored = 0;
        var refused = new List<string>();
        foreach (var incoming in templates)
        {
            var clean = Clean(incoming) with { UpdatedAt = DateTimeOffset.UtcNow, UpdatedBy = actorId };
            var problems = clean.Problems();
            if (problems.Count > 0)
            {
                refused.Add($"{clean.Name} ({clean.Language}): {problems[0]}");
                continue;
            }

            await Save(scope, clean, cancellationToken);
            stored++;
        }

        return new TemplateImportResult(stored, refused);
    }

    private async Task<MessageTemplate> RequireAsync(TenantScope scope, string name, string language, CancellationToken cancellationToken) =>
        await GetAsync(scope, name, language, cancellationToken) ?? throw TemplateException.NotFound("That template does not exist.");

    private static MessageTemplate Clean(MessageTemplate template) => template with
    {
        Name = (template.Name ?? string.Empty).Trim().ToLowerInvariant(),
        Language = (template.Language ?? string.Empty).Trim().ToLowerInvariant(),
        Purpose = (template.Purpose ?? string.Empty).Trim(),
        Body = (template.Body ?? string.Empty).Trim(),
        Parameters = (template.Parameters ?? []).Select(parameter => parameter.Trim()).ToArray(),
        Buttons = (template.Buttons ?? []).Select(label => label.Trim()).ToArray(),
    };

    private static void RequireValid(MessageTemplate template)
    {
        var problems = template.Problems();
        if (problems.Count > 0)
        {
            throw TemplateException.Invalid(problems[0]);
        }
    }

    private Task Save(TenantScope scope, MessageTemplate template, CancellationToken cancellationToken) =>
        store.SaveAsync(scope, Kind, template.Key, JsonSerializer.Serialize(template, Json), cancellationToken);

    private static MessageTemplate? Read(string json)
    {
        try
        {
            return JsonSerializer.Deserialize<MessageTemplate>(json, Json);
        }
        catch (JsonException)
        {
            return null;
        }
    }
}

public sealed record TemplateImportResult(int Stored, IReadOnlyList<string> Refused);

public sealed record TemplateSyncResult(bool Ok, int Updated, int Imported, int Skipped, string? Message);
