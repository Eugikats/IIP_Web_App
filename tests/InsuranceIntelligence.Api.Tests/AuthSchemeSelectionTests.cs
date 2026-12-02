using InsuranceIntelligence.Api.Auth;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Http;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;

namespace InsuranceIntelligence.Api.Tests;

/// <summary>
/// The one "IipAuth" policy scheme routes every request. A multi-tenant deployment once registered a second policy
/// scheme of the same name and could not start, so API keys, platform tokens, External ID and Entra all go through
/// this single selector.
/// </summary>
public sealed class AuthSchemeSelectionTests
{
    private static HttpContext WithToken(string issuer)
    {
        var token = new JsonWebTokenHandler().CreateToken(new SecurityTokenDescriptor { Issuer = issuer, Audience = "api", Expires = DateTime.UtcNow.AddMinutes(5) });
        var context = new DefaultHttpContext();
        context.Request.Headers.Authorization = $"Bearer {token}";
        return context;
    }

    private const string WorkAccountIssuer = "https://login.microsoftonline.com/b7a2d99d-7d59-454b-8bab-3c05160d0077/v2.0";
    private const string ExternalIdIssuer = "https://11111111-1111-1111-1111-111111111111.ciamlogin.com/11111111-1111-1111-1111-111111111111/v2.0";

    [Fact]
    public void An_api_key_goes_to_the_api_key_check_when_keys_are_accepted()
    {
        var context = WithToken(WorkAccountIssuer);
        context.Request.Headers[ApiKeyAuthenticationHandler.HeaderName] = "key";

        Assert.Equal(ApiKeyAuthenticationHandler.Scheme, LocalAuthOptions.SelectScheme(context, entraConfigured: true, apiKeysAccepted: true));
    }

    [Fact]
    public void An_api_key_header_is_ignored_when_keys_are_not_accepted()
    {
        var context = WithToken(WorkAccountIssuer);
        context.Request.Headers[ApiKeyAuthenticationHandler.HeaderName] = "key";

        Assert.Equal(JwtBearerDefaults.AuthenticationScheme, LocalAuthOptions.SelectScheme(context, entraConfigured: true));
    }

    [Fact]
    public void A_platform_token_goes_to_the_platform_check() =>
        Assert.Equal(LocalAuthOptions.SchemeName, LocalAuthOptions.SelectScheme(WithToken(LocalAuthOptions.Issuer), entraConfigured: true, apiKeysAccepted: true, externalIdAccepted: true));

    [Fact]
    public void An_External_ID_token_goes_to_the_External_ID_check_when_accepted() =>
        Assert.Equal(TokenIssuer.ExternalIdScheme, LocalAuthOptions.SelectScheme(WithToken(ExternalIdIssuer), entraConfigured: true, externalIdAccepted: true));

    [Fact]
    public void An_External_ID_token_is_not_routed_there_when_not_accepted() =>
        Assert.Equal(JwtBearerDefaults.AuthenticationScheme, LocalAuthOptions.SelectScheme(WithToken(ExternalIdIssuer), entraConfigured: true));

    [Fact]
    public void A_work_account_token_goes_to_Entra() =>
        Assert.Equal(JwtBearerDefaults.AuthenticationScheme, LocalAuthOptions.SelectScheme(WithToken(WorkAccountIssuer), entraConfigured: true, apiKeysAccepted: true, externalIdAccepted: true));

    [Fact]
    public void Without_Entra_any_other_token_goes_to_the_platform_check() =>
        Assert.Equal(LocalAuthOptions.SchemeName, LocalAuthOptions.SelectScheme(WithToken(WorkAccountIssuer), entraConfigured: false));
}
