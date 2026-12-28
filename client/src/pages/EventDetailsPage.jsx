import { useParams, Link } from "react-router-dom";
import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext.jsx";
import { fetchEventById } from "../services/api.js";
import "./EventDetailsPage.css";

// הודעה ללקוח כשהאירוע אינו פתוח למכירה (salesStatus מחושב בשרת)
const SALES_NOTICES = {
    paused: {
        title: "מכירת הכרטיסים מושהית זמנית",
        text: "לא ניתן לבחור מושבים לאירוע זה כרגע. נסו שוב מאוחר יותר.",
    },
    cancelled: {
        title: "האירוע בוטל",
        text: "לא ניתן לרכוש כרטיסים לאירוע זה.",
    },
    closed: {
        title: "המכירה לאירוע זה הסתיימה",
        text: "לא ניתן לרכוש כרטיסים לאירוע זה.",
    },
};

export default function EventDetailsPage() {
    const { id } = useParams();
    const { token, isAuthLoading, logout } = useAuth();

    // שמירת פרטי האירוע ומצבי העמוד
    const [event, setEvent] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    // שליפת פרטי האירוע לפי המזהה שבכתובת
    useEffect(() => {
        if (isAuthLoading || !token) return;

        let active = true;

        const fetchEvent = async () => {
            setLoading(true);
            setError("");
            setEvent(null);

            try {
                const data = await fetchEventById(id, token);

                if (active) {
                    setEvent(data.event);
                }

            } catch (err) {
                if (!active) return;

                if (err.status === 401) {
                    logout();
                    return;
                }

                if (err.status === 404) {
                    setError("האירוע לא נמצא.");
                } else {
                    setError("אירעה שגיאה בטעינת האירוע.");
                }

            } finally {
                if (active) {
                    setLoading(false);
                }
            }
        };

        fetchEvent();

        return () => {
            active = false;
        };

    }, [id, token, isAuthLoading, logout]);

    if (loading) {
        return <p className="details-message">טוען פרטי אירוע...</p>;
    }

    if (error) {
        return <p className="details-message">{error}</p>;
    }

    if (!event) {
        return <p className="details-message">האירוע לא נמצא.</p>;
    }

    // אירוע שאינו פתוח למכירה: מציגים הודעה במקום הקישור לבחירת מושבים
    const salesNotice =
        event.salesStatus && event.salesStatus !== "open"
            ? SALES_NOTICES[event.salesStatus] || SALES_NOTICES.closed
            : null;

    return (
        <div className="event-details-page">
            <div className="details-image">
                {event.image ? (
                    <img src={event.image} alt={event.title} />
                ) : (
                    <div className="details-image-placeholder">
                        תמונת האירוע
                    </div>
                )}
            </div>

            <div className="details-content">
                <p className="details-eyebrow">פרטי האירוע</p>

                <h1 className="event-details-title">{event.title}</h1>

                <p className="event-details-description">
                    {event.description}
                </p>

                <div className="event-info">
                    <div className="event-info-item">
                        <span>תאריך האירוע</span>
                        <strong>
                            {new Date(event.eventDate).toLocaleDateString("he-IL")}
                        </strong>
                    </div>

                    <div className="event-info-item">
                        <span>שעות האירוע</span>
                        <strong>
                            {event.startTime} - {event.endTime}
                        </strong>
                    </div>
                </div>

                {/* סדר היום של האירוע */}
                {event.agenda && event.agenda.length > 0 && (
                    <section className="agenda-section">
                        <h2>סדר היום</h2>

                        <div className="agenda-list">
                            {event.agenda.map((item, index) => (
                                <div className="agenda-item" key={item._id || index}>
                                    <h3>
                                        {index + 1}. {item.title}
                                    </h3>

                                    {item.description && (
                                        <p>{item.description}</p>
                                    )}
                                </div>
                            ))}
                        </div>
                    </section>
                )}

                {/* מעבר למפת הישיבה – רק כשהאירוע פתוח למכירה */}
                {salesNotice ? (
                    <div
                        className={`sales-notice ${event.salesStatus}`}
                        role="status"
                    >
                        <strong>{salesNotice.title}</strong>
                        <span>{salesNotice.text}</span>
                    </div>
                ) : (
                    <Link
                        className="seating-link"
                        to={`/events/${event._id}/seating`}
                    >
                        לבחירת מושבים
                        <span>←</span>
                    </Link>
                )}

                {/* חזרה לקטלוג האירועים */}
                <Link className="back-link" to="/events">
                    חזרה לקטלוג האירועים
                    <span>←</span>
                </Link>
            </div>
        </div>
    );
}