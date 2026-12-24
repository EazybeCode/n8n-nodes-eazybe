const test = require('node:test');
const assert = require('node:assert/strict');
const { Eazybe } = require('../dist/nodes/Eazybe/Eazybe.node');
function run(inputs, request, allow = false) {
	return new Eazybe().execute.call({
		getInputData: () => inputs,
		getNodeParameter: (key, i) => inputs[i][key],
		getNode: () => ({ name: 'Eazybe', type: 'eazybe', parameters: {} }),
		helpers: { httpRequestWithAuthentication: request },
		continueOnFail: () => allow,
	});
}
test('members return one item per user with pairing', async () => {
	const [out] = await run([{operation:'members'}], (key, req) => {
		assert.equal(key, 'eazybeApi');
		assert.equal(req.method, 'GET');
		assert.equal(req.disableFollowRedirect, true);
		assert.match(req.url, /organizations\/public\/members$/);
		return {status:true,data:[{name:'A'},{email:null}]};
	});
	assert.equal(out.length, 2);
	assert.equal(out[1].pairedItem.item, 0);
	assert.equal(out[1].json.email, null);
});
test('empty labels', async () => {
	assert.deepEqual(await run([{operation:'labels'}], () => ({data:[]})), [[]]);
});
test('chat ids and malformed input', async () => {
	const ids = ['15555555555@c.us','120363000000000000@g.us','123-456@g.us','123@lid'];
	const calls = [];
	const [out] = await run(['bad', ...ids].map(chatId => ({operation:'chat', chatId})), (_,req) => {
		calls.push(req.qs.chatId);
		return {data:{labels:[]}};
	}, true);
	assert.deepEqual(calls, ids);
	assert.ok(out[0].json.error);
	assert.equal(out[4].pairedItem.item, 4);
});
test('API failures stop execution', async () => {
	await assert.rejects(run([{operation:'labels'}], () => ({status:false})));
});
test('sensitive errors are not copied', async () => {
	const [out] = await run([{operation:'labels'}], () => {throw Object.assign(new Error('secret'), {httpCode:'401'});}, true);
	assert.match(out[0].json.error,/401/);
	assert.doesNotMatch(out[0].json.error,/secret/);
});
