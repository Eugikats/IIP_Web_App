using System.Text.Json;
using InsuranceIntelligence.Api.Auth;
using InsuranceIntelligence.Api.Jobs;
using InsuranceIntelligence.Api.Workflow;
using InsuranceIntelligence.Application.Campaigns;
using InsuranceIntelligence.Application.Core;
using InsuranceIntelligence.Domain.Audit;
using InsuranceIntelligence.Domain.Common;
using InsuranceIntelligence.Domain.Jobs;

namespace InsuranceIntelligence.Api.Campaigns;

/// <summary>
/// Campaigns: a template sent to a list of people. A person uploads the list, chooses the approved template, says why
/// these people may be messaged, previews the words, tests them on their own phone, and approves. From then on Kato sends.
/// Every change is audited by name and action, never by the people on the list or the words sent.
/// </summary>
public static class CampaignEndpoints
{
    public static async Task<IResult> List(CampaignService service, HttpContext httpContext, CancellationToken cancellationToken)
    {
        if (!WorkflowEndpoints.TryResolveScope(httpContext, out var scope, out _, out var error))
        {
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["tenantScope"] = [error] });
        }

        return Results.Ok((await service.ListAsync(scope, cancellationToken)).Select(Describe));
    }

    public static async Task<IResult> Get(
        string campaignId, CampaignService service, HttpContext httpContext, CancellationToken cancellationToken,
        bool refresh = false, string? status = null, int skip = 0, int take = 100)
    {
        if (!WorkflowEndpoints.TryResolveScope(httpContext, out var scope, out _, out var error))
        {
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["tenantScope"] = [error] });
        }

        try
        {
            var campaign = await service.GetAsync(scope, campaignId, cancellationToken);
            if (campaign is null)
            {
                return Results.NotFound(new { message = "That campaign does not exist." });
            }

            if (refresh && campaign.StartedAt is not null)
            {
                campaign = await service.ReconcileAsync(scope, campaignId, cancellationToken);
            }

            var recipients = await service.ListRecipientsAsync(scope, campaignId, cancellationToken);
            var filtered = Enum.TryParse<RecipientStatus>(status, ignoreCase: true, out var wanted)
                ? recipients.Where(recipient => recipient.Status == wanted).ToArray()
                : recipients.ToArray();
            return Results.Ok(new
            {
                campaign = Describe(campaign),
                total = filtered.Length,
                recipients = filtered.Skip(Math.Max(skip, 0)).Take(Math.Clamp(take, 1, 200)).Select(DescribeRecipient),
            });
        }
        catch (CampaignException failure)
        {
            return Problem(failure);
        }
    }

    public static Task<IResult> Create(
        CreateCampaignRequest request, CampaignService service, IAuditWriter audit, HttpContext httpContext, CancellationToken cancellationToken) =>
        Change(httpContext, audit, "created", request.Name ?? "campaign", async (scope, userId) =>
            Describe(await service.CreateAsync(scope, request, userId, cancellationToken)));

    public static Task<IResult> Preview(
        string campaignId, CampaignService service, IAuditWriter audit, HttpContext httpContext, CancellationToken cancellationToken, int take = 5) =>
        Read(httpContext, async scope => (object)await service.PreviewAsync(scope, campaignId, take, cancellationToken));

    public static Task<IResult> Test(
        string campaignId, CampaignTestRequest request, CampaignService service, IAuditWriter audit, HttpContext httpContext, CancellationToken cancellationToken) =>
        Change(httpContext, audit, "tested", campaignId, async (scope, userId) =>
        {
            var result = await service.SendTestAsync(scope, campaignId, request.Phone ?? string.Empty, userId, cancellationToken);
            return new { sent = result.Sent, state = result.State, reason = result.Reason, text = result.Text };
        });

    /// <summary>The person's approval. Recorded against their name, then the sending starts in the background.</summary>
    public static Task<IResult> Start(
        string campaignId, CampaignService service, IBackgroundJobStore jobs, BackgroundPipelineOptions pipeline, IAuditWriter audit,
        HttpContext httpContext, CancellationToken cancellationToken) =>
        Change(httpContext, audit, "started", campaignId, async (scope, userId) =>
        {
            var campaign = await service.StartAsync(scope, campaignId, userId, cancellationToken);
            await Enqueue(jobs, pipeline, scope, campaign.CampaignId, DateTimeOffset.UtcNow, httpContext.TraceIdentifier, cancellationToken);
            return Describe(campaign);
        });

    public static Task<IResult> Pause(
        string campaignId, CampaignService service, IAuditWriter audit, HttpContext httpContext, CancellationToken cancellationToken) =>
        Change(httpContext, audit, "paused", campaignId, async (scope, _) => Describe(await service.PauseAsync(scope, campaignId, cancellationToken)));

    public static Task<IResult> Cancel(
        string campaignId, CampaignService service, IAuditWriter audit, HttpContext httpContext, CancellationToken cancellationToken) =>
        Change(httpContext, audit, "cancelled", campaignId, async (scope, _) => Describe(await service.CancelAsync(scope, campaignId, cancellationToken)));

    public static Task Enqueue(
        IBackgroundJobStore jobs, BackgroundPipelineOptions pipeline, TenantScope scope, string campaignId, DateTimeOffset notBefore, string correlationId,
        CancellationToken cancellationToken)
    {
        var now = DateTimeOffset.UtcNow;
        return jobs.EnqueueAsync(
            new BackgroundJob
            {
                JobId = Guid.NewGuid(),
                Scope = scope,
                Queue = BackgroundQueues.Campaigns,
                Type = BackgroundJobTypes.CampaignSend,
                Key = campaignId,
                PayloadJson = JsonSerializer.Serialize(new { campaignId }),
                Status = BackgroundJobStatus.Pending,
                MaxAttempts = Math.Max(3, pipeline.MaxAttempts),
                NotBefore = notBefore,
                CreatedAt = now,
                UpdatedAt = now,
                CorrelationId = correlationId,
            },
            coalesceWithRunning: false,
            cancellationToken);
    }

    private static async Task<IResult> Read(HttpContext httpContext, Func<TenantScope, Task<object>> work)
    {
        if (!WorkflowEndpoints.TryResolveScope(httpContext, out var scope, out _, out var error))
        {
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["tenantScope"] = [error] });
        }

        try
        {
            return Results.Ok(await work(scope));
        }
        catch (CampaignException failure)
        {
            return Problem(failure);
        }
    }

    private static async Task<IResult> Change(
        HttpContext httpContext, IAuditWriter audit, string action, string subject, Func<TenantScope, string, Task<object>> work)
    {
        if (!WorkflowEndpoints.TryResolveScope(httpContext, out var scope, out var userId, out var error))
        {
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["tenantScope"] = [error] });
        }

        if (string.IsNullOrWhiteSpace(userId))
        {
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["userId"] = ["A signed-in user is required to change campaigns."] });
        }

        try
        {
            var result = await work(scope, userId);
            await audit.WriteAsync(
                AuditEvent.WorkspaceSettingChanged(scope, userId, "campaign", action, subject, $"Campaign {action}.", httpContext.TraceIdentifier),
                httpContext.RequestAborted);
            return Results.Ok(result);
        }
        catch (CampaignException failure)
        {
            return Problem(failure);
        }
        catch (InsuranceIntelligence.Application.Templates.TemplateException failure)
        {
            return Results.Problem(failure.Message, statusCode: StatusCodes.Status400BadRequest);
        }
    }

    private static IResult Problem(CampaignException failure) => Results.Problem(
        failure.Message,
        statusCode: failure.Code switch
        {
            "not_found" => StatusCodes.Status404NotFound,
            "conflict" => StatusCodes.Status409Conflict,
            _ => StatusCodes.Status400BadRequest,
        });

    private static object Describe(Campaign campaign) => new
    {
        id = campaign.CampaignId,
        campaign.Name,
        campaign.TemplateName,
        campaign.TemplateLanguage,
        status = campaign.Status.ToString(),
        campaign.Note,
        campaign.NextSendAt,
        campaign.ConsentBasis,
        values = campaign.Values.Select(value => new { kind = value.Kind, value = value.Value }),
        counts = new
        {
            campaign.Counts.Total, campaign.Counts.Pending, campaign.Counts.Sent, campaign.Counts.Delivered, campaign.Counts.Read,
            campaign.Counts.Failed, campaign.Counts.Skipped, campaign.Counts.Replied, attempted = campaign.Counts.Attempted,
        },
        campaign.CreatedBy,
        campaign.CreatedAt,
        campaign.StartedBy,
        campaign.StartedAt,
        campaign.CompletedAt,
        campaign.SourceFileName,
    };

    private static object DescribeRecipient(CampaignRecipient recipient) => new
    {
        recipient.Index,
        recipient.Name,
        recipient.Phone,
        status = recipient.Status.ToString(),
        recipient.Reason,
        recipient.Replied,
        recipient.UpdatedAt,
        recipient.Attributes,
    };
}

public sealed record CampaignTestRequest(string? Phone);

/// <summary>Sends the next batch of a campaign, and queues the one after it until everyone has had their turn.</summary>
public sealed class CampaignSendJobHandler : IBackgroundJobHandler
{
    public string Queue => BackgroundQueues.Campaigns;

    public string Type => BackgroundJobTypes.CampaignSend;

    public async Task HandleAsync(BackgroundJob job, IServiceProvider services, CancellationToken cancellationToken)
    {
        using var payload = JsonDocument.Parse(job.PayloadJson);
        if (!payload.RootElement.TryGetProperty("campaignId", out var idElement) || idElement.GetString() is not { Length: > 0 } campaignId)
        {
            throw new JobFailure("The job does not say which campaign to send.", retry: false);
        }

        var result = await services.GetRequiredService<CampaignService>().RunBatchAsync(job.Scope, campaignId, cancellationToken);
        if (result.Status == CampaignStatus.Sending && result.Remaining > 0)
        {
            await CampaignEndpoints.Enqueue(
                services.GetRequiredService<IBackgroundJobStore>(), services.GetRequiredService<BackgroundPipelineOptions>(), job.Scope, campaignId,
                result.NextAt ?? DateTimeOffset.UtcNow.AddSeconds(1), job.CorrelationId, cancellationToken);
        }
    }
}
