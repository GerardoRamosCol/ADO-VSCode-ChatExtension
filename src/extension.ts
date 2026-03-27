import * as vscode from 'vscode';
import { AuthManager } from './auth';
import { AdoChatHandler } from './chatHandler';

/**
 * Extension activation
 */
export function activate(context: vscode.ExtensionContext): void {
    console.log('Azure DevOps Chat Participant is now active');

    // Create auth manager
    const authManager = new AuthManager(context);

    // Create and register chat participant
    const chatHandler = new AdoChatHandler(authManager);
    chatHandler.createParticipant(context);

    // Register configure command
    const configureCommand = vscode.commands.registerCommand(
        'ado-chat-participant.configure',
        async () => {
            await authManager.runConfigurationWizard();
        }
    );
    context.subscriptions.push(configureCommand);

    // Register clear credentials command
    const clearCredentialsCommand = vscode.commands.registerCommand(
        'ado-chat-participant.clearCredentials',
        async () => {
            await authManager.clearPat();
            vscode.window.showInformationMessage('Azure DevOps credentials cleared.');
        }
    );
    context.subscriptions.push(clearCredentialsCommand);
}

/**
 * Extension deactivation
 */
export function deactivate(): void {
    console.log('Azure DevOps Chat Participant is now deactivated');
}
