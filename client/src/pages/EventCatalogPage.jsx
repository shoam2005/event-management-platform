import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import "./EventCatalogPage.css";

export default function EventCatalogPage() {
    // שמירת רשימת האירועים ומצבי העמוד
    const [events, setEvents] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [selectedDate, setSelectedDate] = useState("");

    // שליפת האירועים מהשרת
    useEffect(() => {
        const fetchEvents = async () => {
            try {
                const response = await fetch("http://localhost:3000/api/events");

                if (!response.ok) {
                    throw new Error("Failed to fetch events");
                }

                const data = await response.json();
                setEvents(data.events);
            } catch (error) {
                setError(error.message);
            } finally {
                setLoading(false);
            }
        };

        fetchEvents();
    }, []);

    if (loading) {
        return <p className="catalog-message">טוען אירועים...</p>;
    }

    if (error) {
        return <p className="catalog-message">שגיאה בטעינת האירועים: {error}</p>;
    }

    // סינון האירועים לפי התאריך שנבחר
    const filteredEvents = events.filter((event) => {
        if (!selectedDate) {
            return true;
        }

        return event.eventDate.slice(0, 10) === selectedDate;
    });

    return (
        <div className="catalog-page">
            <header className="catalog-header">
                <div>
                    <h1 className="catalog-title">קטלוג אירועים</h1>
                    <p className="catalog-subtitle">
                        כל האירועים והכנסים במקום אחד
                    </p>
                </div>

                <div className="date-filter">
                    <label htmlFor="event-date">חיפוש לפי תאריך</label>
                    <input
                        id="event-date"
                        type="date"
                        value={selectedDate}
                        onChange={(e) => setSelectedDate(e.target.value)}
                    />
                </div>
            </header>

            <section className="events-section">
                <div className="section-heading">
                    <h2>אירועים קרובים</h2>
                    <span>{filteredEvents.length} אירועים</span>
                </div>

                {events.length === 0 ? (
                    <p className="catalog-message">כרגע אין אירועים להצגה.</p>
                ) : filteredEvents.length === 0 ? (
                    <p className="catalog-message">
                        לא נמצאו אירועים בתאריך שבחרת.
                    </p>
                ) : (
                    <div className="events-grid">
                        {filteredEvents.map((event) => (
                            <article className="event-card" key={event._id}>
                                <div className="event-card-image">
                                    {event.image ? (
                                        <img
                                            src={event.image}
                                            alt={event.title}
                                        />
                                    ) : (
                                        <div className="event-image-placeholder">
                                            תמונת האירוע
                                        </div>
                                    )}
                                </div>

                                <div className="event-card-content">
                                    <h3>{event.title}</h3>

                                    <p className="event-description">
                                        {event.description}
                                    </p>

                                    <div className="event-card-info">
                                        <p>
                                            <span>תאריך</span>
                                            {new Date(event.eventDate).toLocaleDateString("he-IL")}
                                        </p>

                                        <p>
                                            <span>שעות</span>
                                            {event.startTime} - {event.endTime}
                                        </p>
                                    </div>

                                    <div className="event-prices">
                                        <h4>מחירי כרטיסים</h4>

                                        <div className="price-list">
                                            {event.pricingTiers.map((tier) => (
                                                <span
                                                    className="price-tag"
                                                    key={tier._id}
                                                >
                                                    {tier.areaId?.name} · {tier.price} ₪
                                                </span>
                                            ))}
                                        </div>
                                    </div>

                                    <Link
                                        className="event-link"
                                        to={`/events/${event._id}`}
                                    >
                                        לפרטים נוספים
                                        <span>←</span>
                                    </Link>
                                </div>
                            </article>
                        ))}
                    </div>
                )}
            </section>
        </div>
    );
}