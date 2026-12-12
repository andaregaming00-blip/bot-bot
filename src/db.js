const fs = require('fs');
const path = require('path');

const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, '..', 'data', 'data.json');

const defaults = () => ({
  shop: [],
  shopPanel: null,
  giveaways: {},
  orders: {},
  nextOrderId: 1,
  reviews: [],
  portfolio: [],
  announcements: [],
  sales: [],
  tickets: {},
});

// One shared object. Never reassign it, only mutate it, so every file sees changes.
const db = defaults();
try {
  Object.assign(db, JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')));
} catch {
  /* first run, nothing saved yet */
}

// Give shop items from older versions a stable id.
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'item';
for (const p of db.shop) {
  if (!p.id) {
    let id = slug(p.name);
    while (db.shop.some(x => x !== p && x.id === id)) id += '-2';
    p.id = id;
  }
}

function save() {
  try {
    fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    const tmp = DATA_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
    fs.renameSync(tmp, DATA_FILE);
  } catch (err) {
    console.error('Could not save data:', err);
  }
}

function replaceAll(obj) {
  for (const k of Object.keys(db)) delete db[k];
  Object.assign(db, defaults(), obj);
  save();
}

const exportJson = () => JSON.stringify(db, null, 2);

module.exports = { db, save, replaceAll, exportJson, DATA_FILE };
