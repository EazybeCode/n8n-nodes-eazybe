const { test } = require("node:test");
const assert = require("node:assert/strict");
const { Eazybe } = require("../dist/nodes/Eazybe/Eazybe.node");
const { catalog } = require("../dist/nodes/Eazybe/catalog");
const node = new Eazybe();
const label = {
  resource: "Labels",
  access: "write",
  operation: "create_business_label",
  approve_create_business_label: true,
  input_arguments__name: "Sample",
  input_request_key: "abc",
};
const calls = [];
function run(params, items = [{}], failure = false) {
  calls.length = 0;
  return node.execute.call({
    getNode: () => ({ name: "Eazybe", type: "eazybe", parameters: {} }),
    getInputData: () => items.map((json) => ({ json })),
    getNodeParameter: (name, i, d) => params[name] ?? d,
    continueOnFail: () => false,
    helpers: {
      httpRequestWithAuthentication: async (credential, request) => {
        assert.equal(request.headers["Content-Type"], "application/json");
        assert.equal(typeof request.body, "string");
        calls.push({ credential, ...request, body: JSON.parse(request.body) });
        if (failure) throw Object.assign(new Error("private-value"), typeof failure === "object" ? failure : { httpCode: failure });
        return { result: { ok: true } };
      },
    },
  });
}
test("all catalog operations have a fixed path, resource, inputs and permission level", async () => {
  assert.equal(Object.keys(catalog).length, 228);
  for (const [operation, [resource, access, fields]] of Object.entries(
    catalog,
  )) {
    const params = {
      resource,
      access,
      operation,
      ["approve_" + operation]: true,
    };
    for (const [path, kind, required, values] of fields) {
      if (required)
        params["input_" + path.replace(".", "__")] =
          values[0] ??
          { integer: 1, number: 1, boolean: false, array: [], object: {} }[
            kind
          ] ??
          "example";
    }
    await run(params);
    assert.equal(calls.length, 1);
    assert.equal(
      calls[0].url,
      "https://app.eazybe.com/api/wa-agent/api/v2/automation/actions/" +
        operation.replaceAll("_", "-"),
    );
    assert.equal(calls[0].disableFollowRedirect, true);
    assert.ok(
      node.description.properties.some(
        (p) =>
          p.name === "operation" &&
          p.displayOptions.show.resource.includes(resource) &&
          p.options.some((o) => o.value === operation),
      ),
    );
    if (access !== "read")
      await assert.rejects(run({ ...params, access: "read" }));
  }
});
test("label arguments stay nested, stable key and version survive", async () => {
  await run({
    ...label,
    additionalFields: { input_arguments__color: "#123456", url: "x" },
  });
  assert.deepEqual(calls[0].body, {
    arguments: { name: "Sample", color: "#123456" },
    request_key: "abc",
  });
  for (const action of ["update", "delete"]) {
    const operation = action + "_business_label";
    await run({
      ...label,
      access: "delete",
      operation,
      ["approve_" + operation]: true,
      input_arguments__expected_version: "v2",
      input_arguments__label_id: "1",
      additionalFields: { input_arguments__name: "Edited" },
    });
    assert.equal(calls[0].body.arguments.expected_version, "v2");
    assert.equal(
      calls[0].body.arguments.name,
      action === "update" ? "Edited" : undefined,
    );
  }
});
test("invalid inputs and duplicates stop before any request", async () => {
  for (const change of [
    { operation: "constructor" },
    { resource: "Calls" },
    { approve_create_business_label: false },
    { input_request_key: " " },
    { additionalFields: { input_arguments__stages: '[{"__proto__":1}]' } },
    { additionalFields: { input_arguments__stages: "{}" } },
  ]) {
    await assert.rejects(run({ ...label, ...change }));
    assert.equal(calls.length, 0);
  }
  await assert.rejects(run(label, [{}, {}]));
  assert.equal(calls.length, 0);
});
test("no write replay or secret in errors", async () => {
  await assert.rejects(
    run(label, [{}], true),
    (e) => !e.message.includes("private-value"),
  );
  assert.equal(calls.length, 1);
});
test("webhook parser isolates chats and drops headers and duplicate deliveries within a batch", async () => {
  const m = { MessageId: "x", Direction: "INCOMING" };
  const p = { resource: "Webhook", event: "incoming", groups: false };
  const [rows] = await run(p, [
    {
      headers: { authorization: "private" },
      body: { "1@g.us": [m, m], "2@c.us": [m] },
    },
  ]);
  assert.equal(rows.length, 2);
  assert.ok(!JSON.stringify(rows).includes("private"));
  await assert.rejects(
    run(p, [{ body: { "1@g.us": [{ ...m, Chatid: "2@g.us" }] } }]),
  );
});
test("OAuth credentials use PKCE, trusted host and a read-only check", () => {
  for (const path of require("../package.json").n8n.credentials) {
    if (path.endsWith("WebhookApi.credentials.js")) continue;
    const C = Object.values(require("../" + path))[0];
    const c = new C();
    assert.equal(c.test.request.method, "GET");
    assert.equal(
      c.properties.find((p) => p.name === "grantType").default,
      "pkce",
    );
    assert.equal(c.test.request.disableFollowRedirect, true);
  }
});

test("template sender guidance does not override a selected number", async () => {
  const params = { operation: "list_whatsapp_templates", resource: "WhatsApp", access: "read" };
  await assert.rejects(run(params, [{}], 400), /Additional Fields/);
  await assert.rejects(run({ ...params, additionalFields: { input_sender: "12025550199" } }, [{}], 400),
    e => !e.message.includes("Additional Fields") && !e.message.includes("private-value"));
  assert.equal(calls[0].body.sender, "12025550199");
});

test("native read guidance never copies private upstream messages", async () => {
  for (const [operation, code, upstream_http_status, hint] of [
    ["list_virtual_numbers", "number_read_rejected", 403, "virtual-number permissions"],
    ["get_workspace_staff_edit_context", "staff_read_rejected", "403", "staff permissions"],
    ["get_whatsapp_media", "source_unavailable", 404, "upload it again"],
  ]) {
    const result = { code, upstream_http_status, message: "private-value" };
    const params = { operation, resource: catalog[operation][0], access: "read", input_media_id: "1", input_staff_id: "2" };
    await assert.rejects(run(params, [{}], { httpCode: 400, response: { data: { result } } }),
      e => e.message.includes(hint) && !e.message.includes("private-value"));
  }
});
