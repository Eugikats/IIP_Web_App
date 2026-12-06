namespace InsuranceIntelligence.Application.Campaigns;

public enum CampaignStatus
{
    /// <summary>Saved and checked, nothing sent. A person can still change their mind.</summary>
    Draft,

    /// <summary>A person approved it and Kato is sending, a few messages at a time.</summary>
    Sending,

    /// <summary>Stopped, by a person or because something that every message needs (the connection, the template) failed.</summary>
    Paused,

    Completed,
    Cancelled,
}

public enum RecipientStatus
{
    Pending,

    /// <summary>WhatsApp accepted the message. Not yet known to have arrived.</summary>
    Sent,
    Delivered,
    Read,
    Failed,

    /// <summary>Left out on purpose, with the reason: no usable number, a value the template needs is missing, consent withdrawn.</summary>
    Skipped,
}

/// <summary>Where one value of the template comes from: a column of the uploaded list, or the same words for everyone.</summary>
public sealed record CampaignValueSource(string Kind, string Value)
{
    public const string Column = "Column";
    public const string Text = "Text";
}

public sealed record CampaignCounts(int Total, int Pending, int Sent, int Delivered, int Read, int Failed, int Skipped, int Replied)
{
    public static readonly CampaignCounts Empty = new(0, 0, 0, 0, 0, 0, 0, 0);

    /// <summary>How many have been handed to WhatsApp, whatever happened to them afterwards.</summary>
    public int Attempted => Sent + Delivered + Read + Failed;
}

/// <summary>A message to many people, written once as an approved template and filled in per person from an uploaded list.</summary>
public sealed record Campaign
{
    public required string CampaignId { get; init; }
    public required string Name { get; init; }
    public required string TemplateName { get; init; }
    public required string TemplateLanguage { get; init; }
    public required IReadOnlyList<CampaignValueSource> Values { get; init; }

    /// <summary>The words of the person who uploaded the list, saying why these people may be messaged. Kept with every message sent.</summary>
    public required string ConsentBasis { get; init; }

    public required CampaignStatus Status { get; init; }
    public required string CreatedBy { get; init; }
    public required DateTimeOffset CreatedAt { get; init; }
    public string? StartedBy { get; init; }
    public DateTimeOffset? StartedAt { get; init; }
    public DateTimeOffset? CompletedAt { get; init; }

    /// <summary>Why it is paused or when it will go on, in words for the screen.</summary>
    public string? Note { get; init; }

    public DateTimeOffset? NextSendAt { get; init; }
    public required CampaignCounts Counts { get; init; }
    public string? SourceFileName { get; init; }
}

public sealed record CampaignRecipient
{
    public required int Index { get; init; }
    public required string Name { get; init; }
    public required string Phone { get; init; }
    public required IReadOnlyDictionary<string, string> Attributes { get; init; }
    public required RecipientStatus Status { get; init; }
    public string? Reason { get; init; }
    public string? MessageId { get; init; }
    public DateTimeOffset? UpdatedAt { get; init; }
    public bool Replied { get; init; }
}

public sealed record CampaignRowInput(string? Name, string? Phone, IReadOnlyDictionary<string, string>? Attributes);

public sealed record CreateCampaignRequest(
    string? Name,
    string? TemplateName,
    string? TemplateLanguage,
    IReadOnlyList<CampaignValueSource>? Values,
    string? ConsentBasis,
    string? SourceFileName,
    IReadOnlyList<CampaignRowInput>? Rows);

public sealed record CampaignPreview(string Recipient, string Phone, string Text, bool Skipped, string? Reason);

public sealed class CampaignException(string code, string message) : Exception(message)
{
    public string Code { get; } = code;

    public static CampaignException Invalid(string message) => new("invalid", message);
    public static CampaignException NotFound(string message) => new("not_found", message);
    public static CampaignException Conflict(string message) => new("conflict", message);
}
