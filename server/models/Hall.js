import mongoose from "mongoose";

// 1. סכמת מושב בתוך שורה באולם
const seatSchema = new mongoose.Schema(
  {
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
  },
  { _id: false }
);

// 2. סכמת שורה בתוך אזור באולם
const rowSchema = new mongoose.Schema(
  {
    rowNumber: {
      type: Number,
      required: true,
      min: 1,
    },
    seats: {
      type: [seatSchema],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: "Row must contain at least one seat",
      },
    },
  },
  { _id: false }
);

// 3. סכמת אזור בתוך האולם
const zoneSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    rows: {
      type: [rowSchema],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: "Zone must contain at least one row",
      },
    },
  },
  { _id: false }
);

// 4. סכמת האולם הראשית
const hallSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      unique: true,
    },
    capacity: {
      type: Number,
      required: true,
      min: 1,
    },
    zones: {
      type: [zoneSchema],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: "Hall must contain at least one zone",
      },
    },
  },
  {
    timestamps: true,
  }
);

// ולידציה למניעת כפילויות בתוך אותו אולם (אזורים, שורות ומושבים)
hallSchema.pre("validate", function (next) {
  const zoneNames = new Set();

  for (const zone of this.zones || []) {
    const normalizedZone = zone.name?.trim().toLowerCase();
    if (zoneNames.has(normalizedZone)) {
      return next(new Error(`Duplicate zone name in hall: ${zone.name}`));
    }
    zoneNames.add(normalizedZone);

    const rowNumbers = new Set();
    for (const row of zone.rows || []) {
      if (rowNumbers.has(row.rowNumber)) {
        return next(
          new Error(`Duplicate row number ${row.rowNumber} in zone ${zone.name}`)
        );
      }
      rowNumbers.add(row.rowNumber);

      const seatNumbers = new Set();
      for (const seat of row.seats || []) {
        if (seatNumbers.has(seat.seatNumber)) {
          return next(
            new Error(
              `Duplicate seat number ${seat.seatNumber} in row ${row.rowNumber}, zone ${zone.name}`
            )
          );
        }
        seatNumbers.add(seat.seatNumber);
      }
    }
  }

  next();
});

const Hall = mongoose.model("Hall", hallSchema);

export default Hall;