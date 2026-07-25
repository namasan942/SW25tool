import { FormEvent, useEffect, useRef, useState } from 'react';
import { sendChat } from '../socket';
import { useSession } from '../store';

export function ChatPanel() {
  const chat = useSession((s) => s.room?.chat ?? []);
  const [text, setText] = useState('');
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [chat.length]);

  async function submit(e?: FormEvent) {
    e?.preventDefault();
    const value = text.trim();
    if (!value) return;
    setText('');
    try {
      await sendChat(value);
    } catch (err) {
      setText(value);
      console.error(err);
    }
  }

  return (
    <aside className="chat-dock">
      <div className="dock-tabs">
        <button className="active" type="button">
          チャット
        </button>
      </div>
      <div className="chat-log" ref={logRef}>
        {chat.map((msg) => (
          <div key={msg.id} className={`chat-msg ${msg.kind}`}>
            {msg.kind === 'system' ? (
              <span>{msg.text}</span>
            ) : (
              <>
                <span className="who">{msg.userName}</span>
                {msg.kind === 'dice' ? (
                  <span>
                    <span className="dice-total">{msg.dice?.total}</span> {msg.text}
                  </span>
                ) : (
                  <span>{msg.text}</span>
                )}
              </>
            )}
          </div>
        ))}
      </div>
      <div className="chat-compose">
        <form onSubmit={submit}>
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="発言 or 2d6+5 命中"
            autoComplete="off"
          />
          <button className="primary" type="submit">
            送信
          </button>
        </form>
      </div>
    </aside>
  );
}
