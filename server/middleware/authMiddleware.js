import jwt from 'jsonwebtoken'

export const verifyToken = (req, res, next) => {
  try {
    // Get the token from the request headers
    const authHeader = req.headers.authorization

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        message: 'Access denied. No token provided',
      })
    }

    const token = authHeader.split(' ')[1]

    // Verify the token
    const decoded = jwt.verify(token, process.env.JWT_SECRET)

    // Save the decoded user information in the request
    req.user = decoded

    next()
  } catch {
    return res.status(401).json({
      message: 'Invalid or expired token',
    })
  }
}
