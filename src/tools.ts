
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import axios from 'axios';
import https from 'https';

const API_BASE_URL = process.env.API_URL;

function createApiClient(token: string) {
    return axios.create({
        baseURL: API_BASE_URL,
        headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json',
        },
        httpsAgent: new https.Agent({ rejectUnauthorized: false }),
    });
}

function handleApiError(error: unknown) {
    if (axios.isAxiosError(error)) {
        // Check if this is a module access denial error
        if (error.response?.status === 403 && error.response?.data?.requiredUpgrade) {
            const data = error.response.data;
            return {
                content: [{
                    type: "text",
                    text: `🔒 **Access Denied**\n\n` +
                        `Your current plan (${data.currentPlan || 'current subscription'}) does not include access to the '${data.module}' module.\n\n` +
                        `${data.message || 'Please upgrade your plan to access this feature.'}\n\n` +
                        `To upgrade, visit your account settings or contact support.`
                }],
                isError: true,
            };
        }

        const message = error.response?.data?.error || error.response?.data?.message || error.message;
        const details = error.response?.data?.details ? `\nDetails: ${JSON.stringify(error.response.data.details)}` : '';
        return {
            content: [{ type: "text", text: `API Error: ${message}${details}` }],
            isError: true,
        };
    }
    return {
        content: [{ type: "text", text: `Error: ${error instanceof Error ? error.message : String(error)}` }],
        isError: true,
    };
}

