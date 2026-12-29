
import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarDays,
  Clock3,
  ArrowLeft,
  ImageOff,
} from 'lucide-react';

import styles from './EventCard.module.css';

export default function EventCard({ event }) {
  const [failedImage, setFailedImage] = useState(null);

  const hasImage =
    event.image && failedImage !== event.image;

  const formattedDate = new Date(
    event.eventDate
  ).toLocaleDateString('he-IL');

  return (
    <article className={styles.card}>

      <div className={styles.imageWrapper}>

        {hasImage ? (
          <img
            src={event.image}
            alt={event.title}
            loading="lazy"
            onError={() => setFailedImage(event.image)}
          />
        ) : (
          <div className={styles.placeholder}>
            <ImageOff size={36} aria-hidden="true" />
            <span>תמונת האירוע</span>
          </div>
        )}

      </div>

      <div className={styles.content}>

        <div className={styles.date}>
          <CalendarDays size={16} aria-hidden="true" />
          {formattedDate}
        </div>

        <h3 className={styles.title}>
          {event.title}
        </h3>

        <p className={styles.description}>
          {event.description}
        </p>

        <div className={styles.time}>
          <Clock3 size={16} aria-hidden="true" />

          <span dir="ltr">
            {event.startTime} - {event.endTime}
          </span>
        </div>

        <Link
          to={`/events/${event._id}`}
          className={styles.detailsLink}
        >
          לפרטים נוספים
          <ArrowLeft size={18} aria-hidden="true" />
        </Link>

      </div>
    </article>
  );
}
