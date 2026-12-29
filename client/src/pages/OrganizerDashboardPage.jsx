import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { apiRequest } from '../services/api.js';
import {
    SALES_LABELS,
    canOrganizerDelete,
    canOrganizerEdit,
    canRequestCancellation,
    getDisplayStatus,
    getEventErrorMessage,
    getPublicationStatus,
    hasPendingDeletionRequest,
    isCancelled,
} from '../utils/eventStatus.js';
import ReasonForm from '../components/events/ReasonForm.jsx';
import './OrganizerDashboardPage.css';

export default function OrganizerDashboardPage() {

    const { token, user } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();
    const [events, setEvents] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [submittingId, setSubmittingId] = useState(null);
    // הודעה לכל כרטיס בנפרד: { [eventId]: { type, text } }
    const [cardMessages, setCardMessages] = useState({});
    // הודעת הצלחה ברמת הדף (מדף העריכה, או אחרי מחיקת טיוטה)
    const [pageMessage, setPageMessage] = useState(location.state?.message || '');
    // הכרטיס שבו פתוח טופס בקשת הביטול, ופעולה שמתבצעת כרגע
    const [requestingId, setRequestingId] = useState(null);
    const [busyId, setBusyId] = useState(null);

    // הלוח פתוח למפיק בלבד (ProtectedRoute ובשרת). הבדיקה נשארת כהגנה נוספת
    const isOrganizer = user?.role === 'organizer';

    // ניקוי ההודעה מההיסטוריה, כדי שלא תוצג שוב ברענון
    useEffect(() => {
        if (location.state?.message) {
            navigate(location.pathname, { replace: true, state: null });
        }
    }, [location.pathname, location.state, navigate]);

    // טעינת האירועים של המפיק המחובר
    const loadEvents = useCallback(async () => {
        try {
            setLoading(true);
            setError('');
            const data = await apiRequest('/events/my-events', { token });
            setEvents(data.events || []);
        } catch (err) {
            setError(err.message || 'שגיאה בטעינת האירועים');
        } finally {
            setLoading(false);
        }
    }, [token]);

    useEffect(() => {
        loadEvents();
    }, [loadEvents]);

    // שליחת טיוטה לאישור המנהל, אחרי אישור של המפיק
    const handleSubmitForApproval = async (event) => {
        const confirmed = window.confirm(
            `לשלוח את "${event.title}" לאישור המנהל?\n\n` +
            'לאחר השליחה לא ניתן יהיה לערוך את הכנס בזמן ההמתנה לאישור, ' +
            'וגם לא לאחר פרסומו.'
        );

        if (!confirmed) {
            return;
        }

        try {
            setSubmittingId(event._id);
            setCardMessages((prev) => ({ ...prev, [event._id]: null }));

            const data = await apiRequest(`/events/${event._id}/submit`, {
                method: 'PATCH',
                token,
            });

            // עדכון הכרטיס לפי התשובה מהשרת
            setEvents((prevEvents) =>
                prevEvents.map((item) =>
                    item._id === event._id
                        ? {
                            ...item,
                            publicationStatus: data.event.publicationStatus,
                            rejectionReason: data.event.rejectionReason,
                            submittedAt: data.event.submittedAt,
                        }
                        : item
                )
            );

            setCardMessages((prev) => ({
                ...prev,
                [event._id]: { type: 'success', text: 'הכנס נשלח לאישור המנהל' },
            }));
        } catch (err) {
            setCardMessages((prev) => ({
                ...prev,
                [event._id]: {
                    type: 'error',
                    text: getEventErrorMessage(err, 'שגיאה בשליחת הכנס לאישור'),
                },
            }));

            // אם מצב האירוע השתנה בשרת – טוענים מחדש כדי להציג את המצב העדכני
            if (err.status === 409) {
                loadEvents();
            }
        } finally {
            setSubmittingId(null);
        }
    };

    const setCardMessage = (eventId, type, text) => {
        setCardMessages((prev) => ({ ...prev, [eventId]: { type, text } }));
    };

    // מחיקת טיוטה – מחיקה מיידית, בלי אישור מנהל
    const handleDeleteDraft = async (event) => {
        const confirmed = window.confirm(
            `למחוק את הטיוטה "${event.title}"?\n\nהכנס יימחק לצמיתות ולא ניתן יהיה לשחזר אותו.`
        );

        if (!confirmed) {
            return;
        }

        try {
            setBusyId(event._id);
            setCardMessages((prev) => ({ ...prev, [event._id]: null }));

            await apiRequest(`/events/${event._id}`, { method: 'DELETE', token });

            setEvents((prev) => prev.filter((item) => item._id !== event._id));
            setPageMessage(`הטיוטה "${event.title}" נמחקה`);
        } catch (err) {
            setCardMessage(event._id, 'error', getEventErrorMessage(err, 'מחיקת הטיוטה נכשלה'));

            if (err.status === 409 || err.status === 404) {
                loadEvents();
            }
        } finally {
            setBusyId(null);
        }
    };

    // שליחת בקשת ביטול עם סיבה. המצב המעודכן (כולל השהיית המכירה) נטען מהשרת
    const handleRequestCancellation = async (event, reason) => {
        try {
            setBusyId(event._id);
            setCardMessages((prev) => ({ ...prev, [event._id]: null }));

            await apiRequest(`/events/${event._id}/deletion-request`, {
                method: 'POST',
                token,
                body: { reason },
            });

            setRequestingId(null);
            await loadEvents();
            setCardMessage(event._id, 'success', 'בקשת הביטול נשלחה למנהל');
        } catch (err) {
            setCardMessage(event._id, 'error', getEventErrorMessage(err, 'שליחת הבקשה נכשלה'));

            if (err.status === 409 || err.status === 404) {
                setRequestingId(null);
                loadEvents();
            }
        } finally {
            setBusyId(null);
        }
    };

    return (
        <div className="organizer-dashboard" dir="rtl">
            <div className="dashboard-header">
                <h1>לוח הבקרה של המפיק</h1>
                <p>כאן אפשר לנהל ולעקוב אחר האירועים שלך</p>
            </div>

            {pageMessage && (
                <p className="dashboard-success" role="status">{pageMessage}</p>
            )}

            {isOrganizer && (
                <button
                    className="create-event-button"
                    type="button"
                    onClick={() => navigate('/organizer/create-event')}
                >
                    + יצירת כנס חדש
                </button>
            )}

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
                        {events.map((event) => {
                            const displayStatus = getDisplayStatus(event);
                            const publication = getPublicationStatus(event);
                            const editable = isOrganizer && canOrganizerEdit(event);
                            // טיוטה שמועדה עבר: אי אפשר לערוך או לשלוח, אבל אפשר למחוק
                            const deletableOnly =
                                isOrganizer && !editable && canOrganizerDelete(event);
                            const canRequest = isOrganizer && canRequestCancellation(event);
                            const request = event.deletionRequest;
                            const requestPending = hasPendingDeletionRequest(event);
                            const isBusy = busyId === event._id;
                            const message = cardMessages[event._id];

                            return (
                                <div className="event-card" key={event._id}>
                                    <div className="event-card-header">
                                        <h2>{event.title}</h2>

                                        <span className={`event-status ${displayStatus.key}`}>
                                            {displayStatus.label}
                                        </span>
                                    </div>

                                    {/* מצב המכירה – לכנס שפורסם ולא בוטל */}
                                    {publication === 'published' && !isCancelled(event) && event.salesStatus && (
                                        <span className={`sales-badge ${event.salesStatus}`}>
                                            {SALES_LABELS[event.salesStatus]}
                                        </span>
                                    )}

                                    {/* כנס שבוטל: הסיבה */}
                                    {isCancelled(event) && (
                                        <div className="event-cancelled-box">
                                            <strong>הכנס בוטל</strong>
                                            {event.cancellationReason && (
                                                <p>סיבה: {event.cancellationReason}</p>
                                            )}
                                            <span>הכנס הוסר מהקטלוג והמכירה נחסמה.</span>
                                        </div>
                                    )}

                                    {/* בקשת ביטול שממתינה למנהל */}
                                    {requestPending && !isCancelled(event) && (
                                        <div className="event-request-box pending" role="status">
                                            <strong>בקשת הביטול ממתינה לאישור המנהל</strong>
                                            <p>הסיבה שלך: {request.reason}</p>
                                            {publication === 'published' ? (
                                                <span>
                                                    מכירת הכרטיסים ושריון המושבים מושהים עד להחלטה.
                                                    אם הבקשה תידחה, המכירה תתחדש.
                                                </span>
                                            ) : (
                                                <span>
                                                    אם הבקשה תאושר, הכנס יימחק. עד להחלטה לא ניתן לטפל בבקשת הפרסום.
                                                </span>
                                            )}
                                        </div>
                                    )}

                                    {/* בקשת ביטול שנדחתה */}
                                    {request?.status === 'rejected' && !isCancelled(event) && (
                                        <div className="event-request-box rejected">
                                            <strong>בקשת הביטול נדחתה על ידי המנהל</strong>
                                            {request.adminResponse && (
                                                <p>תגובת המנהל: {request.adminResponse}</p>
                                            )}
                                            {publication === 'published' && event.salesStatus === 'open' && (
                                                <span>המכירה חודשה.</span>
                                            )}
                                        </div>
                                    )}

                                    {/* סיבת דחייה – בטיוטה שהמנהל החזיר לתיקון */}
                                    {editable && event.rejectionReason && (
                                        <div className="event-rejection">
                                            <strong>הבקשה נדחתה על ידי המנהל:</strong>
                                            <p>{event.rejectionReason}</p>
                                            <span>אפשר לתקן את הכנס ולשלוח אותו שוב לאישור.</span>
                                        </div>
                                    )}

                                    {publication === 'pending' && !isCancelled(event) && !requestPending && (
                                        <p className="event-info-note">
                                            הכנס ממתין לאישור המנהל. לא ניתן לערוך אותו בזמן ההמתנה.
                                        </p>
                                    )}

                                    {/* עריכה ושליחה לאישור – רק בטיוטה שלא בוטלה */}
                                    {editable && (
                                        <div className="event-actions">
                                            <Link
                                                className="edit-event-button"
                                                to={`/organizer/events/${event._id}/edit`}
                                            >
                                                עריכה
                                            </Link>

                                            <button
                                                className="publish-event-button"
                                                type="button"
                                                onClick={() => handleSubmitForApproval(event)}
                                                disabled={submittingId === event._id || isBusy}
                                            >
                                                {submittingId === event._id
                                                    ? 'שולח...'
                                                    : 'שליחה לאישור'}
                                            </button>

                                            <button
                                                className="delete-event-button"
                                                type="button"
                                                onClick={() => handleDeleteDraft(event)}
                                                disabled={submittingId === event._id || isBusy}
                                            >
                                                {isBusy ? 'מוחק...' : 'מחיקה'}
                                            </button>
                                        </div>
                                    )}

                                    {deletableOnly && (
                                        <div className="event-actions">
                                            <p className="event-info-note">
                                                מועד הכנס עבר, ולכן אי אפשר לערוך אותו או לשלוח אותו לאישור.
                                            </p>
                                            <button
                                                className="delete-event-button"
                                                type="button"
                                                onClick={() => handleDeleteDraft(event)}
                                                disabled={isBusy}
                                            >
                                                {isBusy ? 'מוחק...' : 'מחיקת הטיוטה'}
                                            </button>
                                        </div>
                                    )}

                                    {/* בקשת ביטול – לכנס שממתין לאישור או שפורסם */}
                                    {canRequest && requestingId !== event._id && (
                                        <div className="event-actions">
                                            <button
                                                className="delete-event-button"
                                                type="button"
                                                onClick={() => {
                                                    setRequestingId(event._id);
                                                    setCardMessages((prev) => ({ ...prev, [event._id]: null }));
                                                }}
                                            >
                                                בקשת ביטול
                                            </button>
                                        </div>
                                    )}

                                    {canRequest && requestingId === event._id && (
                                        <ReasonForm
                                            id={`cancel-request-${event._id}`}
                                            label="סיבת בקשת הביטול (תוצג למנהל)"
                                            hint={
                                                publication === 'published'
                                                    ? 'עם שליחת הבקשה תושהה מכירת הכרטיסים עד להחלטת המנהל. אם הבקשה תאושר, הכנס יבוטל.'
                                                    : 'אם המנהל יאשר את הבקשה, הכנס יימחק.'
                                            }
                                            placeholder="לדוגמה: המרצה המרכזי ביטל את השתתפותו"
                                            submitLabel="שליחת בקשת ביטול"
                                            busy={isBusy}
                                            onSubmit={(reason) => handleRequestCancellation(event, reason)}
                                            onCancel={() => setRequestingId(null)}
                                        />
                                    )}

                                    {message && (
                                        <p
                                            className={`card-message ${message.type}`}
                                            role={message.type === 'error' ? 'alert' : 'status'}
                                        >
                                            {message.text}
                                        </p>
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
                            );
                        })}
                    </div>
                </>
            )}
        </div>
    );
}