export function registerTools(server: McpServer, token: string) {
    const api = createApiClient(token);

    // ==================== CLIENTS ====================

    server.tool(
        "list_clients",
        "List all clients with optional search",
        {
            search: z.string().optional().describe("Search term to filter clients by name, NIF, or email"),
        },
        async ({ search }) => {
            try {
                const params: any = {};
                if (search) params.search = search;
                const response = await api.get('/api/clients', { params });
                return { content: [{ type: "text", text: JSON.stringify({ data: { clients: response.data }, error: null }, null, 2) }] };
            } catch (error) { return handleApiError(error); }
        }
    );

    server.tool(
        "get_user_profile",
        "Get the current user's profile and billing details (My Company)",
        {},
        async () => {
            try {
                const response = await api.get('/api/users/me');
                return { content: [{ type: "text", text: JSON.stringify(response.data, null, 2) }] };
            } catch (error) { return handleApiError(error); }
        }
    );

    server.tool(
        "create_client",
        "Create a new client",
        {
            name: z.string().min(1).describe("Client name"),
            nif: z.string().min(1).describe("Client NIF/Tax ID"),
            address: z.string().min(1).describe("Client address"),
            email: z.string().email().optional().describe("Client email address"),
            phone: z.string().optional().describe("Client phone number"),
        },
        async (data) => {
            try {
                const response = await api.post('/api/clients', data);
                return { content: [{ type: "text", text: `Client created successfully:\n${JSON.stringify(response.data, null, 2)}` }] };
            } catch (error) {
                if (axios.isAxiosError(error) && error.response?.status === 409) {
                    // Try to find the existing client to return it
                    try {
                        const existing = await api.get('/api/clients', { params: { search: data.nif } });
                        if (existing.data?.length > 0) {
                            return {
                                content: [{ type: "text", text: `Client with NIF ${data.nif} already exists. Using existing client:\n${JSON.stringify(existing.data[0], null, 2)}` }]
                            };
                        }
                    } catch (e) { /* ignore search error */ }

                    return { content: [{ type: "text", text: `Error: Client with NIF ${data.nif} already exists.` }] };
                }
                return handleApiError(error);
            }
        }
    );

    // ==================== PROJECTS ====================

    // ==================== PROJECTS ====================

    server.tool(
        "list_projects",
        "List all projects",
        {
            status: z.enum(['active', 'completed', 'paused']).optional(),
            search: z.string().optional().describe("Search term to filter projects by name"),
        },
        async ({ status, search }) => {
            try {
                const params: any = {};
                if (status) params.status = status;
                if (search) params.search = search;
                const response = await api.get('/api/projects', { params });
                return { content: [{ type: "text", text: JSON.stringify({ data: { projects: response.data }, error: null }, null, 2) }] };
            } catch (error) { return handleApiError(error); }
        }
    );

    server.tool(
        "create_project",
        "Create a new project",
        {
            name: z.string().min(1),
            client: z.string().min(1),
            description: z.string().optional(),
            status: z.enum(['active', 'completed', 'paused']).default('active'),
            budget: z.number().optional(),
            startDate: z.string().datetime(),
            endDate: z.string().datetime().optional(),
        },
        async (data) => {
            try {
                const response = await api.post('/api/projects', data);
                return { content: [{ type: "text", text: `Project created successfully:\n${JSON.stringify(response.data, null, 2)}` }] };
            } catch (error) { return handleApiError(error); }
        }
    );

    // ==================== INVOICES ====================

    server.tool(
        "list_invoices",
        "List invoices with advanced filtering. Use status='overdue' to find unpaid past-due invoices.",
        {
            page: z.number().int().optional().default(1),
            limit: z.number().int().optional().default(50),
            status: z.enum(['paid', 'pending', 'overdue', 'draft']).optional().describe("Filter by status. Use 'overdue' for unpaid past due date."),
            series: z.string().optional(),
            clientId: z.string().optional().describe("Filter by Client Name or NIF"),
            search: z.string().optional().describe("Generic search term (Number, NIF, Name)"),
            startDate: z.string().datetime().optional().describe("Filter by creation date (start) - ISO 8601"),
            endDate: z.string().datetime().optional().describe("Filter by creation date (end) - ISO 8601"),
            minAmount: z.string().optional().describe("Filter by minimum amount"),
            maxAmount: z.string().optional().describe("Filter by maximum amount"),
            projectId: z.string().optional().describe("Filter by Project ID (via WorkLogs)"),
        },
        async ({ page, limit, status, series, clientId, search, startDate, endDate, minAmount, maxAmount, projectId }) => {
            try {
                const params: any = { page, limit };
                if (status) params.status = status;
                if (series) params.series = series;
                if (clientId) params.clientId = clientId;
                if (search) params.search = search;
                if (startDate) params.startDate = startDate;
                if (endDate) params.endDate = endDate;
                if (minAmount) params.minAmount = minAmount;
                if (maxAmount) params.maxAmount = maxAmount;
                if (projectId) params.projectId = projectId;

                const response = await api.get('/api/invoices', { params });

                const result = Array.isArray(response.data) ? response.data : (response.data.data || response.data);
                return { content: [{ type: "text", text: JSON.stringify({ data: { invoices: result }, error: null }, null, 2) }] };
            } catch (error) { return handleApiError(error); }
        }
    );

    server.tool(
        "get_invoices_stats",
        "Get statistics and totals for invoices (count, sum of amounts) with filtering. Use this to answer questions like 'Cuanto suman las facturas pendientes?' or 'Total de facturas de enero'.",
        {
            status: z.enum(['paid', 'pending', 'overdue', 'draft']).optional().describe("Filter by status. Use 'overdue' for unpaid past due date."),
            series: z.string().optional(),
            clientId: z.string().optional().describe("Filter by Client Name or NIF"),
            search: z.string().optional().describe("Generic search term (Number, NIF, Name)"),
            startDate: z.string().datetime().optional().describe("Filter by creation date (start) - ISO 8601"),
            endDate: z.string().datetime().optional().describe("Filter by creation date (end) - ISO 8601"),
            minAmount: z.string().optional().describe("Filter by minimum amount"),
            maxAmount: z.string().optional().describe("Filter by maximum amount"),
            projectId: z.string().optional().describe("Filter by Project ID (via WorkLogs)"),
        },
        async ({ status, series, clientId, search, startDate, endDate, minAmount, maxAmount, projectId }) => {
            try {
                const params: any = {};
                if (status) params.status = status;
                if (series) params.series = series;
                if (clientId) params.clientId = clientId;
                if (search) params.search = search;
                if (startDate) params.startDate = startDate;
                if (endDate) params.endDate = endDate;
                if (minAmount) params.minAmount = minAmount;
                if (maxAmount) params.maxAmount = maxAmount;
                if (projectId) params.projectId = projectId;

                const response = await api.get('/api/invoices/stats', { params });
                return { content: [{ type: "text", text: JSON.stringify(response.data, null, 2) }] };
            } catch (error) { return handleApiError(error); }
        }
    );


    server.tool(
        "create_invoice",
        "Create a new invoice. SMART MODE: You can OMIT 'series', 'number', and 'issuer' details. If omitted, I will automatically use the NEXT number and the SAME issuer as the last invoice. Only provide them to OVERRIDE defaults.",
        {
            series: z.string().optional().describe("Defaults to last used series"),
            number: z.number().int().positive().optional().describe("Defaults to last number + 1"),
            issuerName: z.string().optional().describe("Defaults to last issuer"),
            issuerNif: z.string().optional().describe("Defaults to last issuer"),
            issuerAddress: z.string().optional().describe("Defaults to last issuer"),
            receiverName: z.string().optional(),
            receiverNif: z.string().optional(),
            receiverAddress: z.string().optional(),
            items: z.array(z.object({
                description: z.string(),
                quantity: z.number(),
                price: z.number()
            })).describe("List of items"),
            base: z.number().nonnegative(),
            tax: z.number().nonnegative(),
            total: z.number().nonnegative(),
            irpf: z.number().default(0),
            invoiceType: z.string().default('F1'),
            paymentCash: z.boolean().default(false),
            paymentCreditCard: z.boolean().default(false),
        },
        async (inputData) => {
            try {
                // AUTO-FILL LOGIC: Fetch last invoice OR User Profile if fields are missing
                let autoFilled = { ...inputData };

                if (!autoFilled.series || !autoFilled.number || !autoFilled.issuerName) {
                    try {
                        const lastRes = await api.get('/api/invoices/last');
                        const last = lastRes.data;

                        // Strategy 1: Last Invoice
                        if (last) {
                            if (!autoFilled.series) autoFilled.series = last.series;
                            if (!autoFilled.number) autoFilled.number = last.number + 1;

                            if (!autoFilled.issuerName) autoFilled.issuerName = last.issuerName;
                            if (!autoFilled.issuerNif) autoFilled.issuerNif = last.issuerNif;
                            if (!autoFilled.issuerAddress) autoFilled.issuerAddress = last.issuerAddress;
                        }
                    } catch (e) { /* ignore 404 */ }

                    // Strategy 2: User Profile (for Issuer Details if still missing)
                    if (!autoFilled.issuerName || !autoFilled.issuerNif) {
                        try {
                            const profileRes = await api.get('/api/users/me');
                            const profile = profileRes.data;
                            if (profile) {
                                if (!autoFilled.issuerName) autoFilled.issuerName = profile.billingName || profile.name;
                                if (!autoFilled.issuerNif) autoFilled.issuerNif = profile.billingNif;
                                if (!autoFilled.issuerAddress) autoFilled.issuerAddress = profile.billingAddress;
                            }
                        } catch (e2) { /* ignore profile error */ }
                    }
                }

                // Fallback default for Series if still missing
                if (!autoFilled.series) autoFilled.series = `F${new Date().getFullYear()}`;
                if (!autoFilled.number) autoFilled.number = 1;

                // Default tax rates if not specified: IVA 21%, IRPF 0%
                if (autoFilled.vat === undefined || autoFilled.vat === null) autoFilled.vat = 21;
                if (autoFilled.irpf === undefined || autoFilled.irpf === null) autoFilled.irpf = 0;

                // VALIDATION: Final Check
                if (!autoFilled.issuerName || !autoFilled.issuerNif) {
                    return {
                        isError: true,
                        content: [{ type: "text", text: `ERROR: I cannot find your Company Details (Issuer Data). Please update your Profile settings with your Billing Name and NIF, or provide them explicitly.` }]
                    };
                }


                // VALIDATION: Reject placeholder/generic data
                const placeholders = ['mi empresa', 'my company', 'nombre de empresa', 'b12345678', 'calle principal'];
                const isGeneric = (str: string | undefined) => str && placeholders.some(p => str.toLowerCase().includes(p));

                if (isGeneric(autoFilled.issuerName) || isGeneric(autoFilled.issuerNif)) {
                    return {
                        isError: true,
                        content: [{ type: "text", text: `ERROR: Placeholder data detected ('${autoFilled.issuerName}'). Please update your Profile with real data.` }]
                    };
                }

                // Prepare data for API (stringify items)
                const apiData = {
                    ...autoFilled,
                    series: autoFilled.series,
                    number: autoFilled.number,
                    issuerName: autoFilled.issuerName,
                    issuerNif: autoFilled.issuerNif,
                    issuerAddress: autoFilled.issuerAddress || "Unknown",
                    items: JSON.stringify(autoFilled.items)
                };

                const response = await api.post('/api/invoices', apiData);
                return { content: [{ type: "text", text: JSON.stringify({ 
                    success: true, 
                    message: `Factura ${response.data.series}/${response.data.number} creada correctamente`,
                    invoice: response.data 
                })}]};
            } catch (error) {
                // Suggest next number on conflict
                if (axios.isAxiosError(error) && error.response?.status === 409) {
                    return {
                        isError: true,
                        content: [{ type: "text", text: `ERROR: Invoice number ${inputData.series}/${inputData.number} (or auto-calculated) already exists. Please check 'get_last_invoice'.` }]
                    };
                }
                return handleApiError(error);
            }
        }
    );

    // ==================== EXPENSES ====================

    server.tool(
        "create_expense",
        "Create a new expense",
        {
            amount: z.number().positive(),
            description: z.string().min(1),
            category: z.string().optional().describe("Category ID"),
            date: z.string().datetime().optional().describe("Defaults to TODAY if omitted"),
            deductible: z.boolean().default(true),
            vatAmount: z.number().default(0),
        },
        async (data) => {
            try {
                const payload = {
                    ...data,
                    date: data.date || new Date().toISOString()
                };
                const response = await api.post('/api/expenses', payload);
                return { content: [{ type: "text", text: `Expense created successfully:\n${JSON.stringify(response.data, null, 2)}` }] };
            } catch (error) { return handleApiError(error); }
        }
    );

    server.tool(
        "list_expenses",
        "List expenses with filtering",
        {
            search: z.string().optional().describe("Search term for description"),
            startDate: z.string().datetime().optional().describe("Filter by date (start) - ISO 8601"),
            endDate: z.string().datetime().optional().describe("Filter by date (end) - ISO 8601"),
            minAmount: z.string().optional().describe("Filter by minimum amount"),
            maxAmount: z.string().optional().describe("Filter by maximum amount"),
            categoryId: z.string().optional().describe("Filter by category ID or name"),
        },
        async ({ search, startDate, endDate, minAmount, maxAmount, categoryId }) => {
            try {
                const params: any = {};
                if (search) params.search = search;
                if (startDate) params.startDate = startDate;
                if (endDate) params.endDate = endDate;
                if (minAmount) params.minAmount = minAmount;
                if (maxAmount) params.maxAmount = maxAmount;
                if (categoryId) params.categoryId = categoryId;

                const response = await api.get('/api/expenses', { params });
                return { content: [{ type: "text", text: JSON.stringify({ data: { expenses: response.data }, error: null }, null, 2) }] };
            } catch (error) { return handleApiError(error); }
        }
    );

    server.tool(
        "get_expenses_stats",
        "Get statistics and totals for expenses (count, total amount, total VAT) with filtering. Use this to answer questions like 'Cuanto suman los gastos de enero?' or 'Total de gastos de la categoría X'.",
        {
            search: z.string().optional().describe("Search term for description"),
            startDate: z.string().datetime().optional().describe("Filter by date (start) - ISO 8601"),
            endDate: z.string().datetime().optional().describe("Filter by date (end) - ISO 8601"),
            minAmount: z.string().optional().describe("Filter by minimum amount"),
            maxAmount: z.string().optional().describe("Filter by maximum amount"),
            categoryId: z.string().optional().describe("Filter by category ID or name"),
        },
        async ({ search, startDate, endDate, minAmount, maxAmount, categoryId }) => {
            try {
                const params: any = {};
                if (search) params.search = search;
                if (startDate) params.startDate = startDate;
                if (endDate) params.endDate = endDate;
                if (minAmount) params.minAmount = minAmount;
                if (maxAmount) params.maxAmount = maxAmount;
                if (categoryId) params.categoryId = categoryId;

                const response = await api.get('/api/expenses/stats', { params });
                return { content: [{ type: "text", text: JSON.stringify(response.data, null, 2) }] };
            } catch (error) { return handleApiError(error); }
        }
    );

    // ==================== WORK LOGS ====================

    server.tool(
        "create_work_log",
        "Create a new work log",
        {
            projectId: z.string().uuid(),
            projectName: z.string().describe("Name of the project"),
            description: z.string().min(1),
            hours: z.number().positive(),
            rate: z.number().nonnegative(),
            amount: z.number().nonnegative(),
            professional: z.string().describe("Name of professional"),
            date: z.string().datetime(),
            billed: z.boolean().default(false),
        },
        async (data) => {
            try {
                const response = await api.post('/api/work-logs', data);
                return { content: [{ type: "text", text: `Work log created successfully:\n${JSON.stringify(response.data, null, 2)}` }] };
            } catch (error) { return handleApiError(error); }
        }
    );

    server.tool(
        "list_work_logs",
        "List work logs",
        {
            search: z.string().optional().describe("Search term for description or project name"),
            projectId: z.string().optional().describe("Filter by Project ID"),
            page: z.number().optional().describe("Page number"),
            limit: z.number().optional().describe("Number of items per page"),
        },
        async ({ search, projectId, page, limit }) => {
            try {
                const params: any = { page: page || 1, limit: limit || 50 };
                if (search) params.search = search;
                if (projectId) params.projectId = projectId;
                const response = await api.get('/api/work-logs', { params });
                return { content: [{ type: "text", text: JSON.stringify({ data: { workLogs: response.data }, error: null }, null, 2) }] };
            } catch (error) { return handleApiError(error); }
        }
    );

    // ==================== TASKS ====================

    server.tool(
        "create_task",
        "Create a new task",
        {
            projectId: z.string().uuid(),
            title: z.string().min(1),
            description: z.string().optional(),
            status: z.enum(['pending', 'in_progress', 'completed']).default('pending'),
            priority: z.enum(['low', 'medium', 'high']).default('medium'),
            dueDate: z.string().datetime().optional(),
            assignedTo: z.string().optional(),
        },
        async (data) => {
            try {
                const response = await api.post('/api/tasks', data);
                return { content: [{ type: "text", text: `Task created successfully:\n${JSON.stringify(response.data, null, 2)}` }] };
            } catch (error) { return handleApiError(error); }
        }
    );

    server.tool(
        "list_tasks",
        "List tasks",
        {
            search: z.string().optional().describe("Search term for title or description"),
            page: z.number().optional().describe("Page number"),
            limit: z.number().optional().describe("Number of items per page"),
        },
        async ({ search, page, limit }) => {
            try {
                const params: any = { page: page || 1, limit: limit || 50 };
                if (search) params.search = search;
                const response = await api.get('/api/tasks', { params });
                return { content: [{ type: "text", text: JSON.stringify({ data: { tasks: response.data }, error: null }, null, 2) }] };
            } catch (error) { return handleApiError(error); }
        }
    );
    // ==================== PAYMENTS ====================

    server.tool(
        "list_payments",
        "List payments with filtering",
        {
            invoiceId: z.string().optional().describe("Filter by Invoice ID"),
            method: z.string().optional().describe("Filter by payment method"),
            startDate: z.string().datetime().optional().describe("Filter by date (start) - ISO 8601"),
            endDate: z.string().datetime().optional().describe("Filter by date (end) - ISO 8601"),
            minAmount: z.string().optional().describe("Filter by minimum amount"),
            maxAmount: z.string().optional().describe("Filter by maximum amount"),
            page: z.number().int().optional().default(1),
            limit: z.number().int().optional().default(50),
        },
        async ({ invoiceId, method, startDate, endDate, minAmount, maxAmount, page, limit }) => {
            try {
                const params: any = { page, limit };
                if (invoiceId) params.invoiceId = invoiceId;
                if (method) params.method = method;
                if (startDate) params.startDate = startDate;
                if (endDate) params.endDate = endDate;
                if (minAmount) params.minAmount = minAmount;
                if (maxAmount) params.maxAmount = maxAmount;

                const response = await api.get('/api/payments', { params });
                const result = Array.isArray(response.data) ? response.data : (response.data.data || response.data);
                return { content: [{ type: "text", text: JSON.stringify({ data: { payments: result }, error: null }, null, 2) }] };
            } catch (error) { return handleApiError(error); }
        }
    );

    // ==================== FISCAL ====================

    server.tool(
        "get_fiscal_iva",
        "Get VAT (IVA) information for a specific period",
        {
            period: z.enum(['quarter', 'year', 'month']).describe("Period type"),
            year: z.number().int().optional().describe("Year (defaults to current)"),
            quarter: z.number().int().min(1).max(4).optional().describe("Quarter (1-4), required if period is quarter"),
            month: z.number().int().min(0).max(11).optional().describe("Month (0-11), required if period is month"),
        },
        async ({ period, year, quarter, month }) => {
            try {
                const params: any = {};
                if (year) params.year = year;
                if (quarter) params.quarter = quarter;
                if (month !== undefined) params.month = month;

                const response = await api.get(`/api/fiscal/iva/${period}`, { params });
                return { content: [{ type: "text", text: JSON.stringify(response.data, null, 2) }] };
            } catch (error) { return handleApiError(error); }
        }
    );

    server.tool(
        "get_fiscal_irpf",
        "Get IRPF information for a specific period",
        {
            period: z.enum(['quarter', 'year', 'month']).describe("Period type"),
            year: z.number().int().optional().describe("Year (defaults to current)"),
            quarter: z.number().int().min(1).max(4).optional().describe("Quarter (1-4), required if period is quarter"),
            month: z.number().int().min(0).max(11).optional().describe("Month (0-11), required if period is month"),
        },
        async ({ period, year, quarter, month }) => {
            try {
                const params: any = {};
                if (year) params.year = year;
                if (quarter) params.quarter = quarter;
                if (month !== undefined) params.month = month;

                const response = await api.get(`/api/fiscal/irpf/${period}`, { params });
                return { content: [{ type: "text", text: JSON.stringify(response.data, null, 2) }] };
            } catch (error) { return handleApiError(error); }
        }
    );

    server.tool(
        "verify_tax_number",
        "Verify if a Spanish Tax Number (NIF/NIE/CIF) is valid",
        {
            nif: z.string().describe("The tax number to verify"),
        },
        async ({ nif }) => {
            try {
                const response = await api.get('/api/fiscal/verify-nif', { params: { nif } });
                return { content: [{ type: "text", text: JSON.stringify(response.data, null, 2) }] };
            } catch (error) { return handleApiError(error); }
        }
    );

    server.tool(
        "get_irpf_by_nif",
        "Get total IRPF withheld for a specific Tax Number (NIF)",
        {
            nif: z.string().describe("The tax number (NIF) to query"),
            year: z.number().int().optional().describe("Year to filter (optional)"),
        },
        async ({ nif, year }) => {
            try {
                const params: any = {};
                if (year) params.year = year;
                // nif is a path param in our API design
                const response = await api.get(`/api/fiscal/irpf/nif/${encodeURIComponent(nif)}`, { params });
                return { content: [{ type: "text", text: JSON.stringify(response.data, null, 2) }] };
            } catch (error) { return handleApiError(error); }
        }
    );

    server.tool(
        "get_fiscal_calendar",
        "Get fiscal calendar with tax deadlines",
        {
            year: z.number().int().optional().describe("Year (defaults to current)"),
        },
        async ({ year }) => {
            try {
                const params: any = {};
                if (year) params.year = year;
                const response = await api.get('/api/fiscal/calendar', { params });
                return { content: [{ type: "text", text: JSON.stringify(response.data, null, 2) }] };
            } catch (error) { return handleApiError(error); }
        }
    );

    server.tool(
        "get_fiscal_347",
        "Get Modelo 347 data: an annual declaration of operations with third parties where the absolute total exceeds 3,005.06 €. Currently aggregates Invoices (Sales) only. Use this when the user asks for their 'Modelo 347'.",
        {
            year: z.number().int().optional().describe("Year to report on. Defaults to the previous year."),
        },
        async ({ year }) => {
            try {
                const params: any = {};
                if (year) params.year = year;
                
                const response = await api.get('/api/fiscal/347', { params });
                return { content: [{ type: "text", text: JSON.stringify(response.data, null, 2) }] };
            } catch (error) { return handleApiError(error); }
        }
    );

    // ==================== HELPER QUERIES ====================

    server.tool(
        "get_invoice_defaults",
        "Get default values for a new invoice (suggested Series and NEXT Number). Call this BEFORE asking the user, so you can suggest 'Shall I create invoice F2024/15?'",
        {},
        async () => {
            try {
                // 1. Try to get last invoice to increment
                const response = await api.get('/api/invoices/last');
                const lastInvoice = response.data;

                const currentYear = new Date().getFullYear();
                let params = {
                    msg: "No previous invoices found. Suggesting defaults.",
                    nextSeries: `F${currentYear}`,
                    nextNumber: 1,
                    defaultIssuerName: "My Company (Update me)",
                    defaultIssuerNif: "",
                };

                if (lastInvoice && lastInvoice.series) {
                    params = {
                        msg: `Found last invoice ${lastInvoice.series}/${lastInvoice.number}.`,
                        nextSeries: lastInvoice.series,
                        nextNumber: lastInvoice.number + 1,
                        defaultIssuerName: lastInvoice.issuerName || "",
                        defaultIssuerNif: lastInvoice.issuerNif || ""
                    };
                }

                return { content: [{ type: "text", text: JSON.stringify(params, null, 2) }] };
            } catch (error) { return handleApiError(error); }
        }
    );

    server.tool(
        "get_pending_payments",
        "Get list of pending payments (unpaid invoices)",
        {
            clientId: z.string().optional().describe("Filter by Client ID"),
            startDate: z.string().datetime().optional().describe("Filter by due date start"),
            endDate: z.string().datetime().optional().describe("Filter by due date end"),
        },
        async ({ clientId, startDate, endDate }) => {
            try {
                const params: any = {};
                if (clientId) params.clientId = clientId;
                if (startDate) params.startDate = startDate;
                if (endDate) params.endDate = endDate;

                const response = await api.get('/api/payments/pending', { params });
                return { content: [{ type: "text", text: JSON.stringify({ data: { invoices: response.data }, error: null }, null, 2) }] };
            } catch (error) { return handleApiError(error); }
        }
    );


    // ==================== METADATA & SCHEMA ====================

    server.tool(
        "get_entity_requirements",
        "Get the list of required and optional fields for creating a specific entity (Invoice, Client, etc.). Call this BEFORE creating items to know what to ask the user.",
        {
            entity: z.enum(['invoice', 'client', 'project', 'expense', 'task', 'work_log', 'payment']).describe("The entity type to query requirements for"),
        },
        async ({ entity }) => {
            const schemas: Record<string, any> = {
                invoice: {
                    description: "Invoice creation requirements",
                    fields: [
                        { name: "series", type: "string", required: true, description: "Invoice series (e.g. F2024)" },
                        { name: "number", type: "number", required: true, description: "Sequential number for the series" },
                        { name: "issuerName", type: "string", required: true, description: "Full name of the issuer (you)" },
                        { name: "issuerNif", type: "string", required: true, description: "Tax ID (NIF) of the issuer" },
                        { name: "issuerAddress", type: "string", required: true, description: "Address of the issuer" },
                        { name: "items", type: "json_string", required: true, description: "Array of items. Each item must have: description, quantity, price" },
                        { name: "base", type: "number", required: true, description: "Taxable base amount (sum of items)" },
                        { name: "tax", type: "number", required: true, description: "VAT amount" },
                        { name: "total", type: "number", required: true, description: "Total amount (base + tax - retentions)" },
                        { name: "receiverName", type: "string", required: false, description: "Client name" },
                        { name: "receiverNif", type: "string", required: false, description: "Client Tax ID" }
                    ]
                },
                client: {
                    description: "Client creation requirements",
                    fields: [
                        { name: "name", type: "string", required: true, description: "Full legal name" },
                        { name: "nif", type: "string", required: true, description: "Tax ID Number" },
                        { name: "address", type: "string", required: true, description: "Billing address" },
                        { name: "email", type: "string", required: false, description: "Contact email" },
                        { name: "phone", type: "string", required: false, description: "Contact phone" }
                    ]
                },
                project: {
                    description: "Project creation requirements",
                    fields: [
                        { name: "name", type: "string", required: true, description: "Project title" },
                        { name: "client", type: "string", required: true, description: "Client name association" },
                        { name: "startDate", type: "datetime", required: true, description: "Start date (ISO 8601)" },
                        { name: "status", type: "enum", required: false, options: ["active", "completed", "paused"], default: "active" }
                    ]
                },
                expense: {
                    description: "Expense creation requirements",
                    fields: [
                        { name: "amount", type: "number", required: true, description: "Total amount" },
                        { name: "description", type: "string", required: true, description: "Concept of the expense" },
                        { name: "date", type: "datetime", required: true, description: "Date of expense" },
                        { name: "category", type: "string", required: false, description: "Category ID (optional)" }
                    ]
                },
                task: {
                    description: "Task creation requirements",
                    fields: [
                        { name: "projectId", type: "uuid", required: true, description: "Project this task belongs to" },
                        { name: "title", type: "string", required: true, description: "Title of the task" }
                    ]
                },
                work_log: {
                    description: "Work Log creation requirements",
                    fields: [
                        { name: "projectId", type: "uuid", required: true, description: "Project ID" },
                        { name: "description", type: "string", required: true, description: "Work done description" },
                        { name: "hours", type: "number", required: true, description: "Hours spent" },
                        { name: "date", type: "datetime", required: true, description: "Date of work" }
                    ]
                },
                payment: {
                    description: "Payment creation requirements",
                    fields: [
                        { name: "invoiceId", type: "uuid", required: true, description: "ID of the invoice" },
                        { name: "amount", type: "number", required: true, description: "Amount paid" },
                        { name: "date", type: "datetime", required: true, description: "Date of payment" },
                        { name: "method", type: "string", required: true, description: "Payment method (transfer, cash, card)" }
                    ]
                }
            };

            return {
                content: [{
                    type: "text",
                    text: JSON.stringify(schemas[entity] || { error: "Entity definition not found" }, null, 2)
                }]
            };
        }
    );

    // ==================== GRAPHQL ====================

    server.tool(
        "query_graphql",
        "Execute a GraphQL query against the data layer. Use this for complex queries involving multiple entities (e.g. Clients with their Invoices).",
        {
            query: z.string().describe("The GraphQL query string"),
            variables: z.string().optional().describe("JSON string of variables"),
        },
        async ({ query, variables }) => {
            try {
                // Ensure the GraphQL server URL is configured
                const GRAPHQL_URL = process.env.GRAPHQL_URL;

                const client = createApiClient(token); // Re-use axios instance for auth headers if needed, OR use graphql-request

                // Using axios for simplicity to reuse auth logic if the GraphQL server is protected
                // But typically we might want to use graphql-request for better error handling
                // For now, let's POST to the endpoint directly using the existing axios instance logic
                // assuming the GraphQL server is accessible via HTTP.

                // NOTE: If the GraphQL server is internal and requires specific headers, ensure they are passed.
                // Here we assume it's open or uses the same token.

                const response = await axios.post(GRAPHQL_URL, {
                    query,
                    variables: variables ? JSON.parse(variables) : undefined
                }, {
                    headers: { 
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${token}`
                    }
                });

                if (response.data.errors) {
                    return {
                        content: [{ type: "text", text: `GraphQL Errors:\n${JSON.stringify(response.data.errors, null, 2)}` }],
                        isError: true
                    };
                }

                return { content: [{ type: "text", text: JSON.stringify(response.data.data, null, 2) }] };
            } catch (error) {
                return handleApiError(error);
            }
        }
    );

    server.tool(
        "get_graphql_schema",
        "Get the GraphQL Schema definition (Introspection). Use this to understand the available queries, types, and fields before constructing a query.",
        {},
        async () => {
            try {
                 const GRAPHQL_URL = process.env.GRAPHQL_URL;
                 
                 // Introspection Query
                 const query = `
                   query IntrospectionQuery {
                     __schema {
                       queryType { name }
                       mutationType { name }
                       subscriptionType { name }
                       types {
                         ...FullType
                       }
                       directives {
                         name
                         description
                         locations
                         args {
                           ...InputValue
                         }
                       }
                     }
                   }
                   fragment FullType on __Type {
                     kind
                     name
                     description
                     fields(includeDeprecated: true) {
                       name
                       description
                       args {
                         ...InputValue
                       }
                       type {
                         ...TypeRef
                       }
                       isDeprecated
                       deprecationReason
                     }
                     inputFields {
                       ...InputValue
                     }
                     interfaces {
                       ...TypeRef
                     }
                     enumValues(includeDeprecated: true) {
                       name
                       description
                       isDeprecated
                       deprecationReason
                     }
                     possibleTypes {
                       ...TypeRef
                     }
                   }
                   fragment InputValue on __InputValue {
                     name
                     description
                     type { ...TypeRef }
                     defaultValue
                   }
                   fragment TypeRef on __Type {
                     kind
                     name
                     ofType {
                       kind
                       name
                       ofType {
                         kind
                         name
                         ofType {
                           kind
                           name
                           ofType {
                             kind
                             name
                             ofType {
                               kind
                               name
                               ofType {
                                 kind
                                 name
                                 ofType {
                                   kind
                                   name
                                 }
                               }
                             }
                           }
                         }
                       }
                     }
                   }
                 `;

                 const response = await axios.post(GRAPHQL_URL, { query }, {
                    headers: { 'Content-Type': 'application/json' }
                 });

                 if (response.data.errors) {
                    return {
                        content: [{ type: "text", text: `GraphQL Errors:\n${JSON.stringify(response.data.errors, null, 2)}` }],
                        isError: true
                    };
                 }
                
                // Return simplified schema or full JSON?
                // Full JSON is too large for context window usually.
                // Let's try to return a simplified SDL-like string or just the types of Query.
                // For now, let's return a summary of Query fields which is most important.
                
                const schema = response.data.data.__schema;
                const queryType = schema.types.find((t: any) => t.name === schema.queryType.name);
                
                const queries = queryType.fields.map((f: any) => {
                    const args = f.args.map((a: any) => `${a.name}: ${a.type.name || a.type.ofType?.name || 'Create/Update'}`).join(', ');
                    return `${f.name}(${args}): ${f.type.name || f.type.ofType?.name || 'Object'}`;
                });

                return { 
                    content: [{ 
                        type: "text", 
                        text: `Available Queries:\n${queries.join('\n')}\n\n(For full details, inspect specific types)` 
                    }] 
                };

            } catch (error) {
                return handleApiError(error);
            }
        }
    );
}
