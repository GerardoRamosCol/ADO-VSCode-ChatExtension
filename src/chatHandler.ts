import * as vscode from 'vscode';
import { AdoService } from './adoService';
import { AuthManager } from './auth';
import { AdoChatResult, WorkItem, WorkItemSearchOptions } from './types';

const PARTICIPANT_ID = 'ado-chat-participant.ado';

/**
 * Handles chat requests for the Azure DevOps chat participant
 */
export class AdoChatHandler {
    constructor(private readonly authManager: AuthManager) {}

    /**
     * Create and register the chat participant
     */
    createParticipant(context: vscode.ExtensionContext): vscode.ChatParticipant {
        const participant = vscode.chat.createChatParticipant(PARTICIPANT_ID, this.handleRequest.bind(this));
        
        participant.iconPath = new vscode.ThemeIcon('azure-devops');
        
        // Register follow-up provider
        participant.followupProvider = {
            provideFollowups: this.provideFollowups.bind(this)
        };

        context.subscriptions.push(participant);
        return participant;
    }

    /**
     * Main request handler for the chat participant
     */
    async handleRequest(
        request: vscode.ChatRequest,
        context: vscode.ChatContext,
        stream: vscode.ChatResponseStream,
        token: vscode.CancellationToken
    ): Promise<AdoChatResult> {
        const command = request.command || '';
        const prompt = request.prompt.trim();

        try {
            // Handle configuration command first (doesn't need auth)
            if (command === 'configure') {
                return await this.handleConfigure(stream);
            }

            // Ensure we have valid configuration
            const config = await this.authManager.ensureConfigured();
            if (!config || !config.pat) {
                stream.markdown('❌ **Configuration Required**\n\n');
                stream.markdown('Please configure your Azure DevOps connection.\n\n');
                stream.markdown('Use `/configure` to set up:\n');
                stream.markdown('- Organization URL\n');
                stream.markdown('- Project name\n');
                stream.markdown('- Personal Access Token (PAT)\n');
                return { metadata: { command, error: 'Not configured' } };
            }

            // Create the ADO service
            const adoService = new AdoService(config);

            // Route to appropriate handler
            switch (command) {
                case 'workitems':
                    return await this.handleWorkItems(adoService, prompt, stream, token);
                case 'bugs':
                    return await this.handleBugs(adoService, stream, token);
                case 'details':
                    return await this.handleDetails(adoService, prompt, stream, token);
                case 'search':
                    return await this.handleSearch(adoService, prompt, stream, token);
                default:
                    return await this.handleGenericQuery(adoService, request, stream, token);
            }
        } catch (error) {
            const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
            stream.markdown(`❌ **Error**: ${errorMessage}\n`);
            
            if (errorMessage.includes('Authentication failed')) {
                stream.markdown('\n💡 Your PAT may have expired. Use `/configure` to update it.');
            }
            
            return { metadata: { command, error: errorMessage } };
        }
    }

    /**
     * Handle /configure command
     */
    private async handleConfigure(stream: vscode.ChatResponseStream): Promise<AdoChatResult> {
        stream.markdown('⚙️ **Configuring Azure DevOps Connection**\n\n');
        
        const success = await this.authManager.runConfigurationWizard();
        
        if (success) {
            stream.markdown('✅ Configuration complete! You can now query your Azure DevOps work items.\n\n');
            stream.markdown('Try these commands:\n');
            stream.markdown('- `/workitems` - List your assigned work items\n');
            stream.markdown('- `/bugs` - List your open bugs\n');
            stream.markdown('- `/details <id>` - Get details of a specific work item\n');
            stream.markdown('- `/search type:Bug state:Active` - Search with filters\n');
        } else {
            stream.markdown('❌ Configuration was cancelled or incomplete.\n');
        }

        return { metadata: { command: 'configure' } };
    }

    /**
     * Handle /workitems command
     */
    private async handleWorkItems(
        adoService: AdoService,
        prompt: string,
        stream: vscode.ChatResponseStream,
        token: vscode.CancellationToken
    ): Promise<AdoChatResult> {
        stream.progress('Fetching your work items...');

        // Check if a specific type was requested
        const typeMatch = prompt.match(/type[:\s]+(\w+)/i);
        const workItemType = typeMatch ? typeMatch[1] : undefined;

        const workItems = await adoService.getMyWorkItems(workItemType);

        if (token.isCancellationRequested) {
            return { metadata: { command: 'workitems' } };
        }

        if (workItems.length === 0) {
            stream.markdown('📋 No work items assigned to you.\n');
            return { metadata: { command: 'workitems', workItemCount: 0 } };
        }

        stream.markdown(`📋 **Your Work Items** (${workItems.length} items)\n\n`);
        this.renderWorkItemsTable(workItems, adoService, stream);

        return { metadata: { command: 'workitems', workItemCount: workItems.length } };
    }

