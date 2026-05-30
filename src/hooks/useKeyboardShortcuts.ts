import { useEffect } from 'react';
import { usePanelStore } from '../stores/panelStore';
import { useUIStore } from '../stores/uiStore';
import { useGitStore } from '../stores/gitStore';
import { deleteItems, trashItems } from '../services/localFs';
import { copyOrMove } from '../services/transfer';
import { promptConflicts } from '../services/conflictPrompt';
import { useUndoStore } from '../stores/undoStore';
import { useSettingsStore } from '../stores/settingsStore';
import { useBookmarkStore } from '../stores/bookmarkStore';
import { useKeymapStore, comboFromEvent, type ActionId } from '../stores/keymapStore';

export function useKeyboardShortcuts() {
  // Re-bind the listener whenever the user changes their keymap.
  const bindings = useKeymapStore((s) => s.bindings);

  useEffect(() => {
    // Reverse lookup: combo -> action.
    const comboToAction = new Map<string, ActionId>();
    (Object.keys(bindings) as ActionId[]).forEach((id) => {
      comboToAction.set(bindings[id], id);
    });

    const run = async (action: ActionId) => {
      const store = usePanelStore.getState();
      const ui = useUIStore.getState();
      const activeSide = store.activeSide;
      const getActiveTab = store.getActiveTab;
      const getSelectedPaths = store.getSelectedPaths;
      const getOtherSide = store.getOtherSide;
      const refreshPanel = store.refreshPanel;
      const openDialog = ui.openDialog;

      switch (action) {
        case 'switchPanel':
          store.toggleActiveSide();
          break;
        case 'toggleFullscreen':
          ui.toggleFullscreen();
          break;
        case 'selectAll':
          store.selectAll(activeSide);
          break;
        case 'undo':
          try {
            const status = await useUndoStore.getState().undo();
            if (status) await Promise.all([refreshPanel('left'), refreshPanel('right')]);
          } catch (err) {
            console.error('Undo failed:', err);
            alert(`Undo failed: ${err}`);
          }
          break;
        case 'setTags': {
          const tab = getActiveTab(activeSide);
          const paths = getSelectedPaths(activeSide);
          if (tab && !tab.isRemote && !tab.archivePath && paths.length > 0) {
            openDialog('tags', { paths });
          }
          break;
        }
        case 'diskUsage': {
          const tab = getActiveTab(activeSide);
          if (tab && !tab.isRemote && !tab.archivePath) {
            openDialog('disk-usage', { path: tab.currentPath });
          }
          break;
        }
        case 'toggleTree':
          ui.toggleTree();
          break;
        case 'commandPalette':
          openDialog('command-palette');
          break;
        case 'bookmarkDir': {
          const tab = getActiveTab(activeSide);
          if (tab && !tab.isRemote) useBookmarkStore.getState().toggleBookmark(tab.currentPath);
          break;
        }
        case 'historyBack':
          store.navigateBack(activeSide);
          break;
        case 'historyForward':
          store.navigateForward(activeSide);
          break;
        case 'newTab': {
          const tab = getActiveTab(activeSide);
          store.addTab(activeSide, tab?.currentPath || '/');
          if (tab) store.loadDirectory(activeSide, tab.currentPath);
          break;
        }
        case 'closeTab':
          store.closeTab(activeSide, store[activeSide].activeTabIndex);
          break;
        case 'quickFilter':
          openDialog('quick-filter');
          break;
        case 'connectionManager':
          openDialog('connection-manager');
          break;
        case 'searchFiles':
          openDialog('search');
          break;
        case 'quickConnect':
          openDialog('quick-connect');
          break;
        case 'gitPanel':
          useGitStore.getState().togglePanel();
          break;
        case 'multiRename': {
          const tab = getActiveTab(activeSide);
          if (tab && tab.selectedFiles.size > 0) {
            openDialog('multi-rename', { paths: Array.from(tab.selectedFiles) });
          }
          break;
        }
        case 'invertSelection':
          store.invertSelection(activeSide);
          break;
        case 'driveLeft':
          openDialog('drive-selector', { side: 'left' });
          break;
        case 'driveRight':
          openDialog('drive-selector', { side: 'right' });
          break;
        case 'pack': {
          const sourceTab = getActiveTab(activeSide);
          const otherSide = getOtherSide();
          const destTab = getActiveTab(otherSide);
          const sources = getSelectedPaths(activeSide);
          if (
            sources.length > 0 && sourceTab && !sourceTab.isRemote && !sourceTab.archivePath &&
            destTab && !destTab.isRemote && !destTab.archivePath
          ) {
            openDialog('pack', { sources, destDir: destTab.currentPath, destSide: otherSide });
          }
          break;
        }
        case 'help':
          openDialog('help');
          break;
        case 'refresh':
          refreshPanel(activeSide);
          break;
        case 'view': {
          const tab = getActiveTab(activeSide);
          const file = tab?.files[tab.cursorIndex];
          if (tab && file && !file.isDirectory) {
            if (tab.isRemote && tab.connectionId) {
              try {
                const { prepareRemoteForEdit } = await import('../services/editor');
                const session = await prepareRemoteForEdit(tab.connectionId, file.path);
                openDialog('file-viewer', { path: session.localPath, displayName: file.name });
              } catch (err) {
                console.error('Remote view failed:', err);
              }
            } else {
              openDialog('file-viewer', { path: file.path });
            }
          }
          break;
        }
        case 'diff': {
          const tab = getActiveTab(activeSide);
          const sel = getSelectedPaths(activeSide);
          if (tab && !tab.isRemote && !tab.archivePath && sel.length === 2) {
            openDialog('diff', { pathA: sel[0], pathB: sel[1] });
          }
          break;
        }
        case 'edit': {
          const tab = getActiveTab(activeSide);
          const file = tab?.files[tab.cursorIndex];
          if (tab && file && !file.isDirectory) {
            try {
              const { openEditor } = await import('../services/editorLauncher');
              await openEditor({
                filePath: file.path,
                displayName: file.name,
                remote: tab.isRemote && tab.connectionId
                  ? { connectionId: tab.connectionId, remotePath: file.path }
                  : undefined,
              });
            } catch (err) {
              console.error('Open editor failed:', err);
            }
          }
          break;
        }
        case 'copy': {
          const sources = getSelectedPaths(activeSide);
          const sourceTab = getActiveTab(activeSide);
          const otherSide = getOtherSide();
          const destTab = getActiveTab(otherSide);
          if (sources.length > 0 && sourceTab && destTab) {
            try {
              if (sourceTab.archivePath && !destTab.isRemote && !destTab.archivePath) {
                const { archiveExtract } = await import('../services/archive');
                await archiveExtract(sourceTab.archivePath, sources, destTab.currentPath);
                await refreshPanel(otherSide);
                break;
              }
              const allowRename = !sourceTab.isRemote && !destTab.isRemote;
              await copyOrMove(
                { sourceTab, sourcePaths: sources, destTab, destDir: destTab.currentPath },
                'copy',
                promptConflicts('copy', allowRename)
              );
              await refreshPanel(otherSide);
            } catch (err) {
              console.error('Copy failed:', err);
              alert(`Copy failed: ${err}`);
            }
          }
          break;
        }
        case 'move': {
          const sources = getSelectedPaths(activeSide);
          const sourceTab = getActiveTab(activeSide);
          const otherSide = getOtherSide();
          const destTab = getActiveTab(otherSide);
          if (sources.length > 0 && sourceTab && destTab) {
            try {
              const allowRename = !sourceTab.isRemote && !destTab.isRemote;
              await copyOrMove(
                { sourceTab, sourcePaths: sources, destTab, destDir: destTab.currentPath },
                'move',
                promptConflicts('move', allowRename)
              );
              if (!sourceTab.isRemote && !destTab.isRemote) {
                const movedPaths = sources.map(
                  (p) => `${destTab.currentPath.replace(/\/$/, '')}/${p.split('/').pop()}`
                );
                useUndoStore
                  .getState()
                  .pushMove(movedPaths, sourceTab.currentPath, `Move ${sources.length} item(s)`);
              }
              await Promise.all([refreshPanel(activeSide), refreshPanel(otherSide)]);
            } catch (err) {
              console.error('Move failed:', err);
            }
          }
          break;
        }
        case 'rename': {
          const tab = getActiveTab(activeSide);
          if (tab && tab.files[tab.cursorIndex]) {
            openDialog('rename', { path: tab.files[tab.cursorIndex].path });
          }
          break;
        }
        case 'mkdir':
          openDialog('mkdir');
          break;
        case 'properties': {
          const tab = getActiveTab(activeSide);
          const file = tab?.files[tab.cursorIndex];
          if (tab && file && !tab.isRemote && !tab.archivePath) {
            openDialog('properties', { path: file.path });
          }
          break;
        }
        case 'deleteItems': {
          const sources = getSelectedPaths(activeSide);
          const tab = getActiveTab(activeSide);
          if (sources.length > 0) {
            const isRemote = Boolean(tab?.isRemote);
            const useTrash = useSettingsStore.getState().useTrash && !isRemote;
            const names = sources.map((p) => p.split('/').pop()).join(', ');
            const verb = useTrash ? 'Move to trash' : 'Delete';
            openDialog('delete-confirm', {
              paths: sources,
              message: `${verb} ${sources.length} item(s)?\n${names}`,
              onConfirm: async () => {
                if (useTrash) {
                  const handles = await trashItems(sources);
                  useUndoStore.getState().pushTrash(handles, `Trash ${sources.length} item(s)`);
                } else {
                  await deleteItems(sources);
                }
                await refreshPanel(activeSide);
              },
            });
          }
          break;
        }
      }
    };

    const handleKeyDown = async (e: KeyboardEvent) => {
      if (useUIStore.getState().activeDialog) return;

      const combo = comboFromEvent(e);
      if (!combo) return;

      // Non-remappable: Ctrl+1…0 jump to bookmark slots.
      if (e.ctrlKey && !e.shiftKey && !e.altKey && /^[0-9]$/.test(e.key)) {
        e.preventDefault();
        const slot = e.key === '0' ? 9 : parseInt(e.key, 10) - 1;
        const bm = useBookmarkStore.getState().bookmarks[slot];
        if (bm) {
          const store = usePanelStore.getState();
          const tab = store.getActiveTab(store.activeSide);
          if (tab?.isRemote) store.addTab(store.activeSide, bm.path);
          store.loadDirectory(store.activeSide, bm.path);
        }
        return;
      }

      // The Delete key is a fixed alias for the delete action.
      let action = comboToAction.get(combo);
      if (!action && combo === 'Delete') action = 'deleteItems';
      if (!action) return;

      e.preventDefault();
      await run(action);
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [bindings]);
}
