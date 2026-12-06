using InsuranceIntelligence.Api.Common;
using InsuranceIntelligence.Api.Workflow;
using InsuranceIntelligence.Domain.Audit;
using InsuranceIntelligence.Domain.Cases;
using InsuranceIntelligence.Domain.Documents;
using InsuranceIntelligence.Domain.Products;

namespace InsuranceIntelligence.Api.Documents;

/// <summary>
/// The document type catalog an insurer owns (claim intake build prompt outcome A): the eight
/// built-in types every tenant starts with, plus any type an admin adds that the classifier does
/// not recognise. Versioned exactly like CommunicationTemplate: every save is a new row, nothing
/// is overwritten in place.
/// </summary>
public static class DocumentTypeCatalogEndpoints
{
    /// <summary>The kinds of document a person can pick when uploading. Given a claim, the workspace's own extra kinds
    /// are limited to those that claim's product asks for, so a motor claim is not offered a burial permit.</summary>
    public static async Task<IResult> ListUploadOptions(
        IDocumentTypeCatalogRepository repository,
        ICaseRepository caseRepository,
        ICaseDocumentRepository documentRepository,
        IDocumentChecklistProvider checklistProvider,
        HttpContext httpContext,
        CancellationToken cancellationToken,
        Guid? caseId = null)
    {
        if (!WorkflowEndpoints.TryResolveScope(httpContext, out var scope, out _, out var validationError))
        {
            return WorkflowEndpoints.Validation("tenantScope", validationError);
        }

        HashSet<string>? relevantCustomKeys = null;
        if (caseId is { } id && await caseRepository.GetAsync(id, cancellationToken) is { } claimCase && claimCase.Scope.Matches(scope))
        {
            var documents = await documentRepository.ListForCaseAsync(id, scope, cancellationToken);
            var checklist = await checklistProvider.BuildChecklistAsync(claimCase, documents, cancellationToken);
            relevantCustomKeys = checklist.CustomRequired.Select(item => item.Key)
                .Concat(checklist.CustomOptional.Select(item => item.Key))
                .ToHashSet(StringComparer.OrdinalIgnoreCase);
        }

        var current = await repository.ListCurrentAsync(scope, cancellationToken);
        var byKey = current.ToDictionary(definition => definition.Key, StringComparer.OrdinalIgnoreCase);
        var options = new List<DocumentTypeUploadOption>();
        foreach (var builtIn in DefaultDocumentTypeCatalog.Defaults())
        {
            if (byKey.TryGetValue(builtIn.Key, out var configured))
            {
                if (configured.Active)
                {
                    options.Add(new DocumentTypeUploadOption(configured.Key, configured.CustomerLabel, configured.Description));
                }

                continue;
            }

            options.Add(new DocumentTypeUploadOption(builtIn.Key, builtIn.CustomerLabel, builtIn.Description));
        }

        options.AddRange(current
            .Where(definition => definition.Active && definition.BuiltInType is null
                && (relevantCustomKeys is null || relevantCustomKeys.Contains(definition.Key)))
            .Select(definition => new DocumentTypeUploadOption(definition.Key, definition.CustomerLabel, definition.Description)));

        return Results.Ok(options.OrderBy(option => option.CustomerLabel, StringComparer.OrdinalIgnoreCase).ToArray());
    }

    public static async Task<IResult> ListCurrent(
        IDocumentTypeCatalogRepository repository,
        HttpContext httpContext,
        CancellationToken cancellationToken)
    {
        if (!WorkflowEndpoints.TryResolveScope(httpContext, out var scope, out _, out var validationError))
        {
            return WorkflowEndpoints.Validation("tenantScope", validationError);
        }

        var current = await repository.ListCurrentAsync(scope, cancellationToken);
        return Results.Ok(current.OrderBy(d => d.CustomerLabel, StringComparer.OrdinalIgnoreCase).Select(ToResponse).ToArray());
    }

    public static async Task<IResult> ListVersions(
        string key,
        IDocumentTypeCatalogRepository repository,
        HttpContext httpContext,
        CancellationToken cancellationToken)
    {
        if (!WorkflowEndpoints.TryResolveScope(httpContext, out var scope, out _, out var validationError))
        {
            return WorkflowEndpoints.Validation("tenantScope", validationError);
        }

        var versions = await repository.ListVersionsAsync(scope, key, cancellationToken);
        return Results.Ok(versions.OrderByDescending(d => d.Version).Select(ToResponse).ToArray());
    }

