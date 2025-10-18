import * as vscode from 'vscode';
import axios from 'axios';
import * as fs from 'fs';
import * as vm from 'vm';
import FormData from 'form-data';
import { HistoryProvider, HistoryItem } from './HistoryProvider';
import { SavedRequestsProvider, RequestGroup, SavedRequest, TreeItem as SavedTreeItem, RequestItem, AuthDetails } from './SavedRequestsProvider';
import { substituteAuth, substituteVariables } from './substitutions';

export function activate(context: vscode.ExtensionContext) {
    const historyProvider = new HistoryProvider();
    vscode.window.registerTreeDataProvider('api-client-history', historyProvider);

    const savedRequestsProvider = new SavedRequestsProvider(context.workspaceState);
    vscode.window.registerTreeDataProvider('api-client-saved', savedRequestsProvider);

    const openPanels = new Map<string, vscode.WebviewPanel>();

    const newRequestCommand = vscode.commands.registerCommand('api-client.newRequest', async () => {
        createWebviewPanel(context, historyProvider, savedRequestsProvider, { method: 'GET', url: '' }, openPanels);
    });

    const openHistoryRequestCommand = vscode.commands.registerCommand('api-client.openHistoryRequest', (item: HistoryItem) => {
        // History items don't have a unique ID, so they always open a new panel.
        createWebviewPanel(context, historyProvider, savedRequestsProvider, { method: item.label as string, url: item.description as string }, openPanels);
    });

    const openSavedRequestCommand = vscode.commands.registerCommand('api-client.openRequest', (item: RequestItem) => {
        const request = savedRequestsProvider.getRequest(item);
        const requestId = request.id;

        // If a panel for this request is already open, reveal it
        if (openPanels.has(requestId)) {
            const panel = openPanels.get(requestId);
            panel?.reveal();
        } else {
            // Otherwise, create a new panel
            createWebviewPanel(context, historyProvider, savedRequestsProvider, request, openPanels);
        }
    });

    const saveRequestCommand = vscode.commands.registerCommand('api-client.saveRequest', async (requestData: Omit<SavedRequest, 'id' | 'name'>) => {
        const requestName = await vscode.window.showInputBox({ prompt: 'Enter a name for the request' });
        if (!requestName) { return; }

        const groups = context.workspaceState.get<RequestGroup[]>('savedRequests', []).map(g => g.name);
        let groupName = await vscode.window.showQuickPick(['New Group', ...groups], { placeHolder: 'Select a group or create a new one' });
        if (!groupName) { return; }
        
        if (groupName === 'New Group') {
            const newGroupName = await vscode.window.showInputBox({ prompt: 'Enter new group name' });
            if (!newGroupName) { return; }
            groupName = newGroupName;
        }

        await savedRequestsProvider.addRequest(requestData, requestName, groupName);
    });

    const deleteRequestCommand = vscode.commands.registerCommand('api-client.deleteRequest', (item: SavedTreeItem) => {
        savedRequestsProvider.delete(item);
    });

    const renameRequestCommand = vscode.commands.registerCommand('api-client.renameRequest', async (item: SavedTreeItem) => {
        const newName = await vscode.window.showInputBox({ prompt: 'Enter new name', value: item.label as string });
        if (newName) {
            await savedRequestsProvider.rename(item, newName);
        }
    });

    context.subscriptions.push(
        newRequestCommand,
        openHistoryRequestCommand,
        openSavedRequestCommand,
        saveRequestCommand,
        deleteRequestCommand,
        renameRequestCommand,
    );
}

type WebviewRequestData = Partial<Omit<SavedRequest, 'id' | 'name'>> & { method: string, url: string };

