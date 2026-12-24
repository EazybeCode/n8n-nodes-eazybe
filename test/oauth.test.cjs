const test = require('node:test');
const assert = require('node:assert/strict');
const { EazybeMcp } = require('../dist/nodes/EazybeMcp/EazybeMcp.node');
const { endpoint } = require('../dist/credentials/oauth');
const read = { name: 'search_customer_messages', annotations: {readOnlyHint:true}, inputSchema:{type:'object'} };
const write = { name:'send_whatsapp_message', annotations:{readOnlyHint:false}, inputSchema:{properties:{arguments:{},request_key:{}}} };
const remove = {...write,name:'delete_business_label',annotations:{destructiveHint:true}};
const change = {access:'Write', tool:write.name, approvedTool:write.name, input:{arguments:{}, request_key:'job-1'}};
function harness(options = {}) {
	const calls = [];
	const helpers = {httpRequestWithAuthentication: async (auth, req) => {
		calls.push({auth,req});
		if (options.fail) throw options.fail;
		const result = req.body.method === 'tools/list' ?
			(options.page?.(req.body.params.cursor) ?? {tools: [read, write, remove]}) :
			(options.result ?? {structuredContent:{result:{ok:true}}});
		return {jsonrpc:'2.0',id:1,result};
	}};
	const run = (rows=[{}]) => new EazybeMcp().execute.call({
		getInputData:()=>rows, getNode:()=>({name:'Eazybe MCP',type:'eazybeMcp',parameters:options.configured??rows[0]}),
		getNodeParameter:(key,i)=>({access:'Read', operation:'run', tool:read.name, input:'{}',...rows[i]})[key],
		helpers,continueOnFail:()=>!!options.keep,
	});
	return {calls,run,helpers};
}