    public static async Task<IResult> SaveVersion(
        string key,
        SaveDocumentTypeDefinitionRequest request,
        IDocumentTypeCatalogRepository repository,
        IAuditRepository auditRepository,
        HttpContext httpContext,
        CancellationToken cancellationToken)
    {
        if (!WorkflowEndpoints.TryResolveScope(httpContext, out var scope, out _, out var validationError))
        {
            return WorkflowEndpoints.Validation("tenantScope", validationError);
        }

        if (string.IsNullOrWhiteSpace(key))
        {
            return WorkflowEndpoints.Validation("key", "A stable key is required.");
        }

        if (string.IsNullOrWhiteSpace(request.CustomerLabel))
        {
            return WorkflowEndpoints.Validation("customerLabel", "The words a customer sees for this document are required.");
        }

        if (string.IsNullOrWhiteSpace(request.Description))
        {
            return WorkflowEndpoints.Validation("description", "A plain-words reason this document is needed is required.");
        }

        var actor = WorkflowEndpoints.GetActor(httpContext, null);
        if (string.IsNullOrWhiteSpace(actor))
        {
            return WorkflowEndpoints.Validation("userId", "Authenticated user context is required to change the document type catalog.");
        }

        var auditReason = AuditReasonReader.Read(httpContext);
        if (string.IsNullOrWhiteSpace(auditReason))
        {
            return WorkflowEndpoints.Validation("auditReason", "A reason is required to change the document type catalog.");
        }

        var current = await repository.GetCurrentAsync(scope, key, cancellationToken);
        IReadOnlyList<ExtractionFieldSpec>? extractionFields = current?.ExtractionFields;
        if (request.ExtractionFields is not null)
        {
            var specs = request.ExtractionFields
                .Where(spec => !string.IsNullOrWhiteSpace(spec.ExtractedKey) || !string.IsNullOrWhiteSpace(spec.ClaimFieldKey))
                .ToArray();
            if (specs.Any(spec => string.IsNullOrWhiteSpace(spec.ExtractedKey) || string.IsNullOrWhiteSpace(spec.ClaimFieldKey)))
            {
                return WorkflowEndpoints.Validation("extractionFields", "Each reading rule needs both the value to read and the question it fills in.");
            }

            if (specs.Length > 40 || specs.Select(spec => spec.ClaimFieldKey!.Trim().ToLowerInvariant()).Distinct().Count() != specs.Length)
            {
                return WorkflowEndpoints.Validation("extractionFields", "A document can fill in each question once, and at most 40 questions.");
            }

            extractionFields = specs.Select(spec => new ExtractionFieldSpec(spec.ExtractedKey!.Trim(), spec.ClaimFieldKey!.Trim())).ToArray();
        }

        var builtInType = Enum.TryParse<DocumentType>(key, ignoreCase: true, out var parsed) ? parsed : (DocumentType?)null;
        var version = new DocumentTypeDefinition
        {
            DefinitionId = current?.DefinitionId ?? Guid.NewGuid(),
            VersionId = Guid.NewGuid(),
            Scope = scope,
            Version = (current?.Version ?? 0) + 1,
            Key = key.Trim(),
            CustomerLabel = request.CustomerLabel.Trim(),
            Description = request.Description.Trim(),
            BuiltInType = builtInType,
            Active = request.Active,
            ExtractionFields = extractionFields,
            UpdatedByUserId = actor,
            UpdatedAt = DateTimeOffset.UtcNow,
            ChangeReason = auditReason,
        };

        await repository.SaveAsync(version, cancellationToken);
        await auditRepository.WriteAsync(
            AuditEvent.DocumentTypeDefinitionSaved(scope, actor, version.Key, version.Version, version.Active, auditReason, httpContext.TraceIdentifier),
            cancellationToken);

        return Results.Ok(ToResponse(version));
    }

