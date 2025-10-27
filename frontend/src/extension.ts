import * as vscode from "vscode";
import * as path from "path";
import * as fs from "fs";
import { exec } from "child_process";
import { promisify } from "util";

const execPromise = promisify(exec);

let workspaceFolder = "";
const API_BASE_URL = "http://localhost:8080";

export function activate(context: vscode.ExtensionContext) {
  const provider = new CodeManagerViewProvider(context);
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider("codeManagerView", provider)
  );
  context.subscriptions.push(
    vscode.workspace.onDidChangeWorkspaceFolders(() => updateWorkspaceFolder())
  );
}

function updateWorkspaceFolder() {
  if (vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders.length > 0) {
    workspaceFolder = vscode.workspace.workspaceFolders[0].uri.fsPath;
    console.log('Updated workspace folder to:', workspaceFolder);
  }
}

export function deactivate() {}

class CodeManagerViewProvider implements vscode.WebviewViewProvider {
  private _view?: vscode.WebviewView;
  private _cachedDiffInfo: string = "";
  private _language: string = "en"; // Default language

  constructor(private readonly context: vscode.ExtensionContext) {}

  public async resolveWebviewView(webviewView: vscode.WebviewView) {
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

  private updateThemeColors(webviewView: vscode.WebviewView) {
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

  private setupMessageListener(webviewView: vscode.WebviewView) {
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

  private async handleGetGitStatus(webviewView: vscode.WebviewView) {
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
    } catch (error) {
      this.handleError(error, webviewView, "Git 操作失敗");
    }
  }

  private async refreshStagedFiles(webviewView: vscode.WebviewView) {
    try {
      const { stdout } = await execPromise(`git diff --cached --name-only -- "*.java"`, { cwd: workspaceFolder });
      webviewView.webview.postMessage({
        command: "sendData",
        data: stdout.split('\n').filter(file => file.trim())
      });
    } catch (error) {
      this.handleError(error, webviewView, "刷新 Stage 區域失敗");
    }
  }

  private async handleInitStage(webviewView: vscode.WebviewView) {
    await this.refreshStagedFiles(webviewView);
  }

  private async handleAddStage(filePath: string, webviewView: vscode.WebviewView) {
    if (!filePath.endsWith(".java")) return;
    try {
      await execPromise(`git add "${filePath}"`, { cwd: workspaceFolder });
      await this.refreshStagedFiles(webviewView);
      await this.handleGetGitStatus(webviewView);
    } catch (error) {
      this.handleError(error, webviewView, "執行 git add 錯誤");
    }
  }

  private async handleRemoveFromStage(filePath: string, webviewView: vscode.WebviewView) {
    if (!filePath.endsWith(".java")) return;
    try {
      await execPromise(`git reset HEAD -- "${filePath}"`, { cwd: workspaceFolder });
      await this.refreshStagedFiles(webviewView);
      await this.handleGetGitStatus(webviewView);
    } catch (error) {
      this.handleError(error, webviewView, "從 Stage 區移除檔案失敗");
    }
  }

  private async handleStageAll(webviewView: vscode.WebviewView) {
    try {
      await execPromise(`git add --all "*.java"`, { cwd: workspaceFolder });
      await this.refreshStagedFiles(webviewView);
      await this.handleGetGitStatus(webviewView);
    } catch (error) {
      this.handleError(error, webviewView, "批量 staging 失敗");
    }
  }

  private async handleUnstageAll(webviewView: vscode.WebviewView) {
    try {
      await execPromise(`git reset -- "*.java"`, { cwd: workspaceFolder });
      await this.refreshStagedFiles(webviewView);
      await this.handleGetGitStatus(webviewView);
    } catch (error) {
      this.handleError(error, webviewView, "批量 unstaging 失敗");
    }
  }

  private async handleShowDiff(filePath: string) {
    if (!filePath.endsWith(".java")) {
      vscode.window.showInformationMessage(`只能顯示 Java 檔案的差異：${filePath}`);
      return;
    }
    try {
      const fullPath = path.join(workspaceFolder, filePath);
      const document = await vscode.workspace.openTextDocument(fullPath);
      await vscode.window.showTextDocument(document);
      await vscode.commands.executeCommand("git.openChange", vscode.Uri.file(fullPath));
    } catch (error) {
      this.handleError(error, null, "顯示檔案差異失敗");
    }
  }

  private async handleGenerateCommit(webviewView: vscode.WebviewView) {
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
    } catch (error) {
      this.handleError(error, webviewView, "生成 Commit Message 失敗");
    }
  }

  private async getCommitMessage(diffInfo: string): Promise<string> {
    if (!diffInfo.trim()) return this._language === "zh" ? "沒有變更可生成訊息 📭" : "No changes to generate message 📭";
    try {
      const response = await fetch(`${API_BASE_URL}/getCommitMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ diffInfo, language: this._language })
      });
      return response.ok ? await response.text() : `Request failed: ${response.status}`;
    } catch (error) {
      return this._language === "zh" ? `後端連接失敗: ${getErrorMessage(error)} 🚫` : `Backend connection failed: ${getErrorMessage(error)} 🚫`;
    }
  }

  private handleError(error: unknown, webviewView: vscode.WebviewView | null, prefix: string) {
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

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  if (error && typeof error === "object" && "toString" in error) return error.toString();
  return "未知錯誤";
}