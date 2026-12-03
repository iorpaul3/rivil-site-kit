/** Mesajele de validare ale formularelor, în limba paginii. Alte limbi decât română primesc engleza. */
const RO = {
  required: 'Completează câmpurile obligatorii.',
  answers: 'Răspunde la întrebările obligatorii.',
  consents: 'Acceptă consimțămintele obligatorii.',
  nameEmail: 'Completează numele și un email valid.',
  email: 'Completează un email valid.',
  phone: 'Completează un telefon valid.',
  pickTime: 'Alege mai întâi ora.',
  dates: 'Alege data de sosire și cea de plecare.',
  cv: 'Atașează CV-ul.',
  cvSize: 'CV-ul e prea mare.',
  tickets: 'Alege cel puțin un bilet.',
  cartEmpty: 'Coșul e gol.',
  password: 'Completează parola (minim 8 caractere).',
  passwordMatch: 'Parolele nu coincid.',
  loginFailed: 'Email sau parolă incorectă.',
}
const EN: typeof RO = {
  required: 'Fill in the required fields.',
  answers: 'Please answer the required questions.',
  consents: 'Please accept the required consents.',
  nameEmail: 'Enter your name and a valid email.',
  email: 'Enter a valid email.',
  phone: 'Enter a valid phone number.',
  pickTime: 'Pick a time first.',
  dates: 'Pick your check-in and check-out dates.',
  cv: 'Attach your CV.',
  cvSize: 'The CV is too large.',
  tickets: 'Pick at least one ticket.',
  cartEmpty: 'Your cart is empty.',
  password: 'Enter a password (at least 8 characters).',
  passwordMatch: 'Passwords do not match.',
  loginFailed: 'Incorrect email or password.',
}

export type FormText = keyof typeof RO
export const formText = (lang: string, key: FormText) => (lang === 'ro' ? RO : EN)[key]
