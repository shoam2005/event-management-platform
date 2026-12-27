import mongoose from "mongoose";

const seatSchema = new mongoose.Schema(
    {
        eventId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Event",
            required: true,
        },

        zoneName: {
            type: String,
            required: true,
            trim: true,
        },

        row: {
            type: Number,
            required: true,
            min: 1,
        },

        seatNumber: {
            type: Number,
            required: true,
            min: 1,
        },

        seatType: {
            type: String,
            enum: ["regular", "vip", "accessible"],
            default: "regular",
        },

        isActive: {
            type: Boolean,
            required: true,
            default: true,
        },
    },
    {
        timestamps: true,
    }
);

seatSchema.index(
    {
        eventId: 1,
        zoneName: 1,
        row: 1,
        seatNumber: 1,
    },
    { unique: true }
);

const Seat = mongoose.model("Seat", seatSchema);

export default Seat;