using InsuranceIntelligence.Api.Auth;
using InsuranceIntelligence.Api.Workflow;
using InsuranceIntelligence.Application.Core;
using InsuranceIntelligence.Application.Templates;
using InsuranceIntelligence.Domain.Administration;
using InsuranceIntelligence.Domain.Audit;
using InsuranceIntelligence.Infrastructure.Configuration;

namespace InsuranceIntelligence.Api.Templates;

/// <summary>
/// The workspace's WhatsApp message templates: see them, edit a draft, mark one submitted, and record what WhatsApp decided.
/// Viewing needs the right to manage customer communications; changing needs the right to configure integrations. Every
/// change is audited by name and action, never by content. Nothing here talks to WhatsApp: submission to Meta and its decision
/// are recorded by a person until the provider reports them itself.
/// </summary>
public static class TemplateEndpoints
{
    public static async Task<IResult> List(TemplateCatalogService catalogue, InfrastructureOptions options, HttpContext httpContext, CancellationToken cancellationToken)
    {
        if (DemoAuthorization.Require(httpContext, options, Permission.ManageCustomerCommunications) is { } forbidden)
        {
            return forbidden;
        }

        if (!WorkflowEndpoints.TryResolveScope(httpContext, out var scope, out _, out var scopeError))
        {
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["tenantScope"] = [scopeError] });
        }

        var canPublish = catalogue.CanPublish(scope);
        return Results.Ok((await catalogue.ListAsync(scope, cancellationToken)).Select(template => Describe(template, canPublish)));
    }

    public static Task<IResult> SaveDraft(
        string name, string language, TemplateEditRequest request, TemplateCatalogService catalogue, IAuditWriter audit,
        InfrastructureOptions options, HttpContext httpContext, CancellationToken cancellationToken) =>
        Change(httpContext, options, "saved", name, audit, async (scope, userId) =>
            Describe(await catalogue.SaveDraftAsync(
                scope,
                new MessageTemplate(
                    name, language, ParseCategory(request.Category), TemplateStatus.Draft, request.Purpose ?? string.Empty, request.Body ?? string.Empty,
                    request.Parameters ?? [], request.Buttons ?? [], DateTimeOffset.UtcNow)
                {
                    HeaderFormat = NormaliseHeader(request.HeaderFormat),
                    HeaderTextValue = request.HeaderText,
                    HeaderAssetId = request.HeaderAssetId,
                    Footer = request.Footer,
                    LinkButtons = (request.LinkButtons ?? []).Select(link => new TemplateLinkButton(
                        string.Equals(link.Kind, "Phone", StringComparison.OrdinalIgnoreCase) ? TemplateLinkButton.Phone
                        : string.Equals(link.Kind, "Url", StringComparison.OrdinalIgnoreCase) ? TemplateLinkButton.Url : link.Kind ?? string.Empty,
                        link.Label ?? string.Empty, link.Value ?? string.Empty)).ToArray(),
                    Examples = request.Examples,
                },
                userId, cancellationToken), catalogue.CanPublish(scope)));

    public static Task<IResult> Sync(
        TemplateCatalogService catalogue, IAuditWriter audit, InfrastructureOptions options, HttpContext httpContext, CancellationToken cancellationToken) =>
        Change(httpContext, options, "synced", "whatsapp", audit, async (scope, userId) =>
            await catalogue.SyncAsync(scope, userId, cancellationToken));

    public static Task<IResult> Delete(
        string name, string language, TemplateCatalogService catalogue, IAuditWriter audit,
        InfrastructureOptions options, HttpContext httpContext, CancellationToken cancellationToken) =>
        Change(httpContext, options, "removed", name, audit, async (scope, _) =>
        {
            await catalogue.DeleteAsync(scope, name, language, cancellationToken);
            return new { removed = true };
        });

    /// <summary>Keeps the picture a template carries in its header and returns the id the template refers to it by.</summary>
    public static async Task<IResult> UploadHeaderImage(
        HttpRequest httpRequest, TemplateCatalogService catalogue, IAuditWriter audit,
        InfrastructureOptions options, HttpContext httpContext, CancellationToken cancellationToken)
    {
        if (!httpRequest.HasFormContentType)
        {
            return Results.Problem("Send the picture as a file.", statusCode: StatusCodes.Status400BadRequest);
        }

        var form = await httpRequest.ReadFormAsync(cancellationToken);
        var file = form.Files.FirstOrDefault();
        if (file is null)
        {
            return Results.Problem("Choose a picture.", statusCode: StatusCodes.Status400BadRequest);
        }

        if (file.Length > TemplateCatalogService.MaxPictureBytes)
        {
            return Results.Problem("The picture is larger than 4 MB. Choose a smaller one.", statusCode: StatusCodes.Status400BadRequest);
        }

        using var buffer = new MemoryStream();
        await file.CopyToAsync(buffer, cancellationToken);
        var bytes = buffer.ToArray();
        return await Change(httpContext, options, "picture added", "header", audit, async (scope, _) =>
            new { assetId = await catalogue.SaveAssetAsync(scope, bytes, cancellationToken) });
    }

    public static async Task<IResult> GetHeaderImage(
        string assetId, TemplateCatalogService catalogue, InfrastructureOptions options, HttpContext httpContext, CancellationToken cancellationToken)
    {
        if (DemoAuthorization.Require(httpContext, options, Permission.ManageCustomerCommunications) is { } forbidden)
        {
            return forbidden;
        }

        if (!WorkflowEndpoints.TryResolveScope(httpContext, out var scope, out _, out var scopeError))
        {
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["tenantScope"] = [scopeError] });
        }

        var asset = await catalogue.GetAssetAsync(scope, assetId, cancellationToken);
        return asset is null ? Results.NotFound() : Results.File(asset.Bytes, asset.ContentType);
    }

    private static string? NormaliseHeader(string? value) => (value ?? string.Empty).Trim().ToLowerInvariant() switch
    {
        "text" => MessageTemplate.HeaderText,
        "image" => MessageTemplate.HeaderImage,
        _ => null,
    };

    public static Task<IResult> Submit(
        string name, string language, TemplateCatalogService catalogue, IAuditWriter audit,
        InfrastructureOptions options, HttpContext httpContext, CancellationToken cancellationToken) =>
        Change(httpContext, options, "submitted", name, audit, async (scope, userId) =>
            Describe(await catalogue.SubmitAsync(scope, name, language, userId, cancellationToken), catalogue.CanPublish(scope)));

    public static Task<IResult> Decide(
        string name, string language, TemplateDecisionRequest request, TemplateCatalogService catalogue, IAuditWriter audit,
        InfrastructureOptions options, HttpContext httpContext, CancellationToken cancellationToken) =>
        Change(httpContext, options, "decided", name, audit, async (scope, userId) =>
        {
            if (!Enum.TryParse<TemplateStatus>(request.Decision, ignoreCase: true, out var decision))
            {
                throw TemplateException.Invalid("A decision is approved, rejected or paused.");
            }

            return Describe(await catalogue.RecordDecisionAsync(scope, name, language, decision, request.Note, userId, cancellationToken), catalogue.CanPublish(scope));
        });

    public static Task<IResult> Import(
        TemplateImportRequest request, TemplateCatalogService catalogue, IAuditWriter audit,
        InfrastructureOptions options, HttpContext httpContext, CancellationToken cancellationToken) =>
        Change(httpContext, options, "imported", "import", audit, async (scope, userId) =>
        {
            var parsed = new List<MessageTemplate>();
            var refused = new List<string>();
            foreach (var item in request.Templates ?? [])
            {
                if (!Enum.TryParse<TemplateStatus>(item.Status ?? "Draft", ignoreCase: true, out var status))
                {
                    refused.Add($"{item.Name}: unknown status {item.Status}.");
                    continue;
                }

                parsed.Add(new MessageTemplate(
                    item.Name ?? string.Empty, item.Language ?? DefaultTemplates.Language, ParseCategory(item.Category), status,
                    item.Purpose ?? string.Empty, item.Body ?? string.Empty, item.Parameters ?? [], item.Buttons ?? [], DateTimeOffset.UtcNow,
                    DecisionNote: status is TemplateStatus.Approved or TemplateStatus.Rejected ? "Imported with this status." : null,
                    DecidedAt: status is TemplateStatus.Approved or TemplateStatus.Rejected ? DateTimeOffset.UtcNow : null));
            }

            var result = await catalogue.ImportAsync(scope, parsed, userId, cancellationToken);
            return new { stored = result.Stored, refused = refused.Concat(result.Refused).ToArray() };
        });

    private static async Task<IResult> Change(
        HttpContext httpContext, InfrastructureOptions options, string action, string subject, IAuditWriter audit,
        Func<InsuranceIntelligence.Domain.Common.TenantScope, string, Task<object>> work)
    {
        if (DemoAuthorization.Require(httpContext, options, Permission.ConfigureIntegrations) is { } forbidden)
        {
            return forbidden;
        }

        if (!WorkflowEndpoints.TryResolveScope(httpContext, out var scope, out var userId, out var scopeError))
        {
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["tenantScope"] = [scopeError] });
        }

        if (string.IsNullOrWhiteSpace(userId))
        {
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["userId"] = ["A signed-in user is required to change templates."] });
        }

        try
        {
            var result = await work(scope, userId);
            await audit.WriteAsync(
                AuditEvent.WorkspaceSettingChanged(scope, userId, "template", action, subject, $"Template {subject} {action}.", httpContext.TraceIdentifier),
                httpContext.RequestAborted);
            return Results.Ok(result);
        }
        catch (TemplateException failure)
        {
            var status = failure.Code switch
            {
                "not_found" => StatusCodes.Status404NotFound,
                "conflict" => StatusCodes.Status409Conflict,
                _ => StatusCodes.Status400BadRequest,
            };
            return Results.Problem(failure.Message, statusCode: status);
        }
    }

    private static TemplateCategory ParseCategory(string? value) =>
        Enum.TryParse<TemplateCategory>(value, ignoreCase: true, out var category) ? category : TemplateCategory.Utility;

    private static object Describe(MessageTemplate template, bool canPublish) => new
    {
        canPublish,
        headerFormat = template.HeaderFormat ?? MessageTemplate.HeaderNone,
        headerText = template.HeaderTextValue,
        headerAssetId = template.HeaderAssetId,
        template.Footer,
        linkButtons = (template.LinkButtons ?? []).Select(link => new { kind = link.Kind, label = link.Label, value = link.Value }),
        examples = template.ExampleValues(),
        template.ProviderTemplateId,
        template.SubmittedAt,
        template.Name,
        template.Language,
        category = template.Category.ToString(),
        status = template.Status.ToString(),
        template.Purpose,
        template.Body,
        template.Parameters,
        template.Buttons,
        template.DecisionNote,
        template.DecidedAt,
        updatedAt = template.UpdatedAt == DateTimeOffset.UnixEpoch ? (DateTimeOffset?)null : template.UpdatedAt,
        template.UpdatedBy,
        isSendable = template.IsSendable,
        isEditable = template.IsEditable,
        isStandardDraft = template.UpdatedAt == DateTimeOffset.UnixEpoch,
        problems = template.Problems(),
    };
}

public sealed record TemplateLinkRequest(string? Kind, string? Label, string? Value);

public sealed record TemplateEditRequest(
    string? Category, string? Purpose, string? Body, IReadOnlyList<string>? Parameters, IReadOnlyList<string>? Buttons)
{
    public string? HeaderFormat { get; init; }
    public string? HeaderText { get; init; }
    public string? HeaderAssetId { get; init; }
    public string? Footer { get; init; }
    public IReadOnlyList<TemplateLinkRequest>? LinkButtons { get; init; }
    public IReadOnlyList<string>? Examples { get; init; }
}

public sealed record TemplateDecisionRequest(string? Decision, string? Note);

public sealed record TemplateImportItem(
    string? Name, string? Language, string? Category, string? Status, string? Purpose, string? Body, IReadOnlyList<string>? Parameters, IReadOnlyList<string>? Buttons);

public sealed record TemplateImportRequest(IReadOnlyList<TemplateImportItem>? Templates);
