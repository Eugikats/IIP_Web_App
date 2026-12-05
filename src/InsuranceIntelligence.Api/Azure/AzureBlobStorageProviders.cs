using System.Text;
using Azure;
using Azure.AI.DocumentIntelligence;
using Azure.Storage.Blobs.Models;
using InsuranceIntelligence.Domain.Common;
using InsuranceIntelligence.Domain.Documents;
using InsuranceIntelligence.Domain.Knowledge;
using InsuranceIntelligence.Domain.Storage;
using InsuranceIntelligence.Infrastructure.Configuration;

namespace InsuranceIntelligence.Api.Azure;

public sealed class AzureBlobDocumentStorageProvider(InfrastructureOptions options, ILogger<AzureBlobDocumentStorageProvider> logger) : IDocumentStorageProvider
{
    public async Task<DocumentStorageResult> StoreAsync(DocumentStorageRequest request, CancellationToken cancellationToken = default)
    {
        var container = AzureProviderSupport.BlobContainer(options.AzureBlob, options.AzureBlob.DocumentContainer);
        await container.CreateIfNotExistsAsync(PublicAccessType.None, cancellationToken: cancellationToken);

        var objectKey = AzureProviderSupport.SafeBlobName(
            request.Scope,
            "cases",
            request.CaseId.ToString(),
            "documents",
            $"{request.DocumentId}_{request.OriginalFileName}");
        var blob = container.GetBlobClient(objectKey);
        var headers = new BlobHttpHeaders { ContentType = string.IsNullOrWhiteSpace(request.ContentType) ? "application/octet-stream" : request.ContentType };

        logger.LogInformation("Uploading claim document to Azure Blob. Tenant={TenantId} Workspace={WorkspaceId} CaseId={CaseId} DocumentId={DocumentId}",
            request.Scope.TenantId, request.Scope.WorkspaceId, request.CaseId, request.DocumentId);
        await blob.UploadAsync(request.Content, headers, cancellationToken: cancellationToken);
        return new DocumentStorageResult(objectKey, headers.ContentType, request.FileSizeBytes);
    }

    public async Task<string> StoreDerivativeAsync(
        TenantScope scope,
        Guid caseId,
        Guid documentId,
        string name,
        string contentType,
        Stream content,
        CancellationToken cancellationToken = default)
    {
        var container = AzureProviderSupport.BlobContainer(options.AzureBlob, options.AzureBlob.DocumentContainer);
        await container.CreateIfNotExistsAsync(PublicAccessType.None, cancellationToken: cancellationToken);
        var objectKey = AzureProviderSupport.SafeBlobName(scope, "cases", caseId.ToString(), "derived", $"{documentId}_{name}");
        await container.GetBlobClient(objectKey).UploadAsync(
            content,
            new BlobHttpHeaders { ContentType = string.IsNullOrWhiteSpace(contentType) ? "application/octet-stream" : contentType },
            cancellationToken: cancellationToken);
        return objectKey;
    }

    public async Task<int> DeleteCaseObjectsAsync(TenantScope scope, Guid caseId, CancellationToken cancellationToken = default)
    {
        var container = AzureProviderSupport.BlobContainer(options.AzureBlob, options.AzureBlob.DocumentContainer);
        return await DeleteByPrefixAsync(container, AzureProviderSupport.SafeBlobName(scope, "cases", caseId.ToString()) + "/", cancellationToken);
    }

    public async Task<int> DeleteDocumentObjectsAsync(TenantScope scope, Guid caseId, Guid documentId, string objectKey, CancellationToken cancellationToken = default)
    {
        EnsureScopedReference(scope, objectKey);
        var container = AzureProviderSupport.BlobContainer(options.AzureBlob, options.AzureBlob.DocumentContainer);
        var count = (await container.GetBlobClient(objectKey).DeleteIfExistsAsync(cancellationToken: cancellationToken)).Value ? 1 : 0;
        return count + await DeleteByPrefixAsync(container, AzureProviderSupport.SafeBlobName(scope, "cases", caseId.ToString(), "derived") + $"/{documentId}_", cancellationToken);
    }

    private static async Task<int> DeleteByPrefixAsync(global::Azure.Storage.Blobs.BlobContainerClient container, string prefix, CancellationToken cancellationToken)
    {
        var count = 0;
        await foreach (var item in container.GetBlobsAsync(prefix: prefix, cancellationToken: cancellationToken))
        {
            if ((await container.GetBlobClient(item.Name).DeleteIfExistsAsync(cancellationToken: cancellationToken)).Value)
            {
                count++;
            }
        }

        return count;
    }

