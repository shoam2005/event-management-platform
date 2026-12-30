
import { useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
    Ticket,
    Menu,
    X,
    LogOut,
    UserRound,
} from 'lucide-react';

import { useAuth } from '../../context/AuthContext.jsx';
import { getDashboardPathByRole } from '../../utils/roleRoutes.js';
import styles from './Navbar.module.css';
import { SITE_NAME } from '../../config/siteConfig';

export default function Navbar() {
    const {
        user,
        isAuthenticated,
        isAuthLoading,
        logout,
    } = useAuth();

    const location = useLocation();
    const navigate = useNavigate();
    const [openLocation, setOpenLocation] = useState(null);

    // לוח הבקרה לפי תפקיד: מפיק → /organizer, מנהל → /admin, ללקוח אין
    const dashboardPath = isAuthenticated
        ? getDashboardPathByRole(user?.role)
        : null;

    const isMenuOpen = openLocation === location.key;

    const closeMenu = () => setOpenLocation(null);

    const toggleMenu = () => {
        setOpenLocation(isMenuOpen ? null : location.key);
    };

    // התנתקות ומעבר לדף הבית. בלי המעבר, יציאה מעמוד מוגן הייתה מפנה
    // להתחברות עם כתובת העמוד כיעד, והמשתמש הבא שמתחבר היה מועבר אליו
    const handleLogout = () => {
        navigate('/', { replace: true });
        logout();
        closeMenu();
    };

    const getLinkClass = ({ isActive }) =>
        `${styles.navLink} ${isActive ? styles.active : ''}`;

    return (
        <header className={styles.header}>
            <div className={styles.container}>

                {/* לוגו */}
                <Link
                    to="/"
                    className={styles.logo}
                    onClick={closeMenu}
                    aria-label={`${SITE_NAME} - דף הבית`}
                >
                    <span className={styles.logoIcon}>
                        <Ticket size={27} aria-hidden="true" />
                    </span>

                    <span className={styles.logoText}>
                        <strong>{SITE_NAME}.</strong>            <small>כנסים ואירועים</small>
                    </span>
                </Link>

                {/* כפתור תפריט למובייל */}
                <button
                    type="button"
                    className={styles.menuToggle}
                    onClick={toggleMenu}
                    aria-label={isMenuOpen ? 'סגירת תפריט' : 'פתיחת תפריט'}
                    aria-expanded={isMenuOpen}
                    aria-controls="main-navigation"
                >
                    {isMenuOpen ? <X size={25} /> : <Menu size={25} />}
                </button>

                <div
                    id="main-navigation"
                    className={`${styles.navigation} ${isMenuOpen ? styles.navigationOpen : ''
                        }`}
                >
                    {/* קישורי ניווט */}
                    <nav className={styles.navLinks} aria-label="ניווט ראשי">

                        <NavLink
                            to="/"
                            end
                            className={getLinkClass}
                            onClick={closeMenu}
                        >
                            דף הבית
                        </NavLink>

                        <NavLink
                            to="/events"
                            className={getLinkClass}
                            onClick={closeMenu}
                        >
                            כנסים ואירועים
                        </NavLink>

                        {isAuthenticated && (
                            <NavLink
                                to="/my-tickets"
                                className={getLinkClass}
                                onClick={closeMenu}
                            >
                                הכרטיסים שלי
                            </NavLink>
                        )}

                        {/* ניהול האולמות נמצא בתוך לוח הבקרה של המנהל */}
                        {dashboardPath && (
                            <NavLink
                                to={dashboardPath}
                                className={getLinkClass}
                                onClick={closeMenu}
                            >
                                לוח הבקרה
                            </NavLink>
                        )}

                        {!isAuthLoading && !isAuthenticated && (
                            <NavLink
                                to="/organizer/login"
                                className={getLinkClass}
                                onClick={closeMenu}
                            >
                                כניסת מפיקים
                            </NavLink>
                        )}

                    </nav>

                    {/* אזור התחברות ומשתמש */}
                    <div className={styles.authActions}>

                        {isAuthLoading ? (
                            <span className={styles.loading}>
                                טוען...
                            </span>
                        ) : !isAuthenticated ? (
                            <>
                                <Link
                                    to="/login"
                                    state={location.state}
                                    className={styles.loginButton}
                                    onClick={closeMenu}
                                >
                                    התחברות
                                </Link>

                                <Link
                                    to="/register"
                                    state={location.state}
                                    className={styles.registerButton}
                                    onClick={closeMenu}
                                >
                                    הרשמה
                                </Link>
                            </>
                        ) : (
                            <>
                                <span className={styles.userGreeting}>
                                    <UserRound size={18} aria-hidden="true" />
                                    שלום, {user?.firstName || 'אורח'}
                                </span>

                                <button
                                    type="button"
                                    className={styles.logoutButton}
                                    onClick={handleLogout}
                                >
                                    <LogOut size={17} aria-hidden="true" />
                                    התנתקות
                                </button>
                            </>
                        )}

                    </div>
                </div>
            </div>
        </header>
    );
}
