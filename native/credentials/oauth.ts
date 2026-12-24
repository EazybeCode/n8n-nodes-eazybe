import type { INodeProperties } from "n8n-workflow";

export const endpoint = "https://app.eazybe.com/api/wa-agent/business-mcp";

export function oauthProperties(
  scope: string,
  url: typeof endpoint = endpoint,
): INodeProperties[] {
  // n8n owns discovery, public client registration, S256 PKCE and rotating refresh tokens.
  return [
    // Override the generic editor fields. n8n registers this public client during sign-in.
    {
      displayName: "Authorization URL",
      name: "authUrl",
      type: "hidden",
      default: url + "-oauth/authorize",
    },
    {
      displayName: "Access Token URL",
      name: "accessTokenUrl",
      type: "hidden",
      default: url + "-oauth/token",
    },
    {
      displayName: "Client ID",
      name: "clientId",
      type: "hidden",
      default: "",
      required: false,
    },
    {
      displayName: "Client Secret",
      name: "clientSecret",
      type: "hidden",
      default: "",
      required: false,
    },
    {
      displayName: "Auth URI Query Parameters",
      name: "authQueryParameters",
      type: "hidden",
      default: "",
    },
    {
      displayName: "Dynamic Registration",
      name: "useDynamicClientRegistration",
      type: "hidden",
      default: true,
    },
    {
      displayName: "Server URL",
      name: "serverUrl",
      type: "hidden",
      default: url,
    },
    {
      displayName: "Resource URL",
      name: "resourceUrl",
      type: "hidden",
      default: url,
    },
    {
      displayName: "Grant Type",
      name: "grantType",
      type: "hidden",
      default: "pkce",
    },
    { displayName: "Scope", name: "scope", type: "hidden", default: scope },
    {
      displayName: "Authentication",
      name: "authentication",
      type: "hidden",
      default: "body",
    },
    {
      displayName: "Ignore SSL Issues",
      name: "ignoreSSLIssues",
      type: "hidden",
      default: false,
    },
  ];
}
