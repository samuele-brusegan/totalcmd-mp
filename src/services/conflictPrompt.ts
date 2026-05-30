import { useUIStore } from '../stores/uiStore';
import type { ConflictItem, ResolutionMap } from './conflicts';
import type { TransferMode } from './transfer';

/** Open the conflict-resolution dialog and resolve with the user's choices,
 *  or null if they cancelled. Designed to be passed as the `askResolutions`
 *  callback of `copyOrMove`. */
export function promptConflicts(
  mode: TransferMode,
  allowRename: boolean
): (conflicts: ConflictItem[]) => Promise<ResolutionMap | null> {
  return (conflicts) =>
    new Promise((resolve) => {
      useUIStore.getState().openDialog('conflict', {
        conflicts,
        mode,
        allowRename,
        onResolve: (resolutions: ResolutionMap) => resolve(resolutions),
        onCancel: () => resolve(null),
      });
    });
}
