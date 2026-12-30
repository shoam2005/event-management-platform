const GROW_API_URL = 'https://sandbox.meshulam.co.il/api/light/server/1.0'

// פונקציית עזר לשליחת בקשות ל-Grow
async function sendGrowRequest(endpoint, fields) {
  const formData = new FormData()

  for (const [key, value] of Object.entries(fields)) {
    if (value == null || value === '') {
      throw new Error(`Missing Grow field: ${key}`)
    }

    formData.append(key, String(value))
  }

  const response = await fetch(`${GROW_API_URL}/${endpoint}`, {
    method: 'POST',
    body: formData,
    signal: AbortSignal.timeout(15000),
  })

  if (!response.ok) {
    throw new Error(`Grow HTTP error: ${response.status}`)
  }

  return await response.json()
}

// יצירת תהליך תשלום מול Grow
export async function createGrowPaymentProcess(paymentId, amount, customer) {
  const formData = new FormData()

  // פרטי העסק והתשלום
  formData.append('userId', process.env.GROW_USER_ID)
  formData.append('pageCode', process.env.GROW_PAGE_CODE)
  formData.append('chargeType', '1')
  formData.append('sum', String(amount))
  formData.append('paymentNum', '1')
  formData.append('description', 'NobleHall tickets')

  // כתובות חזרה ועדכון
  formData.append('successUrl', process.env.GROW_SUCCESS_URL)
  formData.append('cancelUrl', process.env.GROW_CANCEL_URL)

  // יופעל לאחר שהשרת יהיה נגיש מבחוץ
  // formData.append('notifyUrl', process.env.GROW_NOTIFY_URL)

  // פרטי הלקוח
  const fullName = `${customer.firstName} ${customer.lastName}`

  formData.append('pageField[fullName]', fullName)
  formData.append('pageField[phone]', customer.phone)
  formData.append('pageField[email]', customer.email)

  // מזהה התשלום במערכת שלנו
  formData.append('cField1', String(paymentId))

  const response = await fetch(`${GROW_API_URL}/createPaymentProcess`, {
    method: 'POST',
    body: formData,
    signal: AbortSignal.timeout(15000),
  })

  return await response.json()
}

// אימות תשלום מול Grow
export async function verifyGrowPayment(payment) {
  // שליפת פרטי תהליך התשלום
  const growResponse = await sendGrowRequest('getPaymentProcessInfo', {
    pageCode: process.env.GROW_PAGE_CODE,
    processId: payment.processId,
    processToken: payment.processToken,
  })

  // בדיקת הצלחת הבקשה
  if (String(growResponse.status) !== '1') {
    throw new Error(`Grow verification failed: ${growResponse.err?.id ?? 'Unknown error'}`)
  }

  const data = growResponse.data

  // אימות מזהי תהליך התשלום
  if (
    String(data?.processId) !== String(payment.processId) ||
    data?.processToken !== payment.processToken
  ) {
    throw new Error('Payment process mismatch')
  }

  // בדיקת רשימת העסקאות
  if (!Array.isArray(data.transactions)) {
    throw new Error('Invalid Grow transactions response')
  }

  const transactions = data.transactions

  // בדיקה שהעסקה לא בוטלה או זוכתה
  const reversedTransaction = transactions.some((transaction) =>
    ['3', '4', '6'].includes(String(transaction.statusCode).trim()),
  )

  if (reversedTransaction) {
    throw new Error('Payment was cancelled or refunded')
  }

  // איתור העסקה ששולמה
  const paidTransactions = transactions.filter(
    (transaction) => String(transaction.statusCode).trim() === '2',
  )

  // התשלום עדיין ממתין
  if (paidTransactions.length === 0) {
    return {
      status: 'pending',
    }
  }

  // בדיקה שלא בוצעו מספר חיובים
  if (paidTransactions.length !== 1) {
    throw new Error('Multiple paid transactions found')
  }

  const transaction = paidTransactions[0]
  const amount = Number(transaction.sum)

  // בדיקת תקינות נתוני העסקה
  if (
    !Number.isFinite(amount) ||
    amount < 0.01 ||
    !transaction.transactionId ||
    !transaction.transactionToken
  ) {
    throw new Error('Invalid transaction details')
  }

  // החזרת תוצאת האימות ופרטי העסקה
  return {
    status: amount === payment.amount ? 'paid' : 'amount_mismatch',

    amount,
    transactionId: String(transaction.transactionId),
    transactionToken: transaction.transactionToken,
    transaction,
  }
}

// ביצוע החזר כספי מול Grow
export async function refundGrowPayment(paymentResult) {
  try {
    // בדיקת תקינות נתוני ההחזר
    if (
      !Number.isFinite(paymentResult.amount) ||
      paymentResult.amount < 0.01 ||
      !paymentResult.transactionId ||
      !paymentResult.transactionToken
    ) {
      throw new Error('Invalid refund details')
    }

    // שליחת בקשת החזר
    const growResponse = await sendGrowRequest('refundTransaction', {
      userId: process.env.GROW_USER_ID,
      pageCode: process.env.GROW_PAGE_CODE,
      transactionId: paymentResult.transactionId,
      transactionToken: paymentResult.transactionToken,
      refundSum: paymentResult.amount,
    })

    // טיפול בדחיית בקשת ההחזר
    if (String(growResponse.status) === '0') {
      // העסקה כבר זוכתה ונדרש בירור
      if (Number(growResponse.err?.id) === 210) {
        return {
          status: 'refund_pending',
        }
      }

      if (growResponse.err?.id) {
        return {
          status: 'refund_failed',
        }
      }
    }

    const data = growResponse.data

    // אימות הצלחת ההחזר
    if (
      String(growResponse.status) === '1' &&
      ['3', '6'].includes(String(data?.statusCode).trim()) &&
      String(data?.refundedTransactionId) === String(paymentResult.transactionId) &&
      Number(data?.sum) === paymentResult.amount &&
      data?.transactionId
    ) {
      return {
        status: 'refunded',
        amount: Number(data.sum),
        transactionId: paymentResult.transactionId,
        refundTransactionId: String(data.transactionId),
      }
    }

    // לא התקבל אישור חד-משמעי להחזר
    return {
      status: 'refund_pending',
    }
  } catch (error) {
    console.error('Grow refund error:', error.message)

    return {
      status: 'refund_pending',
    }
  }
}

// אישור קבלת הודעת Webhook מול Grow
export async function approveGrowTransaction(payment, transaction) {
  const fields = {
    pageCode: process.env.GROW_PAGE_CODE,
    processId: payment.processId,
    processToken: payment.processToken,
  }

  // השדות הנדרשים לאישור קבלת פרטי העסקה
  const transactionFields = [
    'transactionId',
    'transactionToken',
    'transactionTypeId',
    'paymentType',
    'sum',
    'firstPaymentSum',
    'periodicalPaymentSum',
    'paymentsNum',
    'allPaymentsNum',
    'paymentDate',
    'asmachta',
    'description',
    'fullName',
    'payerPhone',
    'payerEmail',
    'cardSuffix',
    'cardType',
    'cardTypeCode',
    'cardBrand',
    'cardBrandCode',
    'cardExp',
  ]

  // הוספת פרטי העסקה שהתקבלו מ-Grow
  for (const field of transactionFields) {
    const value = transaction[field]

    if (value != null && value !== '') {
      fields[field] = value
    }
  }

  // שליחת אישור קבלת ההודעה
  const response = await sendGrowRequest('approveTransaction', fields)

  // בדיקה שהאישור התקבל
  if (String(response.status) !== '1') {
    throw new Error('Grow transaction acknowledgment failed')
  }

  return response
}
