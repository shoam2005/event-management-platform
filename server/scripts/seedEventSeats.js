import mongoose from "mongoose";
import dotenv from "dotenv";

import Hall from "../models/Hall.js";
import Event from "../models/Event.js";
import Seat from "../models/Seat.js";

dotenv.config();

const EVENT_ID = "6b27c41c2fad747d88551270";

async function seedEventSeats() {
  try {
    await mongoose.connect(process.env.MONGO_URI);

    console.log(
      "Connected database:",
      mongoose.connection.name
    );

    // בדיקה שאנחנו עובדים מול מסד הנתונים הנכון
    if (mongoose.connection.name !== "event_campus_db") {
      throw new Error("Wrong database");
    }

    // שליפת האולם הקבוע
    const hall = await Hall.findOne({
      name: "Main Hall",
    });

    if (!hall) {
      throw new Error("Hall not found");
    }

    // שליפת האירוע הקיים
    const event = await Event.findById(EVENT_ID);

    if (!event) {
      throw new Error("Event not found");
    }

    // בניית המושבים מתוך מבנה האולם
    const seats = [];

    for (const zone of hall.zones) {
      for (const row of zone.rows) {
        for (const seat of row.seats) {
          seats.push({
            eventId: event._id,
            zoneName: zone.name,
            row: row.rowNumber,
            seatNumber: seat.seatNumber,
            seatType: seat.seatType,
            isActive: true,
          });
        }
      }
    }

    if (seats.length !== hall.capacity) {
      throw new Error("Hall capacity mismatch");
    }

    await mongoose.connection.transaction(
      async (session) => {

        // בדיקת המושבים הקיימים
        const existingSeats = await Seat.find({
          eventId: event._id,
        }).session(session).lean();

        // מניעת מחיקה בטעות של מושבים חדשים
        if (
          existingSeats.length !== 3 ||
          existingSeats.some(
            (seat) => !seat.areaId || seat.zoneName
          )
        ) {
          throw new Error(
            "Unexpected existing seats. Migration stopped."
          );
        }

        // שיוך האירוע לאולם
        await Event.updateOne(
          { _id: event._id },
          { $set: { hallId: hall._id } },
          { session, runValidators: true }
        );

        // מחיקת שלושת מושבי הבדיקה בלבד
        await Seat.deleteMany(
          {
            eventId: event._id,
            _id: {
              $in: existingSeats.map((seat) => seat._id),
            },
          },
          { session }
        );

        // הכנסת המושבים החדשים
        await Seat.insertMany(seats, { session });
      }
    );

    console.log("Event updated successfully!");
    console.log("Event:", event.title);
    console.log("Hall ID:", hall._id);
    console.log("Seats created:", seats.length);

  } catch (error) {
    console.error("Seed failed:", error);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

seedEventSeats();