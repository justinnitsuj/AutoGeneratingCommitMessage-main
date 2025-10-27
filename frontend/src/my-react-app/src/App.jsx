import { useState, useEffect, useMemo } from 'react';
import './App.css';

const translations = {
  en: {
    sourceControl: "Source Control 🌟",
    stagedChanges: "Staged Changes 📦",
    changes: "Changes 🔍",
    commitMessagePlaceholder: "Message (press Ctrl+Enter to commit) ✍️",
    commit: "Commit ✅",
    noStagedChanges: "No staged changes 😴",
    noChanges: "No changes 🛑",
    commitMessageGeneration: "Commit Message Generator 🚀",
    noCommitMessage: "No Commit Message Generated Yet 🤔",
    generateCommitMessage: "Generate Commit Message ✨",
    whyModify: "Why Modify ❓",
    whyContent: "Show the reasons and explanations for the modification... 📝",
    refresh: "Refresh 🔄",
    commitAction: "Commit ✓",
    moreOptions: "More Options ⋯",
    stage: "Stage ➕",
    unstage: "Unstage ➖",
    showDiff: "Show Diff 👀"
  },
  zh: {
    sourceControl: "源代碼控制 🌟",
    stagedChanges: "已暫存的更改 📦",
    changes: "更改 🔍",
    commitMessagePlaceholder: "提交信息 (按 Ctrl+Enter 提交) ✍️",
    commit: "提交 ✅",
    noStagedChanges: "沒有已暫存的更改 😴",
    noChanges: "沒有更改 🛑",
    commitMessageGeneration: "提交信息生成 🚀",
    noCommitMessage: "尚未生成提交信息 🤔",
    generateCommitMessage: "生成提交信息 ✨",
    whyModify: "為何修改 ❓",
    whyContent: "顯示修改的原因和說明... 📝",
    refresh: "刷新 🔄",
    commitAction: "提交 ✓",
    moreOptions: "更多選項 ⋯",
    stage: "➕",
    unstage: "➖",
    showDiff: "👀"
  }
};

