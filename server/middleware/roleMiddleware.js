
// בדיקת הרשאות לפי תפקיד המשתמש
export const checkRole = (...allowedRoles) => {
    return (req, res, next) => {
        // בדיקה אם תפקיד המשתמש מורשה לבצע את הפעולה
        if (!allowedRoles.includes(req.user.role)) {
            return res.status(403).json({
                message: "Access forbidden. Insufficient permissions",
            });
        }

        next();
    };
};