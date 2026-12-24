import type { IDataObject, IExecuteFunctions, ILoadOptionsFunctions } from 'n8n-workflow';
import { devEndpoint, endpoint } from '../../credentials/oauth';

type Context = IExecuteFunctions | ILoadOptionsFunctions;
export class SafeError extends Error {}
export const object = (v: unknown): v is IDataObject => !!v && typeof v === 'object' && !Array.isArray(v);
export const levels = ['Read', 'Write', 'Delete', 'DevRead', 'DevDelete'] as const;
export function credential(level: unknown) {
	if (!levels.some(x => x === level)) throw new SafeError('Invalid access level');
	return 'eazybe' + level + 'OAuth2Api';
}

const version = '2026-07-28';
const validName = /^[A-Za-z0-9_.-]{1,128}$/;
async function rpc(ctx: Context, auth: string, method: 'tools/list' | 'tools/call', params: IDataObject) {
	const headers: IDataObject = {
		Accept: 'application/json, text/event-stream', 'Content-Type': 'application/json',
		'MCP-Protocol-Version': version, 'MCP-Method': method,
	};
	if (method === 'tools/call') headers['MCP-Name'] = params.name;
	const body = {
		jsonrpc: '2.0', id: 1, method, params: { ...params, _meta: {
			'io.modelcontextprotocol/protocolVersion': version,
			'io.modelcontextprotocol/clientCapabilities': {},
		} },
	};
	let response: unknown;
	try {
		response = await ctx.helpers.httpRequestWithAuthentication.call(ctx, auth, {
			method: 'POST', url: auth === credential('DevRead') || auth === credential('DevDelete') ? devEndpoint : endpoint, headers, body, json: true, disableFollowRedirect: true, timeout: 75000,
		});
	} catch (error) {
		const status = object(error) ? Number(error.httpCode ?? error.statusCode) : 0;
		const hint = status === 401 ? 'Check the OAuth connection.' : status === 403 ? 'Check permissions.' :
			status === 429 ? 'Rate limited. Wait before retrying.' : 'Check the connection and execution history.';
		throw new SafeError('Eazybe request failed. ' + hint);
	}
	if (!object(response) || response.jsonrpc !== '2.0' || response.id !== 1 || response.error ||
		!object(response.result) || (response.result.resultType && response.result.resultType !== 'complete')) {
		throw new SafeError('Eazybe returned an incomplete or invalid MCP response. Check the tool and its inputs.');
	}
	return response.result;
}

export interface Tool { name: string; description: string; inputSchema: IDataObject; access: 'read' | 'write' | 'delete' }
export async function catalog(ctx: Context, auth: string) {
	const tools = new Map<string, Tool>();
	const cursors = new Set<string>();
	let cursor: string | undefined;
	do {
		const page = await rpc(ctx, auth, 'tools/list', cursor ? { cursor } : {});
		if (!Array.isArray(page.tools)) throw new SafeError('Invalid tool list');
		for (const tool of page.tools) {
			if (!object(tool) || typeof tool.name !== 'string' || !validName.test(tool.name) ||
				!object(tool.inputSchema) || tools.has(tool.name)) throw new SafeError('Invalid or duplicate tool definition');
			const hints = object(tool.annotations) ? tool.annotations : {};
			const props = object(tool.inputSchema.properties) ? tool.inputSchema.properties : {};
			// Some non-CRUD helpers have side effects even on the standard read catalogue.
			const changes = hints.readOnlyHint !== true || 'request_key' in props ||
				/^(prepare_|create_|request_|start_|disconnect_|send_|delete_|update_|remove_|edit_|add_|cancel_|upload_|schedule_|connect_|place_|pin_|unpin_)/.test(tool.name);
			const access = hints.destructiveHint === true ? 'delete' : changes ? 'write' : 'read';
			tools.set(tool.name, { name: tool.name, description: typeof tool.description === 'string' ? tool.description : '',
				inputSchema: tool.inputSchema, access });
		}
		if (page.nextCursor == null) break;
		if (typeof page.nextCursor !== 'string' || !page.nextCursor || cursors.has(page.nextCursor) || cursors.size >= 49)
			throw new SafeError('Incomplete tool list. Refresh the catalogue.');
		cursor = page.nextCursor;
		cursors.add(cursor);
	} while (cursor);
	return tools;
}

export function checkJson(value: unknown, depth = 0): void {
	if (depth > 60) throw new SafeError('JSON nesting limit exceeded');
	if (Array.isArray(value)) {
		for (const item of value) checkJson(item, depth + 1);
	} else if (object(value)) {
		for (const [key, item] of Object.entries(value)) {
			if (['__proto__', 'constructor', 'prototype'].includes(key)) throw new SafeError('Unsafe JSON key');
			checkJson(item, depth + 1);
		}
	}
}

export async function invoke(ctx: Context, auth: string, tool: Tool, args: IDataObject) {
	const result = await rpc(ctx, auth, 'tools/call', { name: tool.name, arguments: args });
	if (result.isError || (object(result.structuredContent) && result.structuredContent.error)) {
		const payload = object(result.structuredContent) ? result.structuredContent : {};
		const code = object(payload.result) ? payload.result.code : payload.code;
		throw new SafeError('Tool failed' + (typeof code === 'string' && /^[a-z_]{1,64}$/.test(code) ? ' (' + code + ')' : '') +
			'. Check the input schema and permissions.');
	}
	if (!object(result.structuredContent) && !Array.isArray(result.content)) throw new SafeError('Missing tool result');
	checkJson(result);
	return result;
}
