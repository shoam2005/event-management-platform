import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { apiRequest } from '../services/api.js';
import './OrganizerDashboardPage.css';

export default function OrganizerDashboardPage() {

    const { token } = useAuth();
    const navigate = useNavigate();
    const [events, setEvents] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [publishingId, setPublishingId] = useState(null);
    const [publishMessage, setPublishMessage] = useState('');

    // טעינת האירועים של המפיק המחובר
    useEffect(() => {
        const loadEvents = async () => {
            try {
                setLoading(true);
                const data = await apiRequest('/events/my-events', { token });
                setEvents(data.events || []);
            } catch (err) {
                setError(err.message || 'שגיאה בטעינת האירועים');
            } finally {
                setLoading(false);
            }
        };

        loadEvents();
    }, [token]);

    // פרסום כנס שנמצא במצב טיוטה
    const handlePublish = async (eventId) => {
        try {
            setPublishingId(eventId);
            setPublishMessage('');

            await apiRequest(`/events/${eventId}/publish`, {
                method: 'PATCH',
                token,
            });

            // עדכון סטטוס הכנס ברשימה לאחר פרסום מוצלח
            setEvents((prevEvents) =>
                prevEvents.map((event) =>
                    event._id === eventId
                        ? { ...event, publicationStatus: 'published' }
                        : event
                )
            );

            setPublishMessage('הכנס פורסם בהצלחה!');
        } catch (err) {
            setPublishMessage(err.message || 'שגיאה בפרסום הכנס');
        } finally {
            setPublishingId(null);
        }
    };

    return (
        <div className="organizer-dashboard" dir="rtl">
            <div className="dashboard-header">
                <h1>לוח הבקרה של המפיק</h1>
                <p>כאן אפשר לנהל ולעקוב אחר האירועים שלך</p>
            </div>

            <button
                className="create-event-button"
                type="button"
                onClick={() => navigate('/organizer/create-event')}
            >
                + יצירת כנס חדש
            </button>

            {loading && <p>טוען אירועים...</p>}

            {error && <p className="dashboard-error">{error}</p>}

            {!loading && !error && events.length === 0 && (
                <p className="empty-events">עדיין לא יצרת אירועים.</p>
            )}

            {!loading && !error && events.length > 0 && (
                <>
                    <p className="events-count">
                        נמצאו {events.length} אירועים
                    </p>

                    <div className="events-grid">
                        {events.map((event) => (
                            <div className="event-card" key={event._id}>
                                <div className="event-card-header">
                                    <h2>{event.title}</h2>

                                    <span
                                        className={`event-status ${event.publicationStatus === 'published'
                                            ? 'published'
                                            : 'draft'
                                            }`}
                                    >
                                        {event.publicationStatus === 'published'
                                            ? 'פורסם'
                                            : 'טיוטה'}
                                    </span>
                                </div>

                                {event.publicationStatus !== 'published' && (
                                    <>
                                        <button
                                            className="publish-event-button"
                                            type="button"
                                            onClick={() => handlePublish(event._id)}
                                            disabled={publishingId === event._id}
                                        >
                                            {publishingId === event._id ? 'מפרסם...' : 'פרסום הכנס'}
                                        </button>

                                        {publishMessage && (
                                            <p className="publish-message">{publishMessage}</p>
                                        )}
                                    </>
                                )}

                                <div className="event-details">
                                    <p>
                                        <span>📅</span>
                                        תאריך: {new Date(event.eventDate).toLocaleDateString('he-IL')}
                                    </p>

                                    <p>
                                        <span>🕒</span>
                                        שעות: {event.startTime} - {event.endTime}
                                    </p>
                                </div>
                            </div>
                        ))}
                    </div>
                </>
            )}
        </div>
    );
}