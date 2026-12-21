import { useState } from 'react';
import SeatingMapComponent, {
  buildSeatKey,
} from '../components/seatingMap/SeatingMap.jsx';
import {
  MOCK_AREAS,
  MOCK_OCCUPIED_SEATS,
} from '../components/seatingMap/mockSeatingData.js';

export default function EventSeatingPage() {
  const [selectedSeats, setSelectedSeats] = useState([]);

  const handleToggleSeat = (seat) => {
    const key = buildSeatKey(seat.zoneName, seat.rowNumber, seat.seatNumber);
    setSelectedSeats((prev) =>
      prev.some((s) => buildSeatKey(s.zoneName, s.rowNumber, s.seatNumber) === key)
        ? prev.filter((s) => buildSeatKey(s.zoneName, s.rowNumber, s.seatNumber) !== key)
        : [...prev, seat]
    );
  };

  return (
    <main style={{ padding: 24 }}>
      <h1>מפת ישיבה לאירוע</h1>

      <SeatingMapComponent
        areas={MOCK_AREAS}
        occupiedSeats={MOCK_OCCUPIED_SEATS}
        selectedSeats={selectedSeats}
        onToggleSeat={handleToggleSeat}
      />
    </main>
  );
}