// Visi puslapiai pagal pirmą adreso dalį. Puslapis gauna duomenis ir grąžina funkciją, kuri jį nupiešia.
import account from './account.js';
import admin from './admin.js';
import auth from './auth.js';
import cart from './cart.js';
import home from './home.js';
import info from './info.js';
import listing from './listing.js';
import messages from './messages.js';
import offers from './offers.js';
import orders from './orders.js';
import seller from './seller.js';
import shops from './shops.js';

export default {
  ...account,
  ...admin,
  ...auth,
  ...cart,
  ...home,
  ...info,
  ...listing,
  ...messages,
  ...offers,
  ...orders,
  ...seller,
  ...shops,
};