function App() {
  const [language, setLanguage] = useState('zh');
  const [gitStatus, setGitStatus] = useState([]);
  const [stagedFiles, setStagedFiles] = useState([]);
  const [unstagedFiles, setUnstagedFiles] = useState([]);
  const [selectedStagedFile, setSelectedStagedFile] = useState('');
  const [selectedUnstagedFile, setSelectedUnstagedFile] = useState('');
  const [loading, setLoading] = useState(false);
  const [commitMessage, setCommitMessage] = useState('');

  const [sourceControlOpen, setSourceControlOpen] = useState(true);
  const [stagedOpen, setStagedOpen] = useState(true);
  const [changesOpen, setChangesOpen] = useState(true);
  const [commitMessageOpen, setCommitMessageOpen] = useState(true);
  const [whyOpen, setWhyOpen] = useState(true);

  const t = translations[language];
  const vscode = useMemo(() => typeof acquireVsCodeApi !== 'undefined' ? acquireVsCodeApi() : null, []);

  useEffect(() => {
    const messageHandler = (event) => {
      const message = event.data;
      switch (message.command) {
        case 'setThemeColors':
          document.documentElement.style.setProperty('--vscode-background', message.colors.background);
          document.documentElement.style.setProperty('--vscode-foreground', message.colors.foreground);
          document.documentElement.style.setProperty('--vscode-button-background', message.colors.buttonBackground);
          document.documentElement.style.setProperty('--vscode-button-hoverBackground', message.colors.buttonHover);
          document.documentElement.style.setProperty('--vscode-list-hoverBackground', message.colors.listHover);
          document.documentElement.style.setProperty('--vscode-list-activeSelectionBackground', message.colors.listSelected);
          document.documentElement.style.setProperty('--vscode-input-background', message.colors.inputBackground);
          document.documentElement.style.setProperty('--vscode-input-border', message.colors.inputBorder);
          break;
        case 'updateStatus':
          setGitStatus(message.data);
          setUnstagedFiles(message.data.map(item => `${item.status === 'M' ? '✏️' : item.status === 'A' ? '➕' : item.status === 'D' ? '🗑️' : '❓'} ${item.file}`));
          setLoading(false);
          break;
        case 'sendData':
          setStagedFiles(message.data);
          setLoading(false);
          break;
        case 'updateCommit':
          setCommitMessage(message.data);
          setLoading(false);
          break;
      }
    };

    window.addEventListener('message', messageHandler);
    initializeGitStatus();
    return () => window.removeEventListener('message', messageHandler);
  }, [language]);

  const initializeGitStatus = () => {
    setLoading(true);
    vscode && vscode.postMessage({ command: 'initStage' });
    vscode && vscode.postMessage({ command: 'getGitStatus' });
  };

  const fetchGitStatus = () => {
    setLoading(true);
    vscode && vscode.postMessage({ command: 'getGitStatus' });
  };

  const addToStage = (file) => {
    setLoading(true);
    const cleanFile = file.replace(/^[✏️➕🗑️❓]\s*/, '');
    vscode && vscode.postMessage({ command: 'addStage', file: cleanFile });
  };

  const removeFromStage = (file) => {
    setLoading(true);
    vscode && vscode.postMessage({ command: 'remove', file });
  };

  const showDiff = (file) => {
    const cleanFile = file.replace(/^[✏️➕🗑️❓]\s*/, '');
    vscode && vscode.postMessage({ command: 'showDiff', file: cleanFile });
  };

  const stageAll = () => {
    setLoading(true);
    vscode && vscode.postMessage({ command: 'stageAll' });
  };

  const unstageAll = () => {
    setLoading(true);
    vscode && vscode.postMessage({ command: 'unstageAll' });
  };

  const generateCommitMessage = () => {
    setLoading(true);
    setCommitMessage(t.noCommitMessage);
    vscode && vscode.postMessage({ command: 'generateCommit' });
  };

  const toggleLanguage = () => {
    const newLang = language === 'zh' ? 'en' : 'zh';
    setLanguage(newLang);
    vscode && vscode.postMessage({ command: 'setLanguage', language: newLang });
  };

  return (
    <div className="app-container">
      <div className="source-control-header">
        <div className="section-title" onClick={() => setSourceControlOpen(!sourceControlOpen)}>
          {sourceControlOpen ? <span className="section-icon">▼</span> : <span className="section-icon">▶</span>}
          <span>{t.sourceControl}</span>
        </div>
        <div className="actions">
          <button className="icon-button" onClick={fetchGitStatus} title={t.refresh}>{t.refresh}</button>
          <button className="icon-button" title={t.commitAction}>{t.commitAction}</button>
          <button className="icon-button" onClick={toggleLanguage} title={language === 'zh' ? 'Switch to English 🌐' : '切換到中文 🌐'}>🌐</button>
        </div>
      </div>

      {sourceControlOpen && (
        <>
          <div className="commit-input">
            <textarea
              placeholder={t.commitMessagePlaceholder}
              value={commitMessage}
              onChange={(e) => setCommitMessage(e.target.value)}
            ></textarea>
            <div className="commit-actions">
              <span>{t.commit}</span>
              <button className="commit-button">
                <span className="check-icon">✅</span> {t.commit}
              </button>
            </div>
          </div>

          <div className="git-section">
            <div className="section-header" onClick={() => setStagedOpen(!stagedOpen)}>
              {stagedOpen ? <span className="section-icon">▼</span> : <span className="section-icon">▶</span>}
              <span>{t.stagedChanges}</span>
              <div className="section-counters">
                <span className="counter">{stagedFiles.length}</span>
                <button className="action-button unstage-all" onClick={unstageAll} title={t.unstage}>{t.unstage}</button>
              </div>
            </div>

            {stagedOpen && (
              <div className="file-list">
                {stagedFiles.length > 0 ? (
                  stagedFiles.map((file, index) => (
                    <div
                      key={index}
                      className={`file-item ${selectedStagedFile === file ? 'selected' : ''}`}
                      onClick={() => {
                        setSelectedStagedFile(file);
                        showDiff(file);
                      }}
                    >
                      <span className="file-name">📄 {file}</span>
                      <div className="file-actions">
                        <button
                          className="action-button unstage"
                          onClick={(e) => {
                            e.stopPropagation();
                            removeFromStage(file);
                          }}
                          title={t.unstage}
                        >{t.unstage}</button>
                        <button
                          className="action-button diff"
                          onClick={(e) => {
                            e.stopPropagation();
                            showDiff(file);
                          }}
                          title={t.showDiff}
                        >{t.showDiff}</button>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="empty-message">{t.noStagedChanges}</div>
                )}
              </div>
            )}
          </div>

          <div className="git-section">
            <div className="section-header" onClick={() => setChangesOpen(!changesOpen)}>
              {changesOpen ? <span className="section-icon">▼</span> : <span className="section-icon">▶</span>}
              <span>{t.changes}</span>
              <div className="section-counters">
                <span className="counter">{unstagedFiles.length}</span>
                <button className="action-button stage-all" onClick={stageAll} title={t.stage}>{t.stage}</button>
              </div>
            </div>

            {changesOpen && (
              <div className="file-list">
                {unstagedFiles.length > 0 ? (
                  unstagedFiles.map((file, index) => (
                    <div
                      key={index}
                      className={`file-item ${selectedUnstagedFile === file ? 'selected' : ''}`}
                      onClick={() => setSelectedUnstagedFile(file)}
                    >
                      <span className="file-name">{file}</span>
                      <div className="file-actions">
                        <button
                          className="action-button stage"
                          onClick={(e) => {
                            e.stopPropagation();
                            addToStage(file);
                          }}
                          title={t.stage}
                        >{t.stage}</button>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="empty-message">{t.noChanges}</div>
                )}
              </div>
            )}
          </div>

          <div className="git-section">
            <div className="section-header" onClick={() => setCommitMessageOpen(!commitMessageOpen)}>
              {commitMessageOpen ? <span className="section-icon">▼</span> : <span className="section-icon">▶</span>}
              <span>{t.commitMessageGeneration}</span>
            </div>

            {commitMessageOpen && (
              <div className="commit-message-display">
                <div className="commit-message-content">
                  {commitMessage || t.noCommitMessage}
                </div>
                <div className="generate-button-container">
                  <button
                    className="generate-button"
                    onClick={generateCommitMessage}
                    disabled={loading || stagedFiles.length === 0}
                  >
                    {loading ? '生成中... ⏳' : t.generateCommitMessage}
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="git-section">
            <div className="section-header" onClick={() => setWhyOpen(!whyOpen)}>
              {whyOpen ? <span className="section-icon">▼</span> : <span className="section-icon">▶</span>}
              <span>{t.whyModify}</span>
            </div>

            {whyOpen && (
              <div className="section-content">
                {t.whyContent}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

export default App;