# Notebook Auto Reveal 1.0.2

1.0.2: searching no longer moves focus out of the search box.

修正 1.0.0 啟動錯誤：`@electron/remote is disabled for this WebContents`。

## 安裝更新

1. Joplin → Tools → Options → Plugins → 齒輪 → Install from file。
2. 選 `local.brent.notebook-auto-reveal.jpl`。Plugin ID 跟舊版相同，會更新現有 plugin。
3. 完全退出 Joplin，包括系統匣，再重新開啟。
4. 確認 plugin 已啟用、左邊 notebook sidebar 已顯示。

照舊用 **Ctrl+P → `@keyword` → Enter／點選 notebook**，不用改快捷鍵。

## 新版做法

只用 Joplin plugin API，移除 Electron remote、React fiber、主視窗注入。

- 用 `workspace.selectedFolder()` 每 250 ms 偵測 notebook 改變，包括空 notebook。
- 配合 `workspace.onNoteSelectionChange()` 即時檢查；只有 notebook ID 改變先會定位。
- 等 120 ms 再執行 `focusElementSideBar`；300 ms 後補一次，處理較遲完成的 sidebar 更新。
- 每次定位前重查 notebook ID，快速連續跳轉時取消舊目標。
- 保留原生 Go to Anything，原本的搜尋、選取、展開上層 notebook 全部交給 Joplin。
- 不修改筆記、資料庫、同步設定或快捷鍵。

## 行為差異及限制

新版監察 notebook 選取變化，並非直接攔截 Ctrl+P 確認。因此在其他途徑切換 notebook，或搜尋筆記時連帶切換其 notebook，也會定位 sidebar。同 notebook 內切換普通筆記，不會額外定位。

**重選同一個 notebook 不會再定位**（搜尋同樣會清空筆記選取，公開 API 分唔到兩者）。此時 Ctrl+Shift+S 仍可用。Sidebar 必須已顯示；捲動位置由 Joplin 決定，未必置中。

10 項模擬測試通過；尚未完成實際 Joplin 安裝後驗收。新版已移除日誌中失敗的 remote 呼叫，但不聲稱所有使用情境均已實機驗證。

## 驗收

- 從 A notebook 搜尋並選中遠處 B notebook。
- 從另一 notebook 搜尋並選中空 notebook。
- 收起上層 notebook，再搜尋選中子 notebook。
- 快速切換 notebook，確認最後定位到新目標。
- 同 notebook 內切換筆記，確認沒有額外跳去 sidebar。

新版成功啟動後，Joplin 日誌會顯示：`[Notebook Auto Reveal] 1.0.2 started (plugin API).`

## 測試及重建

```powershell
node --test test.cjs
tar --format=ustar -cf local.brent.notebook-auto-reveal.jpl manifest.json index.js
```

`.jpl` 是 tar 封裝，根目錄只有 `manifest.json`、`index.js`。