    public async Task<Stream> ReadAsync(TenantScope scope, string objectKey, CancellationToken cancellationToken = default)
    {
        EnsureScopedReference(scope, objectKey);
        var container = AzureProviderSupport.BlobContainer(options.AzureBlob, options.AzureBlob.DocumentContainer);
        var blob = container.GetBlobClient(objectKey);

        logger.LogInformation("Reading claim document from Azure Blob. Tenant={TenantId} Workspace={WorkspaceId}",
            scope.TenantId, scope.WorkspaceId);
        var response = await blob.DownloadStreamingAsync(cancellationToken: cancellationToken);
        return response.Value.Content;
    }

    public async Task<string> WriteNormalizedArtifactAsync(
        TenantScope scope,
        string objectKey,
        string artifactName,
        string normalizedJson,
        CancellationToken cancellationToken = default)
    {
        EnsureScopedReference(scope, objectKey);
        var container = AzureProviderSupport.BlobContainer(options.AzureBlob, options.AzureBlob.DocumentContainer);
        await container.CreateIfNotExistsAsync(PublicAccessType.None, cancellationToken: cancellationToken);
        var artifactKey = AzureProviderSupport.SafeBlobName(
            scope,
            "cases",
            "artifacts",
            Path.GetFileNameWithoutExtension(objectKey),
            artifactName);
        var blob = container.GetBlobClient(artifactKey);

        logger.LogInformation("Writing normalized document artifact to Azure Blob. Tenant={TenantId} Workspace={WorkspaceId}",
            scope.TenantId, scope.WorkspaceId);
        await blob.UploadAsync(
            BinaryData.FromString(normalizedJson),
            new BlobUploadOptions { HttpHeaders = new BlobHttpHeaders { ContentType = "application/json" } },
            cancellationToken);
        return artifactKey;
    }

    private static void EnsureScopedReference(TenantScope scope, string objectKey)
    {
        var expectedPrefix = $"{scope.TenantId}/{scope.WorkspaceId}/";
        if (!objectKey.StartsWith(expectedPrefix, StringComparison.Ordinal))
        {
            throw new InvalidOperationException("Document storage reference is outside the requested tenant workspace.");
        }
    }
}

public sealed class AzureBlobKnowledgeStorageProvider(InfrastructureOptions options, ILogger<AzureBlobKnowledgeStorageProvider> logger) : IKnowledgeStorageProvider
{
    public async Task<KnowledgeStorageResult> StoreAsync(KnowledgeStorageRequest request, CancellationToken cancellationToken = default)
    {
        using var memory = new MemoryStream();
        await request.Content.CopyToAsync(memory, cancellationToken);
        var bytes = memory.ToArray();
        memory.Position = 0;

        var container = AzureProviderSupport.BlobContainer(options.AzureBlob, options.AzureBlob.KnowledgeContainer);
        await container.CreateIfNotExistsAsync(PublicAccessType.None, cancellationToken: cancellationToken);
        var objectKey = AzureProviderSupport.SafeBlobName(request.Scope, "knowledge", $"{request.KnowledgeDocumentId}_{request.OriginalFileName}");
        var blob = container.GetBlobClient(objectKey);
        var contentType = string.IsNullOrWhiteSpace(request.ContentType) ? "application/octet-stream" : request.ContentType;

        logger.LogInformation("Uploading knowledge document to Azure Blob. Tenant={TenantId} Workspace={WorkspaceId} KnowledgeDocumentId={KnowledgeDocumentId}",
            request.Scope.TenantId, request.Scope.WorkspaceId, request.KnowledgeDocumentId);
        await blob.UploadAsync(memory, new BlobHttpHeaders { ContentType = contentType }, cancellationToken: cancellationToken);

        return new KnowledgeStorageResult(objectKey, contentType, request.FileSizeBytes, await ExtractTextAsync(request, bytes, cancellationToken));
    }

    /// <summary>The words a policy wording actually says, so it can answer questions. PDF and Word files are read by
    /// Document Intelligence; this used to store a one-line placeholder for them instead, so an uploaded wording
    /// showed as approved and indexed while nothing it said could ever be found. If the file cannot be read the text
    /// is empty (no chunks are made) rather than a placeholder that would be retrieved as if it were the wording.</summary>
    private async Task<string> ExtractTextAsync(KnowledgeStorageRequest request, byte[] bytes, CancellationToken cancellationToken)
    {
        var extension = Path.GetExtension(request.OriginalFileName);
        if (string.Equals(extension, ".txt", StringComparison.OrdinalIgnoreCase)
            || string.Equals(extension, ".md", StringComparison.OrdinalIgnoreCase))
        {
            return Encoding.UTF8.GetString(bytes);
        }

        if (AzureProviderSupport.Missing(options.DocumentIntelligence.Endpoint))
        {
            logger.LogWarning("Knowledge document {KnowledgeDocumentId} is a {Extension} file but Document Intelligence is not configured, so its text was not read.",
                request.KnowledgeDocumentId, extension);
            return string.Empty;
        }

        try
        {
            var client = !options.DocumentIntelligence.UseManagedIdentity && !string.IsNullOrWhiteSpace(options.DocumentIntelligence.ApiKey)
                ? new DocumentIntelligenceClient(new Uri(options.DocumentIntelligence.Endpoint!), new AzureKeyCredential(options.DocumentIntelligence.ApiKey))
                : new DocumentIntelligenceClient(new Uri(options.DocumentIntelligence.Endpoint!), AzureProviderSupport.Credential());
            var operation = await client.AnalyzeDocumentAsync(
                WaitUntil.Completed,
                new AnalyzeDocumentOptions(AzureDocumentIntelligenceProvider.LayoutModelId, BinaryData.FromBytes(bytes)),
                cancellationToken);
            return KnowledgeText(operation.Value);
        }
        catch (Exception ex) when (ex is RequestFailedException or InvalidOperationException or NotSupportedException)
        {
            logger.LogWarning(ex, "Document Intelligence could not read knowledge document {KnowledgeDocumentId}.", request.KnowledgeDocumentId);
            return string.Empty;
        }
    }

