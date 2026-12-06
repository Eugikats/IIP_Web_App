using System.Text.Json.Nodes;
using InsuranceIntelligence.Application.Campaigns;
using InsuranceIntelligence.Application.Templates;
using InsuranceIntelligence.Domain.Common;
using InsuranceIntelligence.Domain.Integrations;
using InsuranceIntelligence.Infrastructure.Persistence;
using InsuranceIntelligence.Infrastructure.WhatsApp;
using InsuranceIntelligence.LocalTestDoubles;
using Microsoft.EntityFrameworkCore;

namespace InsuranceIntelligence.Api.Tests;

/// <summary>Publishing templates to WhatsApp (words, picture, buttons) and sending one approved template to a list.</summary>
public sealed class CampaignAndPublishingTests
{
    private static readonly TenantScope Ours = new("org-a", "main");

    // 10:00 in East Africa, inside the sending hours.
    private static readonly DateTimeOffset Morning = new(2026, 12, 7, 7, 0, 0, TimeSpan.Zero);

    // 23:00 in East Africa, outside them.
    private static readonly DateTimeOffset Night = new(2026, 12, 7, 20, 0, 0, TimeSpan.Zero);

    private readonly InsuranceIntelligenceDbContext db = new(
        new DbContextOptionsBuilder<InsuranceIntelligenceDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

    private sealed class FixedClock(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
    }

    // ---- What goes to Meta

    [Fact]
    public void ThePayloadCarriesHeaderBodyFooterAndButtonsInTheOrderMetaRequires()
    {
        var spec = new WhatsAppTemplateSpec(
            "spring_offer", "en_US", "marketing", "IMAGE", null, [1, 2, 3], "image/png",
            "Hello {{1}}, cover from {{2}}.", ["Eugene", "Nile Life"], "Reply STOP to opt out",
            [
                new WhatsAppTemplateButtonSpec("QUICK_REPLY", "Tell me more", null),
                new WhatsAppTemplateButtonSpec("URL", "See cover", "https://example.com/cover"),
                new WhatsAppTemplateButtonSpec("PHONE_NUMBER", "Call us", "+256700000000"),
            ]);

        var payload = MetaWhatsAppTemplateClient.BuildPayload(spec, "4:abc");

        Assert.Equal("MARKETING", payload["category"]!.GetValue<string>());
        var components = payload["components"]!.AsArray();
        Assert.Equal(["HEADER", "BODY", "FOOTER", "BUTTONS"], components.Select(item => item!["type"]!.GetValue<string>()));
        Assert.Equal("4:abc", components[0]!["example"]!["header_handle"]![0]!.GetValue<string>());
        Assert.Equal("Eugene", components[1]!["example"]!["body_text"]![0]![0]!.GetValue<string>());
        var buttons = components[3]!["buttons"]!.AsArray();
        Assert.Equal("https://example.com/cover", buttons[1]!["url"]!.GetValue<string>());
        Assert.Equal("+256700000000", buttons[2]!["phone_number"]!.GetValue<string>());
    }

    [Fact]
    public void ATextHeaderIsSentAsTextAndNeedsNoPicture()
    {
        var spec = new WhatsAppTemplateSpec("plain", "en", "UTILITY", "TEXT", "Your cover", null, null, "Hello {{1}}.", ["Eugene"], null, []);

        var components = MetaWhatsAppTemplateClient.BuildPayload(spec, null)["components"]!.AsArray();

        Assert.Equal("Your cover", components[0]!["text"]!.GetValue<string>());
        Assert.DoesNotContain(components, item => item!["type"]!.GetValue<string>() == "FOOTER");
    }

    [Fact]
    public void WhatsAppsListOfTemplatesIsReadWithItsDecisionsAndPaging()
    {
        const string json = """
        {"data":[
          {"id":"1","name":"a","language":"en","status":"APPROVED","category":"MARKETING","components":[{"type":"HEADER","format":"IMAGE"},{"type":"BODY","text":"Hi {{1}}"},{"type":"FOOTER","text":"Bye"}]},
          {"id":"2","name":"b","language":"en_US","status":"REJECTED","category":"UTILITY","rejected_reason":"INVALID_FORMAT","components":[{"type":"BODY","text":"x"}]},
          {"id":"3","name":"c","language":"en","status":"PAUSED","rejected_reason":"NONE","components":[]}
        ],"paging":{"next":"https://graph.example/next"}}
        """;

        var templates = MetaWhatsAppTemplateClient.ParseTemplates(json, out var next);

        Assert.Equal("https://graph.example/next", next);
        Assert.Equal(3, templates.Count);
        Assert.Equal("IMAGE", templates[0].HeaderFormat);
        Assert.Equal("Bye", templates[0].Footer);
        Assert.Equal("INVALID_FORMAT", templates[1].RejectedReason);
        Assert.Null(templates[2].RejectedReason);
    }

    // ---- The catalogue publishing through WhatsApp

    private sealed class FakeMeta(bool connected = true) : IWhatsAppTemplateProvider
    {
        public List<WhatsAppTemplateSpec> Submitted { get; } = [];
        public List<string> Deleted { get; } = [];
        public List<WhatsAppProviderTemplate> Remote { get; } = [];
        public string Status { get; set; } = "PENDING";

        public bool IsConnected(TenantScope scope) => connected;

        public Task<WhatsAppTemplateSubmitResult> SubmitAsync(TenantScope scope, WhatsAppTemplateSpec spec, CancellationToken cancellationToken = default)
        {
            Submitted.Add(spec);
            return Task.FromResult(new WhatsAppTemplateSubmitResult(true, "meta-1", Status, null));
        }

        public Task<WhatsAppTemplateListResult> ListAsync(TenantScope scope, CancellationToken cancellationToken = default) =>
            Task.FromResult(new WhatsAppTemplateListResult(true, Remote, null));

        public Task<(bool Ok, string? SafeError)> DeleteAsync(TenantScope scope, string name, CancellationToken cancellationToken = default)
        {
            Deleted.Add(name);
            return Task.FromResult((true, (string?)null));
        }
    }

    private static MessageTemplate Offer(string name = "spring_offer", TemplateCategory category = TemplateCategory.Marketing) =>
        new(name, "en", category, TemplateStatus.Draft, "Test", "Hello {{1}}, here is cover from {{2}}.", ["customer_name", "organisation"], [], DateTimeOffset.UtcNow)
        {
            Examples = ["Eugene", "Nile Life"],
            Footer = "Reply STOP to opt out",
        };

    private static readonly byte[] Png = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 1, 2, 3, 4];

