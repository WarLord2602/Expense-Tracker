import jwt from 'jsonwebtoken';

const authMiddleware = (req, res, next) => {
    // 1. Get token from the 'Authorization' header
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1]; // Format is "Bearer TOKEN"

    if (!token) {
        return res.sendStatus(401); // Unauthorized if no token is provided
    }

    // 2. Verify the token
    jwt.verify(token, process.env.JWT_SECRET, (err, user) => {
        if (err) {
            return res.sendStatus(403); // Forbidden if token is invalid
        }

        // 3. If valid, attach user ID to the request object
        req.userId = user.userId;
        next(); // Proceed to the next function (the actual route handler)
    });
};

export default authMiddleware;