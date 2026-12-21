const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'database.json');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

// ---------------- Security Helpers ----------------
function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const [salt, key] = String(stored || '').split(':');
  if (!salt || !key) return false;
  const hashBuf = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  if (hashBuf.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(hashBuf, keyBuf);
}

function signToken(payload, secret) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify({ ...payload, iat: Date.now(), exp: Date.now() + 7 * 24 * 3600 * 1000 })).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${sig}`;
}

function verifyToken(token, secret) {
  try {
    const parts = String(token || '').split('.');
    if (parts.length !== 3) return null;
    const [header, body, sig] = parts;
    const expected = crypto.createHmac('sha256', secret).update(`${header}.${body}`).digest('base64url');
    if (sig !== expected) return null;
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (payload.exp && Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

// ---------------- Database Seed & Persistence ----------------
function createDefaultSlots() {
  const slots = [];
  for (let i = 1; i <= 24; i++) {
    const id = `A${String(i).padStart(2, '0')}`;
    let category = 'standard';
    if (i <= 4) category = 'ev';
    else if (i <= 8) category = 'reserved';
    slots.push({
      id,
      zone: 'Zone A',
      category, // 'ev' | 'reserved' | 'standard'
      status: 'available', // 'available' | 'occupied'
      vehicleId: null
    });
  }
  return slots;
}

function createInitialDb() {
  const now = Date.now();
  const oneDay = 24 * 60 * 60 * 1000;
  const rakeshEntry = new Date(now - oneDay - 60 * 60 * 1000).toISOString();
  const rakeshExit = new Date(now - oneDay).toISOString();
  const priyaEntry = new Date(now - 2 * oneDay - 2 * 60 * 60 * 1000).toISOString();
  const priyaExit = new Date(now - 2 * oneDay).toISOString();

  return {
    secret: crypto.randomBytes(32).toString('hex'),
    settings: {
      facilityName: 'ParkEase Central',
      hourlyRate: 30,
      currency: '₹',
      address: 'Zone A, Smart Parking Plaza, Civil Lines'
    },
    users: [
      {
        id: 'usr-admin-01',
        name: 'Admin',
        email: 'admin@parkease.com',
        phone: '9000000001',
        role: 'admin',
        defaultPlate: '',
        passwordHash: hashPassword('admin123'),
        createdAt: new Date(now - 30 * oneDay).toISOString()
      },
      {
        id: 'usr-cust-01',
        name: 'Rakesh Kumar',
        email: 'rakesh@example.com',
        phone: '9876543210',
        role: 'customer',
        defaultPlate: 'UP65AR9512',
        passwordHash: hashPassword('customer123'),
        createdAt: new Date(now - 15 * oneDay).toISOString()
      },
      {
        id: 'usr-cust-02',
        name: 'Priya Sharma',
        email: 'priya@example.com',
        phone: '9811223344',
        role: 'customer',
        defaultPlate: 'UP70AB1234',
        passwordHash: hashPassword('customer123'),
        createdAt: new Date(now - 10 * oneDay).toISOString()
      }
    ],
    slots: createDefaultSlots(),
    activeVehicles: [],
    transactions: [
      {
        id: 'txn-1001',
        receiptNo: 'PE-2026-1001',
        vehicleNumber: 'UP65AR9512',
        ownerName: 'RAKESH KUMAR',
        contact: '9876543210',
        vehicleType: 'Car',
        slotId: 'A12',
        userId: 'usr-cust-01',
        entryTime: rakeshEntry,
        exitTime: rakeshExit,
        durationMinutes: 60,
        billableHours: 1,
        hourlyRate: 30,
        feePaid: 30,
        facilityName: 'ParkEase Central'
      },
      {
        id: 'txn-1002',
        receiptNo: 'PE-2026-1002',
        vehicleNumber: 'UP70AB1234',
        ownerName: 'PRIYA SHARMA',
        contact: '9811223344',
        vehicleType: 'EV / Electric',
        slotId: 'A02',
        userId: 'usr-cust-02',
        entryTime: priyaEntry,
        exitTime: priyaExit,
        durationMinutes: 112,
        billableHours: 2,
        hourlyRate: 30,
        feePaid: 60,
        facilityName: 'ParkEase Central'
      }
    ]
  };
}

function loadDb() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DB_FILE)) {
    const initial = createInitialDb();
    fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2), 'utf8');
    return initial;
  }
  return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
}

function saveDb(db) {
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), 'utf8');
}

// ---------------- Billing Logic ----------------
function calculateParkingFee(entryIso, hourlyRate, exitIso = new Date().toISOString()) {
  const start = new Date(entryIso).getTime();
  const end = Math.max(start, new Date(exitIso).getTime());
  const diffMinutes = Math.max(1, Math.round((end - start) / 60000));
  const billableHours = Math.max(1, Math.ceil((end - start) / (60 * 60 * 1000)));
  const fee = billableHours * Number(hourlyRate || 30);
  return { durationMinutes: diffMinutes, billableHours, fee, exitTime: exitIso };
}

// ---------------- HTTP Helpers ----------------
function sendJson(res, status, data) {
  const payload = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(payload);
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', chunk => {
      raw += chunk;
      if (raw.length > 1e6) {
        req.destroy();
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON payload'));
      }
    });
    req.on('error', reject);
  });
}

function getAuthUser(req, db) {
  const authHeader = req.headers['authorization'] || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  if (!token) return null;
  const decoded = verifyToken(token, db.secret);
  if (!decoded) return null;
  const user = db.users.find(u => u.id === decoded.id);
  if (!user) return null;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    role: user.role,
    defaultPlate: user.defaultPlate || ''
  };
}

function sanitizeUser(u) {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    phone: u.phone,
    role: u.role,
    defaultPlate: u.defaultPlate || '',
    createdAt: u.createdAt
  };
}

// ---------------- API Route Handler ----------------
async function handleApi(req, res, pathname, query) {
  const db = loadDb();
  const method = req.method.toUpperCase();

  // 1. Auth: Login (supports separate Admin and Customer portals)
  if (pathname === '/api/auth/login' && method === 'POST') {
    const body = await parseBody(req);
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const expectedRole = body.expectedRole; // 'admin' or 'customer'

    if (!email || !password) {
      return sendJson(res, 400, { error: 'Email and password are required.' });
    }

    const user = db.users.find(u => u.email.toLowerCase() === email);
    if (!user || !verifyPassword(password, user.passwordHash)) {
      return sendJson(res, 401, { error: 'Invalid email or password.' });
    }

    if (expectedRole && user.role !== expectedRole) {
      const targetPortal = user.role === 'admin' ? 'Administrator Login' : 'Customer Login';
      return sendJson(res, 403, {
        error: `This account is registered as ${user.role}. Please sign in through the ${targetPortal} tab.`
      });
    }

    const token = signToken({ id: user.id, role: user.role, email: user.email }, db.secret);
    return sendJson(res, 200, { token, user: sanitizeUser(user), settings: db.settings });
  }

  // 2. Auth: Customer Registration (always creates role: 'customer')
  if (pathname === '/api/auth/register' && method === 'POST') {
    const body = await parseBody(req);
    const name = String(body.name || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const phone = String(body.phone || '').trim();
    const defaultPlate = String(body.defaultPlate || '').trim().toUpperCase().replace(/\s+/g, '');
    const password = String(body.password || '');

    if (!name || !email || !phone || !password) {
      return sendJson(res, 400, { error: 'Full name, email, phone number, and password are required.' });
    }
    if (password.length < 6) {
      return sendJson(res, 400, { error: 'Password must be at least 6 characters long.' });
    }
    if (db.users.some(u => u.email.toLowerCase() === email)) {
      return sendJson(res, 409, { error: 'An account with this email already exists.' });
    }

    const newUser = {
      id: `usr-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
      name,
      email,
      phone,
      role: 'customer',
      defaultPlate,
      passwordHash: hashPassword(password),
      createdAt: new Date().toISOString()
    };

    db.users.push(newUser);
    saveDb(db);

    const token = signToken({ id: newUser.id, role: newUser.role, email: newUser.email }, db.secret);
    return sendJson(res, 201, { token, user: sanitizeUser(newUser), settings: db.settings });
  }

  // Require authentication for all routes below
  const currentUser = getAuthUser(req, db);
  if (!currentUser) {
    return sendJson(res, 401, { error: 'Authentication required. Please sign in.' });
  }

  // 3. Auth: Me
  if (pathname === '/api/auth/me' && method === 'GET') {
    return sendJson(res, 200, { user: currentUser, settings: db.settings });
  }

  // 4. Dashboard Overview (Role-Aware)
  if (pathname === '/api/dashboard' && method === 'GET') {
    const totalCapacity = db.slots.length;
    const occupiedCount = db.slots.filter(s => s.status === 'occupied').length;
    const availableCount = totalCapacity - occupiedCount;
    const todayStr = new Date().toDateString();

    const visibleVehicles = currentUser.role === 'admin'
      ? db.activeVehicles
      : db.activeVehicles.filter(v => v.userId === currentUser.id);

    const visibleTransactions = currentUser.role === 'admin'
      ? db.transactions
      : db.transactions.filter(t => t.userId === currentUser.id);

    const enrichedVehicles = visibleVehicles.map(v => ({
      ...v,
      billing: calculateParkingFee(v.entryTime, v.hourlyRate || db.settings.hourlyRate)
    }));

    const revenueToday = visibleTransactions
      .filter(t => new Date(t.exitTime).toDateString() === todayStr)
      .reduce((sum, t) => sum + Number(t.feePaid || 0), 0);

    const totalRevenue = visibleTransactions.reduce((sum, t) => sum + Number(t.feePaid || 0), 0);

    const slots = db.slots.map(s => {
      if (s.status !== 'occupied') return s;
      const veh = db.activeVehicles.find(v => v.id === s.vehicleId);
      if (!veh) return s;
      const canSeeDetails = currentUser.role === 'admin' || veh.userId === currentUser.id;
      return {
        ...s,
        vehicle: canSeeDetails
          ? {
              id: veh.id,
              vehicleNumber: veh.vehicleNumber,
              ownerName: veh.ownerName,
              entryTime: veh.entryTime,
              vehicleType: veh.vehicleType,
              isOwn: veh.userId === currentUser.id,
              billing: calculateParkingFee(veh.entryTime, veh.hourlyRate || db.settings.hourlyRate)
            }
          : { occupiedByOther: true }
      };
    });

    const recentActivity = visibleTransactions
      .slice()
      .sort((a, b) => new Date(b.exitTime) - new Date(a.exitTime))
      .slice(0, 6);

    return sendJson(res, 200, {
      settings: db.settings,
      stats: {
        totalCapacity,
        occupiedCount,
        availableCount,
        utilizationPct: totalCapacity ? Math.round((occupiedCount / totalCapacity) * 100) : 0,
        revenueToday,
        totalRevenue,
        myActiveCount: enrichedVehicles.length,
        totalTransactions: visibleTransactions.length
      },
      slots,
      activeVehicles: enrichedVehicles,
      recentActivity
    });
  }

  // 5. Slots list
  if (pathname === '/api/slots' && method === 'GET') {
    const slots = db.slots.map(s => {
      if (s.status !== 'occupied') return s;
      const veh = db.activeVehicles.find(v => v.id === s.vehicleId);
      if (!veh) return s;
      const canSee = currentUser.role === 'admin' || veh.userId === currentUser.id;
      return {
        ...s,
        vehicle: canSee
          ? {
              ...veh,
              isOwn: veh.userId === currentUser.id,
              billing: calculateParkingFee(veh.entryTime, veh.hourlyRate || db.settings.hourlyRate)
            }
          : { occupiedByOther: true }
      };
    });
    return sendJson(res, 200, { slots, settings: db.settings });
  }

  // 6. Vehicles list (active + optionally history)
  if (pathname === '/api/vehicles' && method === 'GET') {
    const visibleActive = (currentUser.role === 'admin'
      ? db.activeVehicles
      : db.activeVehicles.filter(v => v.userId === currentUser.id)
    ).map(v => ({
      ...v,
      status: 'parked',
      billing: calculateParkingFee(v.entryTime, v.hourlyRate || db.settings.hourlyRate)
    }));

    const visiblePast = (currentUser.role === 'admin'
      ? db.transactions
      : db.transactions.filter(t => t.userId === currentUser.id)
    ).map(t => ({
      ...t,
      status: 'checked_out'
    }));

    return sendJson(res, 200, { active: visibleActive, history: visiblePast, settings: db.settings });
  }

  // 7. Vehicle Check-in
  if (pathname === '/api/vehicles/checkin' && method === 'POST') {
    const body = await parseBody(req);
    const vehicleNumber = String(body.vehicleNumber || '').trim().toUpperCase().replace(/\s+/g, '');
    const ownerName = String(body.ownerName || currentUser.name || '').trim();
    const contact = String(body.contact || currentUser.phone || '').trim();
    const vehicleType = String(body.vehicleType || 'Car').trim();
    const slotId = String(body.slotId || '').trim().toUpperCase();

    if (!vehicleNumber || !ownerName || !contact || !slotId) {
      return sendJson(res, 400, { error: 'Vehicle number, owner name, contact, and parking slot are required.' });
    }

    if (db.activeVehicles.some(v => v.vehicleNumber === vehicleNumber)) {
      return sendJson(res, 409, { error: `Vehicle ${vehicleNumber} is already parked inside the facility.` });
    }

    const slot = db.slots.find(s => s.id === slotId);
    if (!slot) {
      return sendJson(res, 404, { error: 'Selected parking slot does not exist.' });
    }
    if (slot.status === 'occupied') {
      return sendJson(res, 409, { error: `Slot ${slotId} is already occupied.` });
    }

    // Link to registered customer if admin provides email or customer books for themselves
    let ownerUserId = currentUser.id;
    if (currentUser.role === 'admin') {
      const matchedCustomer = db.users.find(
        u =>
          u.role === 'customer' &&
          ((body.customerEmail && u.email.toLowerCase() === String(body.customerEmail).trim().toLowerCase()) ||
            u.phone === contact ||
            (u.defaultPlate && u.defaultPlate === vehicleNumber))
      );
      ownerUserId = matchedCustomer ? matchedCustomer.id : 'walk-in';
    }

    const newVehicle = {
      id: `veh-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
      vehicleNumber,
      ownerName: ownerName.toUpperCase(),
      contact,
      vehicleType,
      slotId: slot.id,
      userId: ownerUserId,
      entryTime: new Date().toISOString(),
      hourlyRate: Number(db.settings.hourlyRate || 30)
    };

    slot.status = 'occupied';
    slot.vehicleId = newVehicle.id;
    db.activeVehicles.unshift(newVehicle);
    saveDb(db);

    return sendJson(res, 201, {
      vehicle: {
        ...newVehicle,
        billing: calculateParkingFee(newVehicle.entryTime, newVehicle.hourlyRate)
      }
    });
  }

  // 8. Vehicle Checkout (Automatic fee calculation + receipt creation)
  const checkoutMatch = pathname.match(/^\/api\/vehicles\/([^/]+)\/checkout$/);
  if (checkoutMatch && method === 'POST') {
    const vehicleId = decodeURIComponent(checkoutMatch[1]);
    const idx = db.activeVehicles.findIndex(v => v.id === vehicleId);
    if (idx === -1) {
      return sendJson(res, 404, { error: 'Active vehicle session not found.' });
    }

    const vehicle = db.activeVehicles[idx];
    if (currentUser.role !== 'admin' && vehicle.userId !== currentUser.id) {
      return sendJson(res, 403, { error: 'Access denied. You can only check out your own vehicles.' });
    }

    const billing = calculateParkingFee(vehicle.entryTime, vehicle.hourlyRate || db.settings.hourlyRate);
    const nowDate = new Date();
    const dateStamp = `${nowDate.getFullYear()}${String(nowDate.getMonth() + 1).padStart(2, '0')}${String(nowDate.getDate()).padStart(2, '0')}`;
    const receiptNo = `PE-${dateStamp}-${String(1000 + db.transactions.length + 1)}`;

    const transaction = {
      id: `txn-${Date.now().toString(36)}`,
      receiptNo,
      vehicleNumber: vehicle.vehicleNumber,
      ownerName: vehicle.ownerName,
      contact: vehicle.contact,
      vehicleType: vehicle.vehicleType,
      slotId: vehicle.slotId,
      userId: vehicle.userId,
      entryTime: vehicle.entryTime,
      exitTime: billing.exitTime,
      durationMinutes: billing.durationMinutes,
      billableHours: billing.billableHours,
      hourlyRate: vehicle.hourlyRate || db.settings.hourlyRate,
      feePaid: billing.fee,
      facilityName: db.settings.facilityName
    };

    // Free slot
    const slot = db.slots.find(s => s.id === vehicle.slotId);
    if (slot) {
      slot.status = 'available';
      slot.vehicleId = null;
    }

    db.activeVehicles.splice(idx, 1);
    db.transactions.unshift(transaction);
    saveDb(db);

    return sendJson(res, 200, { transaction });
  }

  // 9. Transactions / Customer Parking History
  if (pathname === '/api/transactions' && method === 'GET') {
    const list = (currentUser.role === 'admin'
      ? db.transactions
      : db.transactions.filter(t => t.userId === currentUser.id)
    ).slice().sort((a, b) => new Date(b.exitTime) - new Date(a.exitTime));

    const totalRevenue = list.reduce((sum, t) => sum + Number(t.feePaid || 0), 0);
    return sendJson(res, 200, {
      transactions: list,
      summary: {
        totalTransactions: list.length,
        totalRevenue
      },
      settings: db.settings
    });
  }

  // 10. Single Transaction Receipt (RBAC verified)
  const txnMatch = pathname.match(/^\/api\/transactions\/([^/]+)$/);
  if (txnMatch && method === 'GET') {
    const txnId = decodeURIComponent(txnMatch[1]);
    const txn = db.transactions.find(t => t.id === txnId);
    if (!txn) return sendJson(res, 404, { error: 'Transaction not found.' });
    if (currentUser.role !== 'admin' && txn.userId !== currentUser.id) {
      return sendJson(res, 403, { error: 'Access denied to this receipt.' });
    }
    return sendJson(res, 200, { transaction: txn, settings: db.settings });
  }

  // ---------------- ADMIN-ONLY ROUTES (STRICT RBAC) ----------------
  if (pathname === '/api/reports' || pathname === '/api/settings' || pathname === '/api/reset' || pathname === '/api/customers') {
    if (currentUser.role !== 'admin') {
      return sendJson(res, 403, { error: 'Administrator privileges required to access this resource.' });
    }
  }

  // 11. Admin Reports (7-day revenue + occupancy + customer summary)
  if (pathname === '/api/reports' && method === 'GET') {
    const days = [];
    const now = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const dayKey = d.toDateString();
      const label = d.toLocaleDateString('en-US', { weekday: 'short' });
      const revenue = db.transactions
        .filter(t => new Date(t.exitTime).toDateString() === dayKey)
        .reduce((sum, t) => sum + Number(t.feePaid || 0), 0);
      days.push({ label, date: d.toISOString().slice(0, 10), revenue });
    }

    const totalCapacity = db.slots.length;
    const occupied = db.slots.filter(s => s.status === 'occupied').length;
    const available = totalCapacity - occupied;

    const customers = db.users
      .filter(u => u.role === 'customer')
      .map(u => {
        const userTxns = db.transactions.filter(t => t.userId === u.id);
        const activeCount = db.activeVehicles.filter(v => v.userId === u.id).length;
        return {
          ...sanitizeUser(u),
          sessionsCount: userTxns.length,
          activeCount,
          totalSpent: userTxns.reduce((s, t) => s + Number(t.feePaid || 0), 0)
        };
      });

    return sendJson(res, 200, {
      revenueByDay: days,
      occupancy: {
        total: totalCapacity,
        occupied,
        available,
        percent: totalCapacity ? Math.round((occupied / totalCapacity) * 100) : 0
      },
      customers,
      settings: db.settings
    });
  }

  // 12. Admin Update Facility Settings
  if (pathname === '/api/settings' && method === 'PUT') {
    const body = await parseBody(req);
    const facilityName = String(body.facilityName || '').trim();
    const hourlyRate = Number(body.hourlyRate);
    if (!facilityName) {
      return sendJson(res, 400, { error: 'Facility name cannot be empty.' });
    }
    if (!Number.isFinite(hourlyRate) || hourlyRate <= 0) {
      return sendJson(res, 400, { error: 'Hourly parking rate must be a positive number.' });
    }

    db.settings.facilityName = facilityName;
    db.settings.hourlyRate = Math.round(hourlyRate);
    saveDb(db);
    return sendJson(res, 200, { settings: db.settings });
  }

  // 13. Admin Reset Demo Records
  if (pathname === '/api/reset' && method === 'POST') {
    if (db.activeVehicles.length > 0) {
      return sendJson(res, 400, {
        error: 'Cannot reset records while vehicles are currently parked. Please check out all active vehicles first.'
      });
    }
    db.transactions = [];
    db.slots = createDefaultSlots();
    saveDb(db);
    return sendJson(res, 200, { message: 'Demo parking and transaction records have been cleared.' });
  }

  return sendJson(res, 404, { error: 'API endpoint not found.' });
}

// ---------------- Static File Server ----------------
function serveStatic(req, res, pathname) {
  let filePath = pathname === '/' ? '/index.html' : pathname;
  filePath = path.normalize(filePath).replace(/^(\.\.[/\\])+/, '');
  let fullPath = path.join(PUBLIC_DIR, filePath);

  if (!fullPath.startsWith(PUBLIC_DIR) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
    fullPath = path.join(PUBLIC_DIR, 'index.html');
  }

  const ext = path.extname(fullPath).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
  fs.createReadStream(fullPath).pipe(res);
}

const server = http.createServer(async (req, res) => {
  try {
    const parsed = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    if (parsed.pathname.startsWith('/api/')) {
      await handleApi(req, res, parsed.pathname, parsed.searchParams);
    } else {
      serveStatic(req, res, parsed.pathname);
    }
  } catch (err) {
    console.error('[ParkEase Server Error]', err);
    sendJson(res, 500, { error: err.message || 'Internal server error' });
  }
});

// Initialize DB on startup
loadDb();

server.listen(PORT, () => {
  console.log(`\n🚗 ParkEase Smart Parking Server running at http://localhost:${PORT}`);
  console.log(`   Admin demo login:    admin@parkease.com / admin123`);
  console.log(`   Customer demo login: rakesh@example.com / customer123\n`);
});
