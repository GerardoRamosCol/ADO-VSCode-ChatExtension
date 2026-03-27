/**
 * TypeScript interfaces for Azure DevOps Work Item types and API responses
 */

/**
 * Identity reference for user assignments
 */
export interface IdentityRef {
    displayName: string;
    uniqueName: string;
    id: string;
    imageUrl?: string;
}

/**
 * Work item fields commonly used in queries
 */
export interface WorkItemFields {
    'System.Id': number;
    'System.Title': string;
    'System.State': string;
    'System.WorkItemType': string;
    'System.AssignedTo'?: IdentityRef;
    'System.CreatedDate': string;
    'System.ChangedDate': string;
    'System.CreatedBy'?: IdentityRef;
    'System.ChangedBy'?: IdentityRef;
    'System.AreaPath': string;
    'System.IterationPath': string;
    'System.TeamProject': string;
    'System.Description'?: string;
    'System.Reason'?: string;
    'System.Tags'?: string;
    'Microsoft.VSTS.Common.Priority'?: number;
    'Microsoft.VSTS.Common.Severity'?: string;
    'Microsoft.VSTS.Scheduling.StoryPoints'?: number;
    'Microsoft.VSTS.Scheduling.OriginalEstimate'?: number;
    'Microsoft.VSTS.Scheduling.RemainingWork'?: number;
    'Microsoft.VSTS.Common.AcceptanceCriteria'?: string;
    'Microsoft.VSTS.TCM.ReproSteps'?: string;
    'Microsoft.VSTS.TCM.SystemInfo'?: string;
    'Microsoft.VSTS.Common.Resolution'?: string;
    'Microsoft.VSTS.Common.ResolvedReason'?: string;
    'Microsoft.VSTS.Build.FoundIn'?: string;
    'Microsoft.VSTS.Build.IntegrationBuild'?: string;
    'System.History'?: string;
    [key: string]: unknown;
}

/**
 * Work item from the Azure DevOps REST API
 */
export interface WorkItem {
    id: number;
    rev: number;
    url: string;
    fields: WorkItemFields;
    _links?: {
        self: { href: string };
        html: { href: string };
        [key: string]: { href: string };
    };
}

/**
 * Work item reference returned by WIQL queries
 */
export interface WorkItemReference {
    id: number;
    url: string;
}

/**
 * Column reference in WIQL result
 */
export interface WorkItemFieldReference {
    referenceName: string;
    name: string;
    url: string;
}

/**
 * WIQL query response
 */
export interface WiqlQueryResult {
    queryType: 'flat' | 'tree' | 'oneHop';
    asOf: string;
    columns: WorkItemFieldReference[];
    workItems: WorkItemReference[];
}

/**
 * Batch get work items response
 */
export interface WorkItemBatchResponse {
    count: number;
    value: WorkItem[];
}

/**
 * Configuration for Azure DevOps connection
 */
export interface AdoConfiguration {
    organizationUrl: string;
    project: string;
    pat?: string;
}

/**
 * Search/filter options for work item queries
 */
export interface WorkItemSearchOptions {
    workItemType?: string;
    state?: string;
    assignedTo?: string; // Use '@Me' for current user
    areaPath?: string;
    iterationPath?: string;
    tags?: string[];
    maxResults?: number;
}

/**
 * Result type for chat handler operations
 */
export interface AdoChatResult {
    metadata: {
        command: string;
        workItemCount?: number;
        error?: string;
    };
}

/**
 * Common work item types in Azure DevOps
 */
export type WorkItemType = 
    | 'Bug'
    | 'Task'
    | 'User Story'
    | 'Feature'
    | 'Epic'
    | 'Issue'
    | 'Product Backlog Item'
    | 'Impediment'
    | string;

/**
 * Common work item states
 */
export type WorkItemState =
    | 'New'
    | 'Active'
    | 'Resolved'
    | 'Closed'
    | 'Removed'
    | 'Done'
    | 'In Progress'
    | 'To Do'
    | string;
