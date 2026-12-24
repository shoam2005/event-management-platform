import mongoose from "mongoose";
import dotenv from "dotenv";
import Hall from "../models/Hall.js";

dotenv.config();

// יצירת מושבים בשורה
function buildSeats(count, accessibleSeats = []) {
  return Array.from({ length: count }, (_, index) => {
    const seatNumber = index + 1;

    return {
      seatNumber,
      seatType: accessibleSeats.includes(seatNumber)
        ? "accessible"
        : "regular",
    };
  });
}

// יצירת שורות באזור
function buildRows(seatCounts, accessibleByRow = {}) {
  return seatCounts.map((count, index) => {
    const rowNumber = index + 1;

    return {
      rowNumber,
      seats: buildSeats(
        count,
        accessibleByRow[rowNumber] || []
      ),
    };
  });
}

// הגדרת מבנה האולם
const zones = [
  {
    name: "Zone A - Front Center",
    rows: buildRows([16, 16, 17, 17, 17, 17]),
  },
  {
    name: "Zone B - Main Center",
    rows: buildRows(Array(10).fill(18)),
  },
  {
    name: "Zone C - Left Wing",
    rows: buildRows(Array(12).fill(5), {
      11: [1],
      12: [1],
    }),
  },
  {
    name: "Zone D - Right Wing",
    rows: buildRows(Array(12).fill(5), {
      11: [5],
      12: [5],
    }),
  },
  {
    name: "Zone E - Rear Mezzanine",
    rows: buildRows(Array(5).fill(20)),
  },
];

// חישוב קיבולת האולם
const capacity = zones.reduce(
  (total, zone) =>
    total +
    zone.rows.reduce(
      (sum, row) => sum + row.seats.length,
      0
    ),
  0
);

// הכנסת האולם למסד הנתונים
async function seedHall() {
  try {
    await mongoose.connect(process.env.MONGO_URI);

    const existingHall = await Hall.findOne();

    if (existingHall) {
      console.log("Hall already exists:", existingHall._id);
      return;
    }

    const hall = await Hall.create({
      name: "Main Hall",
      capacity,
      zones,
    });

    console.log("Hall created successfully!");
    console.log("Hall ID:", hall._id);
    console.log("Total seats:", hall.capacity);
  } catch (error) {
    console.error("Seed failed:", error);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

seedHall();