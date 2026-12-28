
import {
  CalendarDays,
  Armchair,
  TicketCheck,
} from 'lucide-react';

import styles from './HomeSections.module.css';

const features = [
  {
    icon: CalendarDays,
    title: 'מגוון אירועים',
    description: 'כל הכנסים וההרצאות במקום אחד',
  },
  {
    icon: Armchair,
    title: 'בחירת מושבים אישית',
    description: 'בחרו את המקום שלכם במפת האולם',
  },
  {
    icon: TicketCheck,
    title: 'כרטיסים דיגיטליים',
    description: 'הכרטיסים שלכם זמינים בחשבון האישי',
  },
];

export default function FeaturesSection() {
  return (
    <section
      className={styles.features}
      aria-label="יתרונות המערכת"
    >
      {features.map(({ icon: Icon, title, description }) => (
        <article
          key={title}
          className={styles.feature}
        >
          <span className={styles.featureIcon}>
            <Icon size={29} aria-hidden="true" />
          </span>

          <div>
            <h3>{title}</h3>
            <p>{description}</p>
          </div>
        </article>
      ))}
    </section>
  );
}