    /**
     * Handle /bugs command
     */
    private async handleBugs(
        adoService: AdoService,
        stream: vscode.ChatResponseStream,
        token: vscode.CancellationToken
    ): Promise<AdoChatResult> {
        stream.progress('Fetching your open bugs...');

        const bugs = await adoService.getMyOpenBugs();

        if (token.isCancellationRequested) {
            return { metadata: { command: 'bugs' } };
        }

        if (bugs.length === 0) {
            stream.markdown('🐛 No open bugs assigned to you. Nice work! 🎉\n');
            return { metadata: { command: 'bugs', workItemCount: 0 } };
        }

        stream.markdown(`🐛 **Your Open Bugs** (${bugs.length} items)\n\n`);
        this.renderWorkItemsTable(bugs, adoService, stream);

        return { metadata: { command: 'bugs', workItemCount: bugs.length } };
    }

    /**
     * Handle /details command
     */
    private async handleDetails(
        adoService: AdoService,
        prompt: string,
        stream: vscode.ChatResponseStream,
        token: vscode.CancellationToken
    ): Promise<AdoChatResult> {
        // Extract work item ID from prompt
        const idMatch = prompt.match(/(\d+)/);
        if (!idMatch) {
            stream.markdown('❌ Please provide a work item ID.\n\n');
            stream.markdown('**Usage:** `/details 123` or `/details work item 123`\n');
            return { metadata: { command: 'details', error: 'No ID provided' } };
        }

        const workItemId = parseInt(idMatch[1], 10);
        stream.progress(`Fetching work item #${workItemId}...`);

        const workItem = await adoService.getWorkItem(workItemId);

        if (token.isCancellationRequested) {
            return { metadata: { command: 'details' } };
        }

        this.renderWorkItemDetails(workItem, adoService, stream);

        return { metadata: { command: 'details', workItemCount: 1 } };
    }

    /**
     * Handle /search command
     */
    private async handleSearch(
        adoService: AdoService,
        prompt: string,
        stream: vscode.ChatResponseStream,
        token: vscode.CancellationToken
    ): Promise<AdoChatResult> {
        // Parse search options from prompt
        const options = this.parseSearchOptions(prompt);

        if (Object.keys(options).length === 0) {
            stream.markdown('🔍 **Search Work Items**\n\n');
            stream.markdown('**Available filters:**\n');
            stream.markdown('- `type:Bug` or `type:"User Story"`\n');
            stream.markdown('- `state:Active` or `state:New`\n');
            stream.markdown('- `assignee:@Me` or `assignee:"John Doe"`\n');
            stream.markdown('- `tag:important`\n\n');
            stream.markdown('**Example:** `/search type:Bug state:Active assignee:@Me`\n');
            return { metadata: { command: 'search' } };
        }

        stream.progress('Searching work items...');

        // Default to max 50 results for search
        options.maxResults = options.maxResults || 50;
        
        const workItems = await adoService.searchWorkItems(options);

        if (token.isCancellationRequested) {
            return { metadata: { command: 'search' } };
        }

        if (workItems.length === 0) {
            stream.markdown('🔍 No work items found matching your criteria.\n');
            return { metadata: { command: 'search', workItemCount: 0 } };
        }

        stream.markdown(`🔍 **Search Results** (${workItems.length} items)\n\n`);
        this.renderWorkItemsTable(workItems, adoService, stream);

        return { metadata: { command: 'search', workItemCount: workItems.length } };
    }

