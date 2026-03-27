import * as vscode from 'vscode';
import { AdoConfiguration } from './types';

const PAT_SECRET_KEY = 'ado-chat-participant.pat';
const CONFIG_SECTION = 'ado-chat-participant';

/**
 * Manages authentication and configuration for Azure DevOps connection
 */
export class AuthManager {
    constructor(private readonly context: vscode.ExtensionContext) {}

    /**
     * Store the Personal Access Token securely
     */
    async storePat(pat: string): Promise<void> {
        await this.context.secrets.store(PAT_SECRET_KEY, pat);
    }

    /**
     * Retrieve the stored Personal Access Token
     */
    async getPat(): Promise<string | undefined> {
        return await this.context.secrets.get(PAT_SECRET_KEY);
    }

    /**
     * Delete the stored Personal Access Token
     */
    async clearPat(): Promise<void> {
        await this.context.secrets.delete(PAT_SECRET_KEY);
    }

    /**
     * Check if a PAT is stored
     */
    async hasPat(): Promise<boolean> {
        const pat = await this.getPat();
        return pat !== undefined && pat.length > 0;
    }

    /**
     * Get the organization URL from configuration
     */
    getOrganizationUrl(): string | undefined {
        const config = vscode.workspace.getConfiguration(CONFIG_SECTION);
        const url = config.get<string>('organizationUrl');
        return url && url.length > 0 ? url : undefined;
    }

    /**
     * Set the organization URL in configuration
     */
    async setOrganizationUrl(url: string): Promise<void> {
        const config = vscode.workspace.getConfiguration(CONFIG_SECTION);
        await config.update('organizationUrl', url, vscode.ConfigurationTarget.Global);
    }

    /**
     * Get the project name from configuration
     */
    getProject(): string | undefined {
        const config = vscode.workspace.getConfiguration(CONFIG_SECTION);
        const project = config.get<string>('project');
        return project && project.length > 0 ? project : undefined;
    }

    /**
     * Set the project name in configuration
     */
    async setProject(project: string): Promise<void> {
        const config = vscode.workspace.getConfiguration(CONFIG_SECTION);
        await config.update('project', project, vscode.ConfigurationTarget.Global);
    }

    /**
     * Get the full ADO configuration
     */
    async getConfiguration(): Promise<AdoConfiguration | undefined> {
        const organizationUrl = this.getOrganizationUrl();
        const project = this.getProject();
        const pat = await this.getPat();

        if (!organizationUrl || !project) {
            return undefined;
        }

        return {
            organizationUrl: organizationUrl.replace(/\/$/, ''), // Remove trailing slash
            project,
            pat
        };
    }

    /**
     * Check if the extension is fully configured
     */
    async isConfigured(): Promise<boolean> {
        const config = await this.getConfiguration();
        return config !== undefined && config.pat !== undefined;
    }

    /**
     * Prompt the user to enter their PAT
     */
    async promptForPat(): Promise<string | undefined> {
        const pat = await vscode.window.showInputBox({
            prompt: 'Enter your Azure DevOps Personal Access Token (PAT)',
            placeHolder: 'Personal Access Token',
            password: true,
            ignoreFocusOut: true,
            validateInput: (value) => {
                if (!value || value.trim().length === 0) {
                    return 'PAT cannot be empty';
                }
                return undefined;
            }
        });

        if (pat) {
            await this.storePat(pat);
            vscode.window.showInformationMessage('Azure DevOps PAT stored successfully.');
        }

        return pat;
    }

    /**
     * Prompt the user to configure the organization URL
     */
    async promptForOrganizationUrl(): Promise<string | undefined> {
        const currentUrl = this.getOrganizationUrl();
        const url = await vscode.window.showInputBox({
            prompt: 'Enter your Azure DevOps organization URL',
            placeHolder: 'https://dev.azure.com/your-organization',
            value: currentUrl,
            ignoreFocusOut: true,
            validateInput: (value) => {
                if (!value || value.trim().length === 0) {
                    return 'Organization URL cannot be empty';
                }
                if (!value.startsWith('https://')) {
                    return 'URL must start with https://';
                }
                if (!value.includes('dev.azure.com') && !value.includes('visualstudio.com')) {
                    return 'URL should be an Azure DevOps URL (dev.azure.com or visualstudio.com)';
                }
                return undefined;
            }
        });

        if (url) {
            await this.setOrganizationUrl(url);
        }

        return url;
    }

    /**
     * Prompt the user to configure the project name
     */
    async promptForProject(): Promise<string | undefined> {
        const currentProject = this.getProject();
        const project = await vscode.window.showInputBox({
            prompt: 'Enter your Azure DevOps project name',
            placeHolder: 'Project Name',
            value: currentProject,
            ignoreFocusOut: true,
            validateInput: (value) => {
                if (!value || value.trim().length === 0) {
                    return 'Project name cannot be empty';
                }
                return undefined;
            }
        });

        if (project) {
            await this.setProject(project);
        }

        return project;
    }

    /**
     * Run the full configuration wizard
     */
    async runConfigurationWizard(): Promise<boolean> {
        // Step 1: Organization URL
        const url = await this.promptForOrganizationUrl();
        if (!url) {
            return false;
        }

        // Step 2: Project name
        const project = await this.promptForProject();
        if (!project) {
            return false;
        }

        // Step 3: PAT
        const pat = await this.promptForPat();
        if (!pat) {
            return false;
        }

        vscode.window.showInformationMessage('Azure DevOps connection configured successfully!');
        return true;
    }

    /**
     * Ensure the extension is configured, prompting if necessary
     */
    async ensureConfigured(): Promise<AdoConfiguration | undefined> {
        let config = await this.getConfiguration();

        // Check if organization URL is set
        if (!config?.organizationUrl) {
            const url = await this.promptForOrganizationUrl();
            if (!url) {
                return undefined;
            }
        }

        // Check if project is set
        config = await this.getConfiguration();
        if (!config?.project) {
            const project = await this.promptForProject();
            if (!project) {
                return undefined;
            }
        }

        // Check if PAT is set
        if (!await this.hasPat()) {
            const pat = await this.promptForPat();
            if (!pat) {
                return undefined;
            }
        }

        return await this.getConfiguration();
    }
}
