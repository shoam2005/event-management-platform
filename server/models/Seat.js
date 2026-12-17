import mongoose from "mongoose";

const seatSchema = new mongoose.Schema(
  {
    areaId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Area",
      required: true,
    },
    eventId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Event",
      required: true,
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
  { eventId: 1, areaId: 1, row: 1, seatNumber: 1 },
  { unique: true }
);

const Seat = mongoose.model("Seat", seatSchema);

export default Seat;