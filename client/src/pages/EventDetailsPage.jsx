import { useParams, Link } from "react-router-dom";
import { useEffect, useState } from "react";
import "./EventDetailsPage.css";

export default function EventDetailsPage() {
    const { id } = useParams();

    // שמירת פרטי האירוע ומצבי העמוד
    const [event, setEvent] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    // שליפת פרטי האירוע לפי המזהה שבכתובת
    useEffect(() => {
        const fetchEvent = async () => {
            try {
                const response = await fetch(
                    `http://localhost:3000/api/events/${id}`
                );

                if (response.status === 404) {
                    setError("האירוע לא נמצא.");
                    return;
                }

                if (!response.ok) {
                    throw new Error("אירעה שגיאה בטעינת האירוע.");
                }

                const data = await response.json();
                setEvent(data.event);
            } catch (error) {
                setError(error.message);
            } finally {
                setLoading(false);
            }
        };

        fetchEvent();
    }, [id]);

    if (loading) {
        return <p className="details-message">טוען פרטי אירוע...</p>;
    }

    if (error) {
        return <p className="details-message">{error}</p>;
    }

    if (!event) {
        return <p className="details-message">האירוע לא נמצא.</p>;
    }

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

                <section className="pricing-section">
                    <h2>מחירי כרטיסים</h2>

                    <div className="pricing-list">
                        {event.pricingTiers.map((tier) => (
                            <div className="pricing-item" key={tier._id}>
                                <h3>{tier.areaId?.name}</h3>
                                <p>{tier.price} ₪</p>
                            </div>
                        ))}
                    </div>
                </section>

                <Link className="back-link" to="/events">
                    חזרה לקטלוג האירועים
                    <span>←</span>
                </Link>
            </div>
        </div>
    );
}