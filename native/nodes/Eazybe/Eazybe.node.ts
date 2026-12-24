import { NodeConnectionTypes, NodeOperationError } from "n8n-workflow";
import type {
  IDataObject,
  IExecuteFunctions,
  INodeExecutionData,
  INodeProperties,
  INodeType,
  INodeTypeDescription,
} from "n8n-workflow";
import { catalog, type Field } from "./catalog";

// Never copy upstream text, storage URLs or request headers into workflow errors.
function readHint(op: string, status: number, result?: IDataObject) {
  if (status !== 400 || !result) return "";
  const upstream = String(result.upstream_http_status);
  if (op === "get_whatsapp_media" && upstream === "404")
    return ". Storage could not find this file. Select another verified file or upload it again.";
  if (result.message === "The workspace account is inactive. Ask an administrator to verify account status." && upstream === "403")
    return ". Ask an administrator to verify the connected account's active status.";
  if (result.code === "number_read_rejected" && upstream === "403")
    return ". Check workspace membership and virtual-number permissions.";
  if (result.code === "staff_read_rejected" && upstream === "403")
    return ". Check the connected account's workspace and staff permissions.";
  if (result.code === "staff_read_rejected" && upstream === "409")
    return ". Check the staff record and refresh its edit version.";
  return "";
}

const title = (s: string) =>
  s
    .replace(/^arguments\./, "")
    .split("_")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
const key = (s: string) => "input_" + s.replace(".", "__");
const access = ["read", "write", "delete"];
const credentials = access.map((level) => ({
  name: "eazybeNative" + title(level) + "OAuth2Api",
  required: true,
  displayOptions: {
    show: { access: [level] },
    hide: { resource: ["Webhook"] },
  },
}));
const resources = [...new Set(Object.values(catalog).map(([r]) => r))].sort();

function property([name, kind, required, values]: Field): INodeProperties {
  const type = values.length
    ? "options"
    : kind === "boolean"
      ? "boolean"
      : ["number", "integer"].includes(kind)
        ? "number"
        : "string";
  return {
    name: key(name),
    displayName: title(name),
    ...(name === "sender"
      ? { description: "Use a connected phone number from List WhatsApp Senders. Select one explicitly for workspaces with multiple lines." }
      : {}),
    type,
    required,
    default:
      values[0] ?? (type === "boolean" ? false : type === "number" ? 0 : ""),
    ...(values.length
      ? { options: values.map((value) => ({ name: title(value), value })) }
      : {}),
    ...(["array", "object", "mixed"].includes(kind)
      ? {
          description:
            "Enter a JSON value matching the expected " + kind + " field",
        }
      : {}),
  };
}

function fields(): INodeProperties[] {
  const properties: INodeProperties[] = [];
  for (const resource of resources) {
    const options = Object.keys(catalog)
      .filter((n) => catalog[n][0] === resource)
      .map((value) => ({
        name: title(value),
        value,
        action: title(value)
          .toLowerCase()
          .replace(/^./, (c) => c.toUpperCase()),
      }));
    properties.push({
      displayName: "Operation",
      name: "operation",
      type: "options",
      noDataExpression: true,
      displayOptions: { show: { resource: [resource] } },
      options,
      default: "",
      required: true,
    });
    for (const { value } of options) {
      const [, level, inputs] = catalog[value];
      const displayOptions = {
        show: { resource: [resource], operation: [value] },
      };
      const optional = inputs
        .filter((f) => !f[2])
        .map(property)
        .sort((a, b) => a.displayName.localeCompare(b.displayName));
      for (const field of inputs.filter((f) => f[2]))
        properties.push({ ...property(field), displayOptions });
      if (optional.length)
        properties.push({
          displayName: "Additional Fields",
          name: "additionalFields",
          type: "collection",
          placeholder: "Add Field",
          default: {},
          options: optional,
          displayOptions,
        });
      if (level !== "read")
        properties.push({
          displayName: "Confirm " + title(value),
          name: "approve_" + value,
          type: "boolean",
          description:
            "Whether to authorize this operation for all input items",
          noDataExpression: true,
          default: false,
          displayOptions,
        });
    }
  }
  return properties;
}