test('all declared classes load, all OAuth credentials use DCR, fixed resource and PKCE',()=>{
	const {n8n}=require('../package.json');
	for(const path of [...n8n.nodes,...n8n.credentials]){
		const name=path.split('/').at(-1).split('.')[0];
		const item=new (require('../'+path)[name])();
		if(!name.endsWith('OAuth2Api')) continue;
		assert.deepEqual(item.extends,['oAuth2Api']);
		const values=Object.fromEntries(item.properties.map(p=>[p.name,p.default]));
		assert.equal(item.dynamicClientRegistration,true);
		assert.equal(values.useDynamicClientRegistration,true);
		assert.equal(values.grantType,'pkce');
		const target=name.includes('Dev')?'https://dev-app.eazybe.com/api/wa-agent/business-mcp':endpoint;
		assert.equal(values.serverUrl,target);
		assert.equal(values.resourceUrl,target);
		assert.equal(values.authUrl,target+'-oauth/authorize');
		assert.equal(values.accessTokenUrl,target+'-oauth/token');
		for(const key of ['clientId','clientSecret','authQueryParameters']) {
			const field=item.properties.find(p=>p.name===key);
			assert.equal(field.type,'hidden');
			assert.equal(field.default,'');
			assert.ok(!field.required);
		}
		assert.equal(values.scope.includes('business:delete'),name.includes('Delete'));
		assert.equal(values.scope.includes('business:write'),!name.includes('Read'));
	}
});
test('loads permitted catalogue only once per run and preserves output and pagination',async()=>{
	const result={structuredContent:{result:{next_call:{cursor:'more'}}},content:[{type:'image',data:'example'}]};
	const {calls,run}=harness({result});
	const [rows]=await run([{},{}]);
	assert.equal(calls.length,3);
	assert.deepEqual(rows[1],{json:result,pairedItem:{item:1}});
	const {auth,req}=calls[1];
	assert.equal(auth,'eazybeReadOAuth2Api');
	assert.equal(req.disableFollowRedirect,true);
	assert.equal(req.url,'https://app.eazybe.com/api/wa-agent/business-mcp');
	assert.equal(req.headers['MCP-Method'],'tools/call');
	assert.equal(req.headers['MCP-Name'],read.name);
	assert.equal(req.headers['MCP-Protocol-Version'],req.body.params._meta['io.modelcontextprotocol/protocolVersion']);
});
test('schema and paged list do not execute tools',async()=>{
	const h=harness({page:c=>c?{tools:[write]}:{tools:[read],nextCursor:'2'}});
	const [out]=await h.run([{operation:'list'}]);
	assert.equal(out.length,2);
	assert.equal(h.calls.length,2);
	const [schema]=await h.run([{operation:'describe',tool:write.name}]);
 assert.deepEqual(schema[0].json.inputSchema,write.inputSchema);
});
test('stale tool, missing approval, malformed arguments and elevated scopes fail closed',async()=>{
	const h=harness({keep:true});
	const [out]=await h.run([{tool:write.name},{tool:'unknown'},{input:'['},{input:'{"__proto__":{}}'},{input:'[]'}]);
	assert.ok(out.every(x=>x.json.error));
	assert.equal(h.calls.length,1);
	const w=harness({keep:true});
	await w.run([{...change,approvedTool:''},{...change,input:{}},{...change,tool:remove.name,approvedTool:remove.name}]);
	assert.equal(w.calls.length,1);
});
test('approved actions retain their original request keys and block batch duplicates',async()=>{
	const h=harness({keep:true});
	const [rows]=await h.run([change,change]);
	assert.equal(h.calls.length,2);
	assert.deepEqual(h.calls[1].req.body.params.arguments,change.input);
	assert.match(rows[1].json.error,/Duplicate/);
	const d=harness();
	await d.run([{...change,access:'Delete',tool:remove.name,approvedTool:remove.name}]);
	assert.equal(d.calls[1].auth,'eazybeDeleteOAuth2Api');
});
test('malformed or looping discovery never executes',async()=>{
	for(const page of [()=>({tools:[],nextCursor:'a'}),()=>({tools:[read,read]}),()=>({tools:[{...read,name:'a\nb'}]})]){
		const h=harness({page});
		await assert.rejects(h.run());
		assert.ok(h.calls.every(c=>c.req.body.method==='tools/list'));
	}
});
test('redacts upstream errors and never retries uncertain writes',async()=>{
	for(const options of [{fail:{httpCode:'401',message:'secret'}},{result:{isError:true,content:[{text:'secret'}]}},{result:{}}]){
		const h=harness({...options,keep:true});
		const [rows]=await h.run([change]);
		assert.ok(rows[0].json.error);
		assert.doesNotMatch(rows[0].json.error,/secret/);
		assert.ok(h.calls.length<=2);
	}
});
test('expressions cannot grant write approval at runtime',async()=>{
	const h=harness({configured:{...change,approvedTool:'={{ $json.name }}'}});
	await assert.rejects(h.run([change]));
	assert.equal(h.calls.length,1);
});
test('tool picker uses the selected OAuth credential and returns current operations',async()=>{
	const h=harness();
	const tools=await new EazybeMcp().methods.loadOptions.getTools.call({getCurrentNodeParameter:()=> 'Write',helpers:h.helpers});
	assert.equal(h.calls[0].auth,'eazybeWriteOAuth2Api');
	assert.deepEqual(tools.map(t=>t.value),[remove.name,read.name,write.name]);
});
test('preserves safe failure code without reflecting raw input',async()=>{
	const h=harness({result:{isError:true,structuredContent:{result:{code:'invalid_arguments',message:'private details'}}},keep:true});
	const [rows]=await h.run();
	assert.match(rows[0].json.error,/invalid_arguments/);
	assert.doesNotMatch(rows[0].json.error,/private details/);
});
test('Dev credential stays on staging for discovery and calls, and never writes', async()=>{
 const h=harness({keep:true});
 const [rows]=await h.run([{access:'DevRead'},{...change,access:'DevRead'}]);
 assert.equal(h.calls.length,2);
 for(const {auth,req} of h.calls){
  assert.equal(auth,'eazybeDevReadOAuth2Api');
  assert.equal(req.url,'https://dev-app.eazybe.com/api/wa-agent/business-mcp');
 }
 assert.ok(rows[1].json.error);
});
test('Dev mutations require approval and stay on Dev',async()=>{
 for(const tool of [write,remove]){
  const action={...change,access:'DevDelete',tool:tool.name,approvedTool:tool.name};
  const h=harness({keep:true});
  const [rows]=await h.run([action,{...action,approvedTool:''}]);
  assert.equal(h.calls.length,2);
  assert.match(rows[1].json.error,/confirm/);
  for(const {auth,req} of h.calls){
   assert.equal(auth,'eazybeDevDeleteOAuth2Api');
   assert.equal(req.url,'https://dev-app.eazybe.com/api/wa-agent/business-mcp');
  }
 }
});
