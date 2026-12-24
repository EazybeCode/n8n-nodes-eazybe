const test = require('node:test');
const assert = require('node:assert/strict');
const { EazybeTrigger } = require('../dist/nodes/EazybeTrigger/EazybeTrigger.node');
const token='example'.repeat(6);
const group='12345-67890@g.us', contact='12345678@c.us';
const msg={MessageId:'message',Direction:'INCOMING', Message:'example'};
const call={MessageId:'call',event:'call_recording',type:'call',transcriptionStatus:'pending'};
async function receive(body,options={}) {
	let status=200;
	const res={status(n){status=n;return res;},json(){}};
	const result=await new EazybeTrigger().webhook.call({
		getHeaderData:()=>({authorization:'Bearer '+token,'content-type':'application/json; charset=utf-8',...options.headers}),
		getBodyData:()=>body,getCredentials:async()=>({token:options.token??token}),
		getNodeParameter:k=>({event:'incoming',groupsOnly:false,...options})[k],getResponseObject:()=>res,
	});
	return {status,rows:result.workflowData?.[0]??[],result};
}
test('wrong, missing or weak tokens and non JSON content are rejected',async()=>{
	for(const authorization of ['',undefined,'Bearer '+token.slice(1)+'X','Basic '+token]){
		assert.equal((await receive({}, {headers:{authorization}})).status,401);
	}
	assert.equal((await receive({}, {token:'weak',headers:{authorization:'Bearer weak'}})).status,401);
	assert.equal((await receive({}, {headers:{'content-type':'text/plain'}})).status,415);
});
test('mixed batches retain broadcast recipients and suppress exact repeats', async()=>{
	const {rows,status}=await receive({[group]:[msg,msg,call],[contact]:[msg,{...msg,Direction:'OUTGOING'}]});
	assert.equal(status,200);
	assert.equal(rows.length,2);
	assert.notEqual(rows[0].json.eventKey,rows[1].json.eventKey);
	assert.ok(!JSON.stringify(rows).includes(token));
});
test('calls preserve transcript updates, group filters work and ignored events are acknowledged', async()=>{
	const body={[group]:[call,{...call,transcriptionStatus:'completed'}],[contact]:[msg]};
	const {rows}=await receive(body,{event:'calls',groupsOnly:true});
	assert.equal(rows.length,2);
	assert.notEqual(rows[0].json.eventKey,rows[1].json.eventKey);
	const {result}=await receive(body,{event:'outgoing'});
	assert.equal(result.workflowData,undefined);
	assert.equal(result.webhookResponse.accepted,true);
});
test('outgoing filter excludes calls and incoming messages', async()=>{
	const {rows}=await receive({[group]:[msg,{...msg,Direction:'outgoing'},call]}, {event:'outgoing'});
	assert.equal(rows.length,1);
	assert.equal(rows[0].json.data.Direction,'outgoing');
});
test('corrupt batches fail atomically',async()=>{
	for (const body of [{},[],{invalid:[msg]},{[group]:[msg,null]},{[contact]:[{...msg,Chatid:group}]},
		{[group]:[{Direction:'INCOMING'}]},{[group]:[JSON.parse('{"MessageId":"x","__proto__":{}}')]}]){
		const {status,rows}=await receive(body);
		assert.equal(status,400);
		assert.equal(rows.length,0);
	}
});
