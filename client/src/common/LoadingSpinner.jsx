import styles from './LoadingSpinner.module.css'

export default function LoadingSpinner({ message = 'טוען נתונים...', inline = false }) {
  if (inline) {
    return <span className={`${styles.spinner} ${styles.inlineSpinner}`} aria-hidden="true" />
  }

  return (
    <div className={styles.container} role="status">
      <div className={styles.spinner} aria-hidden="true" />

      <span className={styles.message}>{message}</span>
    </div>
  )
}
