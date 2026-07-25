import { useMemo, useState } from 'react';
import type { CombatUnit, UnitSide } from '@shared/types';
import { parseYtsheetToUnit } from '@shared/ytsheet';
import { addUnit, nextTurn, removeUnit, updateUnit } from '../socket';
import { useIsGm, useSession } from '../store';

export function LeftDock() {
  const room = useSession((s) => s.room);
  const me = useSession((s) => s.me);
  const tab = useSession((s) => s.leftTab);
  const setLeftTab = useSession((s) => s.setLeftTab);
  const selectedUnitId = useSession((s) => s.selectedUnitId);
  const detailUnitId = useSession((s) => s.detailUnitId);
  const selectUnit = useSession((s) => s.selectUnit);
  const closeDetail = useSession((s) => s.closeDetail);
  const isGm = useIsGm();

  const units = room?.combat.units ?? [];
  const turnOrder = room?.combat.turnOrder ?? [];
  const activeId = turnOrder[room?.combat.activeIndex ?? 0];
  const detailUnit = units.find((u) => u.id === detailUnitId) ?? null;

  const ordered = useMemo(() => {
    const byId = new Map(units.map((u) => [u.id, u]));
    const list = turnOrder.map((id) => byId.get(id)).filter(Boolean) as CombatUnit[];
    for (const u of units) {
      if (!turnOrder.includes(u.id)) list.push(u);
    }
    return list;
  }, [units, turnOrder]);

  return (
    <aside className="left-dock">
      <div className="dock-tabs">
        <button type="button" className={tab === 'units' ? 'active' : ''} onClick={() => setLeftTab('units')}>
          コマ
        </button>
        <button type="button" className={tab === 'import' ? 'active' : ''} onClick={() => setLeftTab('import')}>
          読込
        </button>
        <button type="button" className={tab === 'combat' ? 'active' : ''} onClick={() => setLeftTab('combat')}>
          戦闘
        </button>
      </div>
      <div className="dock-body">
        {tab === 'units' ? (
          detailUnit ? (
            <UnitDetail unit={detailUnit} isGm={isGm} meId={me?.id} onBack={closeDetail} />
          ) : (
            <UnitsTab
              ordered={ordered}
              activeId={activeId}
              selectedUnitId={selectedUnitId}
              selectUnit={selectUnit}
            />
          )
        ) : null}
        {tab === 'import' ? <ImportTab isGm={isGm} meId={me?.id} colorIndex={units.length} /> : null}
        {tab === 'combat' ? <CombatTab isGm={isGm} ordered={ordered} activeId={activeId} /> : null}
      </div>
    </aside>
  );
}

