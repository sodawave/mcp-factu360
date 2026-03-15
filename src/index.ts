#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { SSEServerTransport } from "@modelcontextprotocol/sdk/server/sse.js";
import express from "express";
import cors from "cors";
import axios from 'axios';
import { config } from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { registerTools } from './tools.js';

// Load environment variables
const currentFilename = typeof __filename !== 'undefined' ? __filename : fileURLToPath(import.meta.url);
const currentDirname = typeof __dirname !== 'undefined' ? __dirname : dirname(currentFilename);
config({ path: join(currentDirname, '../.env.local') });
config({ path: join(currentDirname, '../.env') });

const DEFAULT_API_TOKEN = process.env.API_TOKEN;
const API_BASE_URL = process.env.API_URL;

// ==================== QUERY LOGIC ====================

function analyzeQueryForAPI(query: string): { name: string; arguments: any } | null {
  const lower = query.toLowerCase();
  const extract = (pattern: RegExp) => {
    const match = query.match(pattern);
    return match ? match[1] : undefined;
  };


  if (lower.includes('cliente') || lower.includes('client')) {
    if (lower.includes('crear') || lower.includes('nuevo') || lower.includes('new') || lower.includes('add')) {
      let name = extract(/(?:client|cliente)\s+(?:llamado\s+|de\s+|named\s+)?([a-zA-Z0-9\s]+)/i);
      if (name && name.length < 50) return { name: 'create_client', arguments: { name: name.trim(), nif: 'PENDING', address: 'PENDING' } };
      return { name: 'create_client', arguments: { name: 'New Client', nif: 'Pending', address: 'Pending' } };
    }
    const search = extract(/(?:buscar|search|find|encontrar|ver|listar)\s+(?:client|cliente|clientes|clients)?\s*["']?([^"']+)["']?/i);
    // Be careful not to capture generic "clients" as search term if no specific name provided
    // If strict search is needed: return { name: 'list_clients', arguments: { search: search !== 's' ? search : undefined } };
    // Let's rely on basic extraction.
    if (search && search.length > 2 && !search.includes('list')) return { name: 'list_clients', arguments: { search } };
    return { name: 'list_clients', arguments: {} };
  }

  if (lower.includes('factura') || lower.includes('invoice')) {
    if (lower.includes('crear') || lower.includes('nueva') || lower.includes('new')) {
      return {
        name: 'create_invoice',
        arguments: { series: 'F1', number: 1, issuerName: 'Me', issuerNif: '00000000T', issuerAddress: 'My Address', items: '[]', base: 0, tax: 0, total: 0 }
      };
    }
    // Try to extract client name for filtering
    const clientId = extract(/(?:de|from|para|for)\s+["']?([a-zA-Z0-9\s]+)["']?/i);
    if (clientId && clientId.length > 2) return { name: 'list_invoices', arguments: { clientId } };

    return { name: 'list_invoices', arguments: {} };
  }

  if (lower.includes('proyecto') || lower.includes('project')) {
    if (lower.includes('crear') || lower.includes('nuevo')) {
      let name = extract(/(?:project|proyecto)\s+(?:titulado\s+|llamado\s+|named\s+)?([a-zA-Z0-9\s]+)/i);
      return { name: 'create_project', arguments: { name: name || 'New Project', client: 'Pending', startDate: new Date().toISOString() } };
    }
    const search = extract(/(?:buscar|search|find|encontrar)\s+(?:project|proyecto|proyectos)?\s*["']?([^"']+)["']?/i);
    if (search && search.length > 2) return { name: 'list_projects', arguments: { search } };
    return { name: 'list_projects', arguments: {} };
  }

  if (lower.includes('gasto') || lower.includes('expense')) {
    if (lower.includes('crear') || lower.includes('nuevo')) {
      const amountMatch = query.match(/(\d+(?:[.,]\d+)?)\s*(?:€|euro|euros)/i);
      let amount = amountMatch ? parseFloat(amountMatch[1].replace(',', '.')) : 0;
      let desc = extract(/(?:gasto|expense)\s+(?:de\s+|for\s+)(.+)/i) || 'General Expense';
      return { name: 'create_expense', arguments: { amount, description: desc, date: new Date().toISOString() } };
    }
    const search = extract(/(?:buscar|search|find)\s+(?:gasto|expense)?\s*["']?([^"']+)["']?/i);
    if (search && search.length > 2) return { name: 'list_expenses', arguments: { search } };
    return { name: 'list_expenses', arguments: {} };
  }

  if (lower.includes('tarea') || lower.includes('task')) {
    if (lower.includes('crear') || lower.includes('nueva')) {
      return { name: 'create_task', arguments: { title: 'New Task', projectId: '00000000-0000-0000-0000-000000000000' } };
    }
    const search = extract(/(?:buscar|search|find)\s+(?:tarea|task)?\s*["']?([^"']+)["']?/i);
    if (search && search.length > 2) return { name: 'list_tasks', arguments: { search } };
    return { name: 'list_tasks', arguments: {} };
  }

  if (lower.includes('horas') || lower.includes('work log')) {
    const search = extract(/(?:buscar|search|find)\s+(?:work log|horas)?\s*["']?([^"']+)["']?/i);
    if (search && search.length > 2) return { name: 'list_work_logs', arguments: { search } };
    return { name: 'list_work_logs', arguments: {} };
  }

  return null;
}

import https from 'https';

async function callMCPToolRaw(toolCall: { name: string; arguments: any }, token: string) {
  console.error(`Executing inferred tool (raw): ${toolCall.name}`, toolCall.arguments);
  const api = axios.create({
    baseURL: API_BASE_URL,
    headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
    httpsAgent: new https.Agent({ rejectUnauthorized: false }),
  });

  switch (toolCall.name) {
    case 'list_clients': return (await api.get('/api/clients', { params: toolCall.arguments })).data;
    case 'create_client': return (await api.post('/api/clients', toolCall.arguments)).data;
    case 'list_projects': return (await api.get('/api/projects', { params: toolCall.arguments })).data;
    case 'create_project': return (await api.post('/api/projects', toolCall.arguments)).data;
    case 'list_invoices': return (await api.get('/api/invoices', { params: toolCall.arguments })).data;
    case 'create_invoice': return (await api.post('/api/invoices', toolCall.arguments)).data;
    case 'list_expenses': return (await api.get('/api/expenses')).data;
    case 'create_expense': return (await api.post('/api/expenses', toolCall.arguments)).data;
    case 'list_tasks': return (await api.get('/api/tasks')).data;
    case 'create_task': return (await api.post('/api/tasks', toolCall.arguments)).data;
    case 'list_work_logs': return (await api.get('/api/work-logs')).data;
    case 'query_graphql': return (await axios.post(process.env.GRAPHQL_URL, { query: toolCall.arguments.query })).data;
    default: throw new Error(`Unknown tool: ${toolCall.name}`);
  }
}


// ==================== MAIN SERVER ====================

async function main() {
  const transportType = process.env.TRANSPORT || 'stdio';

  // *** STDIO MODE (Single User / Inspector) ***
  if (transportType !== 'sse') {
    const { StdioServerTransport } = await import("@modelcontextprotocol/sdk/server/stdio.js");
    const server = new McpServer({ name: "factu360-mcp-server", version: "1.0.0" });

    if (!DEFAULT_API_TOKEN) throw new Error("API_TOKEN required for Stdio mode");
    registerTools(server, DEFAULT_API_TOKEN);

    const transport = new StdioServerTransport();
    await server.connect(transport);
    console.error("Factu360 MCP server running via Stdio (Single User)");
    return;
  }

  // *** SSE MODE (Multi User) ***
  const app = express();
  app.use(cors({ origin: '*' }));
  // Do NOT use global express.json() as it conflicts with SSEServerTransport stream reading
  // app.use(express.json());

  // Map to store active transports: sessionId -> { transport, server }
  // Note: SSEServerTransport manages session IDs internally, but we need to intercept
  // the creation to bind the correct server instance.
  const sessions = new Map<string, SSEServerTransport>();

  // SSE Endpoint - Handshake
  app.get("/sse", async (req, res) => {
    const authHeader = req.headers.authorization;
    let token = DEFAULT_API_TOKEN;

    // 1. Try Bearer Token from Header (Standard)
    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.split(' ')[1];
      console.error("New SSE connection with User Token (Header)");
    }
    // 2. Try Token from Query Param (Browser EventSource-friendly)
    else if (req.query.token && typeof req.query.token === 'string') {
      token = req.query.token;
      console.error("New SSE connection with User Token (Query Param)");
    }
    else {
      console.error("Missing/Invalid credentials for SSE. Headers or Query Param required.");
      res.status(401).send("Authorization required (Bearer Header or ?token=...)");
      return;
    }

    // Create a new Transport and Server for this connection
    const transport = new SSEServerTransport("/messages", res);
    const server = new McpServer({ name: "factu360-mcp-server", version: "1.0.0" });

    // Register tools BOUND to this specific token
    registerTools(server, token!); // token checked above

    // Connect
    await server.connect(transport);

    // Store session. Transport.sessionId is available after construction (generated UUID)
    // Actually, we need to inspect the transport to get the ID usually, 
    // but SSEServerTransport sends the endpoint event WITH the session ID to the client.
    // We can capture it via a side-channel or just trusting the client creates the next request correctly.
    // WAIT: standard SSEServerTransport usage is simpler, but for multi-user we need to know WHICH transport handled it.
    // The transport.sessionId property exists.

    // We need to keep a reference to route POST messages later.
    // @ts-ignore - access private/protected or just property if exists
    const sessionId = (transport as any).sessionId || (transport as any)._sessionId;
    if (sessionId) {
      sessions.set(sessionId, transport);
      console.error(`Session started: ${sessionId}`);
    } else {
      // Fallback: The standard SDK doesn't easily expose sessionId publicly in all versions?
      // Let's assume we can rely on the SDK's internal handling IF we could route to the right server instance.
      // Actually, we can define the transport's handlePostMessage callback wrapper? No.

      // Hack/Workaround: We need to know the session ID to route the POST /messages request.
      // The /messages request COMES with ?sessionId=...
      // So we just need to ensure we can look it up.
      // Let's create our own session ID and force it? No, transport generates it.

      // Let's try to grab it from the instance.
      // In the official SDK, SSEServerTransport has `sessionId` public readonly property.
      sessions.set(transport.sessionId, transport);
    }
  });

  // POST Endpoint - Messages
  app.post("/messages", async (req, res) => {
    const sessionId = req.query.sessionId as string;
    if (!sessionId) {
      res.status(400).send("Session ID required");
      return;
    }

    const transport = sessions.get(sessionId);
    if (!transport) {
      res.status(404).send("Session not found or expired");
      return;
    }

    // Delegate to the correct transport instance
    await transport.handlePostMessage(req, res);
  });

  // Direct Query API (Stateless)
  app.post("/api/query", express.json(), async (req, res) => {
    try {
      const { query } = req.body;
      if (!query) return res.status(400).json({ error: 'Query required' });

      // Extract token
      const authHeader = req.headers.authorization;
      let token = DEFAULT_API_TOKEN;
      if (authHeader && authHeader.startsWith('Bearer ')) {
        token = authHeader.split(' ')[1];
      }

      if (!token) return res.status(401).json({ error: "Unauthorized" });

      const toolCall = analyzeQueryForAPI(query);
      if (toolCall) {
        try {
          const data = await callMCPToolRaw(toolCall, token);
          let text = "Hecho.";
          if (Array.isArray(data)) text = `Encontré ${data.length} resultados.`;
          else if (data && (data.id || data.name)) text = `Operación exitosa: ${data.name || data.id}`;
          return res.json({ response: text + "\n\n" + JSON.stringify(data, null, 2) });
        } catch (e: any) {
          console.error(e);
          return res.json({ response: `Error al procesar la solicitud: ${e.message}` });
        }
      } else {
        return res.json({ response: "No entendí el comando." });
      }
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  const port = process.env.PORT || 3004;
  app.listen(port, () => {
    console.error(`Factu360 Multi-User MCP server running on port ${port} via SSE`);
  });
}

main().catch(console.error);