function createWebviewPanel(context: vscode.ExtensionContext, historyProvider: HistoryProvider, savedRequestsProvider: SavedRequestsProvider, requestData?: WebviewRequestData, openPanels?: Map<string, vscode.WebviewPanel>) {
    const panel = vscode.window.createWebviewPanel(
        'apiClient',
        (requestData as SavedRequest)?.name || 'API Bapu',
        vscode.ViewColumn.One,
        {
            enableScripts: true,
            retainContextWhenHidden: true,
            localResourceRoots: [vscode.Uri.joinPath(context.extensionUri, 'media')]
        }
    );

    if (openPanels && (requestData as SavedRequest)?.id) {
        const requestId = (requestData as SavedRequest).id;
        openPanels.set(requestId, panel);

        panel.onDidDispose(() => {
            openPanels.delete(requestId);
        }, null, context.subscriptions);
    }

    panel.webview.html = getWebviewContent(context, panel.webview);

    panel.webview.onDidReceiveMessage(
        async message => {
            switch (message.command) {
                case 'sendRequest':
                    try {
                        let env: { [key: string]: string } = {};
                        if (message.environment) {
                            try {
                                env = JSON.parse(message.environment);
                            } catch (e) {
                                vscode.window.showErrorMessage('Invalid JSON in environment variables.');
                                // Don't return, just use an empty environment
                            }
                        }

                        const substitutedUrl = substituteVariables(message.url, env);
                        const headers: { [key: string]: any } = {};
                        let finalBody: any = null;

                        if (message.bodyType === 'graphql') {
                            headers['Content-Type'] = 'application/json';
                            const query = substituteVariables(message.graphqlQuery || '', env);
                            const variablesStr = substituteVariables(message.graphqlVariables || '{}', env);
                            try {
                                finalBody = {
                                    query,
                                    variables: JSON.parse(variablesStr)
                                };
                            } catch (e) {
                                vscode.window.showErrorMessage('Invalid JSON in GraphQL variables.');
                                return;
                            }
                        } else if (message.bodyType === 'form-data' && message.formData) {
                            const formData = new FormData();
                            for (const item of message.formData) {
                                if (item.key) {
                                    if (item.type === 'file') {
                                        const filePath = substituteVariables(item.value, env);
                                        if (fs.existsSync(filePath)) {
                                            formData.append(item.key, fs.createReadStream(filePath));
                                        }
                                    } else {
                                        formData.append(item.key, substituteVariables(item.value, env));
                                    }
                                }
                            }
                            finalBody = formData;
                            Object.assign(headers, formData.getHeaders());
                        } else {
                            const substitutedBody = message.body ? substituteVariables(message.body, env) : null;
                            if (substitutedBody) {
                                try { finalBody = JSON.parse(substitutedBody); } catch (e) { finalBody = substitutedBody; }
                            }
                        }

                        if (message.auth) {
                            const substitutedAuth = substituteAuth(message.auth as AuthDetails, env);
                            if (substitutedAuth.type === 'bearer' && substitutedAuth.bearerToken) {
                                headers['Authorization'] = `Bearer ${substitutedAuth.bearerToken}`;
                            } else if (substitutedAuth.type === 'basic' && substitutedAuth.basicUsername) {
                                const credentials = `${substitutedAuth.basicUsername}:${substitutedAuth.basicPassword || ''}`;
                                headers['Authorization'] = `Basic ${Buffer.from(credentials).toString('base64')}`;
                            }
                        }

                        if (message.headers) {
                            for (const header of message.headers) {
                                if (header.key) {
                                    headers[header.key] = substituteVariables(header.value, env);
                                }
                            }
                        }

                        const res = await axios({
                            method: message.method,
                            url: substitutedUrl,
                            data: finalBody,
                            headers: headers,
                            validateStatus: () => true,
                            responseType: message.url.match(/\.(jpeg|jpg|gif|png|svg|webp)$/) ? 'arraybuffer' : 'json'
                        });

                        const contentType = res.headers['content-type'] || '';
                        let responseBody = res.data;

                        if (contentType.startsWith('image/') && Buffer.isBuffer(res.data)) {
                            responseBody = res.data.toString('base64');
                        }

                        historyProvider.addEntry(message.method, substitutedUrl);
                        panel.webview.postMessage({
                            command: 'showResponse',
                            data: { status: res.status, statusText: res.statusText, headers: res.headers, body: responseBody }
                        });

                        if (message.tests) {
                            const newEnv = { ...env };
                            const sandbox = {
                                response: {
                                    status: res.status,
                                    body: res.data,
                                    headers: res.headers
                                },
                                bapu: {
                                    setEnvironmentVariable: (key: string, value: any) => {
                                        newEnv[key] = value;
                                    }
                                },
                                console: { log: (...args: any[]) => console.log('[Test Script]', ...args) }
                            };

                            try {
                                vm.createContext(sandbox);
                                vm.runInContext(message.tests, sandbox, { timeout: 1000 });
                                const newEnvString = JSON.stringify(newEnv, null, 2);
                                await context.workspaceState.update('environment', newEnvString);
                                panel.webview.postMessage({ command: 'updateEnvironment', data: newEnvString });
                            } catch (e: any) {
                                vscode.window.showErrorMessage(`Error in test script: ${e.message}`);
                            }
                        }
                    } catch (error: any) {
                        panel.webview.postMessage({
                            command: 'showResponse', // Make sure to send a response on error too
                            data: { status: 'Error', statusText: 'Could not send request', body: { message: error.message } }
                        });
                    }
                    return;
                case 'webviewReady':
                    const environment = context.workspaceState.get<string>('environment', '{}');
                    panel.webview.postMessage({ command: 'loadEnvironment', data: environment });
                    if (requestData) { panel.webview.postMessage({ command: 'loadRequest', data: requestData }); }
                    return;
                case 'saveRequest':
                    vscode.commands.executeCommand('api-client.saveRequest', message);
                    return;
                case 'saveEnvironment':
                    await context.workspaceState.update('environment', message.environment);
                    vscode.window.showInformationMessage('Environment saved.');
                    return;
                case 'selectFile':
                    const options: vscode.OpenDialogOptions = {
                        canSelectMany: false,
                        openLabel: 'Select File',
                    };
                    vscode.window.showOpenDialog(options).then(fileUri => {
                        if (fileUri && fileUri[0]) {
                            panel.webview.postMessage({ command: 'fileSelected', rowId: message.rowId, filePath: fileUri[0].fsPath });
                        }
                    });
                    return;
            }
        },
        undefined,
        context.subscriptions
    );
}

function getWebviewContent(context: vscode.ExtensionContext, webview: vscode.Webview): string {
    const htmlPath = vscode.Uri.joinPath(context.extensionUri, 'media', 'index.html');
    let htmlContent = fs.readFileSync(htmlPath.fsPath, 'utf8');

    const nonce = getNonce();

    const stylesUri = webview.asWebviewUri(vscode.Uri.joinPath(context.extensionUri, 'media', 'styles.css'));
    const scriptUri = webview.asWebviewUri(vscode.Uri.joinPath(context.extensionUri, 'media', 'main.js'));

    htmlContent = htmlContent.replace(/\${webview.cspSource}/g, webview.cspSource)
                             .replace(/\${nonce}/g, nonce)
                             .replace(/\${stylesUri}/g, stylesUri.toString())
                             .replace(/\${scriptUri}/g, scriptUri.toString());

    return htmlContent;
}

function getNonce() {
    let text = '';
    const possible = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    for (let i = 0; i < 32; i++) {
        text += possible.charAt(Math.floor(Math.random() * possible.length));
    }
    return text;
}

export function deactivate() {}