    /**
     * Handle generic queries without a specific command
     */
    private async handleGenericQuery(
        adoService: AdoService,
        request: vscode.ChatRequest,
        stream: vscode.ChatResponseStream,
        token: vscode.CancellationToken
    ): Promise<AdoChatResult> {
        const prompt = request.prompt.toLowerCase();

        // Try to infer intent from the prompt
        if (prompt.includes('bug') || prompt.includes('bugs')) {
            return await this.handleBugs(adoService, stream, token);
        }

        if (prompt.includes('work item') || prompt.includes('workitem') || prompt.includes('task') || prompt.includes('assigned')) {
            return await this.handleWorkItems(adoService, request.prompt, stream, token);
        }

        // Check if asking for specific ID
        const idMatch = prompt.match(/(?:item|bug|task|story)?\s*#?\s*(\d+)/i);
        if (idMatch) {
            return await this.handleDetails(adoService, idMatch[1], stream, token);
        }

        // Default: show help
        stream.markdown('👋 **Azure DevOps Chat Participant**\n\n');
        stream.markdown('I can help you query work items from Azure DevOps.\n\n');
        stream.markdown('**Available commands:**\n');
        stream.markdown('- `/workitems` - List your assigned work items\n');
        stream.markdown('- `/bugs` - List your open bugs\n');
        stream.markdown('- `/details <id>` - Get details of a specific work item\n');
        stream.markdown('- `/search <filters>` - Search with filters\n');
        stream.markdown('- `/configure` - Configure connection settings\n\n');
        stream.markdown('**Examples:**\n');
        stream.markdown('- `@ado /workitems`\n');
        stream.markdown('- `@ado /details 12345`\n');
        stream.markdown('- `@ado /search type:Bug state:Active`\n');

        return { metadata: { command: 'help' } };
    }

    /**
     * Parse search options from a prompt string
     */
    private parseSearchOptions(prompt: string): WorkItemSearchOptions {
        const options: WorkItemSearchOptions = {};

        // Match type:Value or type:"Value with spaces"
        const typeMatch = prompt.match(/type[:\s]+["']?([^"'\s]+)["']?/i);
        if (typeMatch) {
            options.workItemType = typeMatch[1];
        }

        // Match state:Value
        const stateMatch = prompt.match(/state[:\s]+["']?([^"'\s]+)["']?/i);
        if (stateMatch) {
            options.state = stateMatch[1];
        }

        // Match assignee:Value or assignee:@Me
        const assigneeMatch = prompt.match(/assignee[:\s]+["']?(@Me|[^"'\s]+)["']?/i);
        if (assigneeMatch) {
            options.assignedTo = assigneeMatch[1];
        }

        // Match tag:Value
        const tagMatches = prompt.matchAll(/tag[:\s]+["']?([^"'\s]+)["']?/gi);
        const tags: string[] = [];
        for (const match of tagMatches) {
            tags.push(match[1]);
        }
        if (tags.length > 0) {
            options.tags = tags;
        }

        return options;
    }

    /**
     * Render a table of work items
     */
    private renderWorkItemsTable(
        workItems: WorkItem[],
        adoService: AdoService,
        stream: vscode.ChatResponseStream
    ): void {
        stream.markdown('| ID | Type | Title | State | Assigned To |\n');
        stream.markdown('|:---|:-----|:------|:------|:------------|\n');

        for (const item of workItems) {
            const fields = item.fields;
            const id = fields['System.Id'];
            const type = fields['System.WorkItemType'];
            const title = this.truncate(fields['System.Title'], 50);
            const state = fields['System.State'];
            const assignedTo = fields['System.AssignedTo']?.displayName || 'Unassigned';
            const url = adoService.getWorkItemWebUrl(id);

            stream.markdown(`| [${id}](${url}) | ${type} | ${title} | ${state} | ${assignedTo} |\n`);
        }

        stream.markdown('\n');
    }

    /**
     * Render detailed view of a single work item
     */
    private renderWorkItemDetails(
        workItem: WorkItem,
        adoService: AdoService,
        stream: vscode.ChatResponseStream
    ): void {
        const fields = workItem.fields;
        const id = fields['System.Id'];
        const type = fields['System.WorkItemType'];
        const title = fields['System.Title'];
        const state = fields['System.State'];
        const url = adoService.getWorkItemWebUrl(id);

        stream.markdown(`## ${type} #${id}: ${title}\n\n`);
        
        // Metadata table
        stream.markdown('| Property | Value |\n');
        stream.markdown('|:---------|:------|\n');
        stream.markdown(`| **State** | ${state} |\n`);
        stream.markdown(`| **Assigned To** | ${fields['System.AssignedTo']?.displayName || 'Unassigned'} |\n`);
        stream.markdown(`| **Area Path** | ${fields['System.AreaPath']} |\n`);
        stream.markdown(`| **Iteration** | ${fields['System.IterationPath']} |\n`);
        
        if (fields['Microsoft.VSTS.Common.Priority']) {
            stream.markdown(`| **Priority** | ${fields['Microsoft.VSTS.Common.Priority']} |\n`);
        }
        
        if (fields['Microsoft.VSTS.Common.Severity']) {
            stream.markdown(`| **Severity** | ${fields['Microsoft.VSTS.Common.Severity']} |\n`);
        }

        if (fields['System.Tags']) {
            stream.markdown(`| **Tags** | ${fields['System.Tags']} |\n`);
        }

        stream.markdown(`| **Created** | ${new Date(fields['System.CreatedDate']).toLocaleDateString()} |\n`);
        stream.markdown(`| **Updated** | ${new Date(fields['System.ChangedDate']).toLocaleDateString()} |\n`);

        // Description
        if (fields['System.Description']) {
            stream.markdown('\n### Description\n\n');
            const description = this.htmlToMarkdown(fields['System.Description']);
            stream.markdown(description + '\n');
        }

        // Acceptance Criteria (User Stories)
        const acceptanceCriteria = fields['Microsoft.VSTS.Common.AcceptanceCriteria'] as string | undefined;
        if (acceptanceCriteria) {
            stream.markdown('\n### Acceptance Criteria\n\n');
            const criteria = this.htmlToMarkdown(acceptanceCriteria);
            stream.markdown(criteria + '\n');
        }

        // Repro Steps (Bugs)
        const reproSteps = fields['Microsoft.VSTS.TCM.ReproSteps'] as string | undefined;
        if (reproSteps) {
            stream.markdown('\n### Steps to Reproduce\n\n');
            const steps = this.htmlToMarkdown(reproSteps);
            stream.markdown(steps + '\n');
        }

        // System Info (Bugs)
        const systemInfo = fields['Microsoft.VSTS.TCM.SystemInfo'] as string | undefined;
        if (systemInfo) {
            stream.markdown('\n### System Info\n\n');
            const sysInfo = this.htmlToMarkdown(systemInfo);
            stream.markdown(sysInfo + '\n');
        }

        // Resolution
        const resolution = fields['Microsoft.VSTS.Common.Resolution'] as string | undefined;
        if (resolution) {
            stream.markdown('\n### Resolution\n\n');
            const res = this.htmlToMarkdown(resolution);
            stream.markdown(res + '\n');
        }

        // Found In Build (Bugs)
        const foundIn = fields['Microsoft.VSTS.Build.FoundIn'] as string | undefined;
        if (foundIn) {
            stream.markdown(`\n**Found In Build:** ${foundIn}\n`);
        }

        // Link to ADO
        stream.markdown(`\n---\n[🔗 Open in Azure DevOps](${url})\n`);
    }

    /**
     * Provide follow-up suggestions
     */
    private provideFollowups(
        result: AdoChatResult,
        context: vscode.ChatContext,
        token: vscode.CancellationToken
    ): vscode.ChatFollowup[] {
        const followups: vscode.ChatFollowup[] = [];

        switch (result.metadata.command) {
            case 'workitems':
                followups.push({
                    prompt: '/bugs',
                    label: 'Show my open bugs'
                });
                followups.push({
                    prompt: '/search type:Task state:Active',
                    label: 'Show active tasks'
                });
                break;
            case 'bugs':
                followups.push({
                    prompt: '/workitems',
                    label: 'Show all my work items'
                });
                break;
            case 'details':
                followups.push({
                    prompt: '/workitems',
                    label: 'Show all my work items'
                });
                break;
            case 'search':
                followups.push({
                    prompt: '/workitems',
                    label: 'Show my assigned items'
                });
                break;
            case 'configure':
                followups.push({
                    prompt: '/workitems',
                    label: 'Show my work items'
                });
                break;
            default:
                followups.push({
                    prompt: '/workitems',
                    label: 'Show my work items'
                });
                followups.push({
                    prompt: '/bugs',
                    label: 'Show my open bugs'
                });
                break;
        }

        return followups;
    }

    /**
     * Truncate a string to a maximum length
     */
    private truncate(str: string, maxLength: number): string {
        if (str.length <= maxLength) {
            return str;
        }
        return str.substring(0, maxLength - 3) + '...';
    }

    /**
     * Convert basic HTML to Markdown (simplified)
     */
    private htmlToMarkdown(html: string): string {
        return html
            .replace(/<br\s*\/?>/gi, '\n')
            .replace(/<p>/gi, '')
            .replace(/<\/p>/gi, '\n\n')
            .replace(/<strong>/gi, '**')
            .replace(/<\/strong>/gi, '**')
            .replace(/<b>/gi, '**')
            .replace(/<\/b>/gi, '**')
            .replace(/<em>/gi, '*')
            .replace(/<\/em>/gi, '*')
            .replace(/<i>/gi, '*')
            .replace(/<\/i>/gi, '*')
            .replace(/<ul>/gi, '')
            .replace(/<\/ul>/gi, '')
            .replace(/<ol>/gi, '')
            .replace(/<\/ol>/gi, '')
            .replace(/<li>/gi, '- ')
            .replace(/<\/li>/gi, '\n')
            .replace(/<a\s+href=["']([^"']+)["'][^>]*>([^<]+)<\/a>/gi, '[$2]($1)')
            .replace(/<[^>]+>/g, '') // Remove remaining HTML tags
            .replace(/&nbsp;/gi, ' ')
            .replace(/&amp;/gi, '&')
            .replace(/&lt;/gi, '<')
            .replace(/&gt;/gi, '>')
            .replace(/&quot;/gi, '"')
            .trim();
    }
}
