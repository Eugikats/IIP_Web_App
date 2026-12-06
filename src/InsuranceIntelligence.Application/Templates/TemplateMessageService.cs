using InsuranceIntelligence.Application.SalesLeads;
using InsuranceIntelligence.Application.WhatsApp;
using InsuranceIntelligence.Domain.Common;
using InsuranceIntelligence.Domain.Compliance;
using InsuranceIntelligence.Domain.Integrations;

namespace InsuranceIntelligence.Application.Templates;

/// <summary>One approved-template message to send to someone who may not have written in the last 24 hours.</summary>
public sealed record TemplateSendRequest(
    string TemplateName,
    string Language,
    string RecipientWaId,
    IReadOnlyList<string> Values,
    string Purpose,
    string ConsentBasis,
    string IdempotencyKey,
    string ActorId,
    Guid? CaseId = null);

/// <summary>What happened to a template send. A blocked send says why in words a person can act on, and nothing was sent.</summary>
public sealed record TemplateSendResult(bool Sent, string State, string? Reason, Guid? MessageId, string? Text)
{
    /// <summary>Why a blocked send did not go, as a stable word a caller can act on (a campaign pauses for some and
    /// skips a person for others), while <see cref="Reason"/> stays the sentence a person reads.</summary>
    public string? Code { get; init; }

    public static TemplateSendResult Blocked(string reason, string? code = null) => new(false, "Blocked", reason, null, null) { Code = code };

    public const string CodeOutsideHours = "outside_hours";
    public const string CodeNotConnected = "not_connected";
    public const string CodeNotSendable = "not_sendable";
    public const string CodeConsentWithdrawn = "consent_withdrawn";
    public const string CodeNoNumber = "no_number";
    public const string CodeRender = "render";
}

