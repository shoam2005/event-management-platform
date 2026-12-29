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
  // formData.append('notifyUrl', process.env.GROW_NOTIFY_URL)

  // פרטי הלקוח מתוך מסד הנתונים
  const fullName = `${customer.firstName} ${customer.lastName}`

  formData.append('pageField[fullName]', fullName)
  formData.append('pageField[phone]', customer.phone)
  formData.append('pageField[email]', customer.email)

  // מזהה התשלום במערכת שלנו
  formData.append('cField1', String(paymentId))

  // שליחת הבקשה ל-Grow
  const response = await fetch(
    'https://sandbox.meshulam.co.il/api/light/server/1.0/createPaymentProcess',
    {
      method: 'POST',
      body: formData,
      signal: AbortSignal.timeout(15000),
    },
  )

  const growResponse = await response.json()

  return growResponse
}

export async function verifyGrowPayment(payment) {
  // TODO: אימות תשלום מול Grow

  // תשובה זמנית לצורך המשך הפיתוח
  return {
    status: 'paid',
    amount: payment.amount,
    transactionId: `mock-${payment._id}`,
    transactionToken: `mock-${payment._id}`,
  }
}

export async function refundGrowPayment(paymentResult) {
  // TODO: ביצוע החזר כספי מול Grow

  // תשובה מדומה לצורך המשך הפיתוח
  return {
    status: 'refunded',
    amount: paymentResult.amount,
    transactionId: paymentResult.transactionId,
  }
}
