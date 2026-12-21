/**
 * ParkEase Dual-Mode API Client
 * - When served via `npm start` (http://localhost:3000), communicates with the Node.js REST API.
 * - If opened directly via file:// without running Node, seamlessly runs an identical
 *   localStorage-backed RBAC & billing engine so the app works anywhere out of the box.
 */
(function (global) {
  const TOKEN_KEY = 'parkease_auth_token';
  const LOCAL_DB_KEY = 'parkease_local_db_v2';
  const IS_STATIC_FILE = window.location.protocol === 'file:';

  function getToken() {
    return localStorage.getItem(TOKEN_KEY);
  }
  function setToken(token) {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  }

  // ---------------- Local Fallback Engine (only used in file:// mode) ----------------
  function createDefaultSlots() {
    const slots = [];
    for (let i = 1; i <= 24; i++) {
      const id = `A${String(i).padStart(2, '0')}`;
      let category = 'standard';
      if (i <= 4) category = 'ev';
      else if (i <= 8) category = 'reserved';
      slots.push({ id, zone: 'Zone A', category, status: 'available', vehicleId: null });
    }
    return slots;
  }

  function loadLocalDb() {
    const existing = localStorage.getItem(LOCAL_DB_KEY);
    if (existing) return JSON.parse(existing);
    const now = Date.now();
    const oneDay = 24 * 60 * 60 * 1000;
    const db = {
      settings: { facilityName: 'ParkEase Central', hourlyRate: 30, currency: '₹' },
      users: [
        { id: 'usr-admin-01', name: 'Admin', email: 'admin@parkease.com', phone: '9000000001', role: 'admin', defaultPlate: '', password: 'admin123', createdAt: new Date(now - 30 * oneDay).toISOString() },
        { id: 'usr-cust-01', name: 'Rakesh Kumar', email: 'rakesh@example.com', phone: '9876543210', role: 'customer', defaultPlate: 'UP65AR9512', password: 'customer123', createdAt: new Date(now - 15 * oneDay).toISOString() },
        { id: 'usr-cust-02', name: 'Priya Sharma', email: 'priya@example.com', phone: '9811223344', role: 'customer', defaultPlate: 'UP70AB1234', password: 'customer123', createdAt: new Date(now - 10 * oneDay).toISOString() }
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
          entryTime: new Date(now - oneDay - 3600000).toISOString(),
          exitTime: new Date(now - oneDay).toISOString(),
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
          entryTime: new Date(now - 2 * oneDay - 7200000).toISOString(),
          exitTime: new Date(now - 2 * oneDay).toISOString(),
          durationMinutes: 112,
          billableHours: 2,
          hourlyRate: 30,
          feePaid: 60,
          facilityName: 'ParkEase Central'
        }
      ]
    };
    localStorage.setItem(LOCAL_DB_KEY, JSON.stringify(db));
    return db;
  }

  function saveLocalDb(db) {
    localStorage.setItem(LOCAL_DB_KEY, JSON.stringify(db));
  }

  function calcFee(entryIso, rate) {
    const start = new Date(entryIso).getTime();
    const end = Math.max(start, Date.now());
    const durationMinutes = Math.max(1, Math.round((end - start) / 60000));
    const billableHours = Math.max(1, Math.ceil((end - start) / 3600000));
    return { durationMinutes, billableHours, fee: billableHours * Number(rate || 30), exitTime: new Date(end).toISOString() };
  }

  function sanitizeUser(u) {
    const { password, ...rest } = u;
    return rest;
  }

  async function localRequest(method, endpoint, body) {
    const db = loadLocalDb();
    const token = getToken();
    const currentUser = token ? db.users.find(u => u.id === token) : null;

    if (endpoint === '/api/auth/login' && method === 'POST') {
      const email = String(body.email || '').trim().toLowerCase();
      const user = db.users.find(u => u.email.toLowerCase() === email && u.password === body.password);
      if (!user) throw new Error('Invalid email or password.');
      if (body.expectedRole && user.role !== body.expectedRole) {
        throw new Error(`This account is registered as ${user.role}. Please use the ${user.role === 'admin' ? 'Admin Login' : 'Customer Login'} tab.`);
      }
      return { token: user.id, user: sanitizeUser(user), settings: db.settings };
    }

    if (endpoint === '/api/auth/register' && method === 'POST') {
      const email = String(body.email || '').trim().toLowerCase();
      if (db.users.some(u => u.email.toLowerCase() === email)) {
        throw new Error('An account with this email already exists.');
      }
      const user = {
        id: `usr-${Date.now().toString(36)}`,
        name: String(body.name || '').trim(),
        email,
        phone: String(body.phone || '').trim(),
        defaultPlate: String(body.defaultPlate || '').trim().toUpperCase().replace(/\s+/g, ''),
        role: 'customer',
        password: body.password,
        createdAt: new Date().toISOString()
      };
      db.users.push(user);
      saveLocalDb(db);
      return { token: user.id, user: sanitizeUser(user), settings: db.settings };
    }

    if (!currentUser) throw new Error('Authentication required.');

    if (endpoint === '/api/auth/me') {
      return { user: sanitizeUser(currentUser), settings: db.settings };
    }

    if (endpoint === '/api/dashboard') {
      const visActive = (currentUser.role === 'admin' ? db.activeVehicles : db.activeVehicles.filter(v => v.userId === currentUser.id))
        .map(v => ({ ...v, billing: calcFee(v.entryTime, v.hourlyRate || db.settings.hourlyRate) }));
      const visTxns = (currentUser.role === 'admin' ? db.transactions : db.transactions.filter(t => t.userId === currentUser.id));
      const occupiedCount = db.slots.filter(s => s.status === 'occupied').length;
      const todayStr = new Date().toDateString();
      const slots = db.slots.map(s => {
        if (s.status !== 'occupied') return s;
        const veh = db.activeVehicles.find(v => v.id === s.vehicleId);
        if (!veh) return s;
        const canSee = currentUser.role === 'admin' || veh.userId === currentUser.id;
        return {
          ...s,
          vehicle: canSee ? { ...veh, isOwn: veh.userId === currentUser.id, billing: calcFee(veh.entryTime, veh.hourlyRate || db.settings.hourlyRate) } : { occupiedByOther: true }
        };
      });
      return {
        settings: db.settings,
        stats: {
          totalCapacity: db.slots.length,
          occupiedCount,
          availableCount: db.slots.length - occupiedCount,
          utilizationPct: Math.round((occupiedCount / db.slots.length) * 100),
          revenueToday: visTxns.filter(t => new Date(t.exitTime).toDateString() === todayStr).reduce((s, t) => s + t.feePaid, 0),
          totalRevenue: visTxns.reduce((s, t) => s + t.feePaid, 0),
          myActiveCount: visActive.length,
          totalTransactions: visTxns.length
        },
        slots,
        activeVehicles: visActive,
        recentActivity: visTxns.slice().sort((a, b) => new Date(b.exitTime) - new Date(a.exitTime)).slice(0, 6)
      };
    }

    if (endpoint === '/api/slots') {
      const dash = await localRequest('GET', '/api/dashboard');
      return { slots: dash.slots, settings: db.settings };
    }

    if (endpoint === '/api/vehicles') {
      const active = (currentUser.role === 'admin' ? db.activeVehicles : db.activeVehicles.filter(v => v.userId === currentUser.id))
        .map(v => ({ ...v, status: 'parked', billing: calcFee(v.entryTime, v.hourlyRate || db.settings.hourlyRate) }));
      const history = (currentUser.role === 'admin' ? db.transactions : db.transactions.filter(t => t.userId === currentUser.id))
        .map(t => ({ ...t, status: 'checked_out' }));
      return { active, history, settings: db.settings };
    }

    if (endpoint === '/api/vehicles/checkin' && method === 'POST') {
      const plate = String(body.vehicleNumber || '').trim().toUpperCase().replace(/\s+/g, '');
      if (db.activeVehicles.some(v => v.vehicleNumber === plate)) throw new Error(`Vehicle ${plate} is already parked.`);
      const slot = db.slots.find(s => s.id === body.slotId);
      if (!slot || slot.status === 'occupied') throw new Error('Selected slot is not available.');
      let ownerUserId = currentUser.id;
      if (currentUser.role === 'admin') {
        const matched = db.users.find(u => u.role === 'customer' && ((body.customerEmail && u.email.toLowerCase() === body.customerEmail.toLowerCase()) || u.phone === body.contact || u.defaultPlate === plate));
        ownerUserId = matched ? matched.id : 'walk-in';
      }
      const veh = {
        id: `veh-${Date.now().toString(36)}`,
        vehicleNumber: plate,
        ownerName: String(body.ownerName || currentUser.name).trim().toUpperCase(),
        contact: String(body.contact || currentUser.phone).trim(),
        vehicleType: body.vehicleType || 'Car',
        slotId: slot.id,
        userId: ownerUserId,
        entryTime: new Date().toISOString(),
        hourlyRate: db.settings.hourlyRate
      };
      slot.status = 'occupied';
      slot.vehicleId = veh.id;
      db.activeVehicles.unshift(veh);
      saveLocalDb(db);
      return { vehicle: { ...veh, billing: calcFee(veh.entryTime, veh.hourlyRate) } };
    }

    const checkoutMatch = endpoint.match(/^\/api\/vehicles\/([^/]+)\/checkout$/);
    if (checkoutMatch && method === 'POST') {
      const id = decodeURIComponent(checkoutMatch[1]);
      const idx = db.activeVehicles.findIndex(v => v.id === id);
      if (idx === -1) throw new Error('Active vehicle not found.');
      const v = db.activeVehicles[idx];
      if (currentUser.role !== 'admin' && v.userId !== currentUser.id) throw new Error('Access denied.');
      const billing = calcFee(v.entryTime, v.hourlyRate || db.settings.hourlyRate);
      const d = new Date();
      const receiptNo = `PE-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${1001 + db.transactions.length}`;
      const txn = {
        id: `txn-${Date.now().toString(36)}`,
        receiptNo,
        vehicleNumber: v.vehicleNumber,
        ownerName: v.ownerName,
        contact: v.contact,
        vehicleType: v.vehicleType,
        slotId: v.slotId,
        userId: v.userId,
        entryTime: v.entryTime,
        exitTime: billing.exitTime,
        durationMinutes: billing.durationMinutes,
        billableHours: billing.billableHours,
        hourlyRate: v.hourlyRate || db.settings.hourlyRate,
        feePaid: billing.fee,
        facilityName: db.settings.facilityName
      };
      const slot = db.slots.find(s => s.id === v.slotId);
      if (slot) { slot.status = 'available'; slot.vehicleId = null; }
      db.activeVehicles.splice(idx, 1);
      db.transactions.unshift(txn);
      saveLocalDb(db);
      return { transaction: txn };
    }

    if (endpoint === '/api/transactions') {
      const list = (currentUser.role === 'admin' ? db.transactions : db.transactions.filter(t => t.userId === currentUser.id))
        .slice().sort((a, b) => new Date(b.exitTime) - new Date(a.exitTime));
      return { transactions: list, summary: { totalTransactions: list.length, totalRevenue: list.reduce((s, t) => s + t.feePaid, 0) }, settings: db.settings };
    }

    // Admin-only routes
    if (currentUser.role !== 'admin') throw new Error('Administrator privileges required.');

    if (endpoint === '/api/reports') {
      const days = [];
      const now = new Date();
      for (let i = 6; i >= 0; i--) {
        const d = new Date(now);
        d.setDate(now.getDate() - i);
        const key = d.toDateString();
        days.push({
          label: d.toLocaleDateString('en-US', { weekday: 'short' }),
          date: d.toISOString().slice(0, 10),
          revenue: db.transactions.filter(t => new Date(t.exitTime).toDateString() === key).reduce((s, t) => s + t.feePaid, 0)
        });
      }
      const occ = db.slots.filter(s => s.status === 'occupied').length;
      const customers = db.users.filter(u => u.role === 'customer').map(u => {
        const tx = db.transactions.filter(t => t.userId === u.id);
        return { ...sanitizeUser(u), sessionsCount: tx.length, activeCount: db.activeVehicles.filter(v => v.userId === u.id).length, totalSpent: tx.reduce((s, t) => s + t.feePaid, 0) };
      });
      return {
        revenueByDay: days,
        occupancy: { total: db.slots.length, occupied: occ, available: db.slots.length - occ, percent: Math.round((occ / db.slots.length) * 100) },
        customers,
        settings: db.settings
      };
    }

    if (endpoint === '/api/settings' && method === 'PUT') {
      db.settings.facilityName = String(body.facilityName || '').trim() || db.settings.facilityName;
      db.settings.hourlyRate = Math.max(1, Math.round(Number(body.hourlyRate || 30)));
      saveLocalDb(db);
      return { settings: db.settings };
    }

    if (endpoint === '/api/reset' && method === 'POST') {
      if (db.activeVehicles.length > 0) throw new Error('Active vehicles must be checked out before resetting records.');
      db.transactions = [];
      db.slots = createDefaultSlots();
      saveLocalDb(db);
      return { message: 'Demo records cleared.' };
    }

    throw new Error('Unknown API route.');
  }

  // ---------------- Unified Request Dispatcher ----------------
  async function request(method, endpoint, body) {
    if (IS_STATIC_FILE) {
      return localRequest(method, endpoint, body);
    }

    const headers = { 'Content-Type': 'application/json' };
    const token = getToken();
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const res = await fetch(endpoint, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data;
  }

  global.ParkEaseAPI = {
    isStaticMode: IS_STATIC_FILE,
    getToken,
    setToken,
    login: (payload) => request('POST', '/api/auth/login', payload),
    register: (payload) => request('POST', '/api/auth/register', payload),
    me: () => request('GET', '/api/auth/me'),
    getDashboard: () => request('GET', '/api/dashboard'),
    getSlots: () => request('GET', '/api/slots'),
    getVehicles: () => request('GET', '/api/vehicles'),
    checkinVehicle: (payload) => request('POST', '/api/vehicles/checkin', payload),
    checkoutVehicle: (id) => request('POST', `/api/vehicles/${encodeURIComponent(id)}/checkout`),
    getTransactions: () => request('GET', '/api/transactions'),
    getReports: () => request('GET', '/api/reports'),
    updateSettings: (payload) => request('PUT', '/api/settings', payload),
    resetRecords: () => request('POST', '/api/reset')
  };
})(window);