    [Fact]
    public async Task PublishingSendsTheWordsExamplesAndPictureToWhatsApp_AndKeepsItsAnswer()
    {
        var meta = new FakeMeta();
        var catalogue = new TemplateCatalogService(new EfWorkspaceRecordStore(db), meta);
        var asset = await catalogue.SaveAssetAsync(Ours, Png);
        await catalogue.SaveDraftAsync(Ours, Offer() with { HeaderFormat = MessageTemplate.HeaderImage, HeaderAssetId = asset }, "admin-1");

        var submitted = await catalogue.SubmitAsync(Ours, "spring_offer", "en", "admin-1");

        Assert.Equal(TemplateStatus.AwaitingApproval, submitted.Status);
        Assert.Equal("meta-1", submitted.ProviderTemplateId);
        var spec = Assert.Single(meta.Submitted);
        Assert.Equal("IMAGE", spec.HeaderFormat);
        Assert.Equal(Png, spec.HeaderSample);
        Assert.Equal("image/png", spec.HeaderSampleContentType);
        Assert.Equal(["Eugene", "Nile Life"], spec.BodyExamples);
    }

    [Fact]
    public async Task AnAuthenticationTemplateIsNotPublishedByThisPath()
    {
        var meta = new FakeMeta();
        var catalogue = new TemplateCatalogService(new EfWorkspaceRecordStore(db), meta);
        await catalogue.SaveDraftAsync(Ours, Offer("login_code", TemplateCategory.Authentication), "admin-1");

        await Assert.ThrowsAsync<TemplateException>(() => catalogue.SubmitAsync(Ours, "login_code", "en", "admin-1"));

        Assert.Empty(meta.Submitted);
    }