    /// <summary>Seeds the tenant's catalog with the eight built-in types. Idempotent: a key that
    /// already exists for this tenant (built-in or custom) is left alone, so running this again
    /// after an admin has customised a label never overwrites their edit.</summary>
    public static async Task<IResult> SeedDefaults(
        IDocumentTypeCatalogRepository repository,
        IAuditRepository auditRepository,
        HttpContext httpContext,
        CancellationToken cancellationToken)
    {
        if (!WorkflowEndpoints.TryResolveScope(httpContext, out var scope, out _, out var validationError))
        {
            return WorkflowEndpoints.Validation("tenantScope", validationError);
        }

        var actor = WorkflowEndpoints.GetActor(httpContext, null);
        if (string.IsNullOrWhiteSpace(actor))
        {
            return WorkflowEndpoints.Validation("userId", "Authenticated user context is required to seed the document type catalog.");
        }

        var existing = await repository.ListCurrentAsync(scope, cancellationToken);
        var existingKeys = existing.Select(d => d.Key).ToHashSet(StringComparer.OrdinalIgnoreCase);

        var created = new List<DocumentTypeDefinitionResponse>();
        foreach (var definition in DefaultDocumentTypeCatalog.BuildFor(scope, actor, DateTimeOffset.UtcNow))
        {
            if (existingKeys.Contains(definition.Key))
            {
                continue;
            }

            await repository.SaveAsync(definition, cancellationToken);
            await auditRepository.WriteAsync(
                AuditEvent.DocumentTypeDefinitionSaved(scope, actor, definition.Key, definition.Version, definition.Active, definition.ChangeReason, httpContext.TraceIdentifier),
                cancellationToken);
            created.Add(ToResponse(definition));
        }

        return Results.Ok(new { seeded = created.Count, types = created });
    }

    /// <summary>Claim intake build prompt outcome A's other acceptance test: an admin view listing
    /// any existing product whose document matrix already holds a key the tenant's active catalog
    /// does not recognise, so a silent drop that already happened (a typo saved before this
    /// validation existed) becomes visible instead of staying invisible. Nothing here is rewritten
    /// automatically.</summary>
    public static async Task<IResult> ListUnresolvedProductDocumentKeys(
        IProductRepository productRepository,
        IDocumentTypeCatalogRepository catalogRepository,
        HttpContext httpContext,
        CancellationToken cancellationToken)
    {
        if (!WorkflowEndpoints.TryResolveScope(httpContext, out var scope, out _, out var validationError))
        {
            return WorkflowEndpoints.Validation("tenantScope", validationError);
        }

        var activeCatalogKeys = (await catalogRepository.ListCurrentAsync(scope, cancellationToken))
            .Where(d => d.Active)
            .Select(d => d.Key)
            .ToHashSet(StringComparer.OrdinalIgnoreCase);

        var products = await productRepository.ListCurrentForAllProductsAsync(scope, cancellationToken);
        var flagged = products
            .Select(product => new
            {
                product,
                unresolvedKeys = product.DocumentMatrix
                    .Select(entry => entry.DocumentKey)
                    .Where(entryKey => !Enum.TryParse<DocumentType>(entryKey, ignoreCase: true, out _) && !activeCatalogKeys.Contains(entryKey))
                    .Distinct(StringComparer.OrdinalIgnoreCase)
                    .ToArray(),
            })
            .Where(entry => entry.unresolvedKeys.Length > 0)
            .Select(entry => new UnresolvedProductDocumentKeysResponse(
                entry.product.ProductId,
                entry.product.Name,
                entry.product.Version,
                entry.unresolvedKeys))
            .ToArray();

        return Results.Ok(flagged);
    }

    private static DocumentTypeDefinitionResponse ToResponse(DocumentTypeDefinition definition) =>
        new(
            definition.DefinitionId,
            definition.Key,
            definition.Version,
            definition.CustomerLabel,
            definition.Description,
            definition.BuiltInType?.ToString(),
            definition.Active,
            definition.UpdatedByUserId,
            definition.UpdatedAt,
            definition.ChangeReason,
            (definition.ExtractionFields ?? []).Select(spec => new ExtractionFieldSpecRequest(spec.ExtractedKey, spec.ClaimFieldKey)).ToArray());
}

public sealed record ExtractionFieldSpecRequest(string? ExtractedKey, string? ClaimFieldKey);

public sealed record SaveDocumentTypeDefinitionRequest(
    string? CustomerLabel,
    string? Description,
    bool Active,
    IReadOnlyList<ExtractionFieldSpecRequest>? ExtractionFields = null);

public sealed record DocumentTypeDefinitionResponse(
    Guid DefinitionId,
    string Key,
    int Version,
    string CustomerLabel,
    string Description,
    string? BuiltInType,
    bool Active,
    string UpdatedByUserId,
    DateTimeOffset UpdatedAt,
    string ChangeReason,
    IReadOnlyList<ExtractionFieldSpecRequest>? ExtractionFields = null);

public sealed record DocumentTypeUploadOption(string Key, string CustomerLabel, string Description);

public sealed record UnresolvedProductDocumentKeysResponse(
    Guid ProductId,
    string ProductName,
    int Version,
    IReadOnlyList<string> UnresolvedDocumentKeys);
