
import mongoose from "mongoose";

// הגדרת מחיר לאזור מסוים באירוע
const pricingTierSchema = new mongoose.Schema({
    areaId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Area",
        required: true,
    },
    price: {
        type: Number,
        required: true,
        validate: {
            validator: (value) => value > 0,
            message: "Price must be greater than zero",
        },
    },
});

// בדיקת מניעת אזור כפול באותו אירוע
const validateUniqueAreas = (tiers) => {
    const areaIds = tiers.map((tier) => String(tier.areaId));
    return new Set(areaIds).size === areaIds.length;
};

const agendaItemSchema = new mongoose.Schema({
    title: {
        type: String,
        required: true,
        trim: true,
    },
    description: {
        type: String,
        default: "",
        trim: true,
    },
});

// בקשת מחיקה/ביטול של המפיק לאירוע שממתין לאישור או שפורסם.
// pending = ממתינה למנהל, approved = אושרה (האירוע בוטל), rejected = נדחתה
const deletionRequestSchema = new mongoose.Schema(
    {
        status: {
            type: String,
            enum: ["pending", "approved", "rejected"],
            required: true,
        },
        reason: {
            type: String,
            trim: true,
            required: true,
            maxlength: 500,
        },
        requestedAt: {
            type: Date,
            required: true,
        },
        // תגובת המנהל (סיבת הדחייה, או סיבת ביטול ישיר)
        adminResponse: {
            type: String,
            trim: true,
            default: "",
            maxlength: 500,
        },
        respondedAt: {
            type: Date,
        },
    },
    { _id: false }
);

const eventSchema = new mongoose.Schema(
    {
        title: {
            type: String,
            required: true,
            trim: true,
        },
        description: {
            type: String,
            required: true,
        },
        image: {
            type: String,
        },
        organizerId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
        hallId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Hall",
            required: true,
        },
        eventDate: {
            type: Date,
            required: true,
        },
        startTime: {
            type: String,
            required: true,
        },
        endTime: {
            type: String,
            required: true,
        },
        status: {
            type: String,
            enum: ["upcoming", "ongoing", "completed", "cancelled"],
            required: true,
        },
        // draft = טיוטה (ניתנת לעריכה), pending = ממתין לאישור מנהל, published = פורסם
        publicationStatus: {
            type: String,
            enum: ["draft", "pending", "published"],
            default: "draft",
        },
        // סיבת הדחייה האחרונה של בקשת הפרסום (מתאפסת בשליחה מחדש)
        rejectionReason: {
            type: String,
            trim: true,
            default: "",
            maxlength: 500,
        },
        // מועד שליחת הבקשה האחרונה לאישור
        submittedAt: {
            type: Date,
        },
        // בקשת המחיקה/הביטול האחרונה של המפיק (לא קיים אם לא נשלחה בקשה)
        deletionRequest: {
            type: deletionRequestSchema,
            default: undefined,
        },
        // סיבת הביטול ומועדו (כאשר status = cancelled)
        cancellationReason: {
            type: String,
            trim: true,
            maxlength: 500,
        },
        cancelledAt: {
            type: Date,
        },
        // מונה שמשמש כנעילה: כל שריון/רכישה בתוך טרנזקציה מגדילים אותו,
        // כך שביטול מקביל של האירוע מתנגש בהם (ראו lockEventForSales)
        salesLockVersion: {
            type: Number,
        },
        // מונה שמשמש כנעילה בבדיקת האולם: אישור פרסום מגדיל אותו בכל
        // האירועים האחרים באותו אולם ותאריך, כך ששני אישורים מקבילים
        // של אירועים חופפים מתנגשים (ראו publishIfHallAvailable)
        scheduleLockVersion: {
            type: Number,
        },
        pricingTiers: {
            type: [pricingTierSchema],
            required: true,
            validate: [
                {
                    validator: (arr) => Array.isArray(arr) && arr.length > 0,
                    message: "Event must have at least one pricing tier",
                },
                {
                    validator: validateUniqueAreas,
                    message: "An area can only appear once in pricing tiers",
                },
            ],
        },
        agenda: {
            type: [agendaItemSchema],
            default: [],
        },
    },
    {
        timestamps: true,
    }
);

const Event = mongoose.model("Event", eventSchema);

// אירוע נחשב מפורסם אם הוא מסומן כך, או אם הוא אירוע ישן שנוצר
// לפני שהשדה publicationStatus נוסף. מקור אחד לכל השאילתות
export const PUBLISHED_FILTER = {
    $or: [
        { publicationStatus: "published" },
        { publicationStatus: { $exists: false } },
    ],
};

export default Event;
