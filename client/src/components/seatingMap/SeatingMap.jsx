import React, { useMemo, useState } from 'react';
import styles from './SeatingMap.module.css';

export const buildSeatKey = (zoneName, rowNumber, seatNumber) =>
  `${String(zoneName).trim()}__${Number(rowNumber)}__${Number(seatNumber)}`;

function resolveAreaCode(area) {
  const raw = String(area?.code || area?.zoneCode || '').trim().toUpperCase();
  if (['A', 'B', 'C', 'D', 'E'].includes(raw)) return raw;
  const name = String(area?.name || area?.zoneName || '').toUpperCase();
  const match = name.match(/\bZONE\s*([A-E])\b/) || name.match(/\b([A-E])\b/);
  return match ? match[1] : name;
}

function buildBlueprintRows(code) {
  const makeSeats = (count, accessibleSet = new Set()) =>
    Array.from({ length: count }, (_, idx) => {
      const seatNumber = idx + 1;
      return { seatNumber, isAccessible: accessibleSet.has(seatNumber) };
    });

  if (code === 'A') {
    const counts = [16, 16, 17, 17, 17, 17];
    return counts.map((count, i) => ({
      rowNumber: i + 1,
      rowLabel: String.fromCharCode(65 + i),
      seats: makeSeats(count),
    }));
  }

  if (code === 'B') {
    return Array.from({ length: 10 }, (_, i) => ({
      rowNumber: i + 1,
      rowLabel: String.fromCharCode(71 + i),
      seats: makeSeats(18),
    }));
  }

  if (code === 'C') {
    return Array.from({ length: 12 }, (_, i) => ({
      rowNumber: i + 1,
      rowLabel: `C${i + 1}`,
      seats: makeSeats(5, i >= 10 ? new Set([1]) : new Set()),
    }));
  }

  if (code === 'D') {
    return Array.from({ length: 12 }, (_, i) => ({
      rowNumber: i + 1,
      rowLabel: `D${i + 1}`,
      seats: makeSeats(5, i >= 10 ? new Set([5]) : new Set()),
    }));
  }

  return Array.from({ length: 5 }, (_, i) => ({
    rowNumber: i + 1,
    rowLabel: String.fromCharCode(81 + i),
    seats: makeSeats(20),
  }));
}

function polarToCartesian(cx, cy, radius, angleDeg) {
  const rad = ((angleDeg + 90) * Math.PI) / 180;
  return {
    x: cx + radius * Math.cos(rad),
    y: cy + radius * Math.sin(rad),
  };
}

function getZonePalette(code) {
  switch (code) {
    case 'A':
      return { fill: '#16a34a', stroke: '#92400e' };
    case 'B':
      return { fill: '#16a34a', stroke: '#1e3a8a' };
    case 'C':
    case 'D':
      return { fill: '#16a34a', stroke: '#115e59' };
    case 'E':
      return { fill: '#16a34a', stroke: '#881337' };
    default:
      return { fill: '#16a34a', stroke: '#334155' };
  }
}

