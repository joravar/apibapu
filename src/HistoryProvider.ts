// src/HistoryProvider.ts

import * as vscode from 'vscode';

// A class to represent a single item in our history tree
export class HistoryItem extends vscode.TreeItem {
    constructor(
        public readonly label: string, // The text to display (e.g., "GET")
        public readonly description: string, // The URL
        public readonly collapsibleState: vscode.TreeItemCollapsibleState
    ) {
        super(label, collapsibleState);
        this.tooltip = `${this.label}-${this.description}`;
        this.command = {
            command: 'api-client.openRequest', // The command ID
            title: 'Open API Request',
            arguments: [this] // Pass this HistoryItem object as an argument
        };        
    }
}

// The data provider for our history tree view
export class HistoryProvider implements vscode.TreeDataProvider<HistoryItem> {
    private _onDidChangeTreeData: vscode.EventEmitter<HistoryItem | undefined | null | void> = new vscode.EventEmitter<HistoryItem | undefined | null | void>();
    readonly onDidChangeTreeData: vscode.Event<HistoryItem | undefined | null | void> = this._onDidChangeTreeData.event;

    private history: HistoryItem[] = [];

    refresh(): void {
        this._onDidChangeTreeData.fire();
    }

    getTreeItem(element: HistoryItem): vscode.TreeItem {
        return element;
    }

    getChildren(element?: HistoryItem): Thenable<HistoryItem[]> {
        if (element) {
            // Our history items don't have children
            return Promise.resolve([]);
        } else {
            // Return the root level items
            return Promise.resolve(this.history);
        }
    }

    addEntry(method: string, url: string): void {
        const newItem = new HistoryItem(method, url, vscode.TreeItemCollapsibleState.None);
        // Add the new item to the beginning of the array
        this.history.unshift(newItem);
        // For performance, you might want to cap the history size
        if (this.history.length > 30) {
            this.history.pop();
        }
        this.refresh();
    }
}
