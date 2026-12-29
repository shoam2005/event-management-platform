import { useState } from 'react'
import { REASON_MAX_LENGTH, REASON_MIN_LENGTH } from '../../utils/eventStatus.js'
import './ReasonForm.css'

// טופס סיבה אחיד (דחייה, בקשת ביטול, ביטול ישיר): שדה טקסט עם מונה תווים.
// כפתור השליחה פעיל רק כשהסיבה באורך שהשרת מקבל
export default function ReasonForm({
  id,
  label,
  placeholder,
  hint,
  submitLabel,
  busyLabel = 'שולח...',
  busy = false,
  onSubmit,
  onCancel,
}) {
  const [reason, setReason] = useState('')
  const trimmed = reason.trim()
  const isValid =
    trimmed.length >= REASON_MIN_LENGTH && trimmed.length <= REASON_MAX_LENGTH

  const handleSubmit = (event) => {
    event.preventDefault()

    if (isValid && !busy) {
      onSubmit(trimmed)
    }
  }

  return (
    <form className="reason-form" onSubmit={handleSubmit}>
      <label htmlFor={id}>{label}</label>

      {hint && <p className="reason-form-hint">{hint}</p>}

      <textarea
        id={id}
        rows="3"
        maxLength={REASON_MAX_LENGTH}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder={placeholder}
        disabled={busy}
      />

      <span className="reason-form-counter">
        {trimmed.length}/{REASON_MAX_LENGTH} · לפחות {REASON_MIN_LENGTH} תווים
      </span>

      <div className="reason-form-actions">
        <button
          type="submit"
          className="reason-form-submit"
          disabled={!isValid || busy}
        >
          {busy ? busyLabel : submitLabel}
        </button>

        <button
          type="button"
          className="reason-form-cancel"
          disabled={busy}
          onClick={onCancel}
        >
          ביטול
        </button>
      </div>
    </form>
  )
}