function safe(value: unknown, depth = 0): boolean {
  if (depth > 24 || (typeof value === "number" && !Number.isFinite(value)))
    return false;
  if (!value || typeof value !== "object") return true;
  return Object.entries(value).every(
    ([k, v]) =>
      !["__proto__", "constructor", "prototype"].includes(k) &&
      safe(v, depth + 1),
  );
}

function object(value: unknown): value is IDataObject {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function events(
  body: IDataObject,
  filter: string,
  groups: boolean,
): INodeExecutionData[] | null {
  if (!object(body) || !Object.keys(body).length) return null;
  const rows: INodeExecutionData[] = [];
  const seen = new Set<string>();
  let count = 0;
  for (const [chatId, batch] of Object.entries(body)) {
    if (
      !/^[A-Za-z0-9._:-]{1,160}@[A-Za-z0-9.-]{1,48}$/.test(chatId) ||
      !Array.isArray(batch)
    )
      return null;
    for (const entry of batch) {
      if (
        ++count > 10000 ||
        !object(entry) ||
        (entry.Chatid != null && entry.Chatid !== chatId)
      )
        return null;
      if (!safe(entry)) return null;
      const call = entry.event === "call_recording";
      const direction = String(entry.Direction ?? "").toUpperCase();
      const id = entry.MessageId ?? entry.callId;
      if (typeof id !== "string" || !id.trim()) return null;
      if (groups && !chatId.endsWith("@g.us")) continue;
      if (filter === "calls" && !call) continue;
      if (filter === "messages" && call) continue;
      if (
        (filter === "incoming" || filter === "outgoing") &&
        (call || direction !== filter.toUpperCase())
      )
        continue;
      const event = call ? "call_recording" : "message";
      // Scope broadcast IDs by chat. A final transcript is a distinct delivery.
      const eventKey = JSON.stringify([
        event,
        chatId,
        id,
        entry.CreatedByUser,
        direction,
        call ? entry.transcriptionStatus : entry.Ack,
      ]);
      const fingerprint = JSON.stringify([eventKey, entry]);
      if (seen.has(fingerprint)) continue;
      seen.add(fingerprint);
      rows.push({ json: { event, chatId, eventKey, data: entry } });
    }
  }
  return rows;
}

export class Eazybe implements INodeType {
  description: INodeTypeDescription = {
    displayName: "Eazybe",
    name: "eazybe",
    icon: "file:eazybe.svg",
    group: ["transform"],
    version: 1,
    subtitle: '={{$parameter["operation"]}}',
    description: "Automate Eazybe workspace operations",
    defaults: { name: "Eazybe" },
    inputs: [NodeConnectionTypes.Main],
    outputs: [NodeConnectionTypes.Main],
    usableAsTool: true,
    credentials,
    properties: [
      {
        displayName: "Access",
        name: "access",
        type: "options",
        noDataExpression: true,
        default: "read",
        displayOptions: { hide: { resource: ["Webhook"] } },
        options: [
          { name: "Read", value: "read" },
          { name: "Read and Write", value: "write" },
          { name: "Read, Write and Delete", value: "delete" },
        ],
      },
      {
        displayName: "Resource",
        name: "resource",
        type: "options",
        noDataExpression: true,
        default: "Business",
        options: [...resources, "Webhook"]
          .sort()
          .map((value) => ({ name: value, value })),
      },
      {
        displayName: "Operation",
        name: "operation",
        type: "options",
        noDataExpression: true,
        default: "parseEvents",
        options: [
          {
            name: "Parse Events",
            value: "parseEvents",
            action: "Parse events",
          },
        ],
        displayOptions: { show: { resource: ["Webhook"] } },
      },
      {
        displayName: "Event",
        name: "event",
        type: "options",
        default: "all",
        displayOptions: { show: { resource: ["Webhook"] } },
        options: ["all", "calls", "incoming", "messages", "outgoing"].map(
          (value) => ({ name: title(value), value }),
        ),
      },
      {
        displayName: "Groups Only",
        name: "groups",
        type: "boolean",
        default: false,
        displayOptions: { show: { resource: ["Webhook"] } },
        description: "Whether to include only group conversations",
      },
      ...fields(),
    ],
  };

  async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
    const output: INodeExecutionData[] = [];
    const seen = new Set<string>();
    const items = this.getInputData();
    if (items.length && this.getNodeParameter("resource", 0) === "Webhook") {
      for (const [i, item] of items.entries()) {
        const rows = events(
          item.json.body as IDataObject,
          String(this.getNodeParameter("event", i)),
          this.getNodeParameter("groups", i) === true,
        );
        if (!rows)
          throw new NodeOperationError(
            this.getNode(),
            "Invalid Eazybe webhook batch",
            { itemIndex: i },
          );
        for (const row of rows)
          output.push({ ...row, pairedItem: { item: i } });
      }
      return [output];
    }
    const requests = items.map((_, i) => {
      const get = (name: string) => this.getNodeParameter(name, i, "");
      const fail = (message: string): never => {
        throw new NodeOperationError(this.getNode(), message, { itemIndex: i });
      };
      const op = String(get("operation"));
      const rank = access.indexOf(String(get("access")));
      if (!Object.hasOwn(catalog, op))
        return fail("Choose an available operation");
      const [resource, level, inputs] = catalog[op];
      if (resource !== get("resource") || rank < access.indexOf(level))
        return fail("Choose matching resource and access");
      if (level !== "read" && get("approve_" + op) !== true)
        return fail("Confirm the selected operation");
      const optional = get("additionalFields") as IDataObject;
      const body: IDataObject = {};
      for (const [path, kind, required, values] of inputs) {
        const id = key(path);
        if (!required && !Object.hasOwn(optional || {}, id)) continue;
        let v: unknown = required ? get(id) : optional[id];
        if (
          ["object", "array", "mixed"].includes(kind) &&
          typeof v === "string"
        ) {
          try {
            v = JSON.parse(v);
          } catch {
            if (kind !== "mixed")
              return fail("Invalid JSON for " + title(path));
          }
        }
        if (
          v == null ||
          !safe(v) ||
          (required && typeof v === "string" && !v.trim()) ||
          (values.length && !values.includes(String(v))) ||
          (kind === "integer"
            ? !Number.isSafeInteger(v)
            : kind === "array"
              ? !Array.isArray(v)
              : kind === "object"
                ? typeof v !== "object" || Array.isArray(v)
                : kind !== "mixed" && typeof v !== kind)
        )
          return fail("Invalid value for " + title(path));
        if (path === "request_key") {
          const k = String(v).trim();
          if (seen.has(k)) return fail("Use a unique request key per item");
          seen.add(k);
        }
        const parts = path.split(".");
        const target =
          parts.length === 2 ? ((body.arguments ??= {}) as IDataObject) : body;
        target[parts.at(-1)!] = v as IDataObject[string];
      }
      return { op, body, credential: credentials[rank].name };
    });
    for (const [i, { op, body, credential }] of requests.entries()) {
      try {
        const json = await this.helpers.httpRequestWithAuthentication.call(
          this,
          credential,
          {
            method: "POST",
            url:
              "https://app.eazybe.com/api/wa-agent/api/v2/automation/actions/" +
              op.replaceAll("_", "-"),
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
            timeout: 75000,
            json: true,
            disableFollowRedirect: true,
          },
        );
        if (
          !json ||
          typeof json !== "object" ||
          Array.isArray(json) ||
          json.error
        )
          throw new NodeOperationError(
            this.getNode(),
            "Invalid Eazybe response",
          );
        output.push({ json, pairedItem: { item: i } });
      } catch (error) {
        const failure = error as {
          httpCode?: string;
          statusCode?: number;
          response?: { data?: { result?: IDataObject } };
        };
        const status = Number(failure?.httpCode ?? failure?.statusCode);
        const senderHint =
          status === 400 && !body.sender &&
          ["list_whatsapp_templates", "get_whatsapp_template", "preview_whatsapp_template"].includes(op)
            ? ". For multiple lines, choose a connected phone number in Additional Fields under Sender."
            : "";
        const message =
          "Eazybe " +
          title(op) +
          " failed" +
          (status >= 400 && status < 600 ? " (HTTP " + status + ")" : "") + senderHint + readHint(op, status, failure?.response?.data?.result);
        if (!this.continueOnFail())
          throw new NodeOperationError(this.getNode(), message, {
            itemIndex: i,
          });
        output.push({ json: { error: message }, pairedItem: { item: i } });
      }
    }
    return [output];
  }
}
