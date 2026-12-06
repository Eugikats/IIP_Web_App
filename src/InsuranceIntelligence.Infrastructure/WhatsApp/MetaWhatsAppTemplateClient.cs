using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using InsuranceIntelligence.Domain.Common;
using InsuranceIntelligence.Domain.Integrations;

namespace InsuranceIntelligence.Infrastructure.WhatsApp;

/// <summary>
/// Publishes message templates to the workspace's own WhatsApp Business Account through Meta's Graph API, and reads back
/// what Meta decided. The credentials are the workspace's own connection (never another workspace's), the access token
/// is sent only as a header, and a failure is reported in a sentence a person can act on, without the raw response.
/// A header picture is uploaded first through Meta's resumable upload, because Meta wants a real example before it
/// reviews the template.
/// </summary>
public sealed class MetaWhatsAppTemplateClient(
    IWhatsAppRuntimeSettingsProvider settingsProvider,
    IWhatsAppChannelConfigurationRepository channelConfiguration,
    HttpClient httpClient) : IWhatsAppTemplateProvider
{
    private const int MaxPages = 6;

    public bool IsConnected(TenantScope scope) => settingsProvider.ForScope(scope) is not null;

    public async Task<WhatsAppTemplateSubmitResult> SubmitAsync(TenantScope scope, WhatsAppTemplateSpec spec, CancellationToken cancellationToken = default)
    {
        var resolved = await ResolveAsync(scope, cancellationToken);
        if (resolved.Error is not null)
        {
            return new WhatsAppTemplateSubmitResult(false, null, null, resolved.Error);
        }

        var (settings, wabaId) = (resolved.Settings!, resolved.WabaId!);
        try
        {
            string? headerHandle = null;
            if (spec.HeaderSample is { Length: > 0 } sample && !string.IsNullOrWhiteSpace(spec.HeaderFormat) && spec.HeaderFormat != "TEXT")
            {
                var upload = await UploadSampleAsync(settings, sample, spec.HeaderSampleContentType ?? "image/jpeg", cancellationToken);
                if (upload.Error is not null)
                {
                    return new WhatsAppTemplateSubmitResult(false, null, null, upload.Error);
                }

                headerHandle = upload.Handle;
            }

            using var request = new HttpRequestMessage(HttpMethod.Post, $"{Base(settings)}/{Uri.EscapeDataString(wabaId)}/message_templates")
            {
                Content = new StringContent(BuildPayload(spec, headerHandle).ToJsonString(), Encoding.UTF8, "application/json"),
            };
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", settings.AccessToken);
            using var response = await httpClient.SendAsync(request, cancellationToken);
            var json = await response.Content.ReadAsStringAsync(cancellationToken);
            if (!response.IsSuccessStatusCode)
            {
                return new WhatsAppTemplateSubmitResult(false, null, null, ErrorSentence(json, "WhatsApp did not accept the template."));
            }

            using var document = JsonDocument.Parse(json);
            var root = document.RootElement;
            var id = root.TryGetProperty("id", out var idElement) ? idElement.ToString() : null;
            var status = root.TryGetProperty("status", out var statusElement) ? statusElement.GetString() : "PENDING";
            return new WhatsAppTemplateSubmitResult(true, id, status, null);
        }
        catch (Exception exception) when (exception is HttpRequestException or TaskCanceledException or JsonException)
        {
            return new WhatsAppTemplateSubmitResult(false, null, null, "Could not reach WhatsApp. Try again in a moment.");
        }
    }

    public async Task<WhatsAppTemplateListResult> ListAsync(TenantScope scope, CancellationToken cancellationToken = default)
    {
        var resolved = await ResolveAsync(scope, cancellationToken);
        if (resolved.Error is not null)
        {
            return new WhatsAppTemplateListResult(false, [], resolved.Error);
        }

        var (settings, wabaId) = (resolved.Settings!, resolved.WabaId!);
        var found = new List<WhatsAppProviderTemplate>();
        try
        {
            string? next = $"{Base(settings)}/{Uri.EscapeDataString(wabaId)}/message_templates?fields=id,name,language,status,category,rejected_reason,components&limit=100";
            for (var page = 0; page < MaxPages && next is not null; page++)
            {
                using var request = new HttpRequestMessage(HttpMethod.Get, next);
                request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", settings.AccessToken);
                using var response = await httpClient.SendAsync(request, cancellationToken);
                var json = await response.Content.ReadAsStringAsync(cancellationToken);
                if (!response.IsSuccessStatusCode)
                {
                    return new WhatsAppTemplateListResult(false, found, ErrorSentence(json, "WhatsApp did not return the templates."));
                }

                var parsed = ParseTemplates(json, out next);
                found.AddRange(parsed);
            }

            return new WhatsAppTemplateListResult(true, found, null);
        }
        catch (Exception exception) when (exception is HttpRequestException or TaskCanceledException or JsonException)
        {
            return new WhatsAppTemplateListResult(false, found, "Could not reach WhatsApp. Try again in a moment.");
        }
    }

    public async Task<(bool Ok, string? SafeError)> DeleteAsync(TenantScope scope, string name, CancellationToken cancellationToken = default)
    {
        var resolved = await ResolveAsync(scope, cancellationToken);
        if (resolved.Error is not null)
        {
            return (false, resolved.Error);
        }

        var (settings, wabaId) = (resolved.Settings!, resolved.WabaId!);
        try
        {
            using var request = new HttpRequestMessage(
                HttpMethod.Delete, $"{Base(settings)}/{Uri.EscapeDataString(wabaId)}/message_templates?name={Uri.EscapeDataString(name)}");
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", settings.AccessToken);
            using var response = await httpClient.SendAsync(request, cancellationToken);
            return response.IsSuccessStatusCode
                ? (true, null)
                : (false, ErrorSentence(await response.Content.ReadAsStringAsync(cancellationToken), "WhatsApp did not delete the template."));
        }
        catch (Exception exception) when (exception is HttpRequestException or TaskCanceledException)
        {
            return (false, "Could not reach WhatsApp. Try again in a moment.");
        }
    }

    private async Task<(WhatsAppEffectiveSettings? Settings, string? WabaId, string? Error)> ResolveAsync(TenantScope scope, CancellationToken cancellationToken)
    {
        var settings = settingsProvider.ForScope(scope);
        if (settings is null)
        {
            return (null, null, "WhatsApp is not connected for this workspace.");
        }

        var configuration = await channelConfiguration.GetAsync(scope, cancellationToken);
        if (string.IsNullOrWhiteSpace(configuration?.WabaId))
        {
            return (null, null, "The WhatsApp Business Account id is not saved for this workspace. Add it on the WhatsApp settings screen.");
        }

        return (settings, configuration.WabaId, null);
    }

    private static string Base(WhatsAppEffectiveSettings settings) => settings.GraphBaseUrl.TrimEnd('/');

    /// <summary>Meta's own wording of the components, in the order it requires: header, body, footer, buttons.</summary>
    public static JsonObject BuildPayload(WhatsAppTemplateSpec spec, string? headerHandle)
    {
        var components = new JsonArray();
        if (spec.HeaderFormat is { Length: > 0 } format)
        {
            var header = new JsonObject { ["type"] = "HEADER", ["format"] = format };
            if (format == "TEXT")
            {
                header["text"] = spec.HeaderText ?? string.Empty;
            }
            else if (headerHandle is not null)
            {
                header["example"] = new JsonObject { ["header_handle"] = new JsonArray(headerHandle) };
            }

            components.Add(header);
        }

        var body = new JsonObject { ["type"] = "BODY", ["text"] = spec.Body };
        if (spec.BodyExamples.Count > 0)
        {
            var examples = new JsonArray();
            foreach (var example in spec.BodyExamples)
            {
                examples.Add(example);
            }

            body["example"] = new JsonObject { ["body_text"] = new JsonArray(examples) };
        }

        components.Add(body);
        if (!string.IsNullOrWhiteSpace(spec.Footer))
        {
            components.Add(new JsonObject { ["type"] = "FOOTER", ["text"] = spec.Footer });
        }

        if (spec.Buttons.Count > 0)
        {
            var buttons = new JsonArray();
            foreach (var button in spec.Buttons)
            {
                var item = new JsonObject { ["type"] = button.Type, ["text"] = button.Text };
                if (button.Type == "URL")
                {
                    item["url"] = button.Value;
                }
                else if (button.Type == "PHONE_NUMBER")
                {
                    item["phone_number"] = button.Value;
                }

                buttons.Add(item);
            }

            components.Add(new JsonObject { ["type"] = "BUTTONS", ["buttons"] = buttons });
        }

        return new JsonObject
        {
            ["name"] = spec.Name,
            ["language"] = spec.Language,
            ["category"] = spec.Category.ToUpperInvariant(),
            ["components"] = components,
        };
    }

    public static IReadOnlyList<WhatsAppProviderTemplate> ParseTemplates(string json, out string? nextPage)
    {
        using var document = JsonDocument.Parse(json);
        var root = document.RootElement;
        nextPage = root.TryGetProperty("paging", out var paging) && paging.TryGetProperty("next", out var next) ? next.GetString() : null;
        var templates = new List<WhatsAppProviderTemplate>();
        if (!root.TryGetProperty("data", out var data) || data.ValueKind != JsonValueKind.Array)
        {
            return templates;
        }

        foreach (var item in data.EnumerateArray())
        {
            string? body = null, headerFormat = null, footer = null;
            if (item.TryGetProperty("components", out var components) && components.ValueKind == JsonValueKind.Array)
            {
                foreach (var component in components.EnumerateArray())
                {
                    var type = component.TryGetProperty("type", out var typeElement) ? typeElement.GetString() : null;
                    switch (type)
                    {
                        case "BODY":
                            body = component.TryGetProperty("text", out var text) ? text.GetString() : null;
                            break;
                        case "HEADER":
                            headerFormat = component.TryGetProperty("format", out var format) ? format.GetString() : null;
                            break;
                        case "FOOTER":
                            footer = component.TryGetProperty("text", out var footerText) ? footerText.GetString() : null;
                            break;
                    }
                }
            }

            string? Read(string name) => item.TryGetProperty(name, out var value) ? value.ToString() : null;
            templates.Add(new WhatsAppProviderTemplate(
                Read("id"), Read("name") ?? string.Empty, Read("language") ?? string.Empty, Read("status") ?? "UNKNOWN",
                Read("category"), Read("rejected_reason") is { } reason && reason != "NONE" ? reason : null, body, headerFormat, footer));
        }

        return templates;
    }

    /// <summary>Meta's resumable upload: ask for an upload session, send the bytes, and get back the handle a template header
    /// example refers to. The app id comes from the token itself.</summary>
    private async Task<(string? Handle, string? Error)> UploadSampleAsync(
        WhatsAppEffectiveSettings settings, byte[] sample, string contentType, CancellationToken cancellationToken)
    {
        var appId = await ReadAppIdAsync(settings, cancellationToken);
        if (appId is null)
        {
            return (null, "WhatsApp would not say which Meta app this connection belongs to, so the picture could not be uploaded. Check the access token.");
        }

        var fileName = contentType.Contains("png", StringComparison.OrdinalIgnoreCase) ? "header.png" : "header.jpg";
        using var open = new HttpRequestMessage(
            HttpMethod.Post,
            $"{Base(settings)}/{Uri.EscapeDataString(appId)}/uploads?file_length={sample.Length}&file_type={Uri.EscapeDataString(contentType)}&file_name={fileName}");
        open.Headers.TryAddWithoutValidation("Authorization", $"OAuth {settings.AccessToken}");
        using var openResponse = await httpClient.SendAsync(open, cancellationToken);
        var openJson = await openResponse.Content.ReadAsStringAsync(cancellationToken);
        if (!openResponse.IsSuccessStatusCode)
        {
            return (null, ErrorSentence(openJson, "WhatsApp would not open an upload for the picture."));
        }

        using var session = JsonDocument.Parse(openJson);
        var uploadId = session.RootElement.TryGetProperty("id", out var idElement) ? idElement.GetString() : null;
        if (string.IsNullOrWhiteSpace(uploadId))
        {
            return (null, "WhatsApp returned no upload reference for the picture.");
        }

        using var send = new HttpRequestMessage(HttpMethod.Post, $"{Base(settings)}/{uploadId}") { Content = new ByteArrayContent(sample) };
        send.Headers.TryAddWithoutValidation("Authorization", $"OAuth {settings.AccessToken}");
        send.Headers.TryAddWithoutValidation("file_offset", "0");
        using var sendResponse = await httpClient.SendAsync(send, cancellationToken);
        var sendJson = await sendResponse.Content.ReadAsStringAsync(cancellationToken);
        if (!sendResponse.IsSuccessStatusCode)
        {
            return (null, ErrorSentence(sendJson, "WhatsApp did not accept the picture."));
        }

        using var uploaded = JsonDocument.Parse(sendJson);
        var handle = uploaded.RootElement.TryGetProperty("h", out var handleElement) ? handleElement.GetString() : null;
        return string.IsNullOrWhiteSpace(handle) ? (null, "WhatsApp returned no handle for the picture.") : (handle, null);
    }

    private async Task<string?> ReadAppIdAsync(WhatsAppEffectiveSettings settings, CancellationToken cancellationToken)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, $"{Base(settings)}/debug_token?input_token={Uri.EscapeDataString(settings.AccessToken)}");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", settings.AccessToken);
        using var response = await httpClient.SendAsync(request, cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            return null;
        }

        using var document = JsonDocument.Parse(await response.Content.ReadAsStringAsync(cancellationToken));
        return document.RootElement.TryGetProperty("data", out var data) && data.TryGetProperty("app_id", out var appId) ? appId.ToString() : null;
    }

    /// <summary>Meta writes a user-facing sentence for most template refusals (a name already in use, a body that breaks the
    /// rules). That sentence is kept; anything else is replaced by the fallback so no raw response reaches a screen.</summary>
    public static string ErrorSentence(string json, string fallback)
    {
        try
        {
            using var document = JsonDocument.Parse(json);
            if (document.RootElement.TryGetProperty("error", out var error))
            {
                var userMessage = error.TryGetProperty("error_user_msg", out var user) ? user.GetString() : null;
                var code = error.TryGetProperty("code", out var codeElement) ? codeElement.ToString() : null;
                if (!string.IsNullOrWhiteSpace(userMessage))
                {
                    return userMessage.Length > 300 ? userMessage[..300] : userMessage;
                }

                return code is null ? fallback : $"{fallback} (WhatsApp error {code}.)";
            }
        }
        catch (JsonException)
        {
        }

        return fallback;
    }
}