export default function SeatingMap({
  areas = [],
  zones = [],
  occupiedSeats = [],
  heldSeats = [],
  selectedSeats = [],
  seatMetaByKey = {},
  pendingKeys = new Set(),
  onToggleSeat,
  isLoading = false,
  error = null,
}) {
  const [zoom, setZoom] = useState(1);
  const sourceAreas = areas.length ? areas : zones;

  const occupiedSet = useMemo(
    () =>
      new Set(
        occupiedSeats.map((s) =>
          buildSeatKey(s.zoneName, s.rowNumber, s.seatNumber)
        )
      ),
    [occupiedSeats]
  );

  const heldSet = useMemo(
    () =>
      new Set(
        heldSeats.map((s) =>
          buildSeatKey(s.zoneName, s.rowNumber, s.seatNumber)
        )
      ),
    [heldSeats]
  );

  const selectedSet = useMemo(
    () =>
      new Set(
        selectedSeats.map((s) =>
          buildSeatKey(s.zoneName, s.rowNumber, s.seatNumber)
        )
      ),
    [selectedSeats]
  );

  const areasByCode = useMemo(() => {
    const map = {};
    for (const area of sourceAreas) {
      const code = resolveAreaCode(area);
      if (!code || map[code]) continue;
      const rows =
        Array.isArray(area.rows) && area.rows.length
          ? area.rows
          : buildBlueprintRows(code);
      map[code] = { ...area, code, rows };
    }
    return map;
  }, [sourceAreas]);

  const CX = 600;
  const CY = -25;

  const positionedSeats = useMemo(() => {
    const items = [];
    const rowLabels = [];

    const addArcZone = (code, startRadius, radiusStep, spanDeg) => {
      const area = areasByCode[code];
      if (!area) return;
      const areaName = area.name || area.zoneName;
      const rows = area.rows || [];

      rows.forEach((row, rIdx) => {
        const seats = row.seats || [];
        const r = startRadius + rIdx * radiusStep;
        const count = seats.length;

        const leftLbl = polarToCartesian(CX, CY, r, -spanDeg / 2 - 2.4);
        const rightLbl = polarToCartesian(CX, CY, r, spanDeg / 2 + 2.4);
        rowLabels.push(
          {
            key: `lbl-l-${code}-${row.rowNumber}`,
            text: row.rowLabel || row.rowNumber,
            x: leftLbl.x,
            y: leftLbl.y,
          },
          {
            key: `lbl-r-${code}-${row.rowNumber}`,
            text: row.rowLabel || row.rowNumber,
            x: rightLbl.x,
            y: rightLbl.y,
          }
        );

        seats.forEach((seat, sIdx) => {
          const t = count <= 1 ? 0 : sIdx / (count - 1) - 0.5;
          const angle = t * spanDeg;
          const pos = polarToCartesian(CX, CY, r, angle);

          items.push({
            code,
            areaName,
            rowNumber: row.rowNumber,
            seatNumber: seat.seatNumber,
            seatId: seat.seatId || seat._id || null,
            isAccessible: Boolean(seat.isAccessible),
            x: pos.x,
            y: pos.y,
            angle,
          });
        });
      });
    };

    // Zone A: קשת קדמית (r ~ 285..385)
    addArcZone('A', 285, 20, 40);
    // Zone B: קשת ראשית (r ~ 465..650), משאירה מסדרון נקי מעל Zone E
    addArcZone('B', 465, 20.5, 46);

    // Zone C: כנף שמאל
    const areaC = areasByCode['C'];
    if (areaC) {
      const areaName = areaC.name || areaC.zoneName;
      (areaC.rows || []).forEach((row, rIdx) => {
        const seats = row.seats || [];
        const r = 435 + rIdx * 17.5;
        seats.forEach((seat, sIdx) => {
          const angle = -35 - (seats.length - 1 - sIdx) * 2.3;
          const pos = polarToCartesian(CX, CY, r, angle);
          items.push({
            code: 'C',
            areaName,
            rowNumber: row.rowNumber,
            seatNumber: seat.seatNumber,
            seatId: seat.seatId || seat._id || null,
            isAccessible: Boolean(seat.isAccessible),
            x: pos.x,
            y: pos.y,
            angle,
          });
        });
      });
    }

    // Zone D: כנף ימין
    const areaD = areasByCode['D'];
    if (areaD) {
      const areaName = areaD.name || areaD.zoneName;
      (areaD.rows || []).forEach((row, rIdx) => {
        const seats = row.seats || [];
        const r = 435 + rIdx * 17.5;
        seats.forEach((seat, sIdx) => {
          const angle = 35 + sIdx * 2.3;
          const pos = polarToCartesian(CX, CY, r, angle);
          items.push({
            code: 'D',
            areaName,
            rowNumber: row.rowNumber,
            seatNumber: seat.seatNumber,
            seatId: seat.seatId || seat._id || null,
            isAccessible: Boolean(seat.isAccessible),
            x: pos.x,
            y: pos.y,
            angle,
          });
        });
      });
    }

    // Zone E: יציע אחורי מפוצל ל-3 בלוקים מאוזנים מתחת למסדרון של Zone B
    const areaE = areasByCode['E'];
    if (areaE) {
      const areaName = areaE.name || areaE.zoneName;
      (areaE.rows || []).forEach((row, rIdx) => {
        const seats = row.seats || [];
        const left = seats.slice(0, 5);
        const center = seats.slice(5, 15);
        const right = seats.slice(15);
        const yBase = 718 + rIdx * 23;

        left.forEach((seat, sIdx) => {
          const curve = (sIdx - 2) * (sIdx - 2) * 1.1;
          items.push({
            code: 'E',
            areaName,
            rowNumber: row.rowNumber,
            seatNumber: seat.seatNumber,
            seatId: seat.seatId || seat._id || null,
            isAccessible: Boolean(seat.isAccessible),
            x: 245 + sIdx * 24,
            y: yBase + curve,
            angle: 0,
          });
        });

        center.forEach((seat, sIdx) => {
          const norm = (sIdx - 4.5) / 4.5;
          const curve = norm * norm * 5;
          items.push({
            code: 'E',
            areaName,
            rowNumber: row.rowNumber,
            seatNumber: seat.seatNumber,
            seatId: seat.seatId || seat._id || null,
            isAccessible: Boolean(seat.isAccessible),
            x: 482 + sIdx * 26,
            y: yBase + curve,
            angle: norm * 2.5,
          });
        });

        right.forEach((seat, sIdx) => {
          const curve = (sIdx - 2) * (sIdx - 2) * 1.1;
          items.push({
            code: 'E',
            areaName,
            rowNumber: row.rowNumber,
            seatNumber: seat.seatNumber,
            seatId: seat.seatId || seat._id || null,
            isAccessible: Boolean(seat.isAccessible),
            x: 858 + sIdx * 24,
            y: yBase + curve,
            angle: 0,
          });
        });
      });
    }

    return { items, rowLabels };
  }, [areasByCode]);

  if (isLoading) return <p>טוען מפת ישיבה...</p>;
  if (error) return <p>שגיאה: {error}</p>;
  if (!sourceAreas.length) return <p>אין נתוני אזורים לאולם.</p>;

  const handleSeatActivate = (item, isBlocked, seatMeta) => {
    if (isBlocked) return;
    onToggleSeat?.({
      seatId: seatMeta?.seatId || item.seatId || null,
      areaId: seatMeta?.areaId || item.areaName,
      zoneName: item.areaName,
      rowNumber: item.rowNumber,
      seatNumber: item.seatNumber,
      isAccessible: item.isAccessible,
      holdId: seatMeta?.holdId || null,
      holdExpiresAt: seatMeta?.holdExpiresAt || null,
    });
  };

  return (
    <div className={styles.hallShell}>
      <header className={styles.header}>
        <h2>מפת ישיבה — אולם כנסים</h2>
        <p>מבנה אמפיתיאטרון קבוע · 500 מושבים · אזורים A–E</p>
      </header>

      <div className={styles.toolbar}>
        <div className={styles.legendBar}>
          <span className={styles.legendChip}>
            <i className={styles.legendDot} style={{ background: '#16a34a' }} /> פנוי
          </span>
          <span className={styles.legendChip}>
            <i className={styles.legendDot} style={{ background: '#dc2626' }} /> תפוס
          </span>
          <span className={styles.legendChip}>
            <i className={styles.legendDot} style={{ background: '#f59e0b' }} /> נעול זמנית
          </span>
          <span className={styles.legendChip}>
            <i className={styles.legendDot} style={{ background: '#facc15' }} /> נבחר
          </span>
          <span className={styles.legendChip}>
            <i className={styles.legendDot} style={{ background: '#475569' }} /> נגיש (♿)
          </span>
        </div>

        <div className={styles.zoomControls} dir="ltr">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.75, +(z - 0.1).toFixed(2)))}
          >
            -
          </button>
          <span>{Math.round(zoom * 100)}%</span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.35, +(z + 0.1).toFixed(2)))}
          >
            +
          </button>
        </div>
      </div>

      <div className={styles.svgViewport}>
        <svg
          viewBox="0 0 1200 1000"
          className={styles.hallSvg}
          style={{ transform: `scale(${zoom})`, transformOrigin: 'top center' }}
          role="img"
          aria-label="מפת ישיבה אמפיתיאטראלית של האולם"
        >
          {/* מעטפת אדריכלית */}
          <path
            d="M 330 35 L 870 35 L 1145 535 L 1065 905 L 820 965 L 380 965 L 135 905 L 55 535 Z"
            fill="#ece8df"
            stroke="#64748b"
            strokeWidth="3"
          />

          {/* במה קעורה */}
          <path
            d="M 390 50 L 810 50 L 790 140 Q 600 190 410 140 Z"
            fill="#d6b485"
            stroke="#78350f"
            strokeWidth="2.5"
          />
          <text x="600" y="112" textAnchor="middle" className={styles.stageText}>
            STAGE / PODIUM
          </text>
          <text x="600" y="198" textAnchor="middle" className={styles.barrierText}>
            ORCHESTRA / FRONT BARRIER
          </text>

          {/* כותרות אזורים במיקום נקי ללא חפיפה */}
          <rect x="495" y="220" width="210" height="22" rx="11" fill="#ece8df" opacity="0.96" />
          <text x="600" y="235" textAnchor="middle" className={styles.zoneTitle}>
            {areasByCode['A']?.name || 'Zone A - Front Center'}
          </text>

          <rect x="490" y="397" width="220" height="22" rx="11" fill="#ece8df" opacity="0.96" />
          <text x="600" y="412" textAnchor="middle" className={styles.zoneTitle}>
            {areasByCode['B']?.name || 'Zone B - Main Center'}
          </text>

          <rect x="145" y="238" width="190" height="22" rx="11" fill="#ece8df" opacity="0.96" />
          <text x="240" y="253" textAnchor="middle" className={styles.zoneTitle}>
            {areasByCode['C']?.name || 'Zone C - Left Wing'}
          </text>

          <rect x="865" y="238" width="190" height="22" rx="11" fill="#ece8df" opacity="0.96" />
          <text x="960" y="253" textAnchor="middle" className={styles.zoneTitle}>
            {areasByCode['D']?.name || 'Zone D - Right Wing'}
          </text>

          <rect x="490" y="657" width="220" height="22" rx="11" fill="#ece8df" opacity="0.96" />
          <text x="600" y="672" textAnchor="middle" className={styles.zoneTitle}>
            {areasByCode['E']?.name || 'Zone E - Rear Mezzanine'}
          </text>

          {/* מעברים ועמדת סאונד */}
          <text x="415" y="852" textAnchor="middle" className={styles.aisleText}>
            AISLE 1
          </text>
          <text x="785" y="852" textAnchor="middle" className={styles.aisleText}>
            AISLE 2
          </text>

          <rect
            x="505"
            y="860"
            width="190"
            height="54"
            rx="8"
            fill="#f8fafc"
            stroke="#64748b"
            strokeWidth="2"
          />
          <text x="600" y="892" textAnchor="middle" className={styles.boothText}>
            AUDIO / TECH BOOTH
          </text>

          <text x="108" y="680" textAnchor="middle" className={styles.exitText}>
            ◀ EXIT
          </text>
          <text x="1092" y="680" textAnchor="middle" className={styles.exitText}>
            EXIT ▶
          </text>
          <text x="600" y="984" textAnchor="middle" className={styles.exitText}>
            MAIN ENTRANCE / FOYER
          </text>

          {/* תוויות שורות */}
          {positionedSeats.rowLabels.map((lbl) => (
            <text
              key={lbl.key}
              x={lbl.x}
              y={lbl.y}
              textAnchor="middle"
              dominantBaseline="central"
              className={styles.rowLabelSvg}
            >
              {lbl.text}
            </text>
          ))}

          {/* 500 מושבים אינטראקטיביים */}
          {positionedSeats.items.map((item) => {
            const key = buildSeatKey(item.areaName, item.rowNumber, item.seatNumber);
            const seatMeta = seatMetaByKey[key] || null;
            const isPending = pendingKeys instanceof Set && pendingKeys.has(key);
            const isOccupied = occupiedSet.has(key) || seatMeta?.status === 'occupied';
            const isSelected = selectedSet.has(key);
            const isHeldByOther =
              !isSelected && (heldSet.has(key) || seatMeta?.status === 'held');
            const isBlocked = isOccupied || isHeldByOther || isPending;
            const palette = getZonePalette(item.code);

            let stateKey = 'available';
            let statusLabel = 'פנוי';
            let fill = palette.fill;
            let textColor = '#ffffff';

            if (isOccupied) {
              stateKey = 'occupied';
              statusLabel = 'תפוס';
              fill = '#dc2626';
            } else if (isHeldByOther) {
              stateKey = 'held';
              statusLabel = 'נעול זמנית';
              fill = '#f59e0b';
            } else if (isSelected && item.isAccessible) {
              stateKey = 'accessibleSelected';
              statusLabel = 'נגיש ונבחר';
              fill = '#eab308';
              textColor = '#0f172a';
            } else if (isSelected) {
              stateKey = 'selected';
              statusLabel = 'נבחר';
              fill = '#facc15';
              textColor = '#0f172a';
            } else if (item.isAccessible) {
              stateKey = 'accessible';
              statusLabel = 'נגיש';
              fill = '#475569';
            }

            return (
              <g
                key={key}
                transform={`translate(${item.x.toFixed(1)}, ${item.y.toFixed(1)}) rotate(${item.angle.toFixed(1)})`}
                role="button"
                tabIndex={isBlocked ? -1 : 0}
                aria-disabled={isBlocked}
                data-seat-state={stateKey}
                aria-label={`${item.areaName} שורה ${item.rowNumber} מושב ${item.seatNumber} ${statusLabel}`}
                className={`${styles.seatGroup} ${isBlocked ? styles.seatDisabled : ''}`}
                onClick={() => handleSeatActivate(item, isBlocked, seatMeta)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleSeatActivate(item, isBlocked, seatMeta);
                  }
                }}
              >
                <rect
                  x="-8.5"
                  y="-8.5"
                  width="17"
                  height="17"
                  rx="4"
                  fill={fill}
                  stroke={isSelected ? '#0f172a' : palette.stroke}
                  strokeWidth={isSelected ? '2' : '1.1'}
                />
                <text
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill={textColor}
                  className={styles.seatText}
                >
                  {item.isAccessible ? '♿' : item.seatNumber}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}