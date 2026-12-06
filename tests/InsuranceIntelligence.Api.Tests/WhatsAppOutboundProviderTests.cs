using System.Net;
using System.Text;
using InsuranceIntelligence.Domain.Integrations;
using InsuranceIntelligence.Infrastructure.WhatsApp;

namespace InsuranceIntelligence.Api.Tests;

public sealed class WhatsAppOutboundProviderTests
{
    [Fact]
    public async Task SendAsync_Text_UsesConfiguredPhoneNumberAndReturnsProviderReference()
    {
        var handler = new CapturingHandler(HttpStatusCode.OK, """{"messages":[{"id":"wamid.outbound"}]}""");
        var provider = new WhatsAppCloudApiOutboundProvider(new StaticWhatsAppRuntimeSettingsProvider(ConfiguredSettings()), new HttpClient(handler));

        var result = await provider.SendAsync(new WhatsAppProviderSendRequest(
            "phone-1", "256772118001", "Your claim is under review.", null, "en", null, "send-1"));

        Assert.True(result.Accepted);
        Assert.Equal("wamid.outbound", result.ProviderMessageId);
        Assert.EndsWith("/phone-1/messages", handler.Uri?.AbsoluteUri);
        Assert.Contains("\"type\":\"text\"", handler.Body);
        Assert.Contains("Bearer", handler.Authorization);
    }

    [Fact]
    public async Task SendAsync_Template_UsesNamedParametersAndDoesNotClaimDelivery()
    {
        var handler = new CapturingHandler(HttpStatusCode.OK, """{"messages":[{"id":"wamid.template"}]}""");
        var provider = new WhatsAppCloudApiOutboundProvider(new StaticWhatsAppRuntimeSettingsProvider(ConfiguredSettings()), new HttpClient(handler));

        var result = await provider.SendAsync(new WhatsAppProviderSendRequest(
            "phone-1", "256772118001", "Rendered customer copy", "claim_update", "en_US", null, "send-2",
            new Dictionary<string, string> { ["claim_reference"] = "CLM-1" }));

        Assert.True(result.Accepted);
        Assert.Contains("\"type\":\"template\"", handler.Body);
        Assert.Contains("\"parameter_name\":\"claim_reference\"", handler.Body);
    }

    [Fact]
    public async Task SendAsync_Template_WithNumberedValuesIsPositional_AndCarriesAHeaderPicture()
    {
        var handler = new CapturingHandler(HttpStatusCode.OK, """{"messages":[{"id":"wamid.campaign"}]}""");
        var provider = new WhatsAppCloudApiOutboundProvider(new StaticWhatsAppRuntimeSettingsProvider(ConfiguredSettings()), new HttpClient(handler));

        var result = await provider.SendAsync(new WhatsAppProviderSendRequest(
            "phone-1", "256772118001", "Rendered customer copy", "spring_offer", "en_US", null, "send-3",
            new Dictionary<string, string> { ["2"] = "Nile Life", ["1"] = "Eugene" })
        {
            HeaderFormat = "IMAGE",
            HeaderMediaId = "media-77",
        });

        Assert.True(result.Accepted);
        Assert.DoesNotContain("parameter_name", handler.Body);
        Assert.True(handler.Body.IndexOf("Eugene", StringComparison.Ordinal) < handler.Body.IndexOf("Nile Life", StringComparison.Ordinal));
        Assert.Contains("\"type\":\"header\"", handler.Body);
        Assert.Contains("\"id\":\"media-77\"", handler.Body);
    }

    [Fact]
    public async Task SendAsync_TemplateWithQuickReply_IncludesLearnMoreButtonPayload()
    {
        var handler = new CapturingHandler(HttpStatusCode.OK, """{"messages":[{"id":"wamid.template-button"}]}""");
        var provider = new WhatsAppCloudApiOutboundProvider(new StaticWhatsAppRuntimeSettingsProvider(ConfiguredSettings()), new HttpClient(handler));

        var result = await provider.SendAsync(new WhatsAppProviderSendRequest(
            "phone-1", "256772118001", "Rendered customer copy", "acquisition_learn_more", "en", null, "send-button",
            TemplateButtonPayload: "IIP_LEARN_MORE"));

        Assert.True(result.Accepted);
        Assert.Contains("\"sub_type\":\"quick_reply\"", handler.Body);
        Assert.Contains("\"index\":\"0\"", handler.Body);
        Assert.Contains("\"payload\":\"IIP_LEARN_MORE\"", handler.Body);
    }

