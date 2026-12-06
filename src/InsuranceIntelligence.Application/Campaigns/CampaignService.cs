using System.Diagnostics;
using System.Text.Json;
using System.Text.Json.Serialization;
using InsuranceIntelligence.Application.Templates;
using InsuranceIntelligence.Application.Workspaces;
using InsuranceIntelligence.Domain.Common;
using InsuranceIntelligence.Domain.Integrations;

namespace InsuranceIntelligence.Application.Campaigns;

/// <summary>
/// Sends one approved WhatsApp template to each person on an uploaded list. A person approves the campaign (the words are
/// the template's, fixed and already approved by WhatsApp); after that Kato sends, a few messages at a time, inside the
/// hours marketing may go out, stopping the moment something every message needs (the connection, the template) fails.
/// Replies are answered by the same assistant that answers any customer. Nothing is reported as sent that was not: each
/// person's own state is read back from WhatsApp's delivery reports.
/// </summary>
public sealed class CampaignService(
    IWorkspaceRecordStore store,
    TemplateCatalogService templates,
    TemplateMessageService sender,
    IWhatsAppMessageRepository messages,
    TimeProvider? clock = null)
{
    public const string CampaignKind = "campaign";
    public const int MaxRecipients = 5000;
    public const int MaxAttributeColumns = 30;
    public const int MinConsentBasisLength = 20;

    private const int BatchSeconds = 70;
    private const int BatchMessages = 200;
    private const int ConsecutiveFailuresBeforePause = 5;
    private static readonly TimeSpan Pace = TimeSpan.FromMilliseconds(120);

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() },
    };

    private DateTimeOffset Now => (clock ?? TimeProvider.System).GetUtcNow();

    private static string RecipientKind(string campaignId) => $"cr-{campaignId}";

    public async Task<IReadOnlyList<Campaign>> ListAsync(TenantScope scope, CancellationToken cancellationToken = default) =>
        (await store.ListAsync(scope, CampaignKind, 200, cancellationToken))
            .Select(record => Read<Campaign>(record.PayloadJson))
            .OfType<Campaign>()
            .OrderByDescending(campaign => campaign.CreatedAt)
            .ToArray();

    public async Task<Campaign?> GetAsync(TenantScope scope, string campaignId, CancellationToken cancellationToken = default)
    {
        var record = await store.GetAsync(scope, CampaignKind, campaignId, cancellationToken);
        return record is null ? null : Read<Campaign>(record.PayloadJson);
    }

    public async Task<IReadOnlyList<CampaignRecipient>> ListRecipientsAsync(TenantScope scope, string campaignId, CancellationToken cancellationToken = default) =>
        (await store.ListAsync(scope, RecipientKind(campaignId), MaxRecipients + 1, cancellationToken))
            .Select(record => Read<CampaignRecipient>(record.PayloadJson))
            .OfType<CampaignRecipient>()
            .OrderBy(recipient => recipient.Index)
            .ToArray();

    public async Task<Campaign> CreateAsync(TenantScope scope, CreateCampaignRequest request, string actorId, CancellationToken cancellationToken = default)
    {
        var name = request.Name?.Trim() ?? string.Empty;
        if (name.Length < 3 || name.Length > 120)
        {
            throw CampaignException.Invalid("Give the campaign a name of 3 to 120 characters.");
        }

        var basis = request.ConsentBasis?.Trim() ?? string.Empty;
        if (basis.Length < MinConsentBasisLength)
        {
            throw CampaignException.Invalid("Say in a sentence why these people may be messaged on WhatsApp (for example, that they asked to hear from you). This is kept with every message.");
        }

        var rows = request.Rows ?? [];
        if (rows.Count == 0)
        {
            throw CampaignException.Invalid("The list has no people in it.");
        }

        if (rows.Count > MaxRecipients)
        {
            throw CampaignException.Invalid($"A campaign can hold up to {MaxRecipients:N0} people. Split the list and make a campaign for each part.");
        }

        var template = await templates.GetAsync(scope, request.TemplateName ?? string.Empty, request.TemplateLanguage ?? DefaultTemplates.Language, cancellationToken)
            ?? throw CampaignException.Invalid("Choose a template.");
        var values = request.Values ?? [];
        if (values.Count != template.PlaceholderCount)
        {
            throw CampaignException.Invalid($"The template {template.Name} has {template.PlaceholderCount} value(s) to fill in and {values.Count} were chosen.");
        }

        if (values.Any(value => string.IsNullOrWhiteSpace(value.Value)))
        {
            throw CampaignException.Invalid("Every value of the template needs a column or some words.");
        }

        if (values.Any(value => value.Kind is not (CampaignValueSource.Column or CampaignValueSource.Text)))
        {
            throw CampaignException.Invalid("Each value of the template comes from a column or from words you write.");
        }

        var campaignId = Guid.NewGuid().ToString("N");
        var now = Now;
        var seen = new HashSet<string>(StringComparer.Ordinal);
        var recipients = new List<CampaignRecipient>(rows.Count);
        for (var index = 0; index < rows.Count; index++)
        {
            var row = rows[index];
            var recipientName = Truncate(row.Name, 120) ?? string.Empty;
            var attributes = Clean(row.Attributes);
            var phone = NormalisePhone(row.Phone);
            string? skip = null;
            if (phone is null)
            {
                skip = "No usable phone number.";
            }
            else if (!seen.Add(phone))
            {
                skip = "The same number appears earlier in the list.";
            }
            else
            {
                skip = MissingValue(values, recipientName, attributes);
            }

            recipients.Add(new CampaignRecipient
            {
                Index = index,
                Name = recipientName,
                Phone = phone ?? Truncate(row.Phone, 40) ?? string.Empty,
                Attributes = attributes,
                Status = skip is null ? RecipientStatus.Pending : RecipientStatus.Skipped,
                Reason = skip,
                UpdatedAt = now,
            });
        }

        var campaign = new Campaign
        {
            CampaignId = campaignId,
            Name = name,
            TemplateName = template.Name,
            TemplateLanguage = template.Language,
            Values = values.Select(value => new CampaignValueSource(value.Kind, value.Value.Trim())).ToArray(),
            ConsentBasis = basis.Length > 400 ? basis[..400] : basis,
            Status = CampaignStatus.Draft,
            CreatedBy = actorId,
            CreatedAt = now,
            Counts = Count(recipients),
            SourceFileName = Truncate(request.SourceFileName, 200),
        };
        foreach (var recipient in recipients)
        {
            await SaveRecipientAsync(scope, campaignId, recipient, cancellationToken);
        }

        await SaveAsync(scope, campaign, cancellationToken);
        return campaign;
    }

    /// <summary>What the first few messages will say, with each person's own values in place, before anything is sent.</summary>
    public async Task<IReadOnlyList<CampaignPreview>> PreviewAsync(TenantScope scope, string campaignId, int take, CancellationToken cancellationToken = default)
    {
        var campaign = await RequireAsync(scope, campaignId, cancellationToken);
        var template = await templates.GetAsync(scope, campaign.TemplateName, campaign.TemplateLanguage, cancellationToken)
            ?? throw CampaignException.Invalid("The template of this campaign no longer exists.");
        var previews = new List<CampaignPreview>();
        foreach (var recipient in (await ListRecipientsAsync(scope, campaignId, cancellationToken)).Take(Math.Clamp(take, 1, 20)))
        {
            if (recipient.Status == RecipientStatus.Skipped)
            {
                previews.Add(new CampaignPreview(DisplayName(recipient), recipient.Phone, string.Empty, true, recipient.Reason));
                continue;
            }

            try
            {
                previews.Add(new CampaignPreview(DisplayName(recipient), recipient.Phone, template.Render(ValuesFor(campaign, recipient)), false, null));
            }
            catch (TemplateRenderException failure)
            {
                previews.Add(new CampaignPreview(DisplayName(recipient), recipient.Phone, string.Empty, true, failure.Message));
            }
        }

        return previews;
    }

    /// <summary>The person's approval: from here Kato sends. The template must be approved by WhatsApp and someone must be left to message.</summary>
    public async Task<Campaign> StartAsync(TenantScope scope, string campaignId, string actorId, CancellationToken cancellationToken = default)
    {
        var campaign = await RequireAsync(scope, campaignId, cancellationToken);
        if (campaign.Status is not (CampaignStatus.Draft or CampaignStatus.Paused))
        {
            throw CampaignException.Conflict(campaign.Status == CampaignStatus.Sending
                ? "This campaign is already being sent."
                : "This campaign has finished and cannot be sent again. Make a new one.");
        }

        var template = await templates.FindSendableAsync(scope, campaign.TemplateName, campaign.TemplateLanguage, cancellationToken);
        if (template is null)
        {
            throw CampaignException.Conflict($"The template {campaign.TemplateName} has not been approved by WhatsApp yet, so nothing can be sent.");
        }

        var recipients = await ListRecipientsAsync(scope, campaignId, cancellationToken);
        if (!recipients.Any(recipient => recipient.Status == RecipientStatus.Pending))
        {
            throw CampaignException.Conflict("There is nobody left to message in this campaign.");
        }

        var started = campaign with
        {
            Status = CampaignStatus.Sending,
            StartedBy = campaign.StartedBy ?? actorId,
            StartedAt = campaign.StartedAt ?? Now,
            Note = null,
            NextSendAt = null,
        };
        await SaveAsync(scope, started, cancellationToken);
        return started;
    }

    public async Task<Campaign> PauseAsync(TenantScope scope, string campaignId, CancellationToken cancellationToken = default)
    {
        var campaign = await RequireAsync(scope, campaignId, cancellationToken);
        if (campaign.Status != CampaignStatus.Sending)
        {
            throw CampaignException.Conflict("Only a campaign that is being sent can be paused.");
        }

        var paused = campaign with { Status = CampaignStatus.Paused, Note = "Paused by a person. Nothing more is sent until it is started again." };
        await SaveAsync(scope, paused, cancellationToken);
        return paused;
    }

    public async Task<Campaign> CancelAsync(TenantScope scope, string campaignId, CancellationToken cancellationToken = default)
    {
        var campaign = await RequireAsync(scope, campaignId, cancellationToken);
        if (campaign.Status is CampaignStatus.Completed or CampaignStatus.Cancelled)
        {
            throw CampaignException.Conflict("This campaign has already finished.");
        }

        var recipients = await ListRecipientsAsync(scope, campaignId, cancellationToken);
        foreach (var recipient in recipients.Where(recipient => recipient.Status == RecipientStatus.Pending))
        {
            await SaveRecipientAsync(scope, campaignId, recipient with { Status = RecipientStatus.Skipped, Reason = "The campaign was cancelled before this message was sent.", UpdatedAt = Now }, cancellationToken);
        }

        var cancelled = campaign with
        {
            Status = CampaignStatus.Cancelled,
            CompletedAt = Now,
            Note = "Cancelled by a person. Messages already sent cannot be taken back.",
            Counts = Count(await ListRecipientsAsync(scope, campaignId, cancellationToken)),
        };
        await SaveAsync(scope, cancelled, cancellationToken);
        return cancelled;
    }

    /// <summary>Sends the campaign's message to one number, with the first person's values, so a person can see exactly what
    /// arrives before approving the rest. Counts as nobody on the list.</summary>
    public async Task<TemplateSendResult> SendTestAsync(TenantScope scope, string campaignId, string phone, string actorId, CancellationToken cancellationToken = default)
    {
        var campaign = await RequireAsync(scope, campaignId, cancellationToken);
        var normalised = NormalisePhone(phone) ?? throw CampaignException.Invalid("Enter a phone number with its country code, such as +256700000000.");
        var first = (await ListRecipientsAsync(scope, campaignId, cancellationToken)).FirstOrDefault(recipient => recipient.Status != RecipientStatus.Skipped)
            ?? throw CampaignException.Invalid("There is no valid person on the list to take the values from.");
        return await sender.SendAsync(
            scope,
            new TemplateSendRequest(
                campaign.TemplateName, campaign.TemplateLanguage, normalised, ValuesFor(campaign, first), "campaign_test",
                $"Test of the campaign \"{campaign.Name}\", sent by the person who wrote it to their own number.",
                $"campaign-test:{campaign.CampaignId}:{normalised}:{Now:yyyyMMddHHmm}", actorId),
            cancellationToken);
    }

    public sealed record BatchResult(int Remaining, DateTimeOffset? NextAt, CampaignStatus Status);

    /// <summary>Sends the next few messages. Called again and again by a background job until everyone has had their turn.</summary>
    public async Task<BatchResult> RunBatchAsync(TenantScope scope, string campaignId, CancellationToken cancellationToken = default)
    {
        var campaign = await GetAsync(scope, campaignId, cancellationToken);
        if (campaign is null || campaign.Status != CampaignStatus.Sending)
        {
            return new BatchResult(0, null, campaign?.Status ?? CampaignStatus.Cancelled);
        }

        var recipients = (await ListRecipientsAsync(scope, campaignId, cancellationToken)).ToList();
        var watch = Stopwatch.StartNew();
        DateTimeOffset? nextAt = null;
        var sentThisBatch = 0;
        var consecutiveFailures = 0;
        string? lastFailure = null;
        var pauseNote = (string?)null;

        foreach (var recipient in recipients.Where(recipient => recipient.Status == RecipientStatus.Pending).OrderBy(recipient => recipient.Index).ToArray())
        {
            if (cancellationToken.IsCancellationRequested || watch.Elapsed.TotalSeconds > BatchSeconds || sentThisBatch >= BatchMessages)
            {
                break;
            }

            // A person who pauses or cancels is obeyed within a few messages, not at the end of the list.
            if (sentThisBatch > 0 && sentThisBatch % 10 == 0 && (await GetAsync(scope, campaignId, cancellationToken))?.Status != CampaignStatus.Sending)
            {
                return await FinishAsync(scope, campaignId, recipients, null, cancellationToken);
            }

            TemplateSendResult result;
            try
            {
                result = await sender.SendAsync(
                    scope,
                    new TemplateSendRequest(
                        campaign.TemplateName, campaign.TemplateLanguage, recipient.Phone, ValuesFor(campaign, recipient), "campaign",
                        $"Campaign \"{campaign.Name}\": {campaign.ConsentBasis}", $"campaign:{campaign.CampaignId}:{recipient.Index}",
                        campaign.StartedBy ?? campaign.CreatedBy),
                    cancellationToken);
            }
            catch (Exception exception) when (exception is not OperationCanceledException)
            {
                result = TemplateSendResult.Blocked("The message could not be sent just now.");
            }

            sentThisBatch++;
            var now = Now;
            if (result.Sent)
            {
                consecutiveFailures = 0;
                await Update(recipient with
                {
                    Status = RecipientStatus.Sent,
                    MessageId = result.MessageId?.ToString("N"),
                    Reason = result.State == nameof(WhatsAppDeliveryState.Unknown) ? "WhatsApp did not confirm. Check before sending again." : null,
                    UpdatedAt = now,
                });
            }
            else if (result.Code == TemplateSendResult.CodeOutsideHours)
            {
                nextAt = NextSendingWindow(now);
                break;
            }
            else if (result.Code is TemplateSendResult.CodeNotConnected or TemplateSendResult.CodeNotSendable)
            {
                pauseNote = result.Reason;
                break;
            }
            else if (result.Code is TemplateSendResult.CodeConsentWithdrawn or TemplateSendResult.CodeNoNumber or TemplateSendResult.CodeRender)
            {
                await Update(recipient with { Status = RecipientStatus.Skipped, Reason = result.Reason, UpdatedAt = now });
            }
            else
            {
                consecutiveFailures++;
                lastFailure = result.Reason;
                await Update(recipient with { Status = RecipientStatus.Failed, Reason = result.Reason, UpdatedAt = now });
                if (consecutiveFailures >= ConsecutiveFailuresBeforePause)
                {
                    pauseNote = $"{ConsecutiveFailuresBeforePause} messages in a row failed, so sending stopped. The last reason: {lastFailure}";
                    break;
                }
            }

            await Task.Delay(Pace, cancellationToken);
        }

        return await FinishAsync(scope, campaignId, recipients, (pauseNote, nextAt), cancellationToken);

        Task Update(CampaignRecipient changed)
        {
            recipients[recipients.FindIndex(item => item.Index == changed.Index)] = changed;
            return SaveRecipientAsync(scope, campaignId, changed, cancellationToken);
        }
    }

    private async Task<BatchResult> FinishAsync(
        TenantScope scope, string campaignId, List<CampaignRecipient> recipients, (string? PauseNote, DateTimeOffset? NextAt)? outcome, CancellationToken cancellationToken)
    {
        var campaign = await RequireAsync(scope, campaignId, cancellationToken);
        var counts = Count(recipients);
        var next = campaign with { Counts = counts };
        if (campaign.Status == CampaignStatus.Sending)
        {
            if (outcome?.PauseNote is { } note)
            {
                next = next with { Status = CampaignStatus.Paused, Note = note, NextSendAt = null };
            }
            else if (counts.Pending == 0)
            {
                next = next with { Status = CampaignStatus.Completed, CompletedAt = Now, Note = null, NextSendAt = null };
            }
            else if (outcome?.NextAt is { } at)
            {
                next = next with { Note = "Waiting for sending hours: marketing messages go out between 07:00 and 20:00 East Africa time.", NextSendAt = at };
            }
        }

        await SaveAsync(scope, next, cancellationToken);
        return new BatchResult(counts.Pending, outcome?.NextAt, next.Status);
    }

    /// <summary>Reads back what WhatsApp reported for each message sent (delivered, read, failed) and who has replied.</summary>
    public async Task<Campaign> ReconcileAsync(TenantScope scope, string campaignId, CancellationToken cancellationToken = default)
    {
        var campaign = await RequireAsync(scope, campaignId, cancellationToken);
        var recipients = (await ListRecipientsAsync(scope, campaignId, cancellationToken)).ToList();
        var changed = false;

        foreach (var recipient in recipients.Where(item => item.MessageId is not null && item.Status is RecipientStatus.Sent or RecipientStatus.Delivered).Take(400).ToArray())
        {
            if (!Guid.TryParseExact(recipient.MessageId, "N", out var messageId) || await messages.GetAsync(scope, messageId, cancellationToken) is not { } message)
            {
                continue;
            }

            var status = message.DeliveryState switch
            {
                WhatsAppDeliveryState.Read => RecipientStatus.Read,
                WhatsAppDeliveryState.Delivered => RecipientStatus.Delivered,
                WhatsAppDeliveryState.Failed => RecipientStatus.Failed,
                _ => recipient.Status,
            };
            if (status == recipient.Status)
            {
                continue;
            }

            var updated = recipient with { Status = status, Reason = status == RecipientStatus.Failed ? message.SafeError ?? "WhatsApp could not deliver the message." : null, UpdatedAt = Now };
            recipients[recipients.FindIndex(item => item.Index == updated.Index)] = updated;
            await SaveRecipientAsync(scope, campaignId, updated, cancellationToken);
            changed = true;
        }

        if (campaign.StartedAt is { } since)
        {
            var replied = (await messages.ListSinceAsync(scope, since, cancellationToken))
                .Where(message => message.Direction == WhatsAppMessageDirection.Inbound)
                .Select(message => message.ContactWaId)
                .ToHashSet(StringComparer.Ordinal);
            foreach (var recipient in recipients.Where(item => !item.Replied && item.MessageId is not null && replied.Contains(item.Phone)).ToArray())
            {
                var updated = recipient with { Replied = true };
                recipients[recipients.FindIndex(item => item.Index == updated.Index)] = updated;
                await SaveRecipientAsync(scope, campaignId, updated, cancellationToken);
                changed = true;
            }
        }

        var counts = Count(recipients);
        if (!changed && counts == campaign.Counts)
        {
            return campaign;
        }

        var refreshed = campaign with { Counts = counts };
        await SaveAsync(scope, refreshed, cancellationToken);
        return refreshed;
    }

    /// <summary>The next 07:00 East Africa time at or after now.</summary>
    public static DateTimeOffset NextSendingWindow(DateTimeOffset now)
    {
        var offset = TimeSpan.FromHours(3);
        var local = now.ToOffset(offset);
        var today = new DateTimeOffset(local.Year, local.Month, local.Day, 7, 0, 0, offset);
        return local < today ? today : today.AddDays(1);
    }

    public static string? NormalisePhone(string? raw)
    {
        var digits = new string((raw ?? string.Empty).Where(char.IsDigit).ToArray());
        if (digits.StartsWith("00", StringComparison.Ordinal))
        {
            digits = digits[2..];
        }
        else if (digits.Length == 10 && digits[0] == '0')
        {
            digits = "256" + digits[1..];
        }
        else if (digits.Length == 9 && digits[0] == '7')
        {
            digits = "256" + digits;
        }

        return digits.Length is >= 9 and <= 15 ? digits : null;
    }

    public static CampaignCounts Count(IEnumerable<CampaignRecipient> recipients)
    {
        int total = 0, pending = 0, sent = 0, delivered = 0, read = 0, failed = 0, skipped = 0, replied = 0;
        foreach (var recipient in recipients)
        {
            total++;
            switch (recipient.Status)
            {
                case RecipientStatus.Pending: pending++; break;
                case RecipientStatus.Sent: sent++; break;
                case RecipientStatus.Delivered: delivered++; break;
                case RecipientStatus.Read: read++; break;
                case RecipientStatus.Failed: failed++; break;
                default: skipped++; break;
            }

            if (recipient.Replied)
            {
                replied++;
            }
        }

        return new CampaignCounts(total, pending, sent, delivered, read, failed, skipped, replied);
    }

    private static IReadOnlyList<string> ValuesFor(Campaign campaign, CampaignRecipient recipient) =>
        campaign.Values.Select(source => source.Kind == CampaignValueSource.Text ? source.Value : Lookup(source.Value, recipient.Name, recipient.Attributes)).ToArray();

    private static string? MissingValue(IReadOnlyList<CampaignValueSource> values, string name, IReadOnlyDictionary<string, string> attributes)
    {
        foreach (var source in values.Where(source => source.Kind == CampaignValueSource.Column))
        {
            if (string.IsNullOrWhiteSpace(Lookup(source.Value, name, attributes)))
            {
                return $"No value in the column \"{source.Value}\".";
            }
        }

        return null;
    }

    /// <summary>A column's value for one person. "name" and "first name" come from the name; any other column from the list's own.</summary>
    private static string Lookup(string column, string name, IReadOnlyDictionary<string, string> attributes)
    {
        var key = column.Trim();
        if (attributes.FirstOrDefault(pair => string.Equals(pair.Key, key, StringComparison.OrdinalIgnoreCase)) is { Key: not null } found)
        {
            return found.Value;
        }

        return key.ToLowerInvariant() switch
        {
            "name" or "full name" or "full_name" => name,
            "first name" or "first_name" or "firstname" => name.Split(' ', StringSplitOptions.RemoveEmptyEntries).FirstOrDefault() ?? string.Empty,
            _ => string.Empty,
        };
    }

    private static string DisplayName(CampaignRecipient recipient) => string.IsNullOrWhiteSpace(recipient.Name) ? recipient.Phone : recipient.Name;

    private static IReadOnlyDictionary<string, string> Clean(IReadOnlyDictionary<string, string>? attributes) =>
        (attributes ?? new Dictionary<string, string>())
            .Where(pair => !string.IsNullOrWhiteSpace(pair.Key))
            .Take(MaxAttributeColumns)
            .ToDictionary(pair => pair.Key.Trim(), pair => Truncate(pair.Value, 200) ?? string.Empty, StringComparer.OrdinalIgnoreCase);

    private static string? Truncate(string? value, int length)
    {
        var text = value?.Trim();
        return string.IsNullOrEmpty(text) ? null : text.Length > length ? text[..length] : text;
    }

    private async Task<Campaign> RequireAsync(TenantScope scope, string campaignId, CancellationToken cancellationToken) =>
        await GetAsync(scope, campaignId, cancellationToken) ?? throw CampaignException.NotFound("That campaign does not exist.");

    private Task SaveAsync(TenantScope scope, Campaign campaign, CancellationToken cancellationToken) =>
        store.SaveAsync(scope, CampaignKind, campaign.CampaignId, JsonSerializer.Serialize(campaign, Json), cancellationToken);

    private Task SaveRecipientAsync(TenantScope scope, string campaignId, CampaignRecipient recipient, CancellationToken cancellationToken) =>
        store.SaveAsync(scope, RecipientKind(campaignId), recipient.Index.ToString("D5"), JsonSerializer.Serialize(recipient, Json), cancellationToken);

    private static T? Read<T>(string json) where T : class
    {
        try
        {
            return JsonSerializer.Deserialize<T>(json, Json);
        }
        catch (JsonException)
        {
            return null;
        }
    }
}
