/* eslint-disable no-console */
// יצירת חשבון המנהל היחיד במערכת – סקריפט חד-פעמי שמורץ מהטרמינל.
// הרצה (מתוך תיקיית server): node scripts/seedAdmin.js
// הסקריפט לא מדפיס סיסמאות או ערכים מקובץ .env.

import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Writable } from 'node:stream'
import readline from 'node:readline/promises'
import mongoose from 'mongoose'
import bcrypt from 'bcryptjs'
import dotenv from 'dotenv'
import connectDB from '../config/db.js'
import User from '../models/User.js'

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const PHONE_REGEX = /^[0-9+\-\s]{9,15}$/
const MIN_PASSWORD_LENGTH = 8

// פלט "ניתן להשתקה": כשהוא מושתק, התווים שמוקלדים לא מוצגים במסך
const mutableOutput = new Writable({
  write(chunk, encoding, callback) {
    if (!this.muted) {
      process.stdout.write(chunk, encoding)
    }
    callback()
  },
})
mutableOutput.muted = false

let rl

// שאלה רגילה (הקלט מוצג)
async function ask(question) {
  const answer = await rl.question(question)
  return answer.trim()
}

// שאלה מוסתרת – לסיסמה. הטקסט המוקלד לא מוצג ולא נשמר בשום לוג
async function askHidden(question) {
  process.stdout.write(question)
  mutableOutput.muted = true
  try {
    return await rl.question('')
  } finally {
    mutableOutput.muted = false
    process.stdout.write('\n')
  }
}

// בדיקת תקינות הנתונים. מחזירה הודעת שגיאה, או null אם הכול תקין
function validateInput({ firstName, lastName, phone, email, password, confirmPassword }) {
  if (!firstName || !lastName) {
    return 'First name and last name are required.'
  }
  if (!PHONE_REGEX.test(phone)) {
    return 'Phone must contain 9-15 digits.'
  }
  if (!EMAIL_REGEX.test(email)) {
    return 'Email address is not valid.'
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return 'Password must contain at least one letter and one number.'
  }
  if (password !== confirmPassword) {
    return 'Passwords do not match.'
  }
  return null
}

async function seedAdmin() {
  // 1. הסקריפט חייב לרוץ בטרמינל אינטראקטיבי (כדי שהסתרת הסיסמה תעבוד).
  //    הבדיקה מתבצעת לפני טעינת .env ולפני כל חיבור למסד הנתונים.
  if (!process.stdin.isTTY) {
    console.error('This script must be run in an interactive terminal.')
    process.exitCode = 1
    return
  }

  // 2. טעינת משתני הסביבה הקיימים (server/.env) – בלי להדפיס אותם
  const scriptDir = path.dirname(fileURLToPath(import.meta.url))
  dotenv.config({ path: path.join(scriptDir, '..', '.env') })

  rl = readline.createInterface({
    input: process.stdin,
    output: mutableOutput,
    terminal: true,
  })

  // ביטול בעזרת Ctrl+C – יציאה מסודרת עם סגירת החיבור
  rl.on('SIGINT', async () => {
    mutableOutput.muted = false
    console.log('\nCancelled. No admin was created.')
    rl.close()
    await mongoose.disconnect()
    process.exit(1)
  })

  try {
    // 3. חיבור למסד הנתונים באמצעות החיבור הקיים בפרויקט
    await connectDB()

    // 4. אם כבר קיים מנהל – עוצרים מיד, עוד לפני שמבקשים פרטים
    const existingAdmin = await User.exists({ role: 'admin' })
    if (existingAdmin) {
      console.error('An admin account already exists. No new admin was created.')
      process.exitCode = 1
      return
    }

    console.log('Create the system admin account\n')

    // 5. קבלת הנתונים מהטרמינל
    const firstName = await ask('First name: ')
    const lastName = await ask('Last name: ')
    const phone = await ask('Phone: ')
    const email = (await ask('Email: ')).toLowerCase()
    const password = await askHidden('Password (hidden): ')
    const confirmPassword = await askHidden('Confirm password (hidden): ')

    // 6. בדיקת תקינות
    const validationError = validateInput({
      firstName,
      lastName,
      phone,
      email,
      password,
      confirmPassword,
    })
    if (validationError) {
      console.error(`Invalid input: ${validationError} No admin was created.`)
      process.exitCode = 1
      return
    }

    // 7. לא הופכים משתמש קיים למנהל בטעות
    const emailTaken = await User.exists({ email })
    if (emailTaken) {
      console.error('A user with this email already exists. No admin was created.')
      process.exitCode = 1
      return
    }

    // 8. בדיקה חוזרת ממש לפני השמירה – למקרה שנוצר מנהל בזמן ההקלדה
    if (await User.exists({ role: 'admin' })) {
      console.error('An admin account already exists. No new admin was created.')
      process.exitCode = 1
      return
    }

    // 9. הצפנת הסיסמה (באותה עלות כמו בהרשמה הרגילה) ויצירת המנהל
    const hashedPassword = await bcrypt.hash(password, 10)

    await User.create({
      firstName,
      lastName,
      email,
      password: hashedPassword,
      phone,
      role: 'admin',
    })

    console.log(`Admin account created successfully for ${email}.`)
  } catch (error) {
    // מדפיסים רק סוג שגיאה כללי, בלי פרטי הבקשה או ערכים רגישים
    console.error('Failed to create admin account:', error.name || 'Error')
    process.exitCode = 1
  } finally {
    // 10. סגירת הקלט והחיבור למסד הנתונים בכל מקרה
    rl.close()
    await mongoose.disconnect()
  }
}

seedAdmin()
