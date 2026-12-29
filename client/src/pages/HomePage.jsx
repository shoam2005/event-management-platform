
import { useEffect, useState } from 'react';

import { fetchEvents } from '../services/api.js';

import HeroSection from '../components/home/HeroSection.jsx';
import FeaturesSection from '../components/home/FeaturesSection.jsx';
import UpcomingEvents from '../components/home/UpcomingEvents.jsx';
import OrganizerCTA from '../components/home/OrganizerCTA.jsx';

import './HomePage.css';

export default function HomePage() {
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;

    const loadEvents = async () => {
      try {
        const data = await fetchEvents();

        if (active) {
          setEvents(
            Array.isArray(data.events)
              ? data.events
              : []
          );
        }

      } catch (err) {
        if (active) {
          setError(
            err.message || 'שגיאה בטעינת האירועים'
          );
        }

      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    loadEvents();

    return () => {
      active = false;
    };

  }, []);

  return (
    <div className="home-page">

      <HeroSection />

      <FeaturesSection />

      <UpcomingEvents
        events={events}
        loading={loading}
        error={error}
      />

      <OrganizerCTA />

    </div>
  );
}
