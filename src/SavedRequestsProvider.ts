import * as vscode from 'vscode';

export interface AuthDetails {
    type: 'none' | 'bearer' | 'basic' | 'apiKey';
    bearerToken?: string;
    basicUsername?: string;
    basicPassword?: string;
    apiKeyKey?: string;
    apiKeyValue?: string;
    apiKeyAddTo?: 'headers' | 'queryParams';
}

export interface SavedRequest {
    id: string;
    name: string;
    method: string;
    url: string;
    body?: string;
    bodyType?: 'json' | 'graphql' | 'form-data';
    graphqlQuery?: string;
    graphqlVariables?: string;
    formData?: { key: string; value: string; type: 'text' | 'file' }[];
    headers?: { key: string; value: string; }[];
    tests?: string;
    auth?: AuthDetails;
}

export interface RequestGroup {
    id: string;
    name: string;
    requests: SavedRequest[];
}

export type TreeItem = GroupItem | RequestItem;

export class SavedRequestsProvider implements vscode.TreeDataProvider<TreeItem> {
    private _onDidChangeTreeData: vscode.EventEmitter<TreeItem | undefined | null | void> = new vscode.EventEmitter<TreeItem | undefined | null | void>();
    readonly onDidChangeTreeData: vscode.Event<TreeItem | undefined | null | void> = this._onDidChangeTreeData.event;

    constructor(private globalState: vscode.Memento) {}

    refresh(): void {
        this._onDidChangeTreeData.fire();
    }

    getTreeItem(element: TreeItem): vscode.TreeItem {
        return element;
    }

    getChildren(element?: TreeItem): Thenable<TreeItem[]> {
        if (element instanceof GroupItem) {
            const sortedRequests = [...element.group.requests].sort((a, b) => a.name.localeCompare(b.name));
            return Promise.resolve(
                sortedRequests.map(req => new RequestItem(req, element.group.id))
            );
        }

        const groups = this.globalState.get<RequestGroup[]>('savedRequests', []);
        const sortedGroups = [...groups].sort((a, b) => a.name.localeCompare(b.name));

        return Promise.resolve(
            sortedGroups.map(group => new GroupItem(group))
        );
    }

    async addRequest(request: Omit<SavedRequest, 'id' | 'name'>, name: string, groupName: string): Promise<SavedRequest> {
        const groups = this.globalState.get<RequestGroup[]>('savedRequests', []);
        let group = groups.find(g => g.name === groupName);

        if (!group) {
            group = { id: `group-${Date.now()}`, name: groupName, requests: [] };
            groups.push(group);
        }

        const newRequest: SavedRequest = {
            ...request,
            id: `req-${Date.now()}`,
            name: name,
        };

        group.requests.push(newRequest);
        await this.globalState.update('savedRequests', groups);
        this.refresh();
        return newRequest;
    }

    async updateRequest(id: string, data: Omit<SavedRequest, 'id' | 'name'>) {
        const groups = this.globalState.get<RequestGroup[]>('savedRequests', []);
        let requestFound = false;

        for (const group of groups) {
            const requestIndex = group.requests.findIndex(req => req.id === id);
            if (requestIndex !== -1) {
                // Preserve id and name, update the rest
                group.requests[requestIndex] = { ...group.requests[requestIndex], ...data };
                requestFound = true;
                break;
            }
        }

        await this.globalState.update('savedRequests', groups);
        this.refresh();
    }

    async delete(item: TreeItem) {
        let groups = this.globalState.get<RequestGroup[]>('savedRequests', []);

        if (item instanceof RequestItem) {
            const group = groups.find(g => g.id === item.groupId);
            if (group) {
                group.requests = group.requests.filter(req => req.id !== item.request.id);
                // If the group is now empty, remove it
                if (group.requests.length === 0) {
                    groups = groups.filter(g => g.id !== group.id);
                }
            }
        } else if (item instanceof GroupItem) {
            groups = groups.filter(g => g.id !== item.group.id);
        }

        await this.globalState.update('savedRequests', groups);
        this.refresh();
    }

    async rename(item: TreeItem, newName: string) {
        const groups = this.globalState.get<RequestGroup[]>('savedRequests', []);

        if (item instanceof RequestItem) {
            const group = groups.find(g => g.id === item.groupId);
            if (group) {
                const request = group.requests.find(req => req.id === item.request.id);
                if (request) {
                    request.name = newName;
                }
            }
        } else if (item instanceof GroupItem) {
            const group = groups.find(g => g.id === item.group.id);
            if (group) {
                group.name = newName;
            }
        }

        await this.globalState.update('savedRequests', groups);
        this.refresh();
    }

    getRequest(item: RequestItem): SavedRequest {
        return item.request;
    }

    findRequestByName(name: string, groupName: string): SavedRequest | undefined {
        const groups = this.globalState.get<RequestGroup[]>('savedRequests', []);
        const group = groups.find(g => g.name === groupName);
        return group?.requests.find(r => r.name === name);
    }
}

export class GroupItem extends vscode.TreeItem {
    constructor(public readonly group: RequestGroup) {
        super(group.name, vscode.TreeItemCollapsibleState.Collapsed);
        this.tooltip = `${group.requests.length} request(s)`;
        this.contextValue = 'requestGroup';
    }
}

export class RequestItem extends vscode.TreeItem {
    constructor(
        public readonly request: SavedRequest,
        public readonly groupId: string
    ) {
        super(request.name, vscode.TreeItemCollapsibleState.None);
        this.description = `${request.method} ${request.url}`;
        this.tooltip = `Method: ${request.method}\nURL: ${request.url}`;
        this.command = {
            command: 'api-client.openRequest',
            title: 'Open Request',
            arguments: [this]
        };
        this.contextValue = 'savedRequest';
    }
}