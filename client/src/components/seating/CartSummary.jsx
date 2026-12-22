import React from 'react';

function formatTimer(totalSeconds) {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function FloatingCartSummary({
  holds = [],
  remainingSeconds = 0,
  onRemoveHold,
  onProceedToCheckout,
  isSubmitting = false,
}) {
  if (!holds.length) return null;

  const totalAmount = holds.reduce((sum, h) => sum + (Number(h.price) || 0), 0);
  const isExpired = remainingSeconds <= 0;

  return (
    <aside
      aria-label="סיכום הזמנה צף"
      style={{
        position: 'fixed',
        bottom: 20,
        left: 20,
        width: 320,
        maxWidth: 'calc(100vw - 40px)',
        background: '#ffffff',
        border: '1px solid #cbd5e1',
        borderRadius: 12,
        padding: 16,
        boxShadow: '0 10px 25px rgba(15, 23, 42, 0.16)',
        zIndex: 40,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
        <strong>מושבים נעולים ({holds.length})</strong>
        <span dir="ltr" style={{ fontWeight: 700, color: isExpired ? '#dc2626' : '#0f172a' }}>
          {formatTimer(remainingSeconds)}
        </span>
      </div>

      <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 12px', maxHeight: 190, overflowY: 'auto' }}>
        {holds.map((h) => (
          <li
            key={h.key}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '6px 0',
              borderBottom: '1px solid #e2e8f0',
              fontSize: 14,
            }}
          >
            <span>
              {h.zoneName} · שורה {h.rowNumber} · מושב {h.seatNumber}
            </span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {h.price ? <span>₪{h.price}</span> : null}
              <button
                type="button"
                aria-label={`שחרר מושב ${h.seatNumber}`}
                onClick={() => onRemoveHold?.(h.key)}
                style={{ cursor: 'pointer', border: 'none', background: 'transparent', fontSize: 16 }}
              >
                ×
              </button>
            </span>
          </li>
        ))}
      </ul>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <strong>סה״כ: ₪{totalAmount}</strong>
        <button
          type="button"
          disabled={isExpired || isSubmitting}
          onClick={onProceedToCheckout}
          style={{
            padding: '8px 14px',
            borderRadius: 8,
            border: 'none',
            background: isExpired ? '#94a3b8' : '#0f172a',
            color: '#fff',
            cursor: isExpired ? 'not-allowed' : 'pointer',
          }}
        >
          {isExpired ? 'הנעילה פגה' : 'המשך להזמנה'}
        </button>
      </div>
    </aside>
  );
}