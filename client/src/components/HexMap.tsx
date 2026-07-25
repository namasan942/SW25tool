import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { CombatUnit } from '@shared/types';
import {
  axialToPixel,
  hexPolygonPoints,
  hexesFromMeters,
  hexesInRange,
  offsetToAxial,
  pixelToAxial,
} from '@shared/hex';
import { updateUnit } from '../socket';
import { useIsGm, useSession } from '../store';

const HEX_SIZE_DEFAULT = 28;
const HEX_SIZE_MIN = 12;
const HEX_SIZE_MAX = 72;
const PAN_THRESHOLD = 6;

export function HexMap() {
  const room = useSession((s) => s.room);
  const me = useSession((s) => s.me);
  const selectedUnitId = useSession((s) => s.selectedUnitId);
  const detailUnitId = useSession((s) => s.detailUnitId);
  const openDetail = useSession((s) => s.openDetail);
  const isGm = useIsGm();

  const svgRef = useRef<SVGSVGElement>(null);
  const [hexSize, setHexSize] = useState(HEX_SIZE_DEFAULT);
  const [pan, setPan] = useState({ x: 40, y: 40 });
  const hexSizeRef = useRef(hexSize);
  const panRef = useRef(pan);
  hexSizeRef.current = hexSize;
  panRef.current = pan;

  const dragRef = useRef<{
    mode: 'none' | 'pending' | 'pan' | 'token';
    startX: number;
    startY: number;
    panX: number;
    panY: number;
    unitId?: string;
    hex?: { q: number; r: number };
    dragging: boolean;
  }>({ mode: 'none', startX: 0, startY: 0, panX: 0, panY: 0, dragging: false });

  const [panning, setPanning] = useState(false);
  const [dragGhost, setDragGhost] = useState<{ unitId: string; x: number; y: number } | null>(null);

  const map = room?.combat.map ?? { cols: 20, rows: 15 };
  const units = room?.combat.units ?? [];
  const turnOrder = room?.combat.turnOrder ?? [];
  const activeId = turnOrder[room?.combat.activeIndex ?? 0];

  const selected = units.find((u) => u.id === selectedUnitId) ?? null;
  const detailUnit = units.find((u) => u.id === detailUnitId) ?? null;
  const selectedRef = useRef(selected);
  selectedRef.current = selected;

  const cells = useMemo(() => {
    const list: { q: number; r: number; col: number; row: number }[] = [];
    for (let row = 0; row < map.rows; row++) {
      for (let col = 0; col < map.cols; col++) {
        const { q, r } = offsetToAxial(col, row);
        list.push({ q, r, col, row });
      }
    }
    return list;
  }, [map.cols, map.rows]);

  const cellSet = useMemo(() => new Set(cells.map((c) => `${c.q},${c.r}`)), [cells]);

  // 到達圏は詳細表示中のコマのみ
  const reachSets = useMemo(() => {
    if (!detailUnit?.placed) {
      return { limited: new Set<string>(), normal: new Set<string>(), full: new Set<string>() };
    }
    const origin = { q: detailUnit.q, r: detailUnit.r };
    const lim = Math.max(1, hexesFromMeters(detailUnit.mobilityLimited || 3));
    const nor = Math.max(lim, hexesFromMeters(detailUnit.mobility || 0));
    const ful = Math.max(nor, hexesFromMeters(detailUnit.mobilityFull || detailUnit.mobility * 3));
    const toSet = (range: number) => new Set(hexesInRange(origin, range).map((h) => `${h.q},${h.r}`));
    return { limited: toSet(lim), normal: toSet(nor), full: toSet(ful) };
  }, [detailUnit]);

  const adjacent = useMemo(() => {
    if (!detailUnit?.placed) return new Set<string>();
    return new Set(
      hexesInRange({ q: detailUnit.q, r: detailUnit.r }, 1)
        .filter((h) => !(h.q === detailUnit.q && h.r === detailUnit.r))
        .map((h) => `${h.q},${h.r}`),
    );
  }, [detailUnit]);

  const canMove = useCallback(
    (unit: CombatUnit) => {
      if (!me) return false;
      if (isGm) return true;
      return unit.ownerUserId === me.id;
    },
    [isGm, me],
  );
  const canMoveRef = useRef(canMove);
  canMoveRef.current = canMove;

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;

    const onWheel = (e: globalThis.WheelEvent) => {
      e.preventDefault();
      const rect = svg.getBoundingClientRect();
      const cursorX = e.clientX - rect.left;
      const cursorY = e.clientY - rect.top;
      const currentSize = hexSizeRef.current;
      const currentPan = panRef.current;

      const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
      const next = Math.min(HEX_SIZE_MAX, Math.max(HEX_SIZE_MIN, currentSize * factor));
      if (next === currentSize) return;

      const scale = next / currentSize;
      setPan({
        x: cursorX - (cursorX - currentPan.x) * scale,
        y: cursorY - (cursorY - currentPan.y) * scale,
      });
      setHexSize(next);
    };

    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  }, []);

  async function placeUnit(q: number, r: number, unit: CombatUnit) {
    if (!canMoveRef.current(unit)) return;
    if (!cellSet.has(`${q},${r}`)) return;
    try {
      await updateUnit(unit.id, { q, r, placed: true });
    } catch (err) {
      console.error(err);
    }
  }

  function clientToWorld(clientX: number, clientY: number) {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    return {
      x: clientX - rect.left - panRef.current.x,
      y: clientY - rect.top - panRef.current.y,
    };
  }

  function onPointerDown(e: ReactPointerEvent) {
    if (e.button !== 0) return;
    const tokenEl = (e.target as Element).closest('.token');
    const hexEl = (e.target as Element).closest('[data-hex]');

    dragRef.current = {
      mode: 'pending',
      startX: e.clientX,
      startY: e.clientY,
      panX: pan.x,
      panY: pan.y,
      dragging: false,
    };

    if (tokenEl) {
      const unitId = tokenEl.getAttribute('data-unit-id');
      if (unitId) {
        const unit = units.find((u) => u.id === unitId);
        dragRef.current.mode = 'token';
        dragRef.current.unitId = unitId;
        if (unit && canMove(unit)) {
          // ready to drag
        }
      }
    } else if (hexEl) {
      const q = Number(hexEl.getAttribute('data-q'));
      const r = Number(hexEl.getAttribute('data-r'));
      dragRef.current.hex = { q, r };
    }

    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
  }

  function onPointerMove(e: ReactPointerEvent) {
    const drag = dragRef.current;
    if (drag.mode === 'none') return;

    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    const dist = Math.hypot(dx, dy);

    if (drag.mode === 'token' && drag.unitId) {
      const unit = units.find((u) => u.id === drag.unitId);
      if (unit && canMoveRef.current(unit) && dist >= PAN_THRESHOLD) {
        drag.dragging = true;
        const world = clientToWorld(e.clientX, e.clientY);
        if (world) setDragGhost({ unitId: drag.unitId, x: world.x, y: world.y });
      }
      return;
    }

    if (drag.mode === 'pending') {
      if (dist < PAN_THRESHOLD) return;
      drag.mode = 'pan';
      setPanning(true);
    }

    if (drag.mode === 'pan') {
      setPan({ x: drag.panX + dx, y: drag.panY + dy });
    }
  }

  async function onPointerUp(e: ReactPointerEvent) {
    const drag = dragRef.current;
    const mode = drag.mode;
    const unitId = drag.unitId;
    const wasDragging = drag.dragging;
    const hex = drag.hex;
    dragRef.current = { mode: 'none', startX: 0, startY: 0, panX: 0, panY: 0, dragging: false };
    setPanning(false);
    setDragGhost(null);

    if (mode === 'pan') return;

    if (mode === 'token' && unitId) {
      const unit = units.find((u) => u.id === unitId);
      if (!unit) return;

      if (wasDragging && canMoveRef.current(unit)) {
        const world = clientToWorld(e.clientX, e.clientY);
        if (world) {
          const axial = pixelToAxial(world.x, world.y, hexSizeRef.current);
          await placeUnit(axial.q, axial.r, unit);
        }
        openDetail(unitId);
        return;
      }

      // クリックのみ → 詳細表示（移動しない）
      openDetail(unitId);
      return;
    }

    // ヘックスクリック → 未配置コマのみ配置
    if (mode === 'pending' && hex) {
      const target = selectedRef.current;
      if (target && !target.placed) {
        await placeUnit(hex.q, hex.r, target);
      }
    }
  }

  const distHint = useMemo(() => {
    if (detailUnit?.placed) {
      return `詳細: ${detailUnit.name} — ドラッグで移動／到達圏を表示中`;
    }
    if (selected && !selected.placed) {
      return `「${selected.name}」を選択中 — マップをクリックして配置`;
    }
    return '未配置コマを選んで配置／配置済みコマはドラッグで移動・クリックで詳細';
  }, [detailUnit, selected]);

  const ghostUnit = dragGhost ? units.find((u) => u.id === dragGhost.unitId) : null;

  return (
    <div className="map-stage">
      <svg
        ref={svgRef}
        className={`hex-svg${panning ? ' dragging' : ''}${dragGhost ? ' token-dragging' : ''}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(e) => void onPointerUp(e)}
        onPointerCancel={() => {
          dragRef.current.mode = 'none';
          setPanning(false);
          setDragGhost(null);
        }}
      >
        <g transform={`translate(${pan.x},${pan.y})`}>
          {cells.map((c) => {
            const { x, y } = axialToPixel(c.q, c.r, hexSize);
            const key = `${c.q},${c.r}`;
            let cls = 'hex-cell';
            if (detailUnit?.placed) {
              if (reachSets.full.has(key)) cls += ' reach-full';
              if (reachSets.normal.has(key)) cls += ' reach-normal';
              if (reachSets.limited.has(key)) cls += ' reach-limited';
              if (adjacent.has(key)) cls += ' adjacent';
              if (detailUnit.q === c.q && detailUnit.r === c.r) cls += ' selected-hex';
            }
            return (
              <polygon
                key={key}
                className={cls}
                data-hex="1"
                data-q={c.q}
                data-r={c.r}
                points={hexPolygonPoints(x, y, hexSize - 1)}
              />
            );
          })}
          {units
            .filter((u) => u.placed)
            .map((u) => {
              const { x, y } = axialToPixel(u.q, u.r, hexSize);
              const initial = u.name.slice(0, 1);
              const isGhosting = dragGhost?.unitId === u.id;
              const cls = [
                'token',
                detailUnitId === u.id ? 'selected' : '',
                activeId === u.id ? 'active' : '',
                isGhosting ? 'ghost-source' : '',
              ]
                .filter(Boolean)
                .join(' ');
              return (
                <g
                  key={u.id}
                  className={cls}
                  data-unit-id={u.id}
                  transform={`translate(${x},${y})`}
                  opacity={isGhosting ? 0.35 : 1}
                >
                  <circle r={hexSize * 0.55} fill={u.color} />
                  <text y={1} style={{ fontSize: `${Math.max(9, hexSize * 0.4)}px` }}>
                    {initial}
                  </text>
                  <title>{u.name}</title>
                </g>
              );
            })}
          {dragGhost && ghostUnit ? (
            <g className="token drag-ghost" transform={`translate(${dragGhost.x},${dragGhost.y})`}>
              <circle r={hexSize * 0.55} fill={ghostUnit.color} />
              <text y={1} style={{ fontSize: `${Math.max(9, hexSize * 0.4)}px` }}>
                {ghostUnit.name.slice(0, 1)}
              </text>
            </g>
          ) : null}
        </g>
      </svg>
      <div className="map-hint">{distHint}</div>
    </div>
  );
}
