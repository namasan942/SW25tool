import { useEffect } from 'react';
import { useSession } from '../store';
import { ChatPanel } from './ChatPanel';
import { HexMap } from './HexMap';
import { LeftDock } from './LeftDock';

export function Session() {
  const room = useSession((s) => s.room)!;
  const me = useSession((s) => s.me)!;
  const bindSocket = useSession((s) => s.bindSocket);
  const leave = useSession((s) => s.leave);

  useEffect(() => bindSocket(), [bindSocket]);

  function copyRoomId() {
    void navigator.clipboard.writeText(room.roomId);
  }

  return (
    <div className="session">
      <header className="topbar">
        <span className="brand">SW25tool</span>
        <button type="button" className="room-code ghost" onClick={copyRoomId} title="クリックでコピー">
          ROOM {room.roomId}
        </button>
        <span className="meta">
          {me.name}（{me.role === 'gm' ? 'GM' : 'PL'}）／ {room.users.length}人
        </span>
        <span className="spacer" />
        <button type="button" className="ghost" onClick={leave}>
          退出
        </button>
      </header>
      <div className="workspace">
        <LeftDock />
        <HexMap />
        <ChatPanel />
      </div>
    </div>
  );
}
