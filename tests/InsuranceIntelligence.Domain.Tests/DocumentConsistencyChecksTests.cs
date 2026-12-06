using InsuranceIntelligence.Domain.Documents;

namespace InsuranceIntelligence.Domain.Tests;

public sealed class DocumentConsistencyChecksTests
{
    private static Dictionary<string, string> Estimate(string lines, string total) => new()
    {
        ["keyValue.Garage"] = "Test Garage Beta Ltd",
        ["keyValue.Line_UGX"] = lines,
        ["keyValue.Unit_UGX"] = lines,
        ["keyValue.TOTAL"] = total,
    };

    [Fact]
    public void AnEstimateWhoseLinesAddUp_RaisesNothing() =>
        Assert.Empty(DocumentConsistencyChecks.Evaluate(
            DocumentType.GarageEstimate, Estimate("850,000\n1,100,000\n620,000\n480,000\n200,000", "3,250,000"), "AzureDocumentIntelligence"));

    [Fact]
    public void AnEstimateWhosePrintedTotalIsHigherThanItsLines_IsFlaggedWithBothFigures()
    {
        var warning = Assert.Single(DocumentConsistencyChecks.Evaluate(
            DocumentType.GarageEstimate,
            Estimate("900,000\n1,250,000\n700,000\n520,000\n250,000", "3,770,000\n1,250,000\n700,000"),
            "AzureDocumentIntelligence"));
        Assert.Equal(DocumentConsistencyChecks.TotalMismatchCode, warning.Code);
        Assert.Contains("3,620,000", warning.Message);
        Assert.Contains("3,770,000", warning.Message);
        Assert.Contains("150,000", warning.Message);
    }

    [Fact]
    public void AnEstimateWithOneLineOnly_IsNotChecked() =>
        Assert.Empty(DocumentConsistencyChecks.Evaluate(DocumentType.GarageEstimate, Estimate("850,000", "900,000"), "AzureDocumentIntelligence"));

    private static Dictionary<string, string> Form(params (string Key, string Value)[] extra)
    {
        var fields = new Dictionary<string, string>
        {
            ["keyValue.Insured"] = "Test Insured",
            ["keyValue.Policy_number"] = "SYN-MTR-2026-004417",
            ["keyValue.Date_of_loss"] = "2026-09-14",
            ["keyValue.Location"] = "Fictional Rd",
        };
        foreach (var (key, value) in extra)
        {
            fields[key] = value;
        }

        return fields;
    }

    [Fact]
    public void AClaimFormReadWithoutAnySignature_IsFlagged()
    {
        var warning = Assert.Single(DocumentConsistencyChecks.Evaluate(DocumentType.ClaimForm, Form(), "AzureDocumentIntelligence"));
        Assert.Equal(DocumentConsistencyChecks.SignatureMissingCode, warning.Code);
    }

    [Fact]
    public void ASignedClaimForm_RaisesNothing() =>
        Assert.Empty(DocumentConsistencyChecks.Evaluate(
            DocumentType.ClaimForm, Form(("keyValue.Insured_signature:", "[signed] Test Insured")), "AzureDocumentIntelligence"));

    [Fact]
    public void AFormFromAProviderThatReadsNoLabelledFields_IsNeverAccusedOfBeingUnsigned()
    {
        Assert.Empty(DocumentConsistencyChecks.Evaluate(DocumentType.ClaimForm, Form(), "MockDocumentProcessing"));
        Assert.Empty(DocumentConsistencyChecks.Evaluate(
            DocumentType.ClaimForm, new Dictionary<string, string> { ["keyValue.Insured"] = "A" }, "AzureDocumentIntelligence"));
        Assert.Empty(DocumentConsistencyChecks.Evaluate(DocumentType.ClaimForm, new Dictionary<string, string>(), "AzureDocumentIntelligence"));
    }
}
