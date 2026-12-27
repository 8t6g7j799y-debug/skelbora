// Formų pateikimas: data-form reikšmė atitinka funkcijos pavadinimą.
import account from './account.js';
import admin from './admin.js';
import browse from './browse.js';
import orders from './orders.js';
import seller from './seller.js';

export default { ...account, ...admin, ...browse, ...orders, ...seller };
