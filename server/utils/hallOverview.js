import Hall from '../models/Hall.js'

// סיכום מבנה האולם ללוח המנהל – קריאה בלבד.
// כל החישובים נעשים על המבנה הקבוע של האולם (Hall.zones), ולא על מושבי
// האירועים. אי-התאמות מוחזרות כהתראות, בלי לתקן את הנתונים

// סוגי המושבים כפי שהוגדרו במודל האולם (מקור אחד, בלי רשימה כפולה)
export const SEAT_TYPES = Hall.schema
  .path('zones')
  .schema.path('rows')
  .schema.path('seats')
  .schema.path('seatType').enumValues

const DEFAULT_SEAT_TYPE = 'regular'

// מפת הישיבה מציגה רק אזורים ששמם בתבנית "Zone A" עד "Zone E"
// (אותה תבנית כמו resolveAreaCode ברכיב המפה)
const MAP_ZONE_REGEX = /\bZONE\s*([A-E])\b/i

// השוואת שמות בלי תלות ברווחים ובאותיות גדולות/קטנות
const normalizeName = (name) => String(name ?? '').trim().toLowerCase()

// ספירה לפי סוג מושב. סוג שאינו מוכר במודל נספר תחת other
function countSeatTypes(seats) {
  const counts = Object.fromEntries(SEAT_TYPES.map((type) => [type, 0]))
  let other = 0

  for (const seat of seats) {
    const type = seat.seatType ?? DEFAULT_SEAT_TYPE

    if (type in counts) {
      counts[type] += 1
    } else {
      other += 1
    }
  }

  return other > 0 ? { ...counts, other } : counts
}

function addCounts(target, source) {
  for (const [type, count] of Object.entries(source)) {
    target[type] = (target[type] || 0) + count
  }

  return target
}

// סיכום אזור אחד, כולל ה-Area התואם לפי שם
function summarizeZone(zone, areaByName) {
  const rows = zone.rows || []
  const seats = rows.flatMap((row) => row.seats || [])
  const area = areaByName.get(normalizeName(zone.name)) || null

  return {
    name: zone.name,
    rowCount: rows.length,
    seatCount: seats.length,
    seatTypes: countSeatTypes(seats),
    onSeatingMap: MAP_ZONE_REGEX.test(zone.name || ''),
    area: area
      ? { _id: area._id, name: area.name, capacity: area.capacity }
      : null,
    // המבנה המלא – לתצוגה החזותית במפת הישיבה (צפייה בלבד)
    rows: rows.map((row) => ({
      rowNumber: row.rowNumber,
      seats: (row.seats || []).map((seat) => ({
        seatNumber: seat.seatNumber,
        seatType: seat.seatType ?? DEFAULT_SEAT_TYPE,
      })),
    })),
  }
}

// סיכום אולם אחד והתראות על אי-התאמה בתוכו
function summarizeHall(hall, areaByName) {
  const zones = (hall.zones || []).map((zone) => summarizeZone(zone, areaByName))
  const totalSeats = zones.reduce((sum, zone) => sum + zone.seatCount, 0)
  const seatTypes = zones.reduce(
    (sum, zone) => addCounts(sum, zone.seatTypes),
    {}
  )
  const warnings = []

  if (hall.capacity !== totalSeats) {
    warnings.push({
      code: 'capacity-mismatch',
      capacity: hall.capacity,
      totalSeats,
    })
  }

  for (const zone of zones) {
    if (!zone.area) {
      warnings.push({ code: 'zone-without-area', zone: zone.name })
    } else if (zone.area.capacity !== zone.seatCount) {
      warnings.push({
        code: 'area-capacity-mismatch',
        zone: zone.name,
        areaCapacity: zone.area.capacity,
        seatCount: zone.seatCount,
      })
    }

    if (!zone.onSeatingMap) {
      warnings.push({ code: 'zone-not-on-map', zone: zone.name })
    }
  }

  return {
    _id: hall._id,
    name: hall.name,
    capacity: hall.capacity,
    totalSeats,
    zoneCount: zones.length,
    rowCount: zones.reduce((sum, zone) => sum + zone.rowCount, 0),
    seatTypes,
    zones,
    warnings,
  }
}

// סיכום כל האולמות וכל ה-Areas.
// Area אינו מקושר לאולם במזהה, ולכן ההתאמה לאזור נעשית לפי השם
export function buildHallsOverview(halls, areas) {
  const areaByName = new Map()
  const warnings = []
  const seenAreaNames = new Set()

  for (const area of areas) {
    const key = normalizeName(area.name)

    if (seenAreaNames.has(key)) {
      warnings.push({ code: 'duplicate-area-name', area: area.name })
    } else {
      seenAreaNames.add(key)
      areaByName.set(key, area)
    }
  }

  const summaries = halls.map((hall) => summarizeHall(hall, areaByName))

  const zoneNames = new Set(
    halls.flatMap((hall) => (hall.zones || []).map((zone) => normalizeName(zone.name)))
  )

  const areaList = areas.map((area) => ({
    _id: area._id,
    name: area.name,
    capacity: area.capacity,
    matchesZone: zoneNames.has(normalizeName(area.name)),
  }))

  for (const area of areaList) {
    if (!area.matchesZone) {
      warnings.push({
        code: 'area-without-zone',
        area: area.name,
        capacity: area.capacity,
      })
    }
  }

  return {
    seatTypes: SEAT_TYPES,
    halls: summaries,
    areas: areaList,
    warnings,
  }
}
