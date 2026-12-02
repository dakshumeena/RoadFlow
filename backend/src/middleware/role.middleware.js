const authorize = (...allowedRoles) => {
    return (req, res, next) => {

         console.log("User ID:", req.user?.id);
        console.log("User role:", req.user?.role);
        console.log("Allowed roles:", allowedRoles);
        if (!req.user) {
            return res.status(401).json({
                message: "Authentication required"
            });
        }

        if (!allowedRoles.includes(req.user.role)) {
            return res.status(403).json({
                message: "Access denied"
            });
        }

        next();
    };
};

module.exports = authorize;