    [Fact]
    public async Task ShowTypingAsync_MarksTheCustomersMessageReadWithATypingIndicator()
    {
        var handler = new CapturingHandler(HttpStatusCode.OK, """{"success":true}""");
        var provider = new WhatsAppCloudApiOutboundProvider(new StaticWhatsAppRuntimeSettingsProvider(ConfiguredSettings()), new HttpClient(handler));

        var shown = await provider.ShowTypingAsync("phone-1", "wamid.inbound");

        Assert.True(shown);
        Assert.EndsWith("/phone-1/messages", handler.Uri?.AbsoluteUri);
        Assert.Contains("\"status\":\"read\"", handler.Body);
        Assert.Contains("\"message_id\":\"wamid.inbound\"", handler.Body);
        Assert.Contains("\"typing_indicator\":{\"type\":\"text\"}", handler.Body);
        Assert.Contains("Bearer", handler.Authorization);
    }

    [Fact]
    public async Task ShowTypingAsync_NeverThrowsAndNeverCallsMetaForAnotherTenantsNumber()
    {
        var failing = new WhatsAppCloudApiOutboundProvider(
            new StaticWhatsAppRuntimeSettingsProvider(ConfiguredSettings()),
            new HttpClient(new CapturingHandler(HttpStatusCode.BadRequest, """{"error":{"code":100}}""")));
        var wrongNumber = new CapturingHandler(HttpStatusCode.OK, """{"success":true}""");
        var otherTenant = new WhatsAppCloudApiOutboundProvider(new StaticWhatsAppRuntimeSettingsProvider(ConfiguredSettings()), new HttpClient(wrongNumber));

        Assert.False(await failing.ShowTypingAsync("phone-1", "wamid.inbound"));
        Assert.False(await otherTenant.ShowTypingAsync("someone-elses-number", "wamid.inbound"));
        Assert.Null(wrongNumber.Uri);
    }

    [Fact]
    public async Task SendAsync_ProviderFailure_ReturnsSafeFailureAndCode()
    {
        var handler = new CapturingHandler(HttpStatusCode.BadRequest, """{"error":{"code":131047,"message":"provider detail"}}""");
        var provider = new WhatsAppCloudApiOutboundProvider(new StaticWhatsAppRuntimeSettingsProvider(ConfiguredSettings()), new HttpClient(handler));

        var result = await provider.SendAsync(new WhatsAppProviderSendRequest(
            "phone-1", "256772118001", "Customer copy", null, "en", null, "send-3"));

        Assert.False(result.Accepted);
        Assert.Equal("131047", result.ProviderErrorCode);
        Assert.DoesNotContain("provider detail", result.SafeError);
    }

    private static WhatsAppEffectiveSettings ConfiguredSettings() => new(
        PhoneNumberId: "phone-1",
        AccessToken: "token",
        AppSecret: "secret",
        VerifyToken: "verify",
        GraphBaseUrl: "https://graph.facebook.test/v24.0",
        RequestTimeoutSeconds: 20,
        TenantId: "tenant-a",
        WorkspaceId: "workspace-a",
        IntegrationUserId: "whatsapp-integration",
        Source: "EnvironmentConfigured");

    private sealed class CapturingHandler(HttpStatusCode status, string responseBody) : HttpMessageHandler
    {
        public Uri? Uri { get; private set; }
        public string Body { get; private set; } = string.Empty;
        public string Authorization { get; private set; } = string.Empty;

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Uri = request.RequestUri;
            Body = request.Content is null ? string.Empty : await request.Content.ReadAsStringAsync(cancellationToken);
            Authorization = request.Headers.Authorization?.Scheme ?? string.Empty;
            return new HttpResponseMessage(status) { Content = new StringContent(responseBody, Encoding.UTF8, "application/json") };
        }
    }
}
