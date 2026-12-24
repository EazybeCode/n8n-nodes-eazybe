import type { IDataObject, INodeExecutionData } from "n8n-workflow";

export function safe(value: unknown, depth = 0): boolean {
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

export function events(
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
