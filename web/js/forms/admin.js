// Administratoriaus paieška.
import { api } from '../api.js';
import { userRows } from '../pages/admin.js';

export default {
  async 'adm-users'(f) {
    document.getElementById('users').innerHTML = userRows(
      (await api('GET', `/admin/users?q=${encodeURIComponent(f.q)}${f.off ? '&status=suspended' : ''}`)).items,
    );
  },
};
