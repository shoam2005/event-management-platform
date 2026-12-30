
import { Link, useLocation } from 'react-router-dom';
import { Ticket } from 'lucide-react';

import { useAuth } from '../../context/AuthContext.jsx';
import { getDashboardPathByRole } from '../../utils/roleRoutes.js';
import styles from './Footer.module.css';
import { SITE_NAME } from '../../config/siteConfig';

export default function Footer() {
    const { isAuthenticated, isAuthLoading, user } = useAuth();
    const location = useLocation();

    // לוח הבקרה לפי תפקיד (מפיק → /organizer, מנהל → /admin)
    const dashboardPath = getDashboardPathByRole(user?.role);

    return (
        <footer className={styles.footer}>
            <div className={styles.container}>

                <div className={styles.columns}>

                    {/* אודות המותג */}
                    <section className={styles.brand}>
                        <Link to="/" className={styles.logo}>
                            <Ticket size={29} aria-hidden="true" />
                            <strong>{SITE_NAME}.</strong>
                        </Link>

                        <p>
                            כל הכנסים וכל החוויות במקום אחד.
                            גלו אירועים חדשים, בחרו את המקום שלכם
                            והזמינו כרטיסים בקלות.
                        </p>
                    </section>

                    {/* ניווט */}
                    <section className={styles.column}>
                        <h3>ניווט מהיר</h3>

                        <Link to="/">דף הבית</Link>
                        <Link to="/events">כנסים ואירועים</Link>
                    </section>

                    {/* חשבון */}
                    <section className={styles.column}>
                        <h3>החשבון שלי</h3>

                        {isAuthLoading ? (
                            <span>טוען...</span>
                        ) : isAuthenticated ? (
                            <>
                                <Link to="/my-tickets">
                                    הכרטיסים שלי
                                </Link>

                                {dashboardPath && (
                                    <Link to={dashboardPath}>
                                        לוח הבקרה
                                    </Link>
                                )}
                            </>
                        ) : (
                            <>
                                <Link to="/login" state={location.state}>
                                    התחברות
                                </Link>

                                <Link to="/register" state={location.state}>
                                    הרשמה
                                </Link>
                            </>
                        )}
                    </section>

                </div>

                <div className={styles.bottom}>
                    © {new Date().getFullYear()} {SITE_NAME} — כל הזכויות שמורות.
                </div>

            </div>
        </footer>
    );
}
