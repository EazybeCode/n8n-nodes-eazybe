import type { ICredentialType, ICredentialTestRequest } from "n8n-workflow";
import { oauthProperties } from "./oauth";

export class EazybeNativeWriteOAuth2Api implements ICredentialType {
  name = "eazybeNativeWriteOAuth2Api";
  extends = ["oAuth2Api"];
  dynamicClientRegistration = true;
  displayName = "Eazybe Write OAuth2 API";
  icon = "file:eazybe.svg" as const;
  test: ICredentialTestRequest = {
    request: {
      baseURL: "https://app.eazybe.com/api/wa-agent/api/v2/automation",
      url: "/connection",
      method: "GET",
      disableFollowRedirect: true,
    },
  };
  documentationUrl = "https://github.com/EazybeCode/n8n-nodes-eazybe#oauth";
  properties = oauthProperties("business:read business:propose business:write");
}