    /// <summary>One paragraph per block, separated by blank lines, so the chunker sees each heading on its own line and
    /// keeps every section in its own piece. Page headers, footers and page numbers are left out.</summary>
    public static string KnowledgeText(AnalyzeResult result)
    {
        if (result.Paragraphs is not { Count: > 0 } paragraphs)
        {
            return result.Content ?? string.Empty;
        }

        return string.Join("\n\n", paragraphs
            .Where(paragraph => paragraph.Role is null
                || (paragraph.Role != ParagraphRole.PageHeader && paragraph.Role != ParagraphRole.PageFooter && paragraph.Role != ParagraphRole.PageNumber))
            .Select(paragraph => paragraph.Content.Trim())
            .Where(text => text.Length > 0));
    }
}

public sealed class AzureBlobEvidencePackStorageProvider(InfrastructureOptions options, ILogger<AzureBlobEvidencePackStorageProvider> logger) : IEvidencePackStorageProvider
{
    public async Task<EvidencePackStorageResult> StoreAsync(EvidencePackStorageRequest request, CancellationToken cancellationToken = default)
    {
        var container = AzureProviderSupport.BlobContainer(options.AzureBlob, options.AzureBlob.EvidenceContainer);
        await container.CreateIfNotExistsAsync(PublicAccessType.None, cancellationToken: cancellationToken);
        var caseSegment = request.CaseId?.ToString() ?? "tenant";
        var objectKey = AzureProviderSupport.SafeBlobName(request.Scope, "evidence-packs", caseSegment, request.FileName);
        var blob = container.GetBlobClient(objectKey);
        var contentType = string.IsNullOrWhiteSpace(request.ContentType) ? "application/octet-stream" : request.ContentType;

        using var bufferedContent = new MemoryStream();
        await request.Content.CopyToAsync(bufferedContent, cancellationToken);
        var contentLength = bufferedContent.Length;
        bufferedContent.Position = 0;

        logger.LogInformation("Uploading evidence pack to Azure Blob. Tenant={TenantId} Workspace={WorkspaceId} CaseId={CaseId}",
            request.Scope.TenantId, request.Scope.WorkspaceId, request.CaseId);
        await blob.UploadAsync(bufferedContent, new BlobHttpHeaders { ContentType = contentType }, cancellationToken: cancellationToken);
        return new EvidencePackStorageResult(objectKey, contentType, contentLength);
    }

    public async Task<int> DeleteObjectAsync(TenantScope scope, string objectKey, CancellationToken cancellationToken = default)
    {
        EnsureScopedReference(scope, objectKey);
        var container = AzureProviderSupport.BlobContainer(options.AzureBlob, options.AzureBlob.EvidenceContainer);
        return (await container.GetBlobClient(objectKey).DeleteIfExistsAsync(cancellationToken: cancellationToken)).Value ? 1 : 0;
    }

    public async Task<Stream> ReadAsync(TenantScope scope, string objectKey, CancellationToken cancellationToken = default)
    {
        EnsureScopedReference(scope, objectKey);
        var container = AzureProviderSupport.BlobContainer(options.AzureBlob, options.AzureBlob.EvidenceContainer);
        var blob = container.GetBlobClient(objectKey);

        logger.LogInformation("Reading evidence pack from Azure Blob. Tenant={TenantId} Workspace={WorkspaceId}",
            scope.TenantId, scope.WorkspaceId);
        var response = await blob.DownloadStreamingAsync(cancellationToken: cancellationToken);
        return response.Value.Content;
    }

    private static void EnsureScopedReference(TenantScope scope, string objectKey)
    {
        var expectedPrefix = $"{scope.TenantId}/{scope.WorkspaceId}/";
        if (!objectKey.StartsWith(expectedPrefix, StringComparison.Ordinal))
        {
            throw new InvalidOperationException("Evidence pack storage reference is outside the requested tenant workspace.");
        }
    }
}
