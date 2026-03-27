# Azure DevOps Chat Participant for VS Code

A VS Code extension that registers a chat participant (`@ado`) for querying Azure DevOps work items directly from GitHub Copilot Chat.

## Features

- **@ado /workitems** - List work items assigned to you
- **@ado /bugs** - List your open bugs
- **@ado /details \<id\>** - Get detailed information about a specific work item
- **@ado /search** - Search work items with filters (type, state, assignee, tags)
- **@ado /configure** - Configure your Azure DevOps connection

## Setup

1. Install the extension
2. Open Copilot Chat and type `@ado`
3. On first use, you'll be prompted to configure:
   - Your Azure DevOps organization URL (e.g., `https://dev.azure.com/your-org`)
   - Your project name
   - A Personal Access Token (PAT) with work item read permissions

### Creating a Personal Access Token (PAT)

1. Go to Azure DevOps → User Settings → Personal Access Tokens
2. Click "New Token"
3. Give it a name (e.g., "VS Code Chat Participant")
4. Set expiration as needed
5. Under Scopes, select:
   - **Work Items**: Read
6. Click "Create" and copy the token

## Usage Examples

```
@ado /workitems
@ado /bugs
@ado /details 12345
@ado /search type:Bug state:Active
@ado /search type:"User Story" assignee:@Me
@ado /search tag:important state:New
```

## Commands

| Command | Description |
|---------|-------------|
| `Azure DevOps: Configure Connection` | Set up organization, project, and PAT |
| `Azure DevOps: Clear Credentials` | Remove stored PAT |

## Development

### Prerequisites

- Node.js 18+
- VS Code 1.93+
- GitHub Copilot Chat extension

### Building

```bash
npm install
npm run compile
```

### Running in Development

1. Open the extension folder in VS Code
2. Press F5 to launch the Extension Development Host
3. Open Copilot Chat and use `@ado`

## Security

- Your PAT is stored securely using VS Code's SecretStorage API
- The PAT is never logged or displayed
- All communication with Azure DevOps uses HTTPS

## License

MIT