    [Fact]
    public async Task RefreshingFromWhatsAppRecordsDecisionsAndBringsInTemplatesMadeThere()
    {
        var meta = new FakeMeta();
        var catalogue = new TemplateCatalogService(new EfWorkspaceRecordStore(db), meta);
        await catalogue.SaveDraftAsync(Ours, Offer(), "admin-1");
        await catalogue.SubmitAsync(Ours, "spring_offer", "en", "admin-1");
        meta.Remote.Add(new WhatsAppProviderTemplate("meta-1", "spring_offer", "en", "REJECTED", "MARKETING", "INVALID_FORMAT", null, null, null));
        meta.Remote.Add(new WhatsAppProviderTemplate("meta-2", "made_in_meta", "en_US", "APPROVED", "UTILITY", null, "Hello {{1}}, your claim is {{2}}.", null, null));

        var result = await catalogue.SyncAsync(Ours, "admin-1");

        Assert.True(result.Ok);
        Assert.Equal(1, result.Updated);
        Assert.Equal(1, result.Imported);
        var rejected = await catalogue.GetAsync(Ours, "spring_offer", "en");
        Assert.Equal(TemplateStatus.Rejected, rejected!.Status);
        Assert.Contains("INVALID_FORMAT", rejected.DecisionNote);
        Assert.True((await catalogue.FindSendableAsync(Ours, "made_in_meta", "en_us"))?.IsSendable ?? false);
    }

    [Fact]
    public async Task RemovingATemplateAlsoRemovesItFromWhatsApp()
    {
        var meta = new FakeMeta();
        var catalogue = new TemplateCatalogService(new EfWorkspaceRecordStore(db), meta);
        await catalogue.SaveDraftAsync(Ours, Offer(), "admin-1");
        await catalogue.SubmitAsync(Ours, "spring_offer", "en", "admin-1");

        await catalogue.DeleteAsync(Ours, "spring_offer", "en");

        Assert.Equal(["spring_offer"], meta.Deleted);
    }

    [Fact]
    public async Task OnlyAJpegOrPngUnderFourMegabytesIsKeptAsAHeaderPicture()
    {
        var catalogue = new TemplateCatalogService(new EfWorkspaceRecordStore(db), new FakeMeta());

        await Assert.ThrowsAsync<TemplateException>(() => catalogue.SaveAssetAsync(Ours, [1, 2, 3, 4]));
        await Assert.ThrowsAsync<TemplateException>(() => catalogue.SaveAssetAsync(Ours, new byte[TemplateCatalogService.MaxPictureBytes + 1]));
        var id = await catalogue.SaveAssetAsync(Ours, Png);
        Assert.Equal("image/png", (await catalogue.GetAssetAsync(Ours, id))!.ContentType);
        Assert.Null(await catalogue.GetAssetAsync(new TenantScope("org-b", "main"), id));
    }

    [Theory]
    [InlineData("Footer with {{1}}")]
    [InlineData("This footer is far too long to be accepted by WhatsApp, so it is refused")]
    public void AFooterWithAValueOrOverSixtyCharactersIsCaught(string footer) =>
        Assert.NotEmpty((Offer() with { Footer = footer }).Problems());

    [Fact]
    public void LinkAndCallButtonsFollowWhatsAppsRules()
    {
        Assert.Empty((Offer() with { LinkButtons = [new TemplateLinkButton(TemplateLinkButton.Url, "See cover", "https://example.com")] }).Problems());
        Assert.NotEmpty((Offer() with { LinkButtons = [new TemplateLinkButton(TemplateLinkButton.Url, "See cover", "http://example.com")] }).Problems());
        Assert.NotEmpty((Offer() with { LinkButtons = [new TemplateLinkButton(TemplateLinkButton.Phone, "Call", "0700000000")] }).Problems());
        Assert.NotEmpty((Offer() with { LinkButtons = [new TemplateLinkButton(TemplateLinkButton.Url, "A very long label that is over twenty five", "https://example.com")] }).Problems());
    }

    // ---- Campaigns

    private sealed class Outbound : IWhatsAppOutboundProvider
    {
        public bool IsConfigured => true;
        public List<WhatsAppProviderSendRequest> Sent { get; } = [];

        public Task<WhatsAppProviderSendResult> SendAsync(WhatsAppProviderSendRequest request, CancellationToken cancellationToken = default)
        {
            Sent.Add(request);
            return Task.FromResult(new WhatsAppProviderSendResult(true, $"wamid.{Sent.Count}", null, null));
        }

        public Task<bool> ShowTypingAsync(string businessPhoneNumberId, string inboundProviderMessageId, CancellationToken cancellationToken = default) => Task.FromResult(true);

        public Task<WhatsAppProviderSendResult> SendVoiceNoteAsync(
            string businessPhoneNumberId, string recipientWaId, byte[] oggOpusAudio, string? replyToProviderMessageId, CancellationToken cancellationToken = default) =>
            Task.FromResult(new WhatsAppProviderSendResult(true, "wamid.voice", null, null));
    }

