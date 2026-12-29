
import mongoose from "mongoose";
import Event, { PUBLISHED_FILTER } from "../models/Event.js";
import Seat from "../models/Seat.js";
import SeatReservation from "../models/seatReservation.js";
import Hall from "../models/Hall.js";
import Area from "../models/Area.js";
import {
  parseReason,
  hasEventEnded,
  hasEventStarted,
  getZoneToday,
  getZoneTodayAsEventDate,
  toPublicEvent,
  withLifecycleInfo,
  getPublicationStatus,
  deleteEventWithSeats,
  PUBLISHED_OR_PENDING_FILTER,
  SALES_FIELDS,
  getSalesStatus,
  buildViewableEventFilter,
} from "../utils/eventLifecycle.js";

// יצירת מושבים עבור כנס חדש לפי מבנה האולם
function buildEventSeats(hall, eventId) {
  const seats = [];

  for (const zone of hall.zones) {
    for (const row of zone.rows) {
      for (const seat of row.seats) {
        seats.push({
          eventId,
          zoneName: zone.name,
          row: row.rowNumber,
          seatNumber: seat.seatNumber,
          seatType: seat.seatType,
          isActive: true,
        });
      }
    }
  }

  return seats;
}

// פורמט שעה HH:MM (כמו ששדה time בדפדפן שולח)
const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

// השדות היחידים שמפיק רשאי לעדכן בטיוטה.
// status, publicationStatus, organizerId ו-hallId לעולם לא נלקחים מהבקשה
const EDITABLE_FIELDS = [
  "title",
  "description",
  "image",
  "eventDate",
  "startTime",
  "endTime",
  "pricingTiers",
  "agenda",
];

// תנאי לאירוע שהמפיק רשאי לשנות: שלו, במצב טיוטה ולא מבוטל.
// משמש כתנאי בעדכון האטומי, כך שהבדיקה והשינוי מתבצעים בפעולה אחת
const editableDraftFilter = (id, userId) => ({
  _id: id,
  organizerId: userId,
  publicationStatus: "draft",
  status: { $ne: "cancelled" },
});

// בדיקת אזורי התמחור: מערך לא ריק, מזהים תקינים, מחיר חיובי,
// בלי אזור כפול, וכל האזורים קיימים. מחזירה הודעת שגיאה או null
async function validatePricingTiers(pricingTiers) {
  if (!Array.isArray(pricingTiers) || pricingTiers.length === 0) {
    return "Event must have at least one pricing tier";
  }

  for (const tier of pricingTiers) {
    if (
      !tier ||
      !tier.areaId ||
      !mongoose.Types.ObjectId.isValid(tier.areaId) ||
      !Number.isFinite(tier.price) ||
      tier.price <= 0
    ) {
      return "Each pricing tier must have a valid areaId and a positive price";
    }
  }

  const areaIds = pricingTiers.map((tier) => String(tier.areaId));

  if (new Set(areaIds).size !== areaIds.length) {
    return "An area can only appear once in pricing tiers";
  }

  const existingAreas = await Area.find({
    _id: { $in: areaIds },
  }).select("_id");

  if (existingAreas.length !== areaIds.length) {
    return "One or more areas do not exist";
  }

  return null;
}

// בדיקת השדות שנשלחו לעדכון טיוטה (רק השדות שנשלחו נבדקים).
// current = השעות הנוכחיות של האירוע, לבדיקת התאמה בין שעת התחלה לסיום
function validateEventUpdate(updateData, current) {
  for (const field of ["title", "description"]) {
    if (
      updateData[field] !== undefined &&
      (typeof updateData[field] !== "string" || !updateData[field].trim())
    ) {
      return `${field} must be a non-empty string`;
    }
  }

  if (updateData.image !== undefined && typeof updateData.image !== "string") {
    return "image must be a string";
  }

  if (updateData.eventDate !== undefined) {
    const date = new Date(updateData.eventDate);

    if (Number.isNaN(date.getTime())) {
      return "eventDate is not a valid date";
    }

    // לפי התאריך של היום בישראל, בלי תלות באזור הזמן של השרת
    if (date.toISOString().slice(0, 10) < getZoneToday()) {
      return "eventDate must be in the future";
    }
  }

  for (const field of ["startTime", "endTime"]) {
    if (
      updateData[field] !== undefined &&
      (typeof updateData[field] !== "string" ||
        !TIME_REGEX.test(updateData[field]))
    ) {
      return `${field} must be in HH:MM format`;
    }
  }

  // השוואה בין שעת ההתחלה לשעת הסיום, לפי הערכים שיהיו אחרי העדכון
  const startTime = updateData.startTime ?? current.startTime;
  const endTime = updateData.endTime ?? current.endTime;

  if (
    TIME_REGEX.test(startTime || "") &&
    TIME_REGEX.test(endTime || "") &&
    endTime <= startTime
  ) {
    return "endTime must be after startTime";
  }

  // אירוע שמתקיים היום: שעת ההתחלה (בשעון ישראל) חייבת להיות עתידית
  if (updateData.eventDate !== undefined || updateData.startTime !== undefined) {
    const merged = {
      eventDate: updateData.eventDate ?? current.eventDate,
      startTime,
    };

    if (TIME_REGEX.test(startTime || "") && hasEventStarted(merged)) {
      return "eventDate must be in the future";
    }
  }

  if (updateData.agenda !== undefined) {
    if (!Array.isArray(updateData.agenda)) {
      return "agenda must be an array";
    }

    const invalidItem = updateData.agenda.some(
      (item) =>
        !item ||
        typeof item.title !== "string" ||
        !item.title.trim() ||
        (item.description !== undefined && typeof item.description !== "string")
    );

    if (invalidItem) {
      return "Each agenda item must have a title";
    }
  }

  return null;
}

// שדות חובה ביצירת כנס
const REQUIRED_CREATE_FIELDS = [
  "title",
  "description",
  "eventDate",
  "startTime",
  "endTime",
];

// בדיקת כנס חדש: שדות החובה קיימים, ואז אותן בדיקות כמו בעריכת טיוטה
// (תאריך ושעת התחלה עתידיים לפי שעון ישראל, פורמט השעות, סיום אחרי
// התחלה וסדר יום תקין). מחזירה הודעת שגיאה או null
function validateNewEvent(body) {
  for (const field of REQUIRED_CREATE_FIELDS) {
    if (body?.[field] === undefined || body[field] === null || body[field] === "") {
      return `${field} is required`;
    }
  }

  const data = {};

  [...REQUIRED_CREATE_FIELDS, "image", "agenda"].forEach((field) => {
    if (body[field] !== undefined) {
      data[field] = body[field];
    }
  });

  return validateEventUpdate(data, {});
}

// כשעדכון אטומי של מפיק לא מצא אירוע מתאים – בירור הסיבה והחזרת קוד מדויק
async function explainOrganizerFailure(id, userId, action) {
  const event = await Event.findById(id).select(
    "organizerId publicationStatus status eventDate startTime"
  );

  if (!event) {
    return { code: 404, message: "Event not found" };
  }

  if (event.organizerId.toString() !== String(userId)) {
    return { code: 403, message: "You can only manage your own events" };
  }

  if (event.status === "cancelled") {
    return { code: 409, message: "Event is cancelled" };
  }

  // אירוע ישן ללא השדה נחשב מפורסם
  const publicationStatus = event.publicationStatus || "published";

  if (publicationStatus !== "draft") {
    return {
      code: 409,
      message: `Only draft events can be changed. Current status: ${publicationStatus}`,
    };
  }

  if (action === "submit" && hasEventStarted(event)) {
    return { code: 409, message: "Event date has already passed" };
  }

  return { code: 409, message: "Event state has changed. Please reload" };
}

// השדות שהקטלוג ודף הבית מציגים, ובנוסף השדות שנדרשים לחישוב salesStatus
const CATALOG_FIELDS = `_id title description image eventDate startTime endTime ${SALES_FIELDS}`;

// כללי הצפייה (buildViewableEventFilter) נמצאים ב-utils/eventLifecycle.js,
// כדי ששני נתיבי זמינות המושבים ישתמשו באותו מקור

// שליפת אירועים שפורסמו עבור הקטלוג הציבורי ודף הבית.
// טיוטות ואירועים שממתינים לאישור לא מוצגים. אירועים של היום (לפי
// שעון ישראל) עדיין מוצגים. כל אירוע מוחזר בלי שדות פנימיים ועם salesStatus.
// lean: אירוע ישן ללא publicationStatus נשאר בלי השדה ונחשב "פורסם"
export const getEvents = async (req, res, next) => {
  try {
    const events = await Event.find({
      status: "upcoming",
      eventDate: { $gte: getZoneTodayAsEventDate() },
      ...PUBLISHED_FILTER,
    })
      .select(CATALOG_FIELDS)
      .sort({ eventDate: 1 })
      .lean();

    const now = new Date();

    return res.status(200).json({
      count: events.length,
      events: events.map((event) => toPublicEvent(event, now)),
    });

  } catch (error) {
    return next(error);
  }
};

// שליפת כל האירועים של המארגן המחובר
export const getMyEvents = async (req, res, next) => {
  try {
    const events = await Event.find({
      organizerId: req.user.userId,
    })
      .sort({ createdAt: -1 })
      .populate("pricingTiers.areaId", "name capacity");

    const now = new Date();

    return res.status(200).json({
      count: events.length,
      events: events.map((event) => withLifecycleInfo(event, now)),
    });
  } catch (error) {
    return next(error);
  }
};

// שליפת אירוע של המפיק המחובר בכל מצב (לעריכת טיוטה).
// אירוע של מפיק אחר מחזיר 404, כדי לא לחשוף טיוטות של אחרים
export const getMyEventById = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(404).json({
        message: "Event not found",
      });
    }

    const event = await Event.findOne({
      _id: id,
      organizerId: req.user.userId,
    }).populate("pricingTiers.areaId", "name capacity");

    if (!event) {
      return res.status(404).json({
        message: "Event not found",
      });
    }

    return res.status(200).json({ event });
  } catch (error) {
    return next(error);
  }
};

// שליפת פרטי אירוע כולל פרטי האזורים והתמחור, למשתמש מחובר בלבד.
// אירוע שהמשתמש אינו רשאי לראות מחזיר 404 (בלי לחשוף שהוא קיים)
export const getEventById = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(404).json({
        message: "Event not found",
      });
    }

    const event = await Event.findOne(buildViewableEventFilter(id, req.user))
      .populate("pricingTiers.areaId", "name capacity")
      .lean();

    if (!event) {
      return res.status(404).json({
        message: "Event not found",
      });
    }

    // בלי שדות פנימיים (בקשות ביטול, סיבות), ועם מצב המכירה בלבד
    return res.status(200).json({ event: toPublicEvent(event) });
  } catch (error) {
    return next(error);
  }
};

// שליפת זמינות מושבים בזמן אמת לאירוע (כולל seatId ונעילות פעילות)
export const getEventAvailability = async (req, res, next) => {
  try {
    const { id } = req.params;

    // בדיקת תקינות מזהה האירוע
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        message: "Invalid event ID format",
      });
    }

    // שליפת האירוע, כולל מזהה האולם ופרטי אזורי התמחור
    // (רק אם המשתמש רשאי לצפות באירוע – אותם כללים כמו בפרטי האירוע)
    // כולל השדות לחישוב מצב המכירה. lean: אירוע ישן ללא publicationStatus
    // נשאר בלי השדה ונחשב "פורסם" (בלי ברירת המחדל draft של Mongoose)
    const event = await Event.findOne(buildViewableEventFilter(id, req.user))
      .select(`hallId pricingTiers ${SALES_FIELDS}`)
      .populate("pricingTiers.areaId", "name capacity")
      .lean();

    if (!event) {
      return res.status(404).json({
        message: "Event not found",
      });
    }

    // שליפת מבנה האולם
    const hall = await Hall.findById(event.hallId).lean();

    if (!hall) {
      return res.status(404).json({
        message: "Hall not found",
      });
    }

    const now = new Date();

    // שליפת המושבים והשמירות הפעילות במקביל
    const [seats, activeHolds] = await Promise.all([
      Seat.find({ eventId: id }).lean(),

      SeatReservation.find({
        eventId: id,
        expiresAt: { $gt: now },
      }).lean(),
    ]);

    // מיפוי שמירות לפי מזהה מושב
    const holdBySeatId = new Map(
      activeHolds.map((hold) => [
        String(hold.seatId),
        hold,
      ])
    );

    const currentUserId = String(req.user.userId);

    // בניית נתוני זמינות.
    // פרטי שריון (מזהה השריון, מועד התפוגה ומזהה הלקוח) מוחזרים רק על
    // שריון של המשתמש המחובר עצמו. על שריון של אחר מוחזר רק status: "held",
    // כדי לא לחשוף מזהי לקוחות אחרים או פרטי שריונים פנימיים.
    // heldByCustomerId נשאר (רק לשריון שלי) לתאימות עם useSeatHold
    const availability = seats.map((seat) => {
      const hold = holdBySeatId.get(String(seat._id));
      const heldByMe = Boolean(hold) && String(hold.customerId) === currentUserId;

      const status = !seat.isActive
        ? "occupied"
        : hold
          ? "held"
          : "available";

      return {
        seatId: String(seat._id),
        zoneName: seat.zoneName,
        rowNumber: seat.row,
        seatNumber: seat.seatNumber,
        seatType: seat.seatType,
        isAccessible: seat.seatType === "accessible",
        status,
        heldByMe,
        holdId: heldByMe ? String(hold._id) : null,
        holdExpiresAt: heldByMe ? hold.expiresAt : null,
        heldByCustomerId: heldByMe ? currentUserId : null,
      };
    });

    // התאמת מבנה האולם למפת הישיבה
    const areas = hall.zones.map((zone) => ({
      name: zone.name,

      rows: zone.rows.map((row) => ({
        rowNumber: row.rowNumber,

        seats: row.seats.map((seat) => ({
          seatNumber: seat.seatNumber,
          seatType: seat.seatType,
          isAccessible: seat.seatType === "accessible",
        })),
      })),
    }));

    return res.status(200).json({
      eventId: String(event._id),
      // מצב המכירה (מחושב בשרת לפי שעון ישראל) ומצב הפרסום – כדי שמפת
      // הישיבה תציג הודעה ותשבית בחירה כשהאירוע אינו פתוח למכירה
      salesStatus: getSalesStatus(event, now),
      publicationStatus: getPublicationStatus(event),
      pricingTiers: event.pricingTiers || [],
      areas,
      seats: availability,
    });

  } catch (error) {
    return next(error);
  }
};

// יצירת אירוע חדש כטיוטה לאחר בדיקת תקינות האזורים והמחירים
export const createEvent = async (req, res, next) => {
  try {
    // בדיקת התאריך, השעות והתוכן – בדיוק כמו בעריכת טיוטה
    const validationError = validateNewEvent(req.body);

    if (validationError) {
      return res.status(400).json({
        message: validationError,
      });
    }

    // חיפוש האולם שבו יתקיים האירוע
    const hall = await Hall.findOne({
      name: "Main Hall",
    });

    if (!hall) {
      return res.status(500).json({
        message: "Hall configuration not found",
      });
    }

    const pricingTiers = req.body.pricingTiers;

    // בדיקת אזורי התמחור (אותה בדיקה כמו בעריכת טיוטה)
    const pricingError = await validatePricingTiers(pricingTiers);

    if (pricingError) {
      return res.status(400).json({
        message: pricingError,
      });
    }

    // רק שדות התוכן נלקחים מהבקשה. הסטטוס, מצב הפרסום, המפיק והאולם
    // נקבעים בשרת בלבד, ואי אפשר לעקוף אותם דרך req.body
    const eventData = {
      title: req.body.title,
      description: req.body.description,
      image: req.body.image,
      eventDate: req.body.eventDate,
      startTime: req.body.startTime,
      endTime: req.body.endTime,
      pricingTiers,
      agenda: req.body.agenda || [],
      status: "upcoming",
      publicationStatus: "draft",
      organizerId: req.user.userId,
      hallId: hall._id,
    };

    const newEvent = new Event(eventData);

    const seats = buildEventSeats(
      hall,
      newEvent._id
    );

    // יצירת האירוע והמושבים בטרנזקציה אחת
    await mongoose.connection.transaction(
      async (session) => {
        await newEvent.save({ session });

        await Seat.insertMany(seats, {
          session,
        });
      }
    );

    return res.status(201).json({
      message: "Event created successfully",
      event: newEvent,
      seatsCreated: seats.length,
    });
  } catch (error) {
    return next(error);
  }
};

// שליחת טיוטה לאישור המנהל (מחליף את הפרסום הישיר).
// המעבר draft -> pending מתבצע בעדכון אטומי אחד, עם כל התנאים:
// בעלות, מצב טיוטה, לא מבוטל ותאריך עתידי
export const submitForApproval = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        message: "Invalid event ID",
      });
    }

    const now = new Date();

    // בדיקה מדויקת של שעת ההתחלה בשעון ישראל. התנאי בעדכון האטומי
    // (תאריך מהיום והלאה) מונע שליחה של אירוע מיום שכבר עבר
    const current = await Event.findOne(
      editableDraftFilter(id, req.user.userId)
    ).select("eventDate startTime");

    if (current && hasEventStarted(current, now)) {
      return res.status(409).json({ message: "Event date has already passed" });
    }

    const event = await Event.findOneAndUpdate(
      {
        ...editableDraftFilter(id, req.user.userId),
        eventDate: { $gte: getZoneTodayAsEventDate(now) },
      },
      {
        $set: {
          publicationStatus: "pending",
          submittedAt: now,
          rejectionReason: "",
        },
      },
      { returnDocument: 'after' }
    );

    if (!event) {
      const failure = await explainOrganizerFailure(id, req.user.userId, "submit");
      return res.status(failure.code).json({ message: failure.message });
    }

    return res.status(200).json({
      message: "Event submitted for approval",
      event,
    });
  } catch (error) {
    return next(error);
  }
};

// עריכת טיוטה – רק המפיק שיצר את האירוע, רק במצב טיוטה ולא מבוטל.
// רק שדות מתוך EDITABLE_FIELDS מתעדכנים. האולם והמושבים לא משתנים
export const updateEvent = async (req, res, next) => {
  try {
    const { id } = req.params;
    const userId = req.user.userId;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        message: "Invalid event ID",
      });
    }

    // איסוף השדות המותרים בלבד מתוך הבקשה
    const updateData = {};

    EDITABLE_FIELDS.forEach((field) => {
      if (req.body[field] !== undefined) {
        updateData[field] = req.body[field];
      }
    });

    if (Object.keys(updateData).length === 0) {
      return res.status(400).json({
        message: "No editable fields were provided",
      });
    }

    // שליפת הטיוטה (רק אם היא של המפיק וניתנת לעריכה) לצורך הבדיקות
    const current = await Event.findOne(editableDraftFilter(id, userId)).select(
      "eventDate startTime endTime"
    );

    if (!current) {
      const failure = await explainOrganizerFailure(id, userId, "update");
      return res.status(failure.code).json({ message: failure.message });
    }

    const validationError = validateEventUpdate(updateData, current);

    if (validationError) {
      return res.status(400).json({
        message: validationError,
      });
    }

    // התמחור נבדק מול האזורים הקיימים. hallId לא ניתן לעריכה, ולכן
    // המושבים שנוצרו לאירוע לפי מבנה האולם נשארים תואמים
    if (updateData.pricingTiers !== undefined) {
      const pricingError = await validatePricingTiers(updateData.pricingTiers);

      if (pricingError) {
        return res.status(400).json({
          message: pricingError,
        });
      }
    }

    // העדכון עצמו אטומי עם אותם תנאים: אם בינתיים האירוע נשלח לאישור
    // או בוטל, העדכון לא יתבצע
    const updatedEvent = await Event.findOneAndUpdate(
      editableDraftFilter(id, userId),
      { $set: updateData },
      { returnDocument: 'after', runValidators: true }
    );

    if (!updatedEvent) {
      const failure = await explainOrganizerFailure(id, userId, "update");
      return res.status(failure.code).json({ message: failure.message });
    }

    return res.status(200).json({
      message: "Event updated successfully",
      event: updatedEvent,
    });
  } catch (error) {
    return next(error);
  }
};

