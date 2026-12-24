const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  EazybeNativeTrigger,
} = require("../dist/nodes/Eazybe/EazybeNativeTrigger.node");
const trigger = new EazybeNativeTrigger();
const secret = "T".repeat(40);
const msg = { MessageId: "shared", Direction: "INCOMING" };
const batch = {
  "1@g.us": [msg, msg, { ...msg, Ack: 2 }],
  "2@c.us": [msg, { callId: "call", event: "call_recording" }],
};
function context(options = {}) {
  const data = {};
  return {
    getNode: () => ({ name: "Events", type: "eazybeNativeTrigger" }),
    getCredentials: async () => ({ token: secret }),
    getHeaderData: () => ({
      authorization: "Bearer " + secret,
      "content-type": "application/json; charset=utf-8",
    }),
    getResponseObject() {
      return {
        status: (s) => ({
          json: () => {
            this.rejected = s;
          },
        }),
      };
    },
    getBodyData: () => batch,
    getWorkflowStaticData: () => data,
    getNodeWebhookUrl: () => "https://example.test/webhook/id/eazybe",
    getNodeParameter: (key) => (key === "event" ? "all" : false),
    ...options,
  };
}
test("trigger validates auth before parsing, rejects malformed batches and unsafe keys", async () => {
  for (const [opts, status] of [
    [
      {
        getHeaderData: () => ({ authorization: "Bearer wrong" }),
        getBodyData: () => {
          assert.fail();
        },
      },
      401,
    ],
    [{ getCredentials: async () => ({ token: "" }) }, 401],
    [
      {
        getHeaderData: () => ({
          authorization: "Bearer " + secret,
          "content-type": "text/plain",
        }),
      },
      415,
    ],
    [
      {
        getBodyData: () => ({ "1@g.us": [msg, { ...msg, Chatid: "2@g.us" }] }),
      },
      400,
    ],
    [
      { getBodyData: () => ({ "1@g.us": [{ ...msg, constructor: "bad" }] }) },
      400,
    ],
    [{ getBodyData: () => ({ "1@g.us": Array(10001).fill(msg) }) }, 400],
    [{ getNodeParameter: () => "unknown" }, 400],
  ]) {
    const ctx = context(opts);
    assert.deepEqual(await trigger.webhook.call(ctx), {
      noWebhookResponse: true,
    });
    assert.equal(ctx.rejected, status);
  }
});
test("trigger preserves broadcast recipients, status updates, calls and group filters", async () => {
  for (const [event, groups, count] of [
    ["all", false, 4],
    ["calls", false, 1],
    ["messages", false, 3],
    ["incoming", true, 2],
    ["outgoing", false, 0],
  ]) {
    const ctx = context({
      getNodeParameter: (key) => (key === "event" ? event : groups),
    });
    const result = await trigger.webhook.call(ctx);
    const rows = result.workflowData?.[0] ?? [];
    assert.equal(rows.length, count);
    assert.equal(new Set(rows.map((r) => r.json.eventKey)).size, count);
    assert.ok(!JSON.stringify(result).includes(secret));
  }
});
test("receiver lifecycle is scoped to the node and rejects insecure public hosts", async () => {
  const hooks = trigger.webhookMethods.default,
    ctx = context();
  assert.equal(await hooks.checkExists.call(ctx), false);
  assert.equal(await hooks.create.call(ctx), true);
  assert.equal(await hooks.checkExists.call(ctx), true);
  assert.ok(!JSON.stringify(ctx.getWorkflowStaticData()).includes(secret));
  assert.equal(await hooks.delete.call(ctx), true);
  assert.equal(await hooks.checkExists.call(ctx), false);
  await assert.rejects(
    hooks.create.call(
      context({ getNodeWebhookUrl: () => "http://example.com/webhook" }),
    ),
  );
  await assert.rejects(
    hooks.create.call(
      context({ getCredentials: async () => ({ token: "short" }) }),
    ),
  );
});
