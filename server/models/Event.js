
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
    time: {
        type: String,
        required: true,
    },
    title: {
        type: String,
        required: true,
        trim: true,
    },
    description: {
        type: String,
        default: "",
    },
});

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
        publicationStatus: {
            type: String,
            enum: ["draft", "published"],
            default: "draft",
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

export default Event;
