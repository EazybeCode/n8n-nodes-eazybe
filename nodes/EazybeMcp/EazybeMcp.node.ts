import { NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';
import type { IDataObject, IExecuteFunctions, ILoadOptionsFunctions, INodeExecutionData, INodeType, INodeTypeDescription } from 'n8n-workflow';
import { catalog, checkJson, credential, invoke, levels, object, SafeError } from './transport';

function parse(value: unknown): IDataObject {
	let args = value;
	if (typeof value === 'string') {
		try { args = JSON.parse(value); } catch { throw new SafeError('Tool input must be valid JSON'); }
	}
	if (!object(args)) throw new SafeError('Tool input must be a JSON object');
	checkJson(args);
	return args;
}

export class EazybeMcp implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Eazybe MCP', name: 'eazybeMcp', group: ['transform'], version: 1,
		description: 'Discover and run permitted Eazybe operations with OAuth',
		defaults: { name: 'Eazybe MCP' },
		inputs: [NodeConnectionTypes.Main], outputs: [NodeConnectionTypes.Main],
		credentials: levels.map(level => ({ name: credential(level), required: true, displayOptions: { show: { access: [level] } } })),
		properties: [
			{ displayName: 'Access', name: 'access', type: 'options', default: 'Read', noDataExpression: true,
				options: [{ name: 'Read Only', value: 'Read' }, { name: 'Read and Write', value: 'Write' },
					{ name: 'Read, Write and Delete', value: 'Delete' }, { name: 'Eazybe Dev (Read Only)', value: 'DevRead' },
					{ name: 'Eazybe Dev (Read, Write and Delete)', value: 'DevDelete' }] },
			{ displayName: 'Operation', name: 'operation', type: 'options', noDataExpression: true, default: 'list',
				options: [{ name: 'List Tools', value: 'list', action: 'List available tools' },
					{ name: 'Get Tool Schema', value: 'describe', action: 'Get a tool schema' },
					{ name: 'Run Tool', value: 'run', action: 'Run an Eazybe tool' }] },
			{ displayName: 'Tool', name: 'tool', type: 'options', default: '', required: true, noDataExpression: true,
				typeOptions: { loadOptionsMethod: 'getTools', loadOptionsDependsOn: ['access'] },
				displayOptions: { show: { operation: ['describe', 'run'] } } },
			{ displayName: 'Tool Input (JSON)', name: 'input', type: 'json', default: '{}',
				description: 'Use the exact input schema. For writes include arguments and a stable request_key.',
				displayOptions: { show: { operation: ['run'] } } },
			{ displayName: 'Approved Tool Name', name: 'approvedTool', type: 'string', default: '', noDataExpression: true,
				description: 'For changes, type the exact selected tool name after reviewing targets, charges and inputs. Use an upstream approval step for dynamic data.',
				displayOptions: { show: { operation: ['run'], access: ['Write', 'Delete', 'DevDelete'] } } },
		],
	};

	methods = { loadOptions: {
		async getTools(this: ILoadOptionsFunctions) {
			const auth = credential(this.getCurrentNodeParameter('access'));
			const tools = await catalog(this, auth);
			return Array.from(tools.values(), t => ({ name: t.name, value: t.name, description: t.description.slice(0, 240) }))
				.sort((a, b) => a.name.localeCompare(b.name));
		},
	} };

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		if (!items.length) return [[]];
		const level = this.getNodeParameter('access', 0);
		const auth = credential(level);
		const op = this.getNodeParameter('operation', 0);
		const out: INodeExecutionData[] = [];
		const used = new Set<string>();
		let tools;
		try { tools = await catalog(this, auth); }
		catch (e) {
			const message = e instanceof SafeError ? e.message : 'Cannot load Eazybe tools';
			if (!this.continueOnFail()) throw new NodeOperationError(this.getNode(), message);
			return [items.map((_, item) => ({ json: { error: message }, pairedItem: { item } }))];
		}
		for (let i = 0; i < items.length; i++) {
			let changing = false;
			try {
				const pairedItem = { item: i };
				if (op === 'list') {
					for (const tool of tools.values()) out.push({ json: { ...tool }, pairedItem });
					continue;
				}
				const name = String(this.getNodeParameter('tool', i));
				const tool = tools.get(name);
				if (!tool) throw new SafeError('Tool unavailable. Check workspace access and refresh the tool list.');
				if (op === 'describe') { out.push({ json: { ...tool }, pairedItem }); continue; }
				if (op !== 'run') throw new SafeError('Unknown operation');
				const args = parse(this.getNodeParameter('input', i));
				if (tool.access !== 'read') {
					const configured = this.getNode().parameters;
					if (configured.approvedTool !== name || configured.tool !== name || configured.access !== level ||
						(level !== 'DevDelete' && level !== 'Delete' && (level !== 'Write' || tool.access === 'delete')) ||
						this.getNodeParameter('approvedTool', i, '') !== name)
						throw new SafeError('Select sufficient access and confirm the exact tool name before changing data.');
					const props = tool.inputSchema.properties;
					if (object(props) && 'request_key' in props) {
						const key = args.request_key;
						if (!object(args.arguments) || typeof key !== 'string' || !key.trim() || key.length > 100)
							throw new SafeError('Provide arguments and a stable request_key of 1 to 100 characters.');
						if (used.has(key)) throw new SafeError('Duplicate request_key in this batch. Check the original receipt.');
						used.add(key);
					}
					changing = true;
				}
				const result = await invoke(this, auth, tool, args);
				out.push({ json: result, pairedItem });
			} catch (err) {
				const message = (err instanceof SafeError ? err.message : 'Eazybe operation failed.') +
					(changing ? ' Check the receipt before retrying. Keep the same request key.' : '');
				if (!this.continueOnFail()) throw new NodeOperationError(this.getNode(), message, { itemIndex: i });
				out.push({ json: { error: message }, pairedItem: { item: i } });
			}
		}
		return [out];
	}
}
