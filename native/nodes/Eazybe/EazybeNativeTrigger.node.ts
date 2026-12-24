import { timingSafeEqual } from "node:crypto";
import { NodeConnectionTypes, NodeOperationError } from "n8n-workflow";
import type {
  ICredentialsDecrypted,
  IHookFunctions,
  INodeType,
  INodeTypeDescription,
  IWebhookFunctions,
  IWebhookResponseData,
} from "n8n-workflow";
import { events } from "./events";

function validToken(value: unknown): value is string {
  return (
    typeof value === "string" && /^[A-Za-z0-9._~+/=-]{32,512}$/.test(value)
  );
}

function authorized(header: unknown, secret: unknown): boolean {
  if (
    !validToken(secret) ||
    typeof header !== "string" ||
    header.length > 519 ||
    !/^Bearer /i.test(header)
  )
    return false;
  const given = Buffer.from(header.slice(7));
  const expected = Buffer.from(secret);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export class EazybeNativeTrigger implements INodeType {
  description: INodeTypeDescription = {
    displayName: "Eazybe Native Trigger",
    subtitle: '={{$parameter["event"]}}',
    name: "eazybeNativeTrigger",
    icon: { light: "file:eazybe.svg", dark: "file:eazybe.dark.svg" },
    group: ["trigger"],
    version: 1,
    description:
      "Receive authenticated Eazybe message batches and call recordings",
    defaults: { name: "Eazybe Trigger" },
    inputs: [],
    outputs: [NodeConnectionTypes.Main],
    credentials: [
      { name: "eazybeNativeWebhookApi", required: true, testedBy: "testToken" },
    ],
    webhooks: [
      {
        name: "default",
        httpMethod: "POST",
        path: "eazybe",
        responseMode: "onReceived",
      },
    ],
    properties: [
      {
        displayName:
          "Configure the production URL and dedicated token in Eazybe. Preserve existing webhook destinations.",
        name: "setup",
        type: "notice",
        default: "",
      },
      {
        displayName: "Trigger On",
        name: "event",
        required: true,
        type: "options",
        default: "incoming",
        noDataExpression: true,
        options: [
          { name: "All Events", value: "all" },
          { name: "Any Message", value: "messages" },
          { name: "Call Recording", value: "calls" },
          { name: "Incoming Message", value: "incoming" },
          { name: "Outgoing Message", value: "outgoing" },
        ],
      },
      {
        displayName: "Groups Only",
        name: "groupsOnly",
        required: true,
        type: "boolean",
        default: false,
      },
    ],
  };

  methods = {
    credentialTest: {
      async testToken(credentials: ICredentialsDecrypted) {
        return validToken(credentials.data?.token)
          ? {
              status: "OK" as const,
              message:
                "Token format accepted. Send a test event to verify delivery.",
            }
          : {
              status: "Error" as const,
              message:
                "Use a dedicated 32 to 512 character token without the Bearer prefix.",
            };
      },
    },
  };

  // Eazybe destinations are configured by the administrator. Bind only this
  // workflow's receiver. Never update or remove an organization-wide URL.
  webhookMethods = {
    default: {
      async checkExists(this: IHookFunctions) {
        const url = this.getNodeWebhookUrl("default");
        return (
          !!url &&
          this.getWorkflowStaticData("node").receiver === url &&
          validToken(
            (await this.getCredentials("eazybeNativeWebhookApi")).token,
          )
        );
      },
      async create(this: IHookFunctions) {
        const url = this.getNodeWebhookUrl("default");
        if (
          !url ||
          !validToken(
            (await this.getCredentials("eazybeNativeWebhookApi")).token,
          )
        )
          throw new NodeOperationError(
            this.getNode(),
            "Configure the Eazybe webhook URL and a valid dedicated token.",
          );
        const endpoint = new URL(url);
        if (
          endpoint.protocol !== "https:" &&
          !(
            endpoint.protocol === "http:" &&
            ["localhost", "127.0.0.1", "[::1]"].includes(endpoint.hostname)
          )
        )
          throw new NodeOperationError(
            this.getNode(),
            "Use HTTPS for the Eazybe webhook.",
          );
        if (
          endpoint.username ||
          endpoint.password ||
          endpoint.search ||
          endpoint.hash
        )
          throw new NodeOperationError(
            this.getNode(),
            "Use a plain webhook URL without embedded credentials or parameters.",
          );
        this.getWorkflowStaticData("node").receiver = url;
        return true;
      },
      async delete(this: IHookFunctions) {
        delete this.getWorkflowStaticData("node").receiver;
        return true;
      },
    },
  };

  async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
    const headers = this.getHeaderData();
    const reject = (status: number) => {
      this.getResponseObject().status(status).json({ accepted: false });
      return { noWebhookResponse: true };
    };
    const { token } = await this.getCredentials("eazybeNativeWebhookApi");
    if (!authorized(headers.authorization, token)) return reject(401);
    if (!/^application\/json(?:\s*;|$)/i.test(headers["content-type"] ?? ""))
      return reject(415);
    const filter = String(this.getNodeParameter("event"));
    if (!["all", "messages", "incoming", "outgoing", "calls"].includes(filter))
      return reject(400);
    let rows;
    try {
      rows = events(
        this.getBodyData(),
        filter,
        this.getNodeParameter("groupsOnly") === true,
      );
    } catch {
      return reject(400);
    }
    if (!rows) return reject(400);
    return {
      webhookResponse: { accepted: true },
      ...(rows.length ? { workflowData: [rows] } : {}),
    };
  }
}
