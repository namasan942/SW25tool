import { useState } from 'react';
import { createRoom, joinRoom } from '../socket';
import { useSession } from '../store';

export function Lobby() {
  const enter = useSession((s) => s.enter);
  const [name, setName] = useState('');
  const [roomId, setRoomId] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function onCreate() {
    setBusy(true);
    setError('');
    try {
      const { room, user } = await createRoom(name || 'GM');
      enter(room, user);
    } catch (e) {
      setError(e instanceof Error ? e.message : '作成に失敗しました');
    } finally {
      setBusy(false);
    }
  }

  async function onJoin() {
    setBusy(true);
    setError('');
    try {
      const { room, user } = await joinRoom(roomId, name || 'プレイヤー');
      enter(room, user);
    } catch (e) {
      setError(e instanceof Error ? e.message : '参加に失敗しました');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="lobby">
      <div className="lobby-card">
        <h1>SW25tool</h1>
        <p className="tagline">ソード・ワールド2.5 オンラインセッション（チャット＋ヘックス戦闘）</p>

        <label htmlFor="name">表示名</label>
        <input
          id="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="なまえ"
          autoFocus
        />

        <label htmlFor="room">ルームID（参加時）</label>
        <input
          id="room"
          value={roomId}
          onChange={(e) => setRoomId(e.target.value.toUpperCase())}
          placeholder="例: A1B2C3"
          spellCheck={false}
        />

        <div className="lobby-actions">
          <button className="primary" disabled={busy} onClick={onCreate}>
            ルームを作成（GM）
          </button>
          <button disabled={busy || !roomId.trim()} onClick={onJoin}>
            ルームに参加
          </button>
        </div>

        {error ? <div className="lobby-error">{error}</div> : null}
      </div>
    </div>
  );
}
