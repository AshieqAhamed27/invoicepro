import api from './api';

export async function clientDirectory() {
  const responses = await Promise.allSettled(['/invoices/clients', '/clients'].map(path => api.get(path)));
  const records = new Map();
  let incomplete = false;
  for (const response of responses) {
    const rows = response.value?.data;
    if (!Array.isArray(rows)) { incomplete = true; continue; }
    for (const row of rows) {
      const key = row.email?.trim().toLowerCase() || row._id || row.name;
      if (!records.has(key)) records.set(key, { ...row, _id: row._id || key });
    }
  }
  return { clients: [...records.values()], incomplete };
}
