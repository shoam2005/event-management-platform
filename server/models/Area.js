import mongoose from "mongoose";

// הגדרת מבנה הנתונים של אזור באולם
const areaSchema = new mongoose.Schema(
    {
        name: {
            type: String,
            required: true,
            trim: true,
        },
        capacity: {
            type: Number,
            required: true,
            min: 1,
        },
    },
    {
        timestamps: true,
    }
);

const Area = mongoose.model("Area", areaSchema);

export default Area;