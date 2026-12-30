import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { apiRequest } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { canOrganizerEdit, getEventErrorMessage } from '../utils/eventStatus.js';
import './CreateEventPage.css';

// המרת אירוע מהשרת למבנה של הטופס (במצב עריכה)
function toFormData(event) {
    return {
        title: event.title || '',
        description: event.description || '',
        image: event.image || '',
        // התאריך נשמר כ-ISO; שדה date בטופס צריך YYYY-MM-DD
        eventDate: event.eventDate ? String(event.eventDate).slice(0, 10) : '',
        startTime: event.startTime || '',
        endTime: event.endTime || '',
        agenda: (event.agenda || []).map((item) => ({
            title: item.title || '',
            description: item.description || '',
        })),
        // areaId מגיע מהשרת כאובייקט (populate) – בטופס משתמשים במזהה בלבד
        pricingTiers: (event.pricingTiers || []).map((tier) => ({
            areaId: String(tier.areaId?._id || tier.areaId),
            price: tier.price,
        })),
    };
}

// עמוד אחד ליצירת כנס ולעריכת טיוטה: אם יש :id בכתובת – מצב עריכה
export default function CreateEventPage() {

    const { token } = useAuth();
    const { id } = useParams();
    const navigate = useNavigate();
    const isEditMode = Boolean(id);
    const [editLoading, setEditLoading] = useState(isEditMode);
    const [editError, setEditError] = useState('');
    // שמירת פרטי הכנס שהמפיק מזין
    const [eventData, setEventData] = useState({
        title: '',
        description: '',
        image: '',
        eventDate: '',
        startTime: '',
        endTime: '',
        agenda: [],
        pricingTiers: [],
    });
    const [areas, setAreas] = useState([]);
    const [areasLoading, setAreasLoading] = useState(true);
    const [areasError, setAreasError] = useState('');
    const [submitLoading, setSubmitLoading] = useState(false);
    const [submitMessage, setSubmitMessage] = useState('');

    // טעינת אזורי האולם מהשרת
    useEffect(() => {
        const loadAreas = async () => {
            try {
                const data = await apiRequest('/halls/areas');
                setAreas(data.areas || []);
            } catch (error) {
                setAreasError(error.message || 'שגיאה בטעינת האזורים');
            } finally {
                setAreasLoading(false);
            }
        };

        loadAreas();
    }, []);

    // במצב עריכה: טעינת הטיוטה של המפיק ומילוי הטופס
    useEffect(() => {
        if (!isEditMode) {
            return undefined;
        }

        let active = true;

        apiRequest(`/events/my-events/${id}`, { token })
            .then((data) => {
                if (!active) {
                    return;
                }

                if (!canOrganizerEdit(data.event)) {
                    setEditError('לא ניתן לערוך כנס שנשלח לאישור, פורסם או בוטל.');
                    return;
                }

                setEventData(toFormData(data.event));
            })
            .catch((error) => {
                if (active) {
                    setEditError(
                        error.status === 404 ? 'הכנס לא נמצא.' : 'שגיאה בטעינת הכנס.'
                    );
                }
            })
            .finally(() => {
                if (active) {
                    setEditLoading(false);
                }
            });

        return () => {
            active = false;
        };
    }, [id, isEditMode, token]);

    // עדכון השדה שהמפיק משנה
    const handleChange = (e) => {
        const { name, value } = e.target;

        setEventData((prev) => ({
            ...prev,
            [name]: value,
        }));
    };

    // הוספת פריט חדש לסדר היום
    const addAgendaItem = () => {
        setEventData((prev) => ({
            ...prev,
            agenda: [
                ...prev.agenda,
                {
                    title: '',
                    description: '',
                },
            ],
        }));
    };

    // עדכון פריט בסדר היום
    const handleAgendaChange = (index, field, value) => {
        setEventData((prev) => ({
            ...prev,
            agenda: prev.agenda.map((item, i) =>
                i === index ? { ...item, [field]: value } : item
            ),
        }));
    };

    // עדכון המחיר של אזור באולם
    const handlePriceChange = (areaId, price) => {
        setEventData((prev) => {
            const numericPrice = price === '' ? '' : Number(price);

            const existingTier = prev.pricingTiers.find(
                (tier) => tier.areaId === areaId
            );

            if (existingTier) {
                return {
                    ...prev,
                    pricingTiers: prev.pricingTiers.map((tier) =>
                        tier.areaId === areaId
                            ? { ...tier, price: numericPrice }
                            : tier
                    ),
                };
            }

            return {
                ...prev,
                pricingTiers: [
                    ...prev.pricingTiers,
                    { areaId, price: numericPrice },
                ],
            };
        });
    };

    // שליחת פרטי הכנס לשרת
    const handleSubmit = async (e) => {
        e.preventDefault();

        setSubmitLoading(true);
        setSubmitMessage('');

        try {
            const eventPayload = {
                ...eventData,
                pricingTiers: eventData.pricingTiers.filter(
                    (tier) => tier.price !== ''
                ),
            };

            if (isEditMode) {
                // עריכת טיוטה: נשלחים רק השדות שהשרת מאפשר לעדכן
                await apiRequest(`/events/${id}`, {
                    method: 'PUT',
                    token,
                    body: {
                        title: eventPayload.title,
                        description: eventPayload.description,
                        image: eventPayload.image,
                        eventDate: eventPayload.eventDate,
                        startTime: eventPayload.startTime,
                        endTime: eventPayload.endTime,
                        agenda: eventPayload.agenda,
                        pricingTiers: eventPayload.pricingTiers,
                    },
                });

                navigate('/organizer', {
                    state: { message: 'השינויים בכנס נשמרו בהצלחה' },
                });
                return;
            }

            const data = await apiRequest('/events', {
                method: 'POST',
                token,
                body: eventPayload,
            });

            setSubmitMessage(data.message || 'הכנס נוצר בהצלחה!');
        } catch (error) {
            const fallback = isEditMode
                ? 'אירעה שגיאה בשמירת השינויים'
                : 'אירעה שגיאה ביצירת הכנס';
            setSubmitMessage(
                getEventErrorMessage(error, error.message || fallback)
            );
        } finally {
            setSubmitLoading(false);
        }
    };

    const header = (
        <div className="create-event-header">
            <h1>{isEditMode ? 'עריכת כנס' : 'יצירת כנס חדש'}</h1>
            <p>
                {isEditMode
                    ? 'עדכון פרטי הטיוטה לפני שליחתה לאישור המנהל'
                    : 'מלא את פרטי הכנס כדי להוסיף אותו למערכת'}
            </p>
        </div>
    );

    // מצב עריכה: טעינה, או כנס שלא ניתן לערוך
    if (isEditMode && (editLoading || editError)) {
        return (
            <div className="create-event-page" dir="rtl">
                {header}
                {editLoading ? (
                    <p>טוען את פרטי הכנס...</p>
                ) : (
                    <div className="edit-blocked">
                        <p>{editError}</p>
                        <Link to="/organizer">חזרה ללוח הבקרה</Link>
                    </div>
                )}
            </div>
        );
    }

    return (
        <div className="create-event-page" dir="rtl">
            {header}

            <form onSubmit={handleSubmit}>
                <section className="form-section">
                    <h2>פרטי הכנס</h2>

                    <div>
                        <label htmlFor="title">שם הכנס</label>
                        <input
                            id="title"
                            name="title"
                            type="text"
                            value={eventData.title}
                            onChange={handleChange}
                            placeholder="לדוגמה: כנס טכנולוגיה"
                        />
                    </div>

                    <div>
                        <label htmlFor="description">תיאור הכנס</label>
                        <textarea
                            id="description"
                            name="description"
                            value={eventData.description}
                            onChange={handleChange}
                            placeholder="כתבי כמה מילים על הכנס..."
                            rows="4"
                        />
                    </div>

                    <div>
                        <label htmlFor="image">קישור לתמונת הכנס</label>
                        <input
                            id="image"
                            name="image"
                            type="url"
                            value={eventData.image}
                            onChange={handleChange}
                            placeholder="https://example.com/image.jpg"
                        />
                    </div>
                </section>

                <section className="form-section">
                    <h2>מועד הכנס</h2>

                    <div>
                        <label htmlFor="eventDate">תאריך הכנס</label>
                        <input
                            id="eventDate"
                            name="eventDate"
                            type="date"
                            value={eventData.eventDate}
                            onChange={handleChange}
                        />
                    </div>

                    <div>
                        <label htmlFor="startTime">שעת התחלה</label>
                        <input
                            id="startTime"
                            name="startTime"
                            type="time"
                            value={eventData.startTime}
                            onChange={handleChange}
                        />
                    </div>

                    <div>
                        <label htmlFor="endTime">שעת סיום</label>
                        <input
                            id="endTime"
                            name="endTime"
                            type="time"
                            value={eventData.endTime}
                            onChange={handleChange}
                        />
                    </div>
                </section>


                <section className="form-section">
                    <h2>סדר יום</h2>

                    {eventData.agenda.map((item, index) => (
                        <div key={index}>
                            <h3>מפגש {index + 1}</h3>

                            <div>
                                <label>שם המפגש</label>
                                <input
                                    type="text"
                                    value={item.title}
                                    onChange={(e) =>
                                        handleAgendaChange(index, 'title', e.target.value)
                                    }
                                    placeholder="לדוגמה: הרצאה בנושא חדשנות"
                                />
                            </div>

                            <div>
                                <label>תיאור המפגש</label>
                                <textarea
                                    value={item.description}
                                    onChange={(e) =>
                                        handleAgendaChange(index, 'description', e.target.value)
                                    }
                                    placeholder="תיאור קצר של המפגש..."
                                    rows="3"
                                />
                            </div>
                        </div>
                    ))}

                    <button type="button" onClick={addAgendaItem}>
                        + הוספת מפגש לסדר היום
                    </button>
                </section>

                <section className="form-section">
                    <h2>תמחור לפי אזור באולם</h2>

                    {areasLoading && <p>טוען אזורים...</p>}

                    {areasError && <p>{areasError}</p>}

                    {!areasLoading && areas.length === 0 && (
                        <p>לא נמצאו אזורים באולם.</p>
                    )}

                    {areas.map((area) => {
                        const selectedTier = eventData.pricingTiers.find(
                            (tier) => tier.areaId === area._id
                        );

                        return (
                            <div key={area._id}>
                                <h3>{area.name}</h3>

                                <p>קיבולת: {area.capacity} מקומות</p>

                                <label htmlFor={`price-${area._id}`}>
                                    מחיר לכרטיס (₪)
                                </label>

                                <input
                                    id={`price-${area._id}`}
                                    type="number"
                                    min="1"
                                    value={selectedTier?.price || ''}
                                    onChange={(e) =>
                                        handlePriceChange(area._id, e.target.value)
                                    }
                                    placeholder="הזיני מחיר"
                                />
                            </div>
                        );
                    })}
                </section>
                <div className="form-actions">
                    <button
                        type="submit"
                        className="create-event-button"
                        disabled={submitLoading}
                    >
                        {isEditMode
                            ? submitLoading ? 'שומר...' : 'שמירת שינויים'
                            : submitLoading ? 'יוצר כנס...' : 'יצירת כנס'}
                    </button>

                    {isEditMode && (
                        <Link className="cancel-edit-link" to="/organizer">
                            ביטול וחזרה ללוח הבקרה
                        </Link>
                    )}

                    {submitMessage && <p>{submitMessage}</p>}
                </div>
            </form>
        </div>
    );
}