/// <summary>
/// Sends an approved template. Unlike a reply inside the 24-hour window, a template may be the first thing a person
/// hears from the business, so the proof that they may be messaged is the consent the caller has checked and names, not
/// an earlier message from them. Everything else still holds: the template must be approved by WhatsApp, a recorded
/// withdrawal of consent stops it, marketing goes out only in sending hours, the words are filled with no gaps, a
/// retry never sends twice, and a workspace without a connected number sends nothing and says so.
/// </summary>
public sealed class TemplateMessageService(
    TemplateCatalogService catalogue,
    IWhatsAppChannelConfigurationRepository channelConfiguration,
    IWhatsAppMessageRepository messages,
    IWhatsAppOutboundProvider outbound,
    IConsentRepository? consentRepository = null,
    TimeProvider? clock = null,
    TemplateMediaCache? mediaCache = null)
{
    private DateTimeOffset Now => (clock ?? TimeProvider.System).GetUtcNow();

    public async Task<TemplateSendResult> SendAsync(TenantScope scope, TemplateSendRequest request, CancellationToken cancellationToken = default)
    {
        var waId = Digits(request.RecipientWaId);
        if (waId.Length < 9)
        {
            return TemplateSendResult.Blocked("There is no usable phone number on record.", TemplateSendResult.CodeNoNumber);
        }

        var template = await catalogue.FindSendableAsync(scope, request.TemplateName, request.Language, cancellationToken);
        if (template is null)
        {
            var known = await catalogue.GetAsync(scope, request.TemplateName, request.Language, cancellationToken)
                ?? await catalogue.GetAsync(scope, request.TemplateName, DefaultTemplates.Language, cancellationToken);
            return TemplateSendResult.Blocked(known is null
                ? $"There is no template called {request.TemplateName}."
                : $"The template {known.Name} has not been approved by WhatsApp yet (it is {Describe(known.Status)}).", TemplateSendResult.CodeNotSendable);
        }

        if (consentRepository is not null)
        {
            var current = await consentRepository.GetCurrentAsync(scope, waId, ConsentPurposes.WhatsApp, cancellationToken);
            if (current is not null && !ConsentEnforcementGuard.IsPermitted(current))
            {
                return TemplateSendResult.Blocked("This person withdrew consent to be messaged on WhatsApp.", TemplateSendResult.CodeConsentWithdrawn);
            }
        }

        if (template.Category == TemplateCategory.Marketing && !OutreachService.WithinSendingHours(Now))
        {
            return TemplateSendResult.Blocked("Outside sending hours: marketing messages go out between 07:00 and 20:00 East Africa time.", TemplateSendResult.CodeOutsideHours);
        }

        string text;
        try
        {
            text = template.Render(request.Values);
        }
        catch (TemplateRenderException failure)
        {
            return TemplateSendResult.Blocked(failure.Message, TemplateSendResult.CodeRender);
        }

        var existing = await messages.FindByIdempotencyKeyAsync(scope, request.IdempotencyKey, cancellationToken);
        if (existing is not null)
        {
            return new TemplateSendResult(
                existing.DeliveryState != WhatsAppDeliveryState.Failed, existing.DeliveryState.ToString(), existing.SafeError, existing.MessageId, existing.CustomerSafeBody);
        }

        var configuration = await channelConfiguration.GetAsync(scope, cancellationToken);
        if (configuration is null || string.IsNullOrWhiteSpace(configuration.PhoneNumberId))
        {
            return TemplateSendResult.Blocked("WhatsApp is not connected for this workspace.", TemplateSendResult.CodeNotConnected);
        }

        if (!outbound.IsConfigured)
        {
            return TemplateSendResult.Blocked("WhatsApp outbound is not configured.", TemplateSendResult.CodeNotConnected);
        }

        // A template with a picture in its header carries that picture on every message. WhatsApp keeps an uploaded
        // picture for 30 days, so it is uploaded once per sending number and the id is reused.
        string? headerMediaId = null;
        if (template.HasImageHeader)
        {
            var uploaded = await HeaderMediaAsync(scope, template, configuration.PhoneNumberId, cancellationToken);
            if (uploaded.Error is not null)
            {
                return TemplateSendResult.Blocked(uploaded.Error);
            }

            headerMediaId = uploaded.MediaId;
        }

        var now = Now;
        var pending = new WhatsAppMessage
        {
            MessageId = Guid.NewGuid(),
            Scope = scope,
            CaseId = request.CaseId,
            ThreadId = WhatsAppMessagingService.BuildThreadId(configuration.PhoneNumberId, waId),
            BusinessPhoneNumberId = configuration.PhoneNumberId,
            ContactWaId = waId,
            Direction = WhatsAppMessageDirection.Outbound,
            ContentType = WhatsAppContentType.Template,
            CustomerSafeBody = text,
            TemplateName = template.Name,
            Language = template.Language,
            Purpose = request.Purpose.Trim(),
            ConsentBasis = request.ConsentBasis.Trim(),
            ApprovedByUserId = request.ActorId,
            ApprovedAt = now,
            IdempotencyKey = request.IdempotencyKey,
            DeliveryState = WhatsAppDeliveryState.Queued,
            CreatedAt = now,
            UpdatedAt = now,
            CorrelationId = Guid.NewGuid().ToString("N"),
        };
        await messages.SaveAsync(pending, cancellationToken);

        WhatsAppMessage result;
        try
        {
            // Positional placeholders: the keys are the numbers, in order.
            var parameters = request.Values.Take(template.PlaceholderCount)
                .Select((value, index) => (Key: (index + 1).ToString(), Value: value))
                .ToDictionary(pair => pair.Key, pair => pair.Value);
            var provider = await outbound.SendAsync(
                new WhatsAppProviderSendRequest(
                    pending.BusinessPhoneNumberId, waId, text, template.Name, TemplateCatalogService.MetaLanguage(template.Language), null, request.IdempotencyKey, parameters)
                {
                    HeaderFormat = template.HasImageHeader ? "IMAGE" : null,
                    HeaderMediaId = headerMediaId,
                },
                cancellationToken);
            result = pending with
            {
                ProviderMessageId = provider.ProviderMessageId,
                DeliveryState = provider.Accepted ? WhatsAppDeliveryState.ProviderAccepted : WhatsAppDeliveryState.Failed,
                ProviderAcceptedAt = provider.Accepted ? DateTimeOffset.UtcNow : null,
                FailedAt = provider.Accepted ? null : DateTimeOffset.UtcNow,
                ProviderErrorCode = provider.ProviderErrorCode,
                SafeError = provider.SafeError,
                UpdatedAt = DateTimeOffset.UtcNow,
            };
        }
        catch (Exception failure) when (failure is OperationCanceledException or HttpRequestException && !cancellationToken.IsCancellationRequested)
        {
            // Not knowing is not failing: the message may have left. Hold it for reconciliation instead of risking a second send.
            result = pending with
            {
                DeliveryState = WhatsAppDeliveryState.Unknown,
                SafeError = "The provider did not confirm. Check before trying again.",
                UpdatedAt = DateTimeOffset.UtcNow,
            };
        }

        await messages.SaveAsync(result, cancellationToken);
        return result.DeliveryState == WhatsAppDeliveryState.Failed
            ? TemplateSendResult.Blocked(result.SafeError ?? "WhatsApp did not accept the message.")
            : new TemplateSendResult(true, result.DeliveryState.ToString(), null, result.MessageId, text);
    }

    private async Task<(string? MediaId, string? Error)> HeaderMediaAsync(
        TenantScope scope, MessageTemplate template, string phoneNumberId, CancellationToken cancellationToken)
    {
        var cacheKey = $"{phoneNumberId}:{template.HeaderAssetId}";
        if (mediaCache?.TryGet(cacheKey, Now) is { } cached)
        {
            return (cached, null);
        }

        var asset = await catalogue.GetAssetAsync(scope, template.HeaderAssetId ?? string.Empty, cancellationToken);
        if (asset is null)
        {
            return (null, $"The header picture of {template.Name} is missing. Add it again on the template.");
        }

        var upload = await outbound.UploadMediaAsync(
            phoneNumberId, asset.Bytes, asset.ContentType, asset.ContentType == "image/png" ? "header.png" : "header.jpg", cancellationToken);
        if (!upload.Ok || upload.MediaId is null)
        {
            return (null, upload.SafeError ?? "WhatsApp did not accept the header picture.");
        }

        mediaCache?.Set(cacheKey, upload.MediaId, Now.AddDays(20));
        return (upload.MediaId, null);
    }

    private static string Describe(TemplateStatus status) => status switch
    {
        TemplateStatus.Draft => "still a draft",
        TemplateStatus.AwaitingApproval => "waiting for WhatsApp's decision",
        TemplateStatus.Rejected => "rejected",
        TemplateStatus.Paused => "paused",
        _ => status.ToString().ToLowerInvariant(),
    };

    private static string Digits(string value) => new(value.Where(char.IsDigit).ToArray());
}

/// <summary>Remembers the id WhatsApp gave an uploaded header picture, so a campaign uploads it once rather than for every
/// recipient. An id is good for 30 days; it is kept for 20.</summary>
public sealed class TemplateMediaCache
{
    private readonly System.Collections.Concurrent.ConcurrentDictionary<string, (string MediaId, DateTimeOffset Expires)> entries = new();

    public string? TryGet(string key, DateTimeOffset now) =>
        entries.TryGetValue(key, out var entry) && entry.Expires > now ? entry.MediaId : null;

    public void Set(string key, string mediaId, DateTimeOffset expires) => entries[key] = (mediaId, expires);
}
