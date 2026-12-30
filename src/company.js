// Įmonės duomenys svetainei. Įrašomi .env faile, kodo keisti nereikia.
const v = k => String(process.env[k] ?? '').trim();
export const STAGING = process.env.APP_ENV === 'staging';
export const company = v('COMPANY_NAME')
  ? { name: v('COMPANY_NAME'), code: v('COMPANY_CODE'), vat: v('COMPANY_VAT'), address: v('COMPANY_ADDRESS'), email: v('SUPPORT_EMAIL') }
  : null;
export const SUPPORT_EMAIL = v('SUPPORT_EMAIL');
/** Ko trūksta prieš viešą paleidimą. Rodoma paleidžiant ir administratoriui. */
export const companyGaps = () => ['COMPANY_NAME', 'COMPANY_CODE', 'COMPANY_ADDRESS', 'SUPPORT_EMAIL'].filter(k => !v(k));