    private sealed class Messages : IWhatsAppMessageRepository
    {
        public List<WhatsAppMessage> Saved { get; } = [];

        public Task SaveAsync(WhatsAppMessage message, CancellationToken cancellationToken = default)
        {
            Saved.RemoveAll(item => item.MessageId == message.MessageId);
            Saved.Add(message);
            return Task.CompletedTask;
        }

        public Task<WhatsAppMessage?> GetAsync(TenantScope scope, Guid messageId, CancellationToken cancellationToken = default) =>
            Task.FromResult(Saved.SingleOrDefault(item => item.MessageId == messageId && item.Scope.Matches(scope)));

        public Task<WhatsAppMessage?> FindByProviderMessageIdAsync(TenantScope scope, string providerMessageId, CancellationToken cancellationToken = default) =>
            Task.FromResult(Saved.SingleOrDefault(item => item.ProviderMessageId == providerMessageId && item.Scope.Matches(scope)));

        public Task<WhatsAppMessage?> FindByIdempotencyKeyAsync(TenantScope scope, string idempotencyKey, CancellationToken cancellationToken = default) =>
            Task.FromResult(Saved.SingleOrDefault(item => item.IdempotencyKey == idempotencyKey && item.Scope.Matches(scope)));

        public Task<IReadOnlyList<WhatsAppMessage>> ListThreadAsync(TenantScope scope, string threadId, CancellationToken cancellationToken = default) =>
            Task.FromResult<IReadOnlyList<WhatsAppMessage>>(Saved.Where(item => item.ThreadId == threadId && item.Scope.Matches(scope)).ToArray());
    }

    private async Task<(CampaignService Service, Outbound Outbound, Messages Messages)> RigAsync(
        DateTimeOffset now, TemplateCategory category = TemplateCategory.Utility, bool approve = true)
    {
        var clock = new FixedClock(now);
        var catalogue = new TemplateCatalogService(new EfWorkspaceRecordStore(db));
        await catalogue.SaveDraftAsync(Ours, Offer("list_offer", category), "admin-1");
        if (approve)
        {
            await catalogue.SubmitAsync(Ours, "list_offer", "en", "admin-1");
            await catalogue.RecordDecisionAsync(Ours, "list_offer", "en", TemplateStatus.Approved, null, "admin-1");
        }

        var channels = new InMemoryWhatsAppChannelConfigurationRepository();
        await channels.SaveAsync(new WhatsAppChannelConfiguration
        {
            Scope = Ours, PhoneNumberId = "1099", EncryptedAccessToken = "x", EncryptedAppSecret = "x", EncryptedVerifyToken = "x",
            ConfiguredByUserId = "admin-1", ConfiguredAt = now,
        });
        var outbound = new Outbound();
        var messages = new Messages();
        var sender = new TemplateMessageService(catalogue, channels, messages, outbound, clock: clock);
        return (new CampaignService(new EfWorkspaceRecordStore(db), catalogue, sender, messages, clock), outbound, messages);
    }

    private static CreateCampaignRequest Request(params CampaignRowInput[] rows) =>
        new("Spring list", "list_offer", "en",
            [new CampaignValueSource(CampaignValueSource.Column, "First name"), new CampaignValueSource(CampaignValueSource.Text, "Nile Life")],
            "These customers agreed to hear about cover from us on WhatsApp.", "spring.csv", rows);

    private static CampaignRowInput Row(string name, string phone, string? first = null) =>
        new(name, phone, new Dictionary<string, string> { ["First name"] = first ?? name.Split(' ')[0] });

    [Fact]
    public async Task AListIsCheckedWhenSaved_NumbersTidiedRepeatsAndGapsLeftOutWithAReason()
    {
        var (service, _, _) = await RigAsync(Morning);

        var campaign = await service.CreateAsync(
            Ours,
            Request(Row("Eugene Katusiime", "0700 000 001"), Row("Repeat Person", "+256700000001"), Row("No Number", "n/a"), Row("Gap Person", "256700000002", first: "")),
            "admin-1");

        Assert.Equal(CampaignStatus.Draft, campaign.Status);
        Assert.Equal(4, campaign.Counts.Total);
        Assert.Equal(1, campaign.Counts.Pending);
        Assert.Equal(3, campaign.Counts.Skipped);
        var people = await service.ListRecipientsAsync(Ours, campaign.CampaignId);
        Assert.Equal("256700000001", people.First().Phone);
        Assert.All(people.Where(person => person.Status == RecipientStatus.Skipped), person => Assert.False(string.IsNullOrWhiteSpace(person.Reason)));
    }

    [Fact]
    public async Task ACampaignNeedsAReasonWhyThePeopleMayBeMessaged()
    {
        var (service, _, _) = await RigAsync(Morning);

        await Assert.ThrowsAsync<CampaignException>(() => service.CreateAsync(Ours, Request(Row("Eugene", "0700000001")) with { ConsentBasis = "they said yes" }, "admin-1"));
    }

    [Fact]
    public async Task NothingIsSentUntilAPersonStartsIt_ThenEveryonePendingIsSentTheirOwnWords()
    {
        var (service, outbound, _) = await RigAsync(Morning);
        var campaign = await service.CreateAsync(Ours, Request(Row("Eugene Katusiime", "0700000001"), Row("Amina Nakato", "0700000002")), "admin-1");

        Assert.Empty(outbound.Sent);
        var preview = await service.PreviewAsync(Ours, campaign.CampaignId, 5);
        Assert.Equal("Hello Eugene, here is cover from Nile Life.", preview[0].Text);

        await service.StartAsync(Ours, campaign.CampaignId, "admin-1");
        var result = await service.RunBatchAsync(Ours, campaign.CampaignId);

        Assert.Equal(CampaignStatus.Completed, result.Status);
        Assert.Equal(2, outbound.Sent.Count);
        Assert.Equal(["256700000001", "256700000002"], outbound.Sent.Select(request => request.RecipientWaId));
        var finished = await service.GetAsync(Ours, campaign.CampaignId);
        Assert.Equal(2, finished!.Counts.Sent);
        Assert.Equal("admin-1", finished.StartedBy);
    }

    [Fact]
    public async Task ATemplateWhatsAppHasNotApprovedCannotBeSent()
    {
        var (service, outbound, _) = await RigAsync(Morning, approve: false);
        var campaign = await service.CreateAsync(Ours, Request(Row("Eugene Katusiime", "0700000001")), "admin-1");

        await Assert.ThrowsAsync<CampaignException>(() => service.StartAsync(Ours, campaign.CampaignId, "admin-1"));

        Assert.Empty(outbound.Sent);
    }

    [Fact]
    public async Task MarketingMessagesWaitForTheMorning_NothingIsSentAtNight()
    {
        var (service, outbound, _) = await RigAsync(Night, TemplateCategory.Marketing);
        var campaign = await service.CreateAsync(Ours, Request(Row("Eugene Katusiime", "0700000001")), "admin-1");
        await service.StartAsync(Ours, campaign.CampaignId, "admin-1");

        var result = await service.RunBatchAsync(Ours, campaign.CampaignId);

        Assert.Empty(outbound.Sent);
        Assert.Equal(CampaignStatus.Sending, result.Status);
        Assert.NotNull(result.NextAt);
        Assert.True(result.NextAt > Night);
        Assert.Equal(1, (await service.GetAsync(Ours, campaign.CampaignId))!.Counts.Pending);
    }

    [Fact]
    public async Task APausedCampaignSendsNothingMore()
    {
        var (service, outbound, _) = await RigAsync(Morning);
        var campaign = await service.CreateAsync(Ours, Request(Row("Eugene Katusiime", "0700000001")), "admin-1");
        await service.StartAsync(Ours, campaign.CampaignId, "admin-1");
        await service.PauseAsync(Ours, campaign.CampaignId);

        await service.RunBatchAsync(Ours, campaign.CampaignId);

        Assert.Empty(outbound.Sent);
    }

    [Fact]
    public async Task ACampaignOfAnotherWorkspaceIsNotVisible()
    {
        var (service, _, _) = await RigAsync(Morning);
        var campaign = await service.CreateAsync(Ours, Request(Row("Eugene Katusiime", "0700000001")), "admin-1");

        Assert.Null(await service.GetAsync(new TenantScope("org-b", "main"), campaign.CampaignId));
        Assert.Empty(await service.ListAsync(new TenantScope("org-b", "main")));
    }

    [Theory]
    [InlineData("0700000001", "256700000001")]
    [InlineData("+256 700 000 001", "256700000001")]
    [InlineData("700000001", "256700000001")]
    [InlineData("00254712345678", "254712345678")]
    [InlineData("12345", null)]
    [InlineData("", null)]
    public void PhoneNumbersAreTidiedToCountryCodeDigits(string raw, string? expected) =>
        Assert.Equal(expected, CampaignService.NormalisePhone(raw));
}
