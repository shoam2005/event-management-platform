
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  CalendarPlus,
} from 'lucide-react';

import { useAuth } from '../../context/AuthContext.jsx';
import styles from './HomeSections.module.css';

export default function OrganizerCTA() {
  const { user, isAuthenticated } = useAuth();

  const canManageEvents =
    isAuthenticated &&
    ['admin', 'organizer'].includes(user?.role);

  return (
    <section className={styles.organizer}>

      <div className={styles.organizerContent}>
        <CalendarPlus size={38} aria-hidden="true" />

        <div>
          <h2>מארגנים כנס משלכם?</h2>

          <p>
            ניהול אירועים, תמחור מושבים וכרטיסים
            דיגיטליים — הכל במקום אחד.
          </p>
        </div>
      </div>

      {canManageEvents ? (
        <Link
          to="/organizer"
          className={styles.organizerButton}
        >
          ללוח הבקרה
          <ArrowLeft size={18} aria-hidden="true" />
        </Link>
      ) : !isAuthenticated ? (
        <Link
          to="/login"
          className={styles.organizerButton}
        >
          התחברות לחשבון
          <ArrowLeft size={18} aria-hidden="true" />
        </Link>
      ) : null}

    </section>
  );
}
