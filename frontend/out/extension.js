"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.activate = activate;
exports.deactivate = deactivate;
const vscode = __importStar(require("vscode"));
const path = __importStar(require("path"));
const fs = __importStar(require("fs"));
const child_process_1 = require("child_process");
const util_1 = require("util");
const execPromise = (0, util_1.promisify)(child_process_1.exec);
let workspaceFolder = "";
const API_BASE_URL = "http://localhost:8080";
function activate(context) {
    const provider = new CodeManagerViewProvider(context);
    context.subscriptions.push(vscode.window.registerWebviewViewProvider("codeManagerView", provider));
    context.subscriptions.push(vscode.workspace.onDidChangeWorkspaceFolders(() => updateWorkspaceFolder()));
}
function updateWorkspaceFolder() {
    if (vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders.length > 0) {
        workspaceFolder = vscode.workspace.workspaceFolders[0].uri.fsPath;
        console.log('Updated workspace folder to:', workspaceFolder);
    }
}
function deactivate() { }
class CodeManagerViewProvider {
    context;
    _view;
    _cachedDiffInfo = "";
    _language = "en"; // Default language
    constructor(context) {
        this.context = context;
    }
    async resolveWebviewView(webviewView) {
        this._view = webviewView;
        webviewView.webview.options = {
            enableScripts: true,
            localResourceRoots: [vscode.Uri.file(path.join(this.context.extensionPath))]
        };
        const htmlPath = vscode.Uri.joinPath(this.context.extensionUri, 'out', 'index.html');
        let html = fs.readFileSync(htmlPath.fsPath, 'utf8');
        const assetsPath = path.join(this.context.extensionPath, 'out', 'assets');
        const assetFiles = fs.existsSync(assetsPath) ? fs.readdirSync(assetsPath) : [];
        const linkTags = assetFiles
            .filter(file => file.endsWith('.css'))
            .map(file => {
            const diskUri = vscode.Uri.file(path.join(assetsPath, file));
            const webviewUri = webviewView.webview.asWebviewUri(diskUri);
            return `<link rel="stylesheet" href="${webviewUri}">`;
        })
            .join('\n');
        const scriptTags = assetFiles
            .filter(file => file.endsWith('.js'))
            .map(file => {
            const diskUri = vscode.Uri.file(path.join(assetsPath, file));
            const webviewUri = webviewView.webview.asWebviewUri(diskUri);
            return `<script type="module" src="${webviewUri}"></script>`;
        })
            .join('\n');
        html = html.replace('</head>', `${linkTags}\n</head>`);
        html = html.replace('</body>', `${scriptTags}\n</body>`);
        webviewView.webview.html = html;
        updateWorkspaceFolder();
        this.setupMessageListener(webviewView);
        // Send initial theme colors
        this.updateThemeColors(webviewView);
    }
    updateThemeColors(webviewView) {
        const themeColors = vscode.window.activeColorTheme;
        webviewView.webview.postMessage({
            command: 'setThemeColors',
            colors: {
                background: themeColors.kind === vscode.ColorThemeKind.Dark ? '#1e1e1e' : '#ffffff',
                foreground: themeColors.kind === vscode.ColorThemeKind.Dark ? '#cccccc' : '#333333',
                buttonBackground: '#0078d4',
                buttonHover: '#005fb8',
                listHover: themeColors.kind === vscode.ColorThemeKind.Dark ? '#2a2d2e' : '#e0e0e0',
                listSelected: themeColors.kind === vscode.ColorThemeKind.Dark ? '#37373d' : '#d0d0d0',
                inputBackground: themeColors.kind === vscode.ColorThemeKind.Dark ? '#252526' : '#f0f0f0',
                inputBorder: themeColors.kind === vscode.ColorThemeKind.Dark ? '#3c3c3c' : '#cccccc'
            }
        });
    }
    setupMessageListener(webviewView) {
        webviewView.webview.onDidReceiveMessage(async (message) => {
            switch (message.command) {
                case "getGitStatus":
                    await this.handleGetGitStatus(webviewView);
                    break;
                case "initStage":
                    await this.handleInitStage(webviewView);
                    break;
                case "addStage":
                    await this.handleAddStage(message.file, webviewView);
                    break;
                case "remove":
                    await this.handleRemoveFromStage(message.file, webviewView);
                    break;
                case "generateCommit":
                    await this.handleGenerateCommit(webviewView);
                    break;
                case "showDiff":
                    await this.handleShowDiff(message.file);
                    break;
                case "stageAll":
                    await this.handleStageAll(webviewView);
                    break;
                case "unstageAll":
                    await this.handleUnstageAll(webviewView);
                    break;
                case "setLanguage":
                    this._language = message.language;
                    this.handleGetGitStatus(webviewView); // Refresh UI with new language
                    break;
            }
        });
    }
    async handleGetGitStatus(webviewView) {
        try {
            // Get unstaged files (working directory changes)
            const { stdout: unstagedStatus } = await execPromise(`git status --porcelain -- "*.java"`, { cwd: workspaceFolder });
            const unstagedFiles = unstagedStatus.split('\n').filter(line => line.startsWith(' M ') || line.startsWith('?? ')).map(line => ({
                status: line.substring(0, 2).trim(),
                file: line.substring(3).trim()
            }));
            // Get staged files
            const { stdout: stagedFiles } = await execPromise(`git diff --cached --name-only -- "*.java"`, { cwd: workspaceFolder });
            const stagedFilesList = stagedFiles.split('\n').filter(file => file.trim());
            // Filter out staged files from unstaged files
            const filteredUnstagedFiles = unstagedFiles.filter(file => !stagedFilesList.includes(file.file));
            webviewView.webview.postMessage({
                command: "updateStatus",
                data: filteredUnstagedFiles,
                language: this._language
            });
            // Update staged files
            webviewView.webview.postMessage({
                command: "sendData",
                data: stagedFilesList
            });
        }
        catch (error) {
            this.handleError(error, webviewView, "Git 操作失敗");
        }
    }
    async refreshStagedFiles(webviewView) {
        try {
            const { stdout } = await execPromise(`git diff --cached --name-only -- "*.java"`, { cwd: workspaceFolder });
            webviewView.webview.postMessage({
                command: "sendData",
                data: stdout.split('\n').filter(file => file.trim())
            });
        }
        catch (error) {
            this.handleError(error, webviewView, "刷新 Stage 區域失敗");
        }
    }
    async handleInitStage(webviewView) {
        await this.refreshStagedFiles(webviewView);
    }
    async handleAddStage(filePath, webviewView) {
        if (!filePath.endsWith(".java"))
            return;
        try {
            await execPromise(`git add "${filePath}"`, { cwd: workspaceFolder });
            await this.refreshStagedFiles(webviewView);
            await this.handleGetGitStatus(webviewView);
        }
        catch (error) {
            this.handleError(error, webviewView, "執行 git add 錯誤");
        }
    }
    async handleRemoveFromStage(filePath, webviewView) {
        if (!filePath.endsWith(".java"))
            return;
        try {
            await execPromise(`git reset HEAD -- "${filePath}"`, { cwd: workspaceFolder });
            await this.refreshStagedFiles(webviewView);
            await this.handleGetGitStatus(webviewView);
        }
        catch (error) {
            this.handleError(error, webviewView, "從 Stage 區移除檔案失敗");
        }
    }
    async handleStageAll(webviewView) {
        try {
            await execPromise(`git add --all "*.java"`, { cwd: workspaceFolder });
            await this.refreshStagedFiles(webviewView);
            await this.handleGetGitStatus(webviewView);
        }
        catch (error) {
            this.handleError(error, webviewView, "批量 staging 失敗");
        }
    }
    async handleUnstageAll(webviewView) {
        try {
            await execPromise(`git reset -- "*.java"`, { cwd: workspaceFolder });
            await this.refreshStagedFiles(webviewView);
            await this.handleGetGitStatus(webviewView);
        }
        catch (error) {
            this.handleError(error, webviewView, "批量 unstaging 失敗");
        }
    }
    async handleShowDiff(filePath) {
        if (!filePath.endsWith(".java")) {
            vscode.window.showInformationMessage(`只能顯示 Java 檔案的差異：${filePath}`);
            return;
        }
        try {
            const fullPath = path.join(workspaceFolder, filePath);
            const document = await vscode.workspace.openTextDocument(fullPath);
            await vscode.window.showTextDocument(document);
            await vscode.commands.executeCommand("git.openChange", vscode.Uri.file(fullPath));
        }
        catch (error) {
            this.handleError(error, null, "顯示檔案差異失敗");
        }
    }
    async handleGenerateCommit(webviewView) {
        try {
            const { stdout: stagedFiles } = await execPromise(`git diff --cached --name-only -- "*.java"`, { cwd: workspaceFolder });
            const javaFiles = stagedFiles.split("\n").filter(file => file.trim() && file.endsWith(".java"));
            if (javaFiles.length === 0) {
                webviewView.webview.postMessage({
                    command: "updateCommit",
                    data: this._language === "zh" ? "沒有 Java 檔案被加入到 Stage 區 😞" : "No Java files staged 😞"
                });
                return;
            }
            const { stdout: diffInfo } = await execPromise(`git diff --cached -- "*.java"`, { cwd: workspaceFolder });
            this._cachedDiffInfo = diffInfo;
            const commitMessage = await this.getCommitMessage(diffInfo);
            webviewView.webview.postMessage({
                command: "updateCommit",
                data: commitMessage
            });
        }
        catch (error) {
            this.handleError(error, webviewView, "生成 Commit Message 失敗");
        }
    }
    async getCommitMessage(diffInfo) {
        if (!diffInfo.trim())
            return this._language === "zh" ? "沒有變更可生成訊息 📭" : "No changes to generate message 📭";
        try {
            const response = await fetch(`${API_BASE_URL}/getCommitMessage`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ diffInfo, language: this._language })
            });
            return response.ok ? await response.text() : `Request failed: ${response.status}`;
        }
        catch (error) {
            return this._language === "zh" ? `後端連接失敗: ${getErrorMessage(error)} 🚫` : `Backend connection failed: ${getErrorMessage(error)} 🚫`;
        }
    }
    handleError(error, webviewView, prefix) {
        const errorMessage = getErrorMessage(error);
        console.error(`${prefix}:`, error);
        vscode.window.showErrorMessage(`${prefix}: ${errorMessage}`);
        if (webviewView) {
            webviewView.webview.postMessage({
                command: "updateStatus",
                data: `Error: ${errorMessage}`
            });
        }
    }
}
function getErrorMessage(error) {
    if (error instanceof Error)
        return error.message;
    if (typeof error === "string")
        return error;
    if (error && typeof error === "object" && "toString" in error)
        return error.toString();
    return "未知錯誤";
}
//# sourceMappingURL=extension.js.map