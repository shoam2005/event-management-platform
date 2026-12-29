
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  CalendarDays,
  Armchair,
  Sparkles,
} from 'lucide-react';

import styles from './HomeSections.module.css';

export default function HeroSection() {
  return (
    <section className={styles.hero}>

      <div className={styles.heroContent}>

        <div className={styles.eyebrow}>
          <Sparkles size={17} aria-hidden="true" />
          הבמה לחוויה הבאה שלך
        </div>

        <h1 className={styles.heroTitle}>
          רגעים גדולים מתחילים
          <span>במקום הנכון.</span>
        </h1>

        <p className={styles.heroDescription}>
          כל הכנסים, ההרצאות והאירועים במקום אחד.
          גלו את האירוע הבא שלכם, בחרו את המקום
          המושלם עבורכם והזמינו כרטיסים בקלות.
        </p>

        <div className={styles.heroActions}>
          <Link
            to="/events"
            className={styles.primaryButton}
          >
            <CalendarDays size={20} aria-hidden="true" />
            לכל הכנסים
            <ArrowLeft size={18} aria-hidden="true" />
          </Link>

          <a
            href="#upcoming-events"
            className={styles.secondaryButton}
          >
            האירועים הקרובים
          </a>
        </div>

      </div>

      <div className={styles.heroVisual}>

        <div
          className={styles.heroImage}
          role="img"
          aria-label="אולם כנסים"
        />

        <div className={styles.floatingCard}>
          <span className={styles.floatingIcon}>
            <Armchair size={26} aria-hidden="true" />
          </span>

          <div>
            <strong>המקום שלך מחכה לך</strong>
            <p>בחרו את המושב שמתאים לכם</p>
          </div>
        </div>

      </div>

    </section>
  );
}
