import * as vscode from 'vscode';
import axios from 'axios';
import { URL } from 'url';
import * as fs from 'fs';
import * as vm from 'vm';
import FormData from 'form-data';
import { HistoryProvider, HistoryItem } from './HistoryProvider';
import { SavedRequestsProvider, RequestGroup, SavedRequest, TreeItem as SavedTreeItem, RequestItem, AuthDetails } from './SavedRequestsProvider';
import { substituteAuth, substituteVariables } from './substitutions';

export function activate(context: vscode.ExtensionContext) {
    const historyProvider = new HistoryProvider();
    vscode.window.registerTreeDataProvider('api-client-history', historyProvider);

    const savedRequestsProvider = new SavedRequestsProvider(context.globalState);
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

        const groups = context.globalState.get<RequestGroup[]>('savedRequests', []).map(g => g.name);
        let groupName = await vscode.window.showQuickPick(['New Group', ...groups], { placeHolder: 'Select a group or create a new one' });
        if (!groupName) { return; }
        
        if (groupName === 'New Group') {
            const newGroupName = await vscode.window.showInputBox({ prompt: 'Enter new group name' });
            if (!newGroupName) { return; }
            groupName = newGroupName;
        }

        await savedRequestsProvider.addRequest(requestData, requestName, groupName);
    });

    const updateRequestCommand = vscode.commands.registerCommand('api-client.updateRequest', async (message: { id: string, data: Omit<SavedRequest, 'id' | 'name'>}) => {
        if (!message || !message.id || !message.data) return;
        await savedRequestsProvider.updateRequest(message.id, message.data);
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

    const duplicateRequestCommand = vscode.commands.registerCommand('api-client.duplicateRequest', async (item: RequestItem) => {
        const originalRequest = savedRequestsProvider.getRequest(item);
        if (!originalRequest) return;

        const groups = context.globalState.get<RequestGroup[]>('savedRequests', []);
        const group = groups.find(g => g.id === item.groupId);
        if (!group) return;

        // Create a copy with a new name
        await savedRequestsProvider.addRequest(originalRequest, `${originalRequest.name} (copy)`, group.name);
    });

    const exportRequestsCommand = vscode.commands.registerCommand('api-client.exportRequests', async () => {
        const allRequests = context.globalState.get<RequestGroup[]>('savedRequests', []);
        if (allRequests.length === 0) {
            vscode.window.showInformationMessage('No requests to export.');
            return;
        }
    
        const saveUri = await vscode.window.showSaveDialog({
            filters: { 'JSON': ['json'] },
            defaultUri: vscode.Uri.file('api-bapu-collection.json')
        });
    
        if (saveUri) {
            try {
                const content = JSON.stringify(allRequests, null, 2);
                await vscode.workspace.fs.writeFile(saveUri, Buffer.from(content, 'utf8'));
                vscode.window.showInformationMessage('Requests exported successfully.');
            } catch (error) {
                if (error instanceof Error) {
                    vscode.window.showErrorMessage(`Failed to export requests: ${error.message}`);
                } else {
                    vscode.window.showErrorMessage(`Failed to export requests: An unknown error occurred.`);
                }
            }
        }
    });

    const importRequestsCommand = vscode.commands.registerCommand('api-client.importRequests', async () => {
        const openUri = await vscode.window.showOpenDialog({
            canSelectMany: false,
            filters: { 'JSON': ['json'] },
            openLabel: 'Import'
        });
    
        if (openUri && openUri[0]) {
            try {
                const content = await vscode.workspace.fs.readFile(openUri[0]);
                let importedData = JSON.parse(content.toString());

                // Check if it's a Postman collection and transform it
                if (importedData.info && importedData.item) {
                    importedData = transformPostmanCollection(importedData);
                }

                // After potential transformation, validate that we have an array of groups.
                if (!Array.isArray(importedData)) {
                    throw new Error('Invalid collection file format. Expected an array of request groups.');
                }

                const importedGroups = importedData as RequestGroup[];

                const existingGroups = context.globalState.get<RequestGroup[]>('savedRequests', []);

                // Merge by group name
                for (const importedGroup of importedGroups) {
                    const existingGroup = existingGroups.find(g => g.name === importedGroup.name);
                    if (existingGroup) {
                        // Add requests to existing group, avoiding duplicates by name
                        for (const importedRequest of importedGroup.requests) {
                            if (!existingGroup.requests.some(r => r.name === importedRequest.name)) {
                                existingGroup.requests.push({
                                    ...importedRequest,
                                    id: `req-${Date.now()}-${Math.random()}`
                                });
                            }
                        }
                    } else {
                        // Add new group with new IDs for requests
                        existingGroups.push({
                            ...importedGroup,
                            id: `group-${Date.now()}-${Math.random()}`,
                            requests: importedGroup.requests.map(r => ({
                                ...r,
                                id: `req-${Date.now()}-${Math.random()}`
                            }))
                        });
                    }
                }

                await context.globalState.update('savedRequests', existingGroups);
                savedRequestsProvider.refresh();
                vscode.window.showInformationMessage('Requests imported successfully.');
            } catch (error) {
                if (error instanceof Error) {
                    vscode.window.showErrorMessage(`Failed to import requests: ${error.message}`);
                } else {
                    vscode.window.showErrorMessage(`Failed to import requests: An unknown error occurred.`);
                }
            }
        }
    });

    context.subscriptions.push(
        newRequestCommand,
        openHistoryRequestCommand,
        openSavedRequestCommand,
        saveRequestCommand,
        updateRequestCommand,
        deleteRequestCommand,
        renameRequestCommand,
        duplicateRequestCommand,
        exportRequestsCommand,
        importRequestsCommand,
    );
}

type PostmanItem = { name: string, request?: any, item?: PostmanItem[] };
type WebviewRequestData = Partial<Omit<SavedRequest, 'id' | 'name'>> & { method: string; url: string };

// Define types for messages sent to and from the webview
type WebviewToExtensionMessage =
    | { command: 'sendRequest'; [key: string]: any; }
    | { command: 'webviewReady' }
    | { command: 'saveRequest'; [key: string]: any; }
    | { command: 'generateCode'; [key: string]: any; }
    | { command: 'updateRequest'; id: string; data: any; }
    | { command: 'showInfo'; text: string; }
    | { command: 'saveEnvironments'; environments: { [key: string]: any } }
    | { command: 'setActiveEnvironment'; name: string }
    | { command: 'selectFile'; rowId: string }
    | { command: 'cancelRequest' };

type ExtensionToWebviewMessage =
    | { command: 'showResponse'; data: any }
    | { command: 'loadEnvironments'; data: { environments: { [key: string]: any }, activeEnvironment: string } }
    | { command: 'loadRequest'; data: WebviewRequestData }
    | { command: 'fileSelected'; rowId: string; filePath: string }
    | { command: 'requestCanceled' };



function createWebviewPanel(context: vscode.ExtensionContext, historyProvider: HistoryProvider, savedRequestsProvider: SavedRequestsProvider, requestData?: WebviewRequestData, openPanels?: Map<string, vscode.WebviewPanel>) {
    let abortController: AbortController | undefined;
    const panel = vscode.window.createWebviewPanel(
        'apiClient',
        (requestData as SavedRequest)?.name || 'New Request',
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
        async (message: WebviewToExtensionMessage) => {
            switch (message.command) {
                case 'sendRequest':
                    abortController = new AbortController();
                    try {
                        const allEnvs = context.globalState.get<{ [key: string]: any }>('apiBapu.environments', { 'Globals': {} });
                        const activeEnvName = context.globalState.get<string>('apiBapu.activeEnvironment', 'Globals');
                        const globals = allEnvs['Globals'] || {};
                        const activeEnv = allEnvs[activeEnvName] || {};

                        let substitutedUrl = substituteVariables(message.url, globals, activeEnv);
                        const headers: { [key: string]: any } = {};
                        let finalBody: any = null;

                        if (message.bodyType === 'graphql') {
                            headers['Content-Type'] = 'application/json';
                            const query = substituteVariables(message.graphqlQuery || '', globals, activeEnv);
                            const variablesStr = substituteVariables(message.graphqlVariables || '{}', globals, activeEnv);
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
                                    const substitutedValue = substituteVariables(item.value, globals, activeEnv);
                                    if (item.type === 'file') {
                                        const filePath = substitutedValue;
                                        if (fs.existsSync(filePath)) {
                                            formData.append(item.key, fs.createReadStream(filePath));
                                        }
                                    } else {
                                        formData.append(item.key, substitutedValue);
                                    }
                                }
                            }
                            finalBody = formData;
                            Object.assign(headers, formData.getHeaders());
                        } else {
                            const substitutedBody = message.body ? substituteVariables(message.body, globals, activeEnv) : null;
                            if (substitutedBody) {
                                try { finalBody = JSON.parse(substitutedBody); } catch (e) { finalBody = substitutedBody; }
                            }
                        }

                        if (message.auth) {
                            const substitutedAuth = substituteAuth(message.auth as AuthDetails, globals, activeEnv);
                            if (substitutedAuth.type === 'bearer' && substitutedAuth.bearerToken) {
                                headers['Authorization'] = `Bearer ${substitutedAuth.bearerToken}`;
                            } else if (substitutedAuth.type === 'basic' && substitutedAuth.basicUsername) {
                                const credentials = `${substitutedAuth.basicUsername}:${substitutedAuth.basicPassword || ''}`;
                                headers['Authorization'] = `Basic ${Buffer.from(credentials).toString('base64')}`;
                            } else if (substitutedAuth.type === 'apiKey' && substitutedAuth.apiKeyKey && substitutedAuth.apiKeyValue) {
                                if (substitutedAuth.apiKeyAddTo === 'headers') {
                                    headers[substitutedAuth.apiKeyKey] = substitutedAuth.apiKeyValue;
                                } else { // queryParams
                                    const url = new URL(substitutedUrl);
                                    url.searchParams.append(substitutedAuth.apiKeyKey, substitutedAuth.apiKeyValue);
                                    substitutedUrl = url.toString();
                                }
                            }
                        }

                        if (message.headers) {
                            for (const header of message.headers) {
                                if (header.key) {
                                    headers[header.key] = substituteVariables(header.value, globals, activeEnv);
                                }
                            }
                        }

                        const res = await axios({
                            method: message.method,
                            url: substitutedUrl,
                            data: finalBody,
                            headers: headers,
                            validateStatus: () => true,
                            signal: abortController.signal,
                            responseType: message.url.match(/\.(jpeg|jpg|gif|png|svg|webp)$/) ? 'arraybuffer' : 'json'
                        });

                        const contentType = res.headers['content-type'] || '';
                        let responseBody = res.data;

                        if (contentType.startsWith('image/') && Buffer.isBuffer(res.data)) {
                            responseBody = res.data.toString('base64');
                        }

                        historyProvider.addEntry(message.method, substitutedUrl);
                        panel.webview.postMessage(<ExtensionToWebviewMessage>{
                            command: 'showResponse',
                            data: { status: res.status, statusText: res.statusText, headers: res.headers, body: responseBody }
                        });

                        if (message.tests) {
                            const newAllEnvs = JSON.parse(JSON.stringify(allEnvs)); // Deep copy
                            const newActiveEnv = newAllEnvs[activeEnvName];
                            const newGlobals = newAllEnvs['Globals'];
                            // Expose request data to the test sandbox
                            const sandbox = {
                                response: {
                                    status: res.status,
                                    body: res.data,
                                    headers: res.headers
                                },
                                request: {
                                    url: substitutedUrl,
                                    method: message.method,
                                    headers: headers,
                                    body: finalBody
                                },
                                bapu: {
                                    setEnvironmentVariable: (key: string, value: any, global = false) => {
                                        if (global) {
                                            newGlobals[key] = value;
                                        } else {
                                            newActiveEnv[key] = value;
                                        }
                                    }
                                },
                                console: { log: (...args: any[]) => console.log('[Test Script]', ...args) }
                            };

                            try {
                                // Important: This runs the script and can modify newAllEnvs by reference
                                vm.createContext(sandbox);
                                vm.runInContext(message.tests, sandbox, { timeout: 1000 }); // This should not be awaited if it's just running a script
                                await context.globalState.update('apiBapu.environments', newAllEnvs);
                                // Send the full updated environment state back to the webview
                                panel.webview.postMessage(<ExtensionToWebviewMessage>{ command: 'loadEnvironments', data: { environments: newAllEnvs, activeEnvironment: activeEnvName } });
                            } catch (e: any) {
                                vscode.window.showErrorMessage(`Error in test script: ${e.message}`);
                            }
                        }
                    } catch (error: any) {
                        if (axios.isCancel(error)) {
                            panel.webview.postMessage({ command: 'requestCanceled' });
                        } else {
                            panel.webview.postMessage(<ExtensionToWebviewMessage>{
                                command: 'showResponse',
                                data: { status: 'Error', statusText: 'Could not send request', body: { message: error.message } }
                            });
                        }
                    }
                    finally {
                        abortController = undefined;
                    }
                    return;
                case 'webviewReady':
                    const environments = context.globalState.get<{ [key: string]: any }>('apiBapu.environments', { 'Globals': {} });
                    const activeEnvironment = context.globalState.get<string>('apiBapu.activeEnvironment', 'Globals');
                    panel.webview.postMessage(<ExtensionToWebviewMessage>{ command: 'loadEnvironments', data: { environments, activeEnvironment } });
                    if (requestData) { panel.webview.postMessage(<ExtensionToWebviewMessage>{ command: 'loadRequest', data: requestData }); }
                    return;
                case 'saveRequest':
                    vscode.commands.executeCommand('api-client.saveRequest', message);
                    return;
                case 'updateRequest':
                    vscode.commands.executeCommand('api-client.updateRequest', message);
                    return;
                case 'showInfo':
                    vscode.window.showInformationMessage(message.text);
                    return;
                case 'saveEnvironments':
                    await context.globalState.update('apiBapu.environments', message.environments);
                    vscode.window.showInformationMessage('Environment saved.');
                    return;
                case 'setActiveEnvironment':
                    await context.globalState.update('apiBapu.activeEnvironment', message.name);
                    // No need to show a message, the UI has already updated
                    return;
                case 'selectFile':
                    const options: vscode.OpenDialogOptions = {
                        canSelectMany: false,
                        openLabel: 'Select File',
                    };
                    vscode.window.showOpenDialog(options).then(fileUri => {
                        if (fileUri && fileUri[0]) {
                            panel.webview.postMessage(<ExtensionToWebviewMessage>{ command: 'fileSelected', rowId: message.rowId, filePath: fileUri[0].fsPath });
                        }
                    });
                    return;
                case 'cancelRequest':
                    if (abortController) {
                        abortController.abort();
                    }
                    return;
                case 'generateCode':
                    generateCodeSnippet(context, message);
                    return;
            }
        },
        undefined,
        context.subscriptions
    );
}