// מחיקת טיוטה על ידי המפיק שיצר אותה – בלי צורך באישור מנהל.
// מוחקת פיזית את האירוע ואת המושבים שלו בטרנזקציה אחת, ורק אם אין
// לאירוע הזמנות או כרטיסים. כל התנאים נבדקים בתוך הטרנזקציה
export const deleteDraftEvent = async (req, res, next) => {
  try {
    const { id } = req.params;
    const userId = req.user.userId;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        message: "Invalid event ID",
      });
    }

    const result = await deleteEventWithSeats(editableDraftFilter(id, userId));

    if (result === "has-purchases") {
      return res.status(409).json({
        message: "Event has orders or tickets and cannot be deleted",
      });
    }

    if (result === "not-matched") {
      const failure = await explainOrganizerFailure(id, userId, "delete");
      return res.status(failure.code).json({ message: failure.message });
    }

    return res.status(200).json({
      message: "Event deleted successfully",
      eventId: id,
    });
  } catch (error) {
    return next(error);
  }
};

// כשבקשת מחיקה לא נשמרה – בירור הסיבה והחזרת קוד מדויק
async function explainDeletionRequestFailure(id, userId) {
  const event = await Event.findById(id).select(
    "organizerId publicationStatus status eventDate endTime deletionRequest"
  );

  if (!event) {
    return { code: 404, message: "Event not found" };
  }

  if (event.organizerId.toString() !== String(userId)) {
    return { code: 403, message: "You can only manage your own events" };
  }

  if (event.status === "cancelled") {
    return { code: 409, message: "Event is cancelled" };
  }

  if (hasEventEnded(event)) {
    return { code: 409, message: "Event has already ended" };
  }

  if (getPublicationStatus(event) === "draft") {
    return {
      code: 409,
      message: "Draft events can be deleted directly without a request",
    };
  }

  if (event.deletionRequest?.status === "pending") {
    return { code: 409, message: "A deletion request is already pending" };
  }

  return { code: 409, message: "Event state has changed. Please reload" };
}

// בקשת מחיקה/ביטול עם סיבה, לאירוע שממתין לאישור או שפורסם.
// הבקשה נשמרת בעדכון אטומי: שלו, לא מבוטל ולא הסתיים, ואין בקשה פתוחה.
// כל עוד הבקשה פתוחה, המנהל לא יכול לאשר או לדחות את בקשת הפרסום
export const requestEventDeletion = async (req, res, next) => {
  try {
    const { id } = req.params;
    const userId = req.user.userId;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        message: "Invalid event ID",
      });
    }

    const { reason, error } = parseReason(req.body);

    if (error) {
      return res.status(400).json({ message: error });
    }

    // אירוע שהסתיים לא ניתן לביטול. הבדיקה המדויקת (כולל שעת הסיום)
    // נעשית לפני העדכון; שאר התנאים נבדקים בעדכון האטומי עצמו
    const current = await Event.findOne({ _id: id, organizerId: userId }).select(
      "status eventDate endTime"
    );

    if (current && hasEventEnded(current)) {
      return res.status(409).json({ message: "Event has already ended" });
    }

    const now = new Date();

    const event = await Event.findOneAndUpdate(
      {
        _id: id,
        organizerId: userId,
        status: { $nin: ["cancelled", "completed"] },
        "deletionRequest.status": { $ne: "pending" },
        ...PUBLISHED_OR_PENDING_FILTER,
      },
      {
        $set: {
          deletionRequest: {
            status: "pending",
            reason,
            requestedAt: now,
            adminResponse: "",
          },
        },
      },
      { returnDocument: 'after', runValidators: true }
    );

    if (!event) {
      const failure = await explainDeletionRequestFailure(id, userId);
      return res.status(failure.code).json({ message: failure.message });
    }

    return res.status(200).json({
      message: "Deletion request submitted",
      event,
    });
  } catch (error) {
    return next(error);
  }
};
