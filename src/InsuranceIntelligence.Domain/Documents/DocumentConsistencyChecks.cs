using System.Globalization;
using System.Text.RegularExpressions;

namespace InsuranceIntelligence.Domain.Documents;

/// <summary>
/// Checks a document against itself, using only what was read from it: that the lines of an estimate add up to its
/// printed total, and that a claim form carries a signature. A check says what it found and leaves the decision to
/// a person; a document the reading service could not read at all is never accused of anything.
/// </summary>
public static class DocumentConsistencyChecks
{
    public const string TotalMismatchCode = "document.check.total_mismatch";
    public const string SignatureMissingCode = "document.check.signature_missing";

    private static readonly Regex Amount = new(@"\d[\d,]*(?:\.\d+)?", RegexOptions.Compiled);

    public static IReadOnlyCollection<DocumentValidationWarning> Evaluate(
        DocumentType type, IReadOnlyDictionary<string, string> fields, string? extractionProvider)
    {
        var warnings = new List<DocumentValidationWarning>();
        if (fields.Count == 0)
        {
            return warnings;
        }

        if (type is DocumentType.GarageEstimate or DocumentType.Invoice && TotalCheck(fields) is { } total)
        {
            warnings.Add(total);
        }

        // Only a document that was actually read has a fair "no signature" finding: a provider that returns no
        // labelled fields would otherwise accuse every form.
        if (type == DocumentType.ClaimForm
            && string.Equals(extractionProvider, "AzureDocumentIntelligence", StringComparison.OrdinalIgnoreCase)
            && fields.Count >= 4
            && !HasSignature(fields))
        {
            warnings.Add(new DocumentValidationWarning(
                SignatureMissingCode, "No signature was found on this claim form. Check whether it was signed.", "warning"));
        }

        return warnings;
    }

    private static DocumentValidationWarning? TotalCheck(IReadOnlyDictionary<string, string> fields)
    {
        var printed = fields
            .Where(field => IsTotalKey(field.Key))
            .Select(field => FirstAmount(field.Value))
            .FirstOrDefault(value => value is not null);
        if (printed is null)
        {
            return null;
        }

        var lines = fields
            .Where(field => IsLineKey(field.Key))
            .SelectMany(field => Amount.Matches(field.Value).Select(match => ToDecimal(match.Value)))
            .Where(value => value is not null)
            .Select(value => value!.Value)
            .ToArray();
        if (lines.Length < 2)
        {
            return null;
        }

        var sum = lines.Sum();
        if (Math.Abs(sum - printed.Value) <= 1m)
        {
            return null;
        }

        return new DocumentValidationWarning(
            TotalMismatchCode,
            $"The lines add up to {sum:N0}, but the total printed on the document is {printed.Value:N0} (a difference of {Math.Abs(printed.Value - sum):N0}).",
            "warning");
    }

    private static bool IsTotalKey(string key)
    {
        var name = key.ToLowerInvariant();
        return name.EndsWith("total", StringComparison.Ordinal) && !name.Contains("subtotal", StringComparison.Ordinal);
    }

    private static bool IsLineKey(string key)
    {
        var name = key.ToLowerInvariant();
        return !IsTotalKey(key) && (name.Contains("line_", StringComparison.Ordinal) || name.EndsWith("line", StringComparison.Ordinal) || name.Contains("line_ugx", StringComparison.Ordinal));
    }

    private static decimal? FirstAmount(string value)
    {
        var first = value.Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).FirstOrDefault();
        var match = first is null ? null : Amount.Match(first);
        return match is { Success: true } ? ToDecimal(match.Value) : null;
    }

    private static decimal? ToDecimal(string text) =>
        decimal.TryParse(text.Replace(",", string.Empty), NumberStyles.Number, CultureInfo.InvariantCulture, out var value) ? value : null;

    private static bool HasSignature(IReadOnlyDictionary<string, string> fields) =>
        fields.Any(field => field.Key.Contains("signature", StringComparison.OrdinalIgnoreCase)
            && !string.IsNullOrWhiteSpace(field.Value)
            && !field.Value.Contains("unsigned", StringComparison.OrdinalIgnoreCase)
            && !field.Value.Contains("not signed", StringComparison.OrdinalIgnoreCase));
}
