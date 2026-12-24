import type { ICredentialType, INodeProperties } from "n8n-workflow";

export class EazybeNativeWebhookApi implements ICredentialType {
  name = "eazybeNativeWebhookApi";
  displayName = "Eazybe Native Webhook API";
  icon = "file:eazybe.svg" as const;
  documentationUrl =
    "https://github.com/EazybeCode/n8n-nodes-eazybe/tree/codex/initial-node/native#receive-events";
  properties: INodeProperties[] = [
    {
      displayName: "Webhook Token",
      name: "token",
      type: "string",
      default: "",
      required: true,
      typeOptions: { password: true },
      description:
        "Dedicated random token of at least 32 characters configured on the Eazybe outgoing webhook. Omit the Bearer prefix.",
    },
  ];
}
