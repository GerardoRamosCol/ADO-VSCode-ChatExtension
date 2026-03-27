import {
    AdoConfiguration,
    WiqlQueryResult,
    WorkItem,
    WorkItemBatchResponse,
    WorkItemSearchOptions
} from './types';

const API_VERSION = '7.1';
const MAX_BATCH_SIZE = 200;

/**
 * Service for interacting with Azure DevOps REST API
 */
export class AdoService {
    private readonly organizationUrl: string;
    private readonly project: string;
    private readonly authHeader: string;

    constructor(config: AdoConfiguration) {
        if (!config.pat) {
            throw new Error('PAT is required for Azure DevOps authentication');
        }

        this.organizationUrl = config.organizationUrl;
        this.project = config.project;
        
        // Basic auth with PAT: base64 encode `:${pat}`
        const credentials = Buffer.from(`:${config.pat}`).toString('base64');
        this.authHeader = `Basic ${credentials}`;
    }

    /**
     * Make a request to the Azure DevOps API
     */
    private async request<T>(
        method: string,
        path: string,
        body?: object
    ): Promise<T> {
        const url = `${this.organizationUrl}/${path}`;
        
        const response = await fetch(url, {
            method,
            headers: {
                'Authorization': this.authHeader,
                'Content-Type': 'application/json',
                'Accept': 'application/json'
            },
            body: body ? JSON.stringify(body) : undefined
        });

        if (!response.ok) {
            const errorText = await response.text();
            if (response.status === 401) {
                throw new Error('Authentication failed. Please check your PAT and try again.');
            }
            if (response.status === 404) {
                throw new Error('Resource not found. Please check your organization URL and project name.');
            }
            throw new Error(`Azure DevOps API error (${response.status}): ${errorText}`);
        }

        return await response.json() as T;
    }

    /**
     * Execute a WIQL query
     */
    async queryWorkItems(wiql: string): Promise<WiqlQueryResult> {
        return await this.request<WiqlQueryResult>(
            'POST',
            `${this.project}/_apis/wit/wiql?api-version=${API_VERSION}`,
            { query: wiql }
        );
    }

    /**
     * Get a single work item by ID
     */
    async getWorkItem(id: number, fields?: string[]): Promise<WorkItem> {
        let path = `${this.project}/_apis/wit/workitems/${id}?api-version=${API_VERSION}`;
        if (fields && fields.length > 0) {
            path += `&fields=${fields.join(',')}`;
        }
        path += '&$expand=all';

        return await this.request<WorkItem>('GET', path);
    }

    /**
     * Get multiple work items by IDs
     */
    async getWorkItemsBatch(ids: number[], fields?: string[]): Promise<WorkItem[]> {
        if (ids.length === 0) {
            return [];
        }

        const allItems: WorkItem[] = [];
        
        // Process in batches of MAX_BATCH_SIZE
        for (let i = 0; i < ids.length; i += MAX_BATCH_SIZE) {
            const batchIds = ids.slice(i, i + MAX_BATCH_SIZE);
            let path = `${this.project}/_apis/wit/workitems?ids=${batchIds.join(',')}&api-version=${API_VERSION}`;
            
            if (fields && fields.length > 0) {
                path += `&fields=${fields.join(',')}`;
            }

            const response = await this.request<WorkItemBatchResponse>('GET', path);
            allItems.push(...response.value);
        }

        return allItems;
    }

    /**
     * Build a WIQL query from search options
     */
    buildWiqlQuery(options: WorkItemSearchOptions): string {
        const conditions: string[] = [];

        if (options.workItemType) {
            conditions.push(`[System.WorkItemType] = '${options.workItemType}'`);
        }

        if (options.state) {
            conditions.push(`[System.State] = '${options.state}'`);
        }

        if (options.assignedTo) {
            if (options.assignedTo === '@Me') {
                conditions.push(`[System.AssignedTo] = @Me`);
            } else {
                conditions.push(`[System.AssignedTo] = '${options.assignedTo}'`);
            }
        }

        if (options.areaPath) {
            conditions.push(`[System.AreaPath] UNDER '${options.areaPath}'`);
        }

        if (options.iterationPath) {
            conditions.push(`[System.IterationPath] UNDER '${options.iterationPath}'`);
        }

        if (options.tags && options.tags.length > 0) {
            const tagConditions = options.tags.map(tag => `[System.Tags] CONTAINS '${tag}'`);
            conditions.push(`(${tagConditions.join(' OR ')})`);
        }

        // Build the query
        let query = `SELECT [System.Id], [System.Title], [System.State], [System.WorkItemType], [System.AssignedTo], [System.ChangedDate]
FROM WorkItems`;

        if (conditions.length > 0) {
            query += ` WHERE ${conditions.join(' AND ')}`;
        }

        query += ' ORDER BY [System.ChangedDate] DESC';

        return query;
    }

    /**
     * Get work items assigned to current user
     */
    async getMyWorkItems(workItemType?: string): Promise<WorkItem[]> {
        const options: WorkItemSearchOptions = {
            assignedTo: '@Me'
        };

        if (workItemType) {
            options.workItemType = workItemType;
        }

        const wiql = this.buildWiqlQuery(options);
        const result = await this.queryWorkItems(wiql);
        
        if (result.workItems.length === 0) {
            return [];
        }

        const ids = result.workItems.map(wi => wi.id);
        return await this.getWorkItemsBatch(ids);
    }

    /**
     * Get open bugs assigned to current user
     */
    async getMyOpenBugs(): Promise<WorkItem[]> {
        const wiql = `SELECT [System.Id], [System.Title], [System.State], [System.AssignedTo], [Microsoft.VSTS.Common.Priority], [Microsoft.VSTS.Common.Severity], [System.ChangedDate]
FROM WorkItems
WHERE [System.WorkItemType] = 'Bug'
  AND [System.AssignedTo] = @Me
  AND [System.State] <> 'Closed'
  AND [System.State] <> 'Resolved'
  AND [System.State] <> 'Done'
  AND [System.State] <> 'Removed'
ORDER BY [Microsoft.VSTS.Common.Priority] ASC, [System.ChangedDate] DESC`;

        const result = await this.queryWorkItems(wiql);
        
        if (result.workItems.length === 0) {
            return [];
        }

        const ids = result.workItems.map(wi => wi.id);
        return await this.getWorkItemsBatch(ids);
    }

    /**
     * Search work items with various filters
     */
    async searchWorkItems(options: WorkItemSearchOptions): Promise<WorkItem[]> {
        const wiql = this.buildWiqlQuery(options);
        const result = await this.queryWorkItems(wiql);
        
        if (result.workItems.length === 0) {
            return [];
        }

        let ids = result.workItems.map(wi => wi.id);
        
        // Limit results if specified
        if (options.maxResults && ids.length > options.maxResults) {
            ids = ids.slice(0, options.maxResults);
        }

        return await this.getWorkItemsBatch(ids);
    }

    /**
     * Get the web URL for a work item
     */
    getWorkItemWebUrl(workItemId: number): string {
        return `${this.organizationUrl}/${encodeURIComponent(this.project)}/_workitems/edit/${workItemId}`;
    }
}