async function generateCodeSnippet(context: vscode.ExtensionContext, request: any) {
    const language = await vscode.window.showQuickPick(['cURL', 'Python - requests'], {
        placeHolder: 'Select language for code snippet'
    });
    if (!language) {
        return;
    }

    const allEnvs = context.globalState.get<{ [key: string]: { [key: string]: string } }>('apiBapu.environments', { 'Globals': {} });
    const activeEnvName = context.globalState.get<string>('apiBapu.activeEnvironment', 'Globals');
    const globals = allEnvs['Globals'] || {};
    const activeEnv = allEnvs[activeEnvName] || {};

    let url = substituteVariables(request.url, globals, activeEnv);

    const headers: { [key: string]: any } = {};
    if (request.auth) {
        const substitutedAuth = substituteAuth(request.auth as AuthDetails, globals, activeEnv);
        if (substitutedAuth.type === 'bearer' && substitutedAuth.bearerToken) {
            headers['Authorization'] = `Bearer ${substitutedAuth.bearerToken}`;
        } else if (substitutedAuth.type === 'basic' && substitutedAuth.basicUsername) {
            const credentials = `${substitutedAuth.basicUsername}:${substitutedAuth.basicPassword || ''}`;
            headers['Authorization'] = `Basic ${Buffer.from(credentials).toString('base64')}`;
        } else if (substitutedAuth.type === 'apiKey' && substitutedAuth.apiKeyKey && substitutedAuth.apiKeyValue) {
            if (substitutedAuth.apiKeyAddTo === 'headers') {
                headers[substitutedAuth.apiKeyKey] = substitutedAuth.apiKeyValue;
            } else {
                const urlObj = new URL(url);
                urlObj.searchParams.append(substitutedAuth.apiKeyKey, substitutedAuth.apiKeyValue);
                url = urlObj.toString(); // Update URL for all generators
            }
        }
    }

    if (request.headers) {
        for (const header of request.headers) {
            if (header.key) {
                headers[header.key] = substituteVariables(header.value, globals, activeEnv);
            }
        }
    }

    let codeSnippet = '';
    let languageId = 'shell';

    if (language === 'cURL') {
        let curl = `curl --request ${request.method} \\\n  --url '${url}'`;
        for (const key in headers) {
            curl += ` \\\n  --header '${key}: ${headers[key]}'`;
        }
        if (request.method !== 'GET' && request.body) {
            const substitutedBody = substituteVariables(request.body, globals, activeEnv);
            curl += ` \\\n  --data '${substitutedBody.replace(/'/g, "'\\''")}'`;
        }
        codeSnippet = curl;
        languageId = 'shell';
    } else if (language === 'Python - requests') {
        let python = `import requests\n\n`;
        python += `url = "${url}"\n\n`;

        if (Object.keys(headers).length > 0) {
            python += `headers = ${JSON.stringify(headers, null, 4)}\n\n`;
        }

        let payload = 'None';
        if (request.method !== 'GET' && request.body) {
            const substitutedBody = substituteVariables(request.body, globals, activeEnv);
            payload = `"""${substitutedBody.replace(/"/g, '\\"')}"""`; // Use triple quotes for multiline/JSON
        }
        python += `payload = ${payload}\n\n`;

        python += `response = requests.request("${request.method}", url, headers=headers, data=payload)\n\n`;
        python += `print(response.text)`;
        codeSnippet = python;
        languageId = 'python';
    }

    if (codeSnippet) {
        const doc = await vscode.workspace.openTextDocument({ content: codeSnippet, language: languageId });
        await vscode.window.showTextDocument(doc, vscode.ViewColumn.Beside);
    }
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

function transformPostmanCollection(collection: any): RequestGroup[] {
    const groups: RequestGroup[] = [];

    function transformItem(item: PostmanItem, groupName: string | null) {
        if (item.request) { // It's a request
            const finalGroupName = groupName || collection.info.name;
            let group = groups.find(g => g.name === finalGroupName);

            if (!group) {
                group = { id: '', name: finalGroupName, requests: [] };
                groups.push(group);
            }

            const request: Omit<SavedRequest, 'id'> = {
                name: item.name,
                method: item.request.method || 'GET',
                url: item.request.url?.raw || '',
                body: item.request.body?.raw || '',
                bodyType: item.request.body?.mode === 'graphql' ? 'graphql' : 'json',
                headers: (item.request.header || []).map((h: any) => ({ key: h.key, value: h.value })),
                auth: transformPostmanAuth(item.request.auth),
                graphqlQuery: item.request.body?.graphql?.query,
                graphqlVariables: item.request.body?.graphql?.variables,
            };
            group.requests.push(request as SavedRequest);

        } else if (item.item) { // It's a folder
            const newGroupName = groupName ? `${groupName}/${item.name}` : item.name;
            Array.isArray(item.item) && item.item.forEach(child => transformItem(child, newGroupName));
        }
    }

    collection.item.forEach((rootItem: PostmanItem) => transformItem(rootItem, null));
    return groups;
}

function transformPostmanAuth(auth: any): AuthDetails | undefined {
    if (!auth) return undefined;

    switch (auth.type) {
        case 'bearer':
            return { type: 'bearer', bearerToken: auth.bearer?.[0]?.value || '' };
        case 'basic':
            return { type: 'basic', basicUsername: auth.basic?.[0]?.value || '', basicPassword: auth.basic?.[1]?.value || '' };
        case 'apikey':
            return { type: 'apiKey', apiKeyKey: auth.apikey?.[0]?.value || '', apiKeyValue: auth.apikey?.[1]?.value || '', apiKeyAddTo: auth.apikey?.[2]?.value === 'query' ? 'queryParams' : 'headers' };
        default:
            return { type: 'none' };
    }
}
