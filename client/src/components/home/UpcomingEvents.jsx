
import { Link } from 'react-router-dom';
import { ArrowLeft, CalendarDays } from 'lucide-react';

import EventCard from '../events/EventCard.jsx';
import styles from './HomeSections.module.css';

export default function UpcomingEvents({
  events,
  loading,
  error,
}) {
  const upcomingEvents = events.slice(0, 6);

  return (
    <section
      id="upcoming-events"
      className={styles.upcoming}
    >

      <div className={styles.sectionHeader}>

        <div>
          <span className={styles.sectionEyebrow}>
            לא כדאי לפספס
          </span>

          <h2>הכנסים הקרובים</h2>

          <p>מצאו את החוויה הבאה שלכם</p>
        </div>

        <Link
          to="/events"
          className={styles.viewAll}
        >
          לכל האירועים
          <ArrowLeft size={18} aria-hidden="true" />
        </Link>

      </div>

      {loading ? (
        <p className={styles.status} role="status">
          טוען אירועים...
        </p>
      ) : error ? (
        <p className={styles.status} role="alert">
          {error}
        </p>
      ) : upcomingEvents.length === 0 ? (
        <div className={styles.emptyState}>
          <CalendarDays size={40} aria-hidden="true" />
          <h3>אירועים חדשים בדרך</h3>
          <p>כרגע אין אירועים קרובים להצגה.</p>
        </div>
      ) : (
        <div className={styles.eventsGrid}>
          {upcomingEvents.map((event) => (
            <EventCard
              key={event._id}
              event={event}
            />
          ))}
        </div>
      )}

    </section>
  );
}