function UnitsTab({
  ordered,
  activeId,
  selectedUnitId,
  selectUnit,
}: {
  ordered: CombatUnit[];
  activeId?: string;
  selectedUnitId: string | null;
  selectUnit: (id: string | null) => void;
}) {
  return (
    <div>
      <p className="section-title">ユニット一覧</p>
      <p className="muted">未配置を選んでマップをクリックで配置。配置済みはマップ上のコマをクリックで詳細。</p>
      {ordered.length === 0 ? <p className="muted">「読込」からゆとシートURLで追加してください</p> : null}
      {ordered.map((u) => (
        <div
          key={u.id}
          className={`unit-card${selectedUnitId === u.id ? ' selected' : ''}${activeId === u.id ? ' active-turn' : ''}`}
          onClick={() => selectUnit(u.id)}
        >
          <div className="name-row">
            <span className="swatch" style={{ background: u.color }} />
            <span className="name">{u.name}</span>
            <span className="muted">{u.placed ? '配置済' : '未配置'}</span>
          </div>
          <div className="stat-row">
            <span className="chip">
              HP {u.hp}/{u.hpMax}
            </span>
            <span className="chip">
              MP {u.mp}/{u.mpMax}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}

function UnitDetail({
  unit,
  isGm,
  meId,
  onBack,
}: {
  unit: CombatUnit;
  isGm: boolean;
  meId?: string;
  onBack: () => void;
}) {
  const canEdit = isGm || unit.ownerUserId === meId;

  async function setNum(field: keyof CombatUnit, value: number) {
    if (!canEdit) return;
    await updateUnit(unit.id, { [field]: value } as Partial<CombatUnit>);
  }

  return (
    <div className="stack">
      <div className="row">
        <button type="button" className="ghost" onClick={onBack}>
          ← 一覧
        </button>
      </div>
      <div className="name-row" style={{ marginBottom: '0.5rem' }}>
        <span className="swatch" style={{ background: unit.color }} />
        <span className="name" style={{ fontSize: '1.05rem' }}>
          {unit.name}
        </span>
      </div>
      <div className="field-grid">
        <label>
          HP
          <input
            type="number"
            value={unit.hp}
            disabled={!canEdit}
            onChange={(e) => void setNum('hp', Number(e.target.value))}
          />
        </label>
        <label>
          MP
          <input
            type="number"
            value={unit.mp}
            disabled={!canEdit}
            onChange={(e) => void setNum('mp', Number(e.target.value))}
          />
        </label>
        <label>
          防護点
          <input
            type="number"
            value={unit.defense}
            disabled={!canEdit}
            onChange={(e) => void setNum('defense', Number(e.target.value))}
          />
        </label>
        <label>
          回避
          <input
            type="number"
            value={unit.evasion}
            disabled={!canEdit}
            onChange={(e) => void setNum('evasion', Number(e.target.value))}
          />
        </label>
        <label>
          移動力(m)
          <input
            type="number"
            value={unit.mobility}
            disabled={!canEdit}
            onChange={(e) => void setNum('mobility', Number(e.target.value))}
          />
        </label>
        <label>
          制限/全力
          <input
            type="text"
            value={`${unit.mobilityLimited} / ${unit.mobilityFull}`}
            disabled
          />
        </label>
      </div>
      <p className="muted">
        {unit.placed ? 'マップ上 — ドラッグで移動' : '未配置'}
        {unit.note ? `｜${unit.note}` : ''}
      </p>
      <button
        className="danger"
        type="button"
        disabled={!canEdit}
        onClick={() => void removeUnit(unit.id)}
      >
        削除
      </button>
    </div>
  );
}

function ImportTab({ isGm, meId, colorIndex }: { isGm: boolean; meId?: string; colorIndex: number }) {
  const setLeftTab = useSession((s) => s.setLeftTab);
  const selectUnit = useSession((s) => s.selectUnit);
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const [manual, setManual] = useState({
    name: '',
    hp: 30,
    mp: 10,
    defense: 0,
    evasion: 0,
    mobility: 12,
    side: 'enemy' as UnitSide,
  });

  async function afterAdd(unit: CombatUnit) {
    selectUnit(unit.id);
    setLeftTab('units');
  }

  async function importUrl() {
    setBusy(true);
    setError('');
    try {
      const res = await fetch(`/api/ytsheet?url=${encodeURIComponent(url)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? '取得失敗');
      const draft = parseYtsheetToUnit(data, { id: 'tmp', ownerUserId: meId, colorIndex });
      const { id: ignoredId, ...rest } = draft;
      void ignoredId;
      const unit = await addUnit(rest);
      setUrl('');
      await afterAdd(unit);
    } catch (e) {
      setError(e instanceof Error ? e.message : '取得失敗');
    } finally {
      setBusy(false);
    }
  }

  async function addManual() {
    if (!manual.name.trim()) {
      setError('名前を入力してください');
      return;
    }
    if (manual.side === 'enemy' && !isGm) {
      setError('敵の追加はGMのみです');
      return;
    }
    setError('');
    const unit = await addUnit({
      name: manual.name.trim(),
      ownerUserId: manual.side === 'pc' ? meId : undefined,
      side: manual.side,
      q: 0,
      r: 0,
      placed: false,
      hp: manual.hp,
      hpMax: manual.hp,
      mp: manual.mp,
      mpMax: manual.mp,
      defense: manual.defense,
      evasion: manual.evasion,
      mobility: manual.mobility,
      mobilityLimited: Math.min(3, manual.mobility),
      mobilityFull: manual.mobility * 3,
      initiative: 0,
      color: manual.side === 'enemy' ? '#ef5350' : '#4fc3f7',
      source: 'manual',
    });
    await afterAdd(unit);
  }

  return (
    <div className="stack">
      <p className="section-title">ゆとシート URL</p>
      <p className="muted">公開中のキャラシートURLを入力（サーバーが <code>&mode=json</code> を付与して取得）</p>
      <input
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        placeholder="https://yutorize.work/ytsheet/sw2.5/?id=..."
        onKeyDown={(e) => {
          if (e.key === 'Enter' && url.trim()) void importUrl();
        }}
      />
      <button className="primary" type="button" disabled={busy || !url.trim()} onClick={() => void importUrl()}>
        URLから読み込む
      </button>

      <p className="section-title">手動追加</p>
      <div className="field-grid">
        <label style={{ gridColumn: '1 / -1' }}>
          名前
          <input value={manual.name} onChange={(e) => setManual({ ...manual, name: e.target.value })} />
        </label>
        <label>
          種別
          <select
            value={manual.side}
            onChange={(e) => setManual({ ...manual, side: e.target.value as UnitSide })}
          >
            <option value="pc">PC</option>
            <option value="enemy">敵</option>
            <option value="neutral">中立</option>
          </select>
        </label>
        <label>
          HP
          <input type="number" value={manual.hp} onChange={(e) => setManual({ ...manual, hp: Number(e.target.value) })} />
        </label>
        <label>
          MP
          <input type="number" value={manual.mp} onChange={(e) => setManual({ ...manual, mp: Number(e.target.value) })} />
        </label>
        <label>
          防護
          <input
            type="number"
            value={manual.defense}
            onChange={(e) => setManual({ ...manual, defense: Number(e.target.value) })}
          />
        </label>
        <label>
          移動(m)
          <input
            type="number"
            value={manual.mobility}
            onChange={(e) => setManual({ ...manual, mobility: Number(e.target.value) })}
          />
        </label>
      </div>
      <button type="button" onClick={() => void addManual()}>
        追加
      </button>

      {error ? <p className="lobby-error">{error}</p> : null}
    </div>
  );
}

function CombatTab({
  isGm,
  ordered,
  activeId,
}: {
  isGm: boolean;
  ordered: CombatUnit[];
  activeId?: string;
}) {
  return (
    <div className="stack">
      <p className="section-title">手番</p>
      <div className="row">
        <button className="primary" type="button" disabled={!isGm} onClick={() => void nextTurn()}>
          次の手番
        </button>
      </div>
      {!isGm ? <p className="muted">手番操作はGMのみ</p> : null}
      <ol style={{ margin: 0, paddingLeft: '1.2rem' }}>
        {ordered.map((u, i) => (
          <li key={u.id} style={{ marginBottom: '0.35rem', opacity: activeId === u.id ? 1 : 0.75 }}>
            <strong>{u.name}</strong>
            {activeId === u.id ? <span style={{ color: 'var(--dice)' }}> ◀</span> : null}
            <span className="muted"> #{i + 1}</span>
          </li>
        ))}
      </ol>
      <p className="muted">先制は陣営単位です。手番順は一覧の並びをそのまま使います。</p>
    </div>
  );
}
