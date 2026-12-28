// Profilio laukai registracijai ir paskyrai.
import { opts } from '../format.js';
import { SELLER_TYPES } from '../shared.js';
import { field } from '../ui.js';

export const businessFields = u =>
  `<label>Kaip parduodate?<select name="sellerType" id="f-sellerType" data-toggle="company">${opts(SELLER_TYPES, u.sellerType)}</select></label><div class="two" id="company"${u.sellerType === 'company' ? '' : ' hidden'}>${field('Įmonės pavadinimas', 'companyName', u.companyName, 'maxlength="120"')}${field('Įmonės kodas', 'companyCode', u.companyCode, 'maxlength="12" inputmode="numeric"')}</div><div id="biz"${!u.sellerType || u.sellerType === 'private' ? ' hidden' : ''}>${field('Veiklos adresas <small>Matys pirkėjai: verslininkas privalo jį nurodyti</small>', 'businessAddress', u.businessAddress, 'maxlength="200"')}</div>`;

export const profileFields = u =>
  `${field('Vardas <small>Matomas visiems</small>', 'name', u.name, 'required minlength="2" maxlength="60" autocomplete="nickname"')}<div class="two">${field('Miestas', 'city', u.city, 'maxlength="60"')}${field('Telefonas <small>Nebūtina</small>', 'phone', u.phone, 'type="tel" maxlength="20"')}</div>${businessFields(u)}`;
