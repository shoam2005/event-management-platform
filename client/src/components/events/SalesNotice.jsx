import { getSalesNotice } from '../../utils/eventStatus.js'
import './SalesNotice.css'

// הודעה כשהאירוע אינו פתוח למכירה (מושהה, בוטל, הסתיים או טרם פורסם).
// salesStatus ו-publicationStatus מחושבים בשרת. אירוע פתוח – לא מוצג דבר
export default function SalesNotice({ salesStatus, publicationStatus }) {
  const notice = getSalesNotice(salesStatus, publicationStatus)

  if (!notice) {
    return null
  }

  return (
    <div className={`sales-notice ${notice.kind}`} role="status">
      <strong>{notice.title}</strong>
      <span>{notice.text}</span>
    </div>
  )
}
