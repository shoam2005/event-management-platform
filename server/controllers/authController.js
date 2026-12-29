import User from '../models/User.js'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'

// Shared registration logic. The role is decided only by the server
// (by the route that calls this function) and never taken from req.body.
const registerWithRole = async (req, res, role) => {
  try {
    const { firstName, lastName, email, password, phone } = req.body

    // Check that all required fields were provided
    if (!firstName || !lastName || !email || !password || !phone) {
      return res.status(400).json({
        message: 'All fields are required',
      })
    }

    const normalizedEmail = email?.trim().toLowerCase()

    if (password.length < 6) {
      return res.status(400).json({
        message: 'Password must be at least 6 characters long',
      })
    }

    // Check if the email already exists
    const existingUser = await User.findOne({ email: normalizedEmail })

    if (existingUser) {
      return res.status(409).json({
        message: 'Email already exists',
      })
    }

    // Hash the password
    const hashedPassword = await bcrypt.hash(password, 10)

    // Create the new user
    const newUser = await User.create({
      firstName,
      lastName,
      email: normalizedEmail,
      password: hashedPassword,
      phone,
      role,
    })

    // Return the user without the password
    const userWithoutPassword = newUser.toObject()
    delete userWithoutPassword.password

    return res.status(201).json({
      message: 'User registered successfully',
      user: userWithoutPassword,
    })
  } catch (error) {
    console.error('Registration error:', error)

    if (error.code === 11000) {
      return res.status(409).json({
        message: 'Email already exists',
      })
    }

    return res.status(500).json({
      message: 'Server error during registration',
    })
  }
}

// Customer registration (existing route, same behavior as before)
export const register = (req, res) => registerWithRole(req, res, 'customer')

// Organizer registration. There is intentionally no route for admin registration.
export const registerOrganizer = (req, res) =>
  registerWithRole(req, res, 'organizer')

export const login = async (req, res) => {
  try {
    const { email, password } = req.body

    // Check that all required fields were provided
    if (!email || !password) {
      return res.status(400).json({
        message: 'Email and password are required',
      })
    }

    const normalizedEmail = email?.trim().toLowerCase()

    // Find the user by email
    const user = await User.findOne({ email: normalizedEmail })

    if (!user) {
      return res.status(401).json({
        message: 'Invalid email or password',
      })
    }

    // Compare the entered password with the stored hash
    const isPasswordValid = await bcrypt.compare(password, user.password)

    if (!isPasswordValid) {
      return res.status(401).json({
        message: 'Invalid email or password',
      })
    }

    // Create a JWT token
    const token = jwt.sign(
      {
        userId: user._id,
        role: user.role,
      },
      process.env.JWT_SECRET,
      { expiresIn: '1d' },
    )

    // Remove the password before returning the user
    const userWithoutPassword = user.toObject()
    delete userWithoutPassword.password

    return res.status(200).json({
      message: 'Login successful',
      token,
      user: userWithoutPassword,
    })
  } catch (error) {
    console.error('Login error:', error)

    return res.status(500).json({
      message: 'Server error during login',
    })
  }
}

export const getMe = async (req, res) => {
  try {
    // Find the current user by the ID stored in the token
    const user = await User.findById(req.user.userId).select('-password')

    if (!user) {
      return res.status(404).json({
        message: 'User not found',
      })
    }

    return res.status(200).json({
      user,
    })
  } catch (error) {
    console.error('Get current user error:', error)

    return res.status(500).json({
      message: 'Server error while fetching user',
    })
  }
}
