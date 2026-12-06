using InsuranceIntelligence.Domain.Common;

namespace InsuranceIntelligence.Domain.Integrations;

/// <summary>One button on a template as WhatsApp takes it: a quick reply, a link or a phone number to call.</summary>
public sealed record WhatsAppTemplateButtonSpec(string Type, string Text, string? Value);

/// <summary>
/// What is sent to WhatsApp to ask for a template to be approved. The header picture, when there is one, travels as
/// the bytes of a sample, because WhatsApp wants to see an example of what will be sent before it decides.
/// </summary>
public sealed record WhatsAppTemplateSpec(
    string Name,
    string Language,
    string Category,
    string? HeaderFormat,
    string? HeaderText,
    byte[]? HeaderSample,
    string? HeaderSampleContentType,
    string Body,
    IReadOnlyList<string> BodyExamples,
    string? Footer,
    IReadOnlyList<WhatsAppTemplateButtonSpec> Buttons);

public sealed record WhatsAppTemplateSubmitResult(bool Accepted, string? ProviderTemplateId, string? Status, string? SafeError);

/// <summary>A template as WhatsApp holds it. <see cref="Status"/> is WhatsApp's own word: APPROVED, PENDING, REJECTED, PAUSED, DISABLED.</summary>
public sealed record WhatsAppProviderTemplate(
    string? Id,
    string Name,
    string Language,
    string Status,
    string? Category,
    string? RejectedReason,
    string? Body,
    string? HeaderFormat,
    string? Footer);

public sealed record WhatsAppTemplateListResult(bool Ok, IReadOnlyList<WhatsAppProviderTemplate> Templates, string? SafeError);

/// <summary>
/// Creates, lists and removes message templates on the workspace's own WhatsApp Business Account. Each call acts with
/// the credentials of the workspace named by the scope, so one workspace can never publish into another's account.
/// </summary>
public interface IWhatsAppTemplateProvider
{
    /// <summary>False when the workspace has no connected WhatsApp Business Account to publish to.</summary>
    bool IsConnected(TenantScope scope);

    Task<WhatsAppTemplateSubmitResult> SubmitAsync(TenantScope scope, WhatsAppTemplateSpec spec, CancellationToken cancellationToken = default);

    Task<WhatsAppTemplateListResult> ListAsync(TenantScope scope, CancellationToken cancellationToken = default);

    Task<(bool Ok, string? SafeError)> DeleteAsync(TenantScope scope, string name, CancellationToken cancellationToken = default);
}

/// <summary>Stand-in used when no WhatsApp connection exists, so nothing pretends a template was published.</summary>
public sealed class DisabledWhatsAppTemplateProvider : IWhatsAppTemplateProvider
{
    private const string Message = "WhatsApp is not connected for this workspace.";

    public bool IsConnected(TenantScope scope) => false;

    public Task<WhatsAppTemplateSubmitResult> SubmitAsync(TenantScope scope, WhatsAppTemplateSpec spec, CancellationToken cancellationToken = default) =>
        Task.FromResult(new WhatsAppTemplateSubmitResult(false, null, null, Message));

    public Task<WhatsAppTemplateListResult> ListAsync(TenantScope scope, CancellationToken cancellationToken = default) =>
        Task.FromResult(new WhatsAppTemplateListResult(false, [], Message));

    public Task<(bool Ok, string? SafeError)> DeleteAsync(TenantScope scope, string name, CancellationToken cancellationToken = default) =>
        Task.FromResult((false, (string?)Message));
}
