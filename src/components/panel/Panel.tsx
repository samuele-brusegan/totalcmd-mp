import { TabBar } from './TabBar';
import { PathBar } from './PathBar';
import { FileListHeader } from './FileListHeader';
import { FileList } from './FileList';
import { DirTree } from './DirTree';
import { usePanelStore } from '../../stores/panelStore';
import { useUIStore } from '../../stores/uiStore';
import type { PanelSide } from '../../types';

interface PanelProps {
  side: PanelSide;
}

export function Panel({ side }: PanelProps) {
  const activeSide = usePanelStore((s) => s.activeSide);
  const treeVisible = useUIStore((s) => s.treeVisible);
  const isActive = activeSide === side;

  return (
    <div
      className={`flex flex-col h-full bg-[var(--color-bg-primary)] ${
        isActive ? 'ring-1 ring-[var(--color-accent)] ring-inset' : ''
      }`}
    >
      <TabBar side={side} />
      <PathBar side={side} />
      <FileListHeader side={side} />
      <div className="flex flex-1 min-h-0">
        {treeVisible && <DirTree side={side} />}
        <div className="flex-1 min-w-0 flex flex-col">
          <FileList side={side} />
        </div>
      </div>
    </div>
  );
}
