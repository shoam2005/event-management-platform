
import { useEffect, useMemo, useState } from 'react';
import {
  Search,
  CalendarDays,
  X,
} from 'lucide-react';

import { fetchEvents } from '../services/api.js';
import EventCard from '../components/events/EventCard.jsx';

import './EventCatalogPage.css';

// תגית על כרטיס בקטלוג כשהמכירה אינה פתוחה (salesStatus מחושב בשרת)
const SALES_BADGES = {
    paused: "המכירה מושהית",
    closed: "המכירה הסתיימה",
};

export default function EventCatalogPage() {
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedDate, setSelectedDate] = useState('');

  useEffect(() => {
    let active = true;

    const loadEvents = async () => {
      try {
        const data = await fetchEvents();

        if (active) {
          setEvents(
            Array.isArray(data.events)
              ? data.events
              : []
          );
        }
      } catch (err) {
        if (active) {
          setError(
            err.message || 'שגיאה בטעינת האירועים'
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    loadEvents();

    return () => {
      active = false;
    };
  }, []);

  const filteredEvents = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();

    return events.filter((event) => {
      const matchesSearch =
        !query ||
        String(event.title ?? '')
          .toLowerCase()
          .includes(query) ||
        String(event.description ?? '')
          .toLowerCase()
          .includes(query);

      const matchesDate =
        !selectedDate ||
        String(event.eventDate ?? '').slice(0, 10) ===
          selectedDate;

      return matchesSearch && matchesDate;
    });
  }, [events, searchTerm, selectedDate]);

  const hasFilters = Boolean(searchTerm || selectedDate);

  const clearFilters = () => {
    setSearchTerm('');
    setSelectedDate('');
  };

  return (
    <div className="catalog-page">

      {/* כותרת הקטלוג */}
      <section className="catalog-header">

        <span className="catalog-eyebrow">
          החוויה הבאה שלכם מחכה לכם
        </span>

        <h1>כנסים ואירועים</h1>

        <p>
          גלו את כל הכנסים, ההרצאות והאירועים הקרובים
          ובחרו את החוויה שמתאימה לכם.
        </p>

      </section>

      {/* חיפוש וסינון */}
      <section
        className="catalog-filters"
        aria-label="חיפוש וסינון אירועים"
      >

        <div className="catalog-filter search-filter">

          <label htmlFor="event-search">
            חיפוש אירועים
          </label>

          <div className="catalog-input-wrapper">

            <Search size={20} aria-hidden="true" />

            <input
              id="event-search"
              type="search"
              placeholder="חפשו כנס, הרצאה או אירוע..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />

          </div>
        </div>

        <div className="catalog-filter">

          <label htmlFor="event-date">
            סינון לפי תאריך
          </label>

          <input
            id="event-date"
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
          />

        </div>

        {hasFilters && (
          <button
            type="button"
            className="clear-filters"
            onClick={clearFilters}
          >
            <X size={17} aria-hidden="true" />
            ניקוי סינון
          </button>
        )}

      </section>

      {/* תוצאות */}
      <section className="catalog-results">

        <div className="catalog-results-header">

          <h2>
            {hasFilters ? 'תוצאות החיפוש' : 'כל האירועים'}
          </h2>

          {!loading && !error && (
            <span aria-live="polite">
              {filteredEvents.length} אירועים
            </span>
          )}

        </div>

        {loading ? (
          <div className="catalog-status" role="status">
            טוען אירועים...
          </div>
        ) : error ? (
          <div className="catalog-status catalog-error" role="alert">
            {error}
          </div>
        ) : filteredEvents.length === 0 ? (
          <div className="catalog-empty">

            <CalendarDays size={48} aria-hidden="true" />

            <h3>לא נמצאו אירועים</h3>

            <p>
              {hasFilters
                ? 'נסו לשנות את החיפוש או לבחור תאריך אחר.'
                : 'אירועים חדשים יופיעו כאן בקרוב.'}
            </p>

            {hasFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="catalog-reset-button"
              >
                הצגת כל האירועים
              </button>
            )}

          </div>
        ) : (
          <div className="catalog-events-grid">

            {/* תגית מצב המכירה מוצגת מעל הכרטיס, בלי לשנות את EventCard */}
            {filteredEvents.map((event) => (
              <div key={event._id} className="catalog-card-item">
                {SALES_BADGES[event.salesStatus] && (
                  <span
                    className={`catalog-sales-badge ${event.salesStatus}`}
                  >
                    {SALES_BADGES[event.salesStatus]}
                  </span>
                )}

                <EventCard event={event} />
              </div>
            ))}

          </div>
        )}

      </section>

    </div>
  );
}
