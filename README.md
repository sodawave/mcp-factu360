# Factu360 MCP Server

A Model Context Protocol (MCP) server for the Factu360 API, providing tools to manage clients, projects, invoices, expenses, and more.

## Features

The MCP server exposes the following tools:

### Clients
- `list_clients` - List all clients with optional search
- `get_client` - Get a single client by ID
- `create_client` - Create a new client
- `update_client` - Update an existing client
- `delete_client` - Delete a client

### Projects
- `list_projects` - List all projects with optional filters
- `get_project` - Get a single project by ID
- `create_project` - Create a new project
- `update_project` - Update an existing project
- `delete_project` - Delete a project

### Invoices
- `list_invoices` - List all invoices with pagination and filters
- `get_invoice` - Get a single invoice by ID
- `get_last_invoice` - Get the most recently created invoice
- `create_invoice` - Create a new invoice
- `update_invoice` - Update an existing invoice
- `delete_invoice` - Delete an invoice
- `update_invoice_status` - Update invoice status and paid amount

### Fiscal
- `get_fiscal_iva` - Get VAT (IVA) information for a specific period
- `get_fiscal_irpf` - Get IRPF information for a specific period
- `get_fiscal_calendar` - Get fiscal calendar with tax deadlines

### Expenses
- `list_expenses` - List all expenses
- `get_expense` - Get a single expense by ID
- `create_expense` - Create a new expense

### Payments
- `list_payments` - List all payments
- `get_pending_payments` - Get list of pending payments (unpaid invoices)
- `create_payment` - Create a new payment

### Products
- `list_products` - List all products
- `create_product` - Create a new product

### Work Logs
- `list_work_logs` - List all work logs
- `create_work_log` - Create a new work log entry

### Tasks
- `list_tasks` - List all tasks
- `create_task` - Create a new task

### Team Members
- `list_team_members` - List all team members
- `create_team_member` - Create a new team member

### Expense Categories
- `list_expense_categories` - List all expense categories
- `create_expense_category` - Create a new expense category

### Invoice Series
- `list_invoice_series` - List all invoice series

### Support Tickets
- `list_support_tickets` - List all support tickets
- `create_support_ticket` - Create a new support ticket

### Public Endpoints
- `list_faqs` - List all FAQs
- `list_static_pages` - List all static pages
- `list_tiers` - List all subscription tiers
- `validate_discount_code` - Validate a discount code

### Users
- `get_user_profile` - Get current user profile

## Installation

1. Install dependencies:
```bash
npm install
```

2. Build the server:
```bash
npm run build
```

## Configuration

The MCP server requires the following environment variables:

- `API_TOKEN` - Your Factu360 API token (required)
- `API_URL` - The Factu360 API base URL (optional, defaults to `http://localhost:3003`)

## Usage

To use this MCP server, add it to your MCP settings configuration:

```json
{
  "mcpServers": {
    "factu360": {
      "command": "node",
      "args": ["/path/to/MCP/build/index.js"],
      "env": {
        "API_TOKEN": "your-api-token-here",
        "API_URL": "http://localhost:3003"
      }
    }
  }
}
```

## Getting Your API Token

To obtain your Factu360 API token:

1. Log in to your Factu360 account
2. Navigate to Settings > API Keys
3. Create a new API key
4. Copy the token and use it in the MCP configuration

## Development

Run in development mode with hot-reload:
```bash
npm run dev
```

Build for production:
```bash
npm run build
```

## License

MIT
