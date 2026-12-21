/**
 * ParkEase — Smart Parking Management System
 * Frontend Application Controller (RBAC, Theme, Live Auto-Billing, Receipts, Responsive UI)
 */
(function () {
  const THEME_KEY = 'parkease_theme';

  const state = {
    user: null,
    settings: { facilityName: 'ParkEase Central', hourlyRate: 30, currency: '₹' },
    route: 'overview',
    slotFilter: 'all',
    vehicleFilter: 'parked',
    vehicleSearch: '',
    txnSearch: '',
    cache: {
      dashboard: null,
      slots: [],
      vehicles: { active: [], history: [] },
      transactions: [],
      reports: null
    },
    activeReceiptTxn: null,
    activeCheckoutVehicle: null,
    tickerId: null
  };

  // ---------------- Utility Helpers ----------------
  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatDateHeader() {
    return new Date().toLocaleDateString('en-US', {
      weekday: 'long',
      day: '2-digit',
      month: 'long',
      year: 'numeric'
    }).toUpperCase();
  }

  function getGreeting(name) {
    const h = new Date().getHours();
    const period = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
    return `${period}, ${name || 'User'} ✦`;
  }

  function fmtDateTime(iso) {
    return window.ParkEaseReceipt.formatDateTime(iso);
  }

  function fmtDuration(mins) {
    return window.ParkEaseReceipt.formatDuration(mins);
  }

  function fmtCurrency(val) {
    return `₹${Number(val || 0).toLocaleString('en-IN')}`;
  }

  function showToast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(-6px)';
      toast.style.transition = 'all 0.2s ease';
      setTimeout(() => toast.remove(), 220);
    }, 3400);
  }

  // ---------------- Theme Management (Light & Dark) ----------------
  function applyTheme(theme) {
    const mode = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', mode);
    localStorage.setItem(THEME_KEY, mode);

    document.querySelectorAll('.theme-icon').forEach(el => {
      el.textContent = mode === 'dark' ? '☀️' : '🌙';
    });
    document.querySelectorAll('.theme-label').forEach(el => {
      el.textContent = mode === 'dark' ? 'Light theme' : 'Dark theme';
    });
  }

  function toggleTheme() {
    const current = document.documentElement.getAttribute('data-theme');
    applyTheme(current === 'dark' ? 'light' : 'dark');
  }

  // ---------------- Modal Helpers ----------------
  function openModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.remove('hidden');
  }

  function closeModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.add('hidden');
  }

  // ---------------- Mobile Sidebar Drawer ----------------
  function openMobileSidebar() {
    document.getElementById('sidebar').classList.add('open');
    document.getElementById('sidebar-backdrop').classList.remove('hidden');
  }

  function closeMobileSidebar() {
    document.getElementById('sidebar').classList.remove('open');
    document.getElementById('sidebar-backdrop').classList.add('hidden');
  }

  // ---------------- Navigation & RBAC ----------------
  const ICONS = {
    overview: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/></svg>',
    slots: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M9 17V7h4a3 3 0 0 1 0 6H9"/></svg>',
    vehicles: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 17h14v-5l-2-5H7l-2 5v5z"/><circle cx="7.5" cy="17.5" r="1.5"/><circle cx="16.5" cy="17.5" r="1.5"/></svg>',
    transactions: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/></svg>',
    reports: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>'
  };

  function getNavItemsForRole(role) {
    if (role === 'admin') {
      return [
        { id: 'overview', label: 'Overview', icon: ICONS.overview },
        { id: 'slots', label: 'Parking Slots', icon: ICONS.slots },
        { id: 'vehicles', label: 'Vehicles', icon: ICONS.vehicles },
        { id: 'transactions', label: 'Transactions', icon: ICONS.transactions },
        { id: 'reports', label: 'Reports', icon: ICONS.reports, adminOnly: true }
      ];
    }
    return [
      { id: 'overview', label: 'My Overview', icon: ICONS.overview },
      { id: 'slots', label: 'Parking Slots', icon: ICONS.slots },
      { id: 'vehicles', label: 'My Vehicles', icon: ICONS.vehicles },
      { id: 'transactions', label: 'My History', icon: ICONS.transactions }
    ];
  }

  function renderSidebar() {
    const nav = document.getElementById('sidebar-nav');
    const items = getNavItemsForRole(state.user.role);
    nav.innerHTML = items
      .map(item => `
        <button class="nav-item ${state.route === item.id ? 'active' : ''}" data-route="${item.id}" type="button">
          ${item.icon}
          <span>${item.label}</span>
          ${item.adminOnly ? '<span class="nav-badge">Admin</span>' : ''}
        </button>
      `)
      .join('');

    nav.querySelectorAll('.nav-item').forEach(btn => {
      btn.addEventListener('click', () => {
        navigateTo(btn.getAttribute('data-route'));
        closeMobileSidebar();
      });
    });

    // Profile info
    const initials = (state.user.name || 'U')
      .split(' ')
      .map(p => p[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();
    document.getElementById('sidebar-avatar').textContent = initials;
    document.getElementById('sidebar-user-name').textContent = state.user.name;
    document.getElementById('sidebar-user-role').textContent =
      state.user.role === 'admin' ? 'Administrator' : 'Registered Customer';

    // Topbar role badge & primary CTA label
    const roleBadge = document.getElementById('topbar-role-badge');
    roleBadge.textContent = state.user.role === 'admin' ? 'Admin' : 'Customer';
    roleBadge.className = `role-chip ${state.user.role}`;

    document.getElementById('btn-new-entry-label').textContent =
      state.user.role === 'admin' ? 'New vehicle entry' : 'Park my vehicle';
    document.getElementById('footer-facility-name').textContent = state.settings.facilityName || 'ParkEase';
  }

  async function navigateTo(route) {
    // Strict RBAC guard on frontend
    if (route === 'reports' && state.user.role !== 'admin') {
      showToast('Access Denied: Reports & Settings require Administrator privileges.', 'error');
      return;
    }

    state.route = route;
    renderSidebar();
    updateTopbarHeader();
    await loadCurrentView();
  }

  function updateTopbarHeader() {
    document.getElementById('topbar-date').textContent = formatDateHeader();
    const titleEl = document.getElementById('topbar-title');
    const isAdmin = state.user.role === 'admin';
    const titles = {
      overview: getGreeting(state.user.name),
      slots: 'Parking slots',
      vehicles: isAdmin ? 'Vehicle management' : 'My vehicles',
      transactions: isAdmin ? 'Transactions' : 'My parking history',
      reports: 'Reports & settings'
    };
    titleEl.textContent = titles[state.route] || 'ParkEase';
  }

  async function loadCurrentView() {
    const content = document.getElementById('page-content');
    try {
      if (state.route === 'overview') {
        const data = await window.ParkEaseAPI.getDashboard();
        state.cache.dashboard = data;
        state.cache.slots = data.slots;
        state.settings = data.settings;
        renderOverview(content, data);
      } else if (state.route === 'slots') {
        const data = await window.ParkEaseAPI.getSlots();
        state.cache.slots = data.slots;
        state.settings = data.settings;
        renderSlotsPage(content, data.slots);
      } else if (state.route === 'vehicles') {
        const data = await window.ParkEaseAPI.getVehicles();
        state.cache.vehicles = data;
        state.settings = data.settings;
        renderVehiclesPage(content, data);
      } else if (state.route === 'transactions') {
        const data = await window.ParkEaseAPI.getTransactions();
        state.cache.transactions = data.transactions;
        state.settings = data.settings;
        renderTransactionsPage(content, data);
      } else if (state.route === 'reports') {
        const data = await window.ParkEaseAPI.getReports();
        state.cache.reports = data;
        state.settings = data.settings;
        renderReportsPage(content, data);
      }
      document.getElementById('footer-facility-name').textContent = state.settings.facilityName || 'ParkEase';
    } catch (err) {
      showToast(err.message || 'Failed to load data.', 'error');
    }
  }

  // ---------------- VIEW 1: OVERVIEW ----------------
  function renderOverview(container, data) {
    const isAdmin = state.user.role === 'admin';
    const { stats, slots, activeVehicles, recentActivity } = data;
    const previewSlots = slots.slice(0, 12);

    const statCardsHtml = isAdmin
      ? `
        <div class="stat-card">
          <div>
            <div class="stat-label">Total capacity</div>
            <div class="stat-value">${stats.totalCapacity}</div>
            <div class="stat-sub">Parking spaces in facility</div>
          </div>
          <div class="stat-icon blue">${ICONS.slots}</div>
        </div>
        <div class="stat-card">
          <div>
            <div class="stat-label">Currently occupied</div>
            <div class="stat-value">${stats.occupiedCount}</div>
            <div class="stat-sub">Active parking sessions</div>
          </div>
          <div class="stat-icon amber">${ICONS.vehicles}</div>
        </div>
        <div class="stat-card">
          <div>
            <div class="stat-label">Available spaces</div>
            <div class="stat-value">${stats.availableCount}</div>
            <div class="stat-sub">Ready for new vehicles</div>
          </div>
          <div class="stat-icon green">✓</div>
        </div>
        <div class="stat-card">
          <div>
            <div class="stat-label">Revenue today</div>
            <div class="stat-value">${fmtCurrency(stats.revenueToday)}</div>
            <div class="stat-sub">Lifetime: ${fmtCurrency(stats.totalRevenue)}</div>
          </div>
          <div class="stat-icon purple">₹</div>
        </div>
      `
      : `
        <div class="stat-card">
          <div>
            <div class="stat-label">My active vehicles</div>
            <div class="stat-value">${stats.myActiveCount}</div>
            <div class="stat-sub">Currently parked inside</div>
          </div>
          <div class="stat-icon amber">${ICONS.vehicles}</div>
        </div>
        <div class="stat-card">
          <div>
            <div class="stat-label">Available slots now</div>
            <div class="stat-value">${stats.availableCount} / ${stats.totalCapacity}</div>
            <div class="stat-sub">Open spaces in Zone A</div>
          </div>
          <div class="stat-icon green">✓</div>
        </div>
        <div class="stat-card">
          <div>
            <div class="stat-label">Completed sessions</div>
            <div class="stat-value">${stats.totalTransactions}</div>
            <div class="stat-sub">Your personal parking history</div>
          </div>
          <div class="stat-icon blue">${ICONS.transactions}</div>
        </div>
        <div class="stat-card">
          <div>
            <div class="stat-label">Total spent</div>
            <div class="stat-value">${fmtCurrency(stats.totalRevenue)}</div>
            <div class="stat-sub">Current rate: ₹${state.settings.hourlyRate}/hr</div>
          </div>
          <div class="stat-icon purple">₹</div>
        </div>
      `;

    container.innerHTML = `
      <section class="hero-banner">
        <div class="hero-eyebrow">${isAdmin ? 'LIVE OVERVIEW' : 'CUSTOMER PORTAL'}</div>
        <h2>${isAdmin ? 'Your parking facility at a glance.' : 'Manage your parking effortlessly.'}</h2>
        <p>${
          isAdmin
            ? 'Monitor availability, track vehicles and keep operations moving.'
            : 'Check open spaces, park your vehicle, monitor automatic hourly fees, and download receipts anytime.'
        }</p>
      </section>

      <section class="stats-grid">${statCardsHtml}</section>

      <section class="two-col-overview">
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Parking overview</h3>
              <p class="card-subtitle">Real-time status of Zone A parking spaces (click an available slot to park)</p>
            </div>
            <button class="btn-link" type="button" data-jump="slots">View all slots →</button>
          </div>

          <div class="legend-row">
            <span class="legend-item"><span class="legend-dot avail"></span> Available</span>
            <span class="legend-item"><span class="legend-dot occ"></span> Occupied</span>
            <span class="legend-item"><span class="legend-dot ev"></span> EV charging</span>
            <span class="legend-item"><span class="legend-dot res"></span> Reserved</span>
          </div>

          <div class="slots-grid">
            ${previewSlots.map(renderSlotTileHtml).join('')}
          </div>

          <div class="util-bar-wrap">
            <div class="util-bar-header">
              <span>Parking Utilization</span>
              <strong>${stats.utilizationPct}%</strong>
            </div>
            <div class="util-track">
              <div class="util-fill" style="width: ${stats.utilizationPct}%"></div>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">${isAdmin ? 'Recent activity' : 'My recent receipts'}</h3>
              <p class="card-subtitle">${isAdmin ? 'Latest parking movements' : 'Your latest completed checkouts'}</p>
            </div>
            <button class="btn-link" type="button" data-jump="transactions">All →</button>
          </div>
          <div class="activity-list">
            ${
              recentActivity.length
                ? recentActivity
                    .map(
                      t => `
                  <div class="activity-item">
                    <div class="activity-main">
                      <strong>${escapeHtml(t.vehicleNumber)} checked out</strong>
                      <span>${escapeHtml(t.ownerName)} • ${escapeHtml(t.slotId)} • ${fmtDateTime(t.exitTime)}</span>
                    </div>
                    <div class="action-group">
                      <span class="activity-fee">${fmtCurrency(t.feePaid)}</span>
                      <button class="btn btn-secondary btn-sm" type="button" data-receipt-id="${escapeHtml(t.id)}">Receipt</button>
                    </div>
                  </div>
                `
                    )
                    .join('')
                : '<div class="empty-state">No completed checkouts yet.</div>'
            }
          </div>
        </div>
      </section>

      <section class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">${isAdmin ? 'Currently parked vehicles' : 'My currently parked vehicles'}</h3>
            <p class="card-subtitle">Live automatic fee estimation updates based on ${fmtCurrency(state.settings.hourlyRate)}/hour</p>
          </div>
          <button class="btn-link" type="button" data-jump="vehicles">Manage vehicles →</button>
        </div>

        ${renderActiveVehiclesTable(activeVehicles)}
      </section>
    `;

    bindCommonEvents(container);
  }

  function renderSlotTileHtml(slot) {
    const cls = slot.status === 'occupied' ? 'occupied' : slot.category;
    let subLabel = 'Available';
    if (slot.status === 'occupied') {
      subLabel = slot.vehicle && slot.vehicle.vehicleNumber ? slot.vehicle.vehicleNumber : 'Occupied';
    } else if (slot.category === 'ev') {
      subLabel = 'EV slot';
    } else if (slot.category === 'reserved') {
      subLabel = 'Reserved';
    }

    return `
      <button type="button" class="slot-tile ${cls}" data-slot-id="${escapeHtml(slot.id)}" title="Slot ${escapeHtml(slot.id)} — ${escapeHtml(subLabel)}">
        <span class="slot-code">${escapeHtml(slot.id)}</span>
        <span class="slot-meta">${escapeHtml(subLabel)}</span>
      </button>
    `;
  }

  function renderActiveVehiclesTable(vehicles) {
    if (!vehicles.length) {
      return '<div class="empty-state">No vehicles currently parked.</div>';
    }
    return `
      <div class="table-responsive">
        <table class="data-table">
          <thead>
            <tr>
              <th>Vehicle</th>
              <th>Owner</th>
              <th>Slot</th>
              <th>Entry Time</th>
              <th>Est. Fee (Auto)</th>
              <th>Status / Action</th>
            </tr>
          </thead>
          <tbody>
            ${vehicles
              .map(
                v => `
              <tr>
                <td>
                  <span class="plate-badge">${escapeHtml(v.vehicleNumber)}</span>
                  <div style="font-size:0.74rem;color:var(--text-muted);margin-top:3px;">${escapeHtml(v.vehicleType)}</div>
                </td>
                <td>
                  <strong>${escapeHtml(v.ownerName)}</strong>
                  <div style="font-size:0.75rem;color:var(--text-muted);">${escapeHtml(v.contact)}</div>
                </td>
                <td><span class="slot-pill">${escapeHtml(v.slotId)}</span></td>
                <td>
                  <div>${fmtDateTime(v.entryTime)}</div>
                  <div style="font-size:0.74rem;color:var(--text-muted);">${fmtDuration(v.billing.durationMinutes)} elapsed</div>
                </td>
                <td>
                  <strong>${fmtCurrency(v.billing.fee)}</strong>
                  <div style="font-size:0.74rem;color:var(--text-muted);">${v.billing.billableHours} billable hr</div>
                </td>
                <td>
                  <div class="action-group">
                    <span class="status-badge parked">Parked</span>
                    <button class="btn btn-primary btn-sm" type="button" data-checkout-id="${escapeHtml(v.id)}">Checkout</button>
                  </div>
                </td>
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  // ---------------- VIEW 2: PARKING SLOTS ----------------
  function renderSlotsPage(container, slots) {
    const filtered = slots.filter(s => {
      if (state.slotFilter === 'all') return true;
      if (state.slotFilter === 'available') return s.status === 'available';
      if (state.slotFilter === 'occupied') return s.status === 'occupied';
      if (state.slotFilter === 'ev') return s.category === 'ev';
      if (state.slotFilter === 'reserved') return s.category === 'reserved';
      return true;
    });

    container.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Facility layout · Zone A</h3>
            <p class="card-subtitle">${slots.length} spaces · Select an available slot to park or click an occupied slot to checkout</p>
          </div>
          <div class="action-group">
            <select id="slot-filter-select" class="filter-select" aria-label="Filter slots">
              <option value="all" ${state.slotFilter === 'all' ? 'selected' : ''}>All spaces (${slots.length})</option>
              <option value="available" ${state.slotFilter === 'available' ? 'selected' : ''}>Available</option>
              <option value="occupied" ${state.slotFilter === 'occupied' ? 'selected' : ''}>Occupied</option>
              <option value="ev" ${state.slotFilter === 'ev' ? 'selected' : ''}>EV charging</option>
              <option value="reserved" ${state.slotFilter === 'reserved' ? 'selected' : ''}>Reserved</option>
            </select>
            <button class="btn btn-primary btn-sm" type="button" id="slots-park-btn">+ Park a vehicle</button>
          </div>
        </div>

        <div class="legend-row">
          <span class="legend-item"><span class="legend-dot avail"></span> Available</span>
          <span class="legend-item"><span class="legend-dot occ"></span> Occupied</span>
          <span class="legend-item"><span class="legend-dot ev"></span> EV charging</span>
          <span class="legend-item"><span class="legend-dot res"></span> Reserved</span>
        </div>

        <div class="lane-marker">ENTRANCE ↓</div>
        <div class="slots-grid">
          ${filtered.length ? filtered.map(renderSlotTileHtml).join('') : '<div class="empty-state" style="grid-column:1/-1;">No slots match this filter.</div>'}
        </div>
        <div class="lane-marker bottom">← EXIT LANE</div>
      </div>
    `;

    container.querySelector('#slot-filter-select').addEventListener('change', e => {
      state.slotFilter = e.target.value;
      renderSlotsPage(container, slots);
    });
    container.querySelector('#slots-park-btn').addEventListener('click', () => openVehicleEntryModal());
    bindCommonEvents(container);
  }

  // ---------------- VIEW 3: VEHICLES ----------------
  function renderVehiclesPage(container, data) {
    const q = state.vehicleSearch.trim().toLowerCase();
    let rows = [];

    if (state.vehicleFilter === 'parked') {
      rows = data.active;
    } else if (state.vehicleFilter === 'checked_out') {
      rows = data.history;
    } else {
      rows = [...data.active, ...data.history];
    }

    if (q) {
      rows = rows.filter(
        r =>
          String(r.vehicleNumber).toLowerCase().includes(q) ||
          String(r.ownerName).toLowerCase().includes(q) ||
          String(r.slotId).toLowerCase().includes(q)
      );
    }

    container.innerHTML = `
      <div class="card">
        <div class="toolbar">
          <div class="search-input-wrap">
            <span class="search-icon">🔍</span>
            <input type="text" id="veh-search-input" value="${escapeHtml(state.vehicleSearch)}" placeholder="Search vehicle number, owner or slot..." />
          </div>
          <div class="action-group">
            <select id="veh-status-filter" class="filter-select">
              <option value="parked" ${state.vehicleFilter === 'parked' ? 'selected' : ''}>Currently parked (${data.active.length})</option>
              <option value="all" ${state.vehicleFilter === 'all' ? 'selected' : ''}>All records (${data.active.length + data.history.length})</option>
              <option value="checked_out" ${state.vehicleFilter === 'checked_out' ? 'selected' : ''}>Checked out (${data.history.length})</option>
            </select>
          </div>
        </div>

        ${
          rows.length
            ? `
          <div class="table-responsive">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Vehicle Number</th>
                  <th>Owner Details</th>
                  <th>Type</th>
                  <th>Parking Slot</th>
                  <th>Entry Time</th>
                  <th>Est. / Paid Fee</th>
                  <th>Status / Action</th>
                </tr>
              </thead>
              <tbody>
                ${rows
                  .map(item => {
                    const isParked = item.status === 'parked';
                    const fee = isParked ? item.billing.fee : item.feePaid;
                    return `
                      <tr>
                        <td><span class="plate-badge">${escapeHtml(item.vehicleNumber)}</span></td>
                        <td>
                          <strong>${escapeHtml(item.ownerName)}</strong>
                          <div style="font-size:0.75rem;color:var(--text-muted);">${escapeHtml(item.contact || '-')}</div>
                        </td>
                        <td>${escapeHtml(item.vehicleType || 'Car')}</td>
                        <td><span class="slot-pill">${escapeHtml(item.slotId)}</span></td>
                        <td>${fmtDateTime(item.entryTime)}</td>
                        <td><strong>${fmtCurrency(fee)}</strong></td>
                        <td>
                          <div class="action-group">
                            ${
                              isParked
                                ? `<span class="status-badge parked">Parked</span>
                                   <button class="btn btn-primary btn-sm" type="button" data-checkout-id="${escapeHtml(item.id)}">Checkout</button>`
                                : `<span class="status-badge paid">Paid</span>
                                   <button class="btn btn-secondary btn-sm" type="button" data-receipt-id="${escapeHtml(item.id)}">⬇ Receipt</button>`
                            }
                          </div>
                        </td>
                      </tr>
                    `;
                  })
                  .join('')}
              </tbody>
            </table>
          </div>
        `
            : '<div class="empty-state">No matching vehicle records found.</div>'
        }
      </div>
    `;

    const searchInput = container.querySelector('#veh-search-input');
    searchInput.addEventListener('input', e => {
      state.vehicleSearch = e.target.value;
      renderVehiclesPage(container, data);
      const refreshed = container.querySelector('#veh-search-input');
      if (refreshed) {
        refreshed.focus();
        refreshed.setSelectionRange(refreshed.value.length, refreshed.value.length);
      }
    });

    container.querySelector('#veh-status-filter').addEventListener('change', e => {
      state.vehicleFilter = e.target.value;
      renderVehiclesPage(container, data);
    });

    bindCommonEvents(container);
  }

  // ---------------- VIEW 4: TRANSACTIONS / CUSTOMER HISTORY ----------------
  function renderTransactionsPage(container, data) {
    const isAdmin = state.user.role === 'admin';
    const q = state.txnSearch.trim().toLowerCase();
    const list = data.transactions.filter(
      t =>
        !q ||
        String(t.vehicleNumber).toLowerCase().includes(q) ||
        String(t.ownerName).toLowerCase().includes(q) ||
        String(t.receiptNo || '').toLowerCase().includes(q) ||
        String(t.slotId).toLowerCase().includes(q)
    );

    container.innerHTML = `
      <section class="stats-grid stats-grid-2">
        <div class="stat-card">
          <div>
            <div class="stat-label">${isAdmin ? 'Total transactions' : 'My completed sessions'}</div>
            <div class="stat-value">${data.summary.totalTransactions}</div>
            <div class="stat-sub">Completed checkouts with official receipts</div>
          </div>
          <div class="stat-icon blue">${ICONS.transactions}</div>
        </div>
        <div class="stat-card">
          <div>
            <div class="stat-label">${isAdmin ? 'Total revenue' : 'Total amount paid'}</div>
            <div class="stat-value">${fmtCurrency(data.summary.totalRevenue)}</div>
            <div class="stat-sub">${isAdmin ? 'Lifetime collected fees' : 'Lifetime parking spend'}</div>
          </div>
          <div class="stat-icon green">₹</div>
        </div>
      </section>

      <div class="card">
        <div class="toolbar">
          <div class="search-input-wrap">
            <span class="search-icon">🔍</span>
            <input type="text" id="txn-search-input" value="${escapeHtml(state.txnSearch)}" placeholder="Search by vehicle, owner, slot or receipt no..." />
          </div>
          <button class="btn btn-secondary btn-sm" type="button" id="btn-download-csv">⬇ Download CSV</button>
        </div>

        ${
          list.length
            ? `
          <div class="table-responsive">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Vehicle</th>
                  <th>Owner</th>
                  <th>Slot</th>
                  <th>Entry</th>
                  <th>Exit</th>
                  <th>Duration</th>
                  <th>Fee Paid</th>
                  <th>Receipt</th>
                </tr>
              </thead>
              <tbody>
                ${list
                  .map(
                    t => `
                  <tr>
                    <td>
                      <span class="plate-badge">${escapeHtml(t.vehicleNumber)}</span>
                      <div style="font-size:0.72rem;color:var(--text-muted);margin-top:2px;">${escapeHtml(t.receiptNo || t.id)}</div>
                    </td>
                    <td>${escapeHtml(t.ownerName)}</td>
                    <td><span class="slot-pill">${escapeHtml(t.slotId)}</span></td>
                    <td>${fmtDateTime(t.entryTime)}</td>
                    <td>${fmtDateTime(t.exitTime)}</td>
                    <td>${fmtDuration(t.durationMinutes)}</td>
                    <td><strong>${fmtCurrency(t.feePaid)}</strong></td>
                    <td>
                      <div class="action-group">
                        <button class="btn btn-secondary btn-sm" type="button" data-receipt-id="${escapeHtml(t.id)}">View</button>
                        <button class="btn btn-primary btn-sm" type="button" data-direct-pdf="${escapeHtml(t.id)}">PDF</button>
                      </div>
                    </td>
                  </tr>
                `
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        `
            : '<div class="empty-state">No parking transactions found yet.</div>'
        }
      </div>
    `;

    const searchInput = container.querySelector('#txn-search-input');
    searchInput.addEventListener('input', e => {
      state.txnSearch = e.target.value;
      renderTransactionsPage(container, data);
      const refreshed = container.querySelector('#txn-search-input');
      if (refreshed) {
        refreshed.focus();
        refreshed.setSelectionRange(refreshed.value.length, refreshed.value.length);
      }
    });

    container.querySelector('#btn-download-csv').addEventListener('click', () => exportTransactionsCsv(list));
    bindCommonEvents(container);
  }

  // ---------------- VIEW 5: REPORTS & SETTINGS (ADMIN ONLY) ----------------
  function renderReportsPage(container, data) {
    const maxRev = Math.max(30, ...data.revenueByDay.map(d => d.revenue));
    const occ = data.occupancy;
    const radius = 58;
    const circ = 2 * Math.PI * radius;
    const dashOffset = circ - (occ.percent / 100) * circ;

    container.innerHTML = `
      <section class="two-col-equal">
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Revenue summary</h3>
              <p class="card-subtitle">Collected revenue over the last 7 days</p>
            </div>
            <button class="btn btn-secondary btn-sm" type="button" id="btn-export-report">⬇ Export CSV</button>
          </div>
          <div class="bar-chart">
            ${data.revenueByDay
              .map(d => {
                const pct = d.revenue > 0 ? Math.max(12, Math.round((d.revenue / maxRev) * 100)) : 4;
                return `
                  <div class="bar-col" title="${d.date}: ${fmtCurrency(d.revenue)}">
                    <span class="bar-val">${d.revenue > 0 ? fmtCurrency(d.revenue) : ''}</span>
                    <div class="bar-fill ${d.revenue === 0 ? 'zero' : ''}" style="height: ${pct}%"></div>
                    <span class="bar-label">${escapeHtml(d.label)}</span>
                  </div>
                `;
              })
              .join('')}
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Occupancy breakdown</h3>
              <p class="card-subtitle">Current space utilization in Zone A</p>
            </div>
          </div>
          <div class="donut-wrap">
            <div class="donut-ring">
              <svg width="150" height="150" viewBox="0 0 150 150">
                <circle cx="75" cy="75" r="${radius}" fill="none" stroke="var(--border-strong)" stroke-width="14"></circle>
                <circle cx="75" cy="75" r="${radius}" fill="none" stroke="#3b82f6" stroke-width="14"
                  stroke-dasharray="${circ}" stroke-dashoffset="${dashOffset}"
                  stroke-linecap="round" transform="rotate(-90 75 75)"></circle>
              </svg>
              <div class="donut-center">
                <strong>${occ.percent}%</strong>
                <span>Occupied</span>
              </div>
            </div>
            <div class="donut-legend">
              <div class="donut-legend-row">
                <span class="legend-dot avail"></span>
                <span>Available: <strong>${occ.available}</strong></span>
              </div>
              <div class="donut-legend-row">
                <span class="legend-dot occ"></span>
                <span>Occupied: <strong>${occ.occupied}</strong></span>
              </div>
              <div class="donut-legend-row">
                <span class="legend-dot ev"></span>
                <span>Total Capacity: <strong>${occ.total}</strong></span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Facility settings</h3>
            <p class="card-subtitle">Manage your parking facility name and hourly billing rate (Admin only)</p>
          </div>
        </div>

        <form id="form-facility-settings" class="settings-grid">
          <div class="form-group" style="margin-bottom:0;">
            <label for="set-facility-name">Facility name</label>
            <input type="text" id="set-facility-name" value="${escapeHtml(data.settings.facilityName)}" required />
          </div>
          <div class="form-group" style="margin-bottom:0;">
            <label for="set-hourly-rate">Hourly parking rate (₹)</label>
            <input type="number" id="set-hourly-rate" min="1" step="1" value="${escapeHtml(data.settings.hourlyRate)}" required />
          </div>
          <button type="submit" class="btn btn-primary">Save settings</button>
        </form>
        <p style="font-size:0.78rem;color:var(--text-muted);margin:12px 0 0;">
          ⓘ Fees are rounded up to the next full hour, with a minimum charge of one hour.
        </p>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Registered customers</h3>
            <p class="card-subtitle">All customer accounts and their personal activity totals</p>
          </div>
        </div>
        <div class="table-responsive">
          <table class="data-table">
            <thead>
              <tr>
                <th>Customer Name</th>
                <th>Email</th>
                <th>Mobile</th>
                <th>Default Plate</th>
                <th>Active / Past</th>
                <th>Total Spent</th>
              </tr>
            </thead>
            <tbody>
              ${data.customers
                .map(
                  c => `
                <tr>
                  <td><strong>${escapeHtml(c.name)}</strong></td>
                  <td>${escapeHtml(c.email)}</td>
                  <td>${escapeHtml(c.phone || '-')}</td>
                  <td>${c.defaultPlate ? `<span class="plate-badge">${escapeHtml(c.defaultPlate)}</span>` : '—'}</td>
                  <td>${c.activeCount} active · ${c.sessionsCount} past</td>
                  <td><strong>${fmtCurrency(c.totalSpent)}</strong></td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="danger-zone">
          <div>
            <h3 class="card-title">Reset demo records</h3>
            <p class="card-subtitle">Clear parking and transaction history. Active vehicles must be checked out first.</p>
          </div>
          <button type="button" id="btn-reset-records" class="btn btn-danger-outline">Reset records</button>
        </div>
      </div>
    `;

    container.querySelector('#form-facility-settings').addEventListener('submit', async e => {
      e.preventDefault();
      try {
        const facilityName = container.querySelector('#set-facility-name').value.trim();
        const hourlyRate = Number(container.querySelector('#set-hourly-rate').value);
        const res = await window.ParkEaseAPI.updateSettings({ facilityName, hourlyRate });
        state.settings = res.settings;
        document.getElementById('footer-facility-name').textContent = state.settings.facilityName;
        showToast('Facility settings saved successfully.', 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    container.querySelector('#btn-reset-records').addEventListener('click', async () => {
      if (!confirm('Clear all transaction history? Active vehicles must be checked out first.')) return;
      try {
        const res = await window.ParkEaseAPI.resetRecords();
        showToast(res.message || 'Demo records cleared.', 'success');
        await loadCurrentView();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    container.querySelector('#btn-export-report').addEventListener('click', async () => {
      try {
        const txData = await window.ParkEaseAPI.getTransactions();
        exportTransactionsCsv(txData.transactions);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  // ---------------- Common Interactive Event Bindings ----------------
  function bindCommonEvents(container) {
    container.querySelectorAll('[data-jump]').forEach(el => {
      el.addEventListener('click', () => navigateTo(el.getAttribute('data-jump')));
    });

    container.querySelectorAll('[data-slot-id]').forEach(el => {
      el.addEventListener('click', () => {
        const slotId = el.getAttribute('data-slot-id');
        const slot = state.cache.slots.find(s => s.id === slotId);
        if (!slot) return;
        if (slot.status === 'available') {
          openVehicleEntryModal(slot.id);
        } else if (slot.vehicle && !slot.vehicle.occupiedByOther) {
          openCheckoutModal(slot.vehicle);
        } else {
          showToast(`Slot ${slot.id} is currently occupied by another driver.`, 'warning');
        }
      });
    });

    container.querySelectorAll('[data-checkout-id]').forEach(el => {
      el.addEventListener('click', () => {
        const id = el.getAttribute('data-checkout-id');
        const pool = [
          ...(state.cache.dashboard ? state.cache.dashboard.activeVehicles : []),
          ...(state.cache.vehicles ? state.cache.vehicles.active : [])
        ];
        const veh = pool.find(v => v.id === id);
        if (veh) openCheckoutModal(veh);
      });
    });

    container.querySelectorAll('[data-receipt-id]').forEach(el => {
      el.addEventListener('click', () => {
        const id = el.getAttribute('data-receipt-id');
        const txn = findTransactionById(id);
        if (txn) openReceiptModal(txn);
      });
    });

    container.querySelectorAll('[data-direct-pdf]').forEach(el => {
      el.addEventListener('click', () => {
        const id = el.getAttribute('data-direct-pdf');
        const txn = findTransactionById(id);
        if (txn) {
          window.ParkEaseReceipt.downloadReceiptPdf(txn, state.settings.facilityName);
          showToast(`Downloaded PDF receipt for ${txn.vehicleNumber}.`, 'success');
        }
      });
    });
  }

  function findTransactionById(id) {
    const pools = [
      state.cache.transactions || [],
      state.cache.dashboard ? state.cache.dashboard.recentActivity : [],
      state.cache.vehicles ? state.cache.vehicles.history : []
    ];
    for (const p of pools) {
      const found = p.find(t => t.id === id);
      if (found) return found;
    }
    return null;
  }

  // ---------------- Vehicle Entry Modal ----------------
  async function openVehicleEntryModal(preselectedSlotId = null) {
    try {
      const slotRes = await window.ParkEaseAPI.getSlots();
      state.cache.slots = slotRes.slots;
      state.settings = slotRes.settings;

      const availableSlots = slotRes.slots.filter(s => s.status === 'available');
      if (!availableSlots.length) {
        showToast('All 24 parking slots are currently occupied.', 'warning');
        return;
      }

      const select = document.getElementById('entry-slot');
      select.innerHTML = availableSlots
        .map(s => {
          const tag = s.category === 'ev' ? 'EV' : s.category === 'reserved' ? 'Reserved' : 'Standard';
          return `<option value="${s.id}" ${s.id === preselectedSlotId ? 'selected' : ''}>${s.id} · ${tag}</option>`;
        })
        .join('');

      document.getElementById('entry-hourly-rate').textContent = `₹${state.settings.hourlyRate} / hour`;

      const isAdmin = state.user.role === 'admin';
      const emailWrap = document.getElementById('entry-customer-email-wrap');
      emailWrap.classList.toggle('hidden', !isAdmin);

      // Pre-fill customer details if customer is booking for themselves
      document.getElementById('entry-plate').value = isAdmin ? '' : state.user.defaultPlate || '';
      document.getElementById('entry-owner').value = isAdmin ? '' : state.user.name || '';
      document.getElementById('entry-contact').value = isAdmin ? '' : state.user.phone || '';
      document.getElementById('entry-customer-email').value = '';

      openModal('modal-entry');
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  // ---------------- Automatic Billing & Checkout Modal ----------------
  function openCheckoutModal(vehicle) {
    state.activeCheckoutVehicle = vehicle;
    const startMs = new Date(vehicle.entryTime).getTime();
    const nowMs = Math.max(startMs, Date.now());
    const durationMins = Math.max(1, Math.round((nowMs - startMs) / 60000));
    const billableHours = Math.max(1, Math.ceil((nowMs - startMs) / 3600000));
    const rate = Number(vehicle.hourlyRate || state.settings.hourlyRate || 30);
    const totalFee = billableHours * rate;

    const body = document.getElementById('checkout-details-body');
    body.innerHTML = `
      <div class="billing-summary">
        <div class="billing-row"><span>Vehicle Number</span><strong>${escapeHtml(vehicle.vehicleNumber)}</strong></div>
        <div class="billing-row"><span>Owner</span><strong>${escapeHtml(vehicle.ownerName)}</strong></div>
        <div class="billing-row"><span>Parking Slot</span><strong>${escapeHtml(vehicle.slotId)} (Zone A)</strong></div>
        <div class="billing-row"><span>Entry Time</span><strong>${fmtDateTime(vehicle.entryTime)}</strong></div>
        <div class="billing-row"><span>Checkout Time</span><strong>${fmtDateTime(new Date(nowMs).toISOString())}</strong></div>
        <div class="billing-row"><span>Elapsed Duration</span><strong>${fmtDuration(durationMins)}</strong></div>
        <div class="billing-row"><span>Billable Hours (rounded up, min 1 hr)</span><strong>${billableHours} hr × ₹${rate}</strong></div>
        <div class="billing-total">
          <span>Total Parking Fee</span>
          <span style="color:var(--primary);">${fmtCurrency(totalFee)}</span>
        </div>
      </div>
      <div class="modal-actions">
        <button type="button" class="btn btn-secondary" data-close-modal="modal-checkout">Cancel</button>
        <button type="button" class="btn btn-primary" id="btn-confirm-checkout">Confirm Checkout &amp; Generate Receipt →</button>
      </div>
    `;

    body.querySelector('[data-close-modal]').addEventListener('click', () => closeModal('modal-checkout'));
    body.querySelector('#btn-confirm-checkout').addEventListener('click', async () => {
      try {
        const res = await window.ParkEaseAPI.checkoutVehicle(vehicle.id);
        closeModal('modal-checkout');
        showToast(`Checked out ${res.transaction.vehicleNumber} · Fee ${fmtCurrency(res.transaction.feePaid)}`, 'success');
        await loadCurrentView();
        openReceiptModal(res.transaction);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    openModal('modal-checkout');
  }

  // ---------------- Receipt Preview & PDF Download Modal ----------------
  function openReceiptModal(txn) {
    state.activeReceiptTxn = txn;
    const preview = document.getElementById('receipt-preview');
    preview.innerHTML = `
      <div class="receipt-top">
        <div class="receipt-brand">ParkEase · SMART PARKING</div>
        <div class="receipt-meta-sub">${escapeHtml(txn.facilityName || state.settings.facilityName)}</div>
        <div class="receipt-paid-pill">PAID RECEIPT</div>
      </div>
      <div class="billing-row"><span>Receipt No.</span><strong>${escapeHtml(txn.receiptNo || txn.id)}</strong></div>
      <div class="billing-row"><span>Vehicle Number</span><strong>${escapeHtml(txn.vehicleNumber)}</strong></div>
      <div class="billing-row"><span>Vehicle Type</span><strong>${escapeHtml(txn.vehicleType || 'Car')}</strong></div>
      <div class="billing-row"><span>Owner Name</span><strong>${escapeHtml(txn.ownerName)}</strong></div>
      <div class="billing-row"><span>Contact</span><strong>${escapeHtml(txn.contact || '-')}</strong></div>
      <div class="billing-row"><span>Parking Slot</span><strong>${escapeHtml(txn.slotId)} (Zone A)</strong></div>
      <div class="billing-row"><span>Entry Time</span><strong>${fmtDateTime(txn.entryTime)}</strong></div>
      <div class="billing-row"><span>Exit Time</span><strong>${fmtDateTime(txn.exitTime)}</strong></div>
      <div class="billing-row"><span>Duration</span><strong>${fmtDuration(txn.durationMinutes)} (${txn.billableHours || 1} hr billed)</strong></div>
      <div class="billing-row"><span>Hourly Rate</span><strong>${fmtCurrency(txn.hourlyRate || state.settings.hourlyRate)} / hr</strong></div>
      <div class="billing-total">
        <span>Amount Paid</span>
        <span style="color:var(--primary);">${fmtCurrency(txn.feePaid)}</span>
      </div>
      <div class="receipt-footer-note">
        Thank you for parking with ParkEase. Keep this receipt for your records.
      </div>
    `;
    openModal('modal-receipt');
  }

  // ---------------- CSV Export ----------------
  function exportTransactionsCsv(rows) {
    if (!rows.length) {
      showToast('No transactions available to export.', 'warning');
      return;
    }
    const headers = ['ReceiptNo', 'VehicleNumber', 'OwnerName', 'Contact', 'Type', 'Slot', 'EntryTime', 'ExitTime', 'DurationMinutes', 'BillableHours', 'FeePaidINR'];
    const csvLines = [headers.join(',')];
    rows.forEach(t => {
      const vals = [
        t.receiptNo || t.id,
        t.vehicleNumber,
        t.ownerName,
        t.contact || '',
        t.vehicleType || 'Car',
        t.slotId,
        t.entryTime,
        t.exitTime,
        t.durationMinutes,
        t.billableHours || 1,
        t.feePaid
      ].map(v => `"${String(v).replace(/"/g, '""')}"`);
      csvLines.push(vals.join(','));
    });

    const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ParkEase_Transactions_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Transactions CSV downloaded.', 'success');
  }

  // ---------------- Quick Guide Modal ----------------
  function openQuickGuide() {
    const isAdmin = state.user && state.user.role === 'admin';
    const steps = isAdmin
      ? [
          ['1. Park Incoming Vehicles', 'Click "+ New vehicle entry" or select any green/EV/reserved slot in Parking Slots to check in a vehicle.'],
          ['2. Automatic Billing & Checkout', 'Click "Checkout" on any active vehicle or occupied slot. Fees are automatically rounded up to the next full hour (minimum 1 hr).'],
          ['3. Individual PDF Receipts', 'Open Transactions and click "PDF" or "View" next to any vehicle to download a crisp official PDF receipt.'],
          ['4. Admin Reports & Settings', 'Use the Reports tab (restricted to Admin role) to view 7-day revenue charts, manage hourly rates, view registered customers, or reset demo records.']
        ]
      : [
          ['1. Reserve & Park Your Vehicle', 'Click "+ Park my vehicle" or tap any available slot on the Parking Slots grid to start your session.'],
          ['2. Live Automatic Fee Tracking', 'Watch elapsed parking duration and estimated charges update live under My Overview and My Vehicles.'],
          ['3. One-Click Checkout', 'When leaving, click "Checkout" to automatically calculate your final fee and release your slot.'],
          ['4. Personal History & PDF Receipts', 'Visit "My History" anytime to view only your own past sessions and download PDF receipts for individual vehicles.']
        ];

    document.getElementById('quick-guide-body').innerHTML = `
      <div class="guide-list">
        ${steps.map(([title, desc]) => `<div class="guide-step"><strong>${title}</strong><p>${desc}</p></div>`).join('')}
      </div>
      <div class="modal-actions">
        <button type="button" class="btn btn-primary" data-close-modal="modal-guide">Got it</button>
      </div>
    `;
    document.querySelector('#quick-guide-body [data-close-modal]').addEventListener('click', () => closeModal('modal-guide'));
    openModal('modal-guide');
  }

  // ---------------- Auth Screen & Session Bootstrap ----------------
  function showAuthScreen() {
    if (state.tickerId) clearInterval(state.tickerId);
    document.getElementById('app-shell').classList.add('hidden');
    document.getElementById('auth-screen').classList.remove('hidden');
  }

  async function enterApp(user, settings) {
    state.user = user;
    if (settings) state.settings = settings;
    state.route = 'overview';

    document.getElementById('auth-screen').classList.add('hidden');
    document.getElementById('app-shell').classList.remove('hidden');
    document.getElementById('system-status-text').textContent = window.ParkEaseAPI.isStaticMode
      ? 'Local mode'
      : 'System live';

    renderSidebar();
    updateTopbarHeader();
    await loadCurrentView();

    // Auto-refresh live estimated parking fees every 30s
    if (state.tickerId) clearInterval(state.tickerId);
    state.tickerId = setInterval(() => {
      if (state.user && (state.route === 'overview' || state.route === 'vehicles')) {
        loadCurrentView();
      }
    }, 30000);
  }

  function setupAuthListeners() {
    const tabs = document.querySelectorAll('.auth-tab');
    const forms = {
      'customer-login': document.getElementById('form-customer-login'),
      'customer-register': document.getElementById('form-customer-register'),
      'admin-login': document.getElementById('form-admin-login')
    };

    tabs.forEach(tab => {
      tab.addEventListener('click', () => {
        const target = tab.getAttribute('data-auth-tab');
        tabs.forEach(t => t.classList.toggle('active', t === tab));
        Object.entries(forms).forEach(([k, form]) => form.classList.toggle('hidden', k !== target));
      });
    });

    document.getElementById('fill-demo-customer').addEventListener('click', () => {
      document.getElementById('cust-login-email').value = 'rakesh@example.com';
      document.getElementById('cust-login-password').value = 'customer123';
    });

    document.getElementById('fill-demo-admin').addEventListener('click', () => {
      document.getElementById('admin-login-email').value = 'admin@parkease.com';
      document.getElementById('admin-login-password').value = 'admin123';
    });

    // Customer Login Submit
    forms['customer-login'].addEventListener('submit', async e => {
      e.preventDefault();
      try {
        const res = await window.ParkEaseAPI.login({
          email: document.getElementById('cust-login-email').value,
          password: document.getElementById('cust-login-password').value,
          expectedRole: 'customer'
        });
        window.ParkEaseAPI.setToken(res.token);
        showToast(`Welcome back, ${res.user.name}!`, 'success');
        await enterApp(res.user, res.settings);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    // Admin Login Submit
    forms['admin-login'].addEventListener('submit', async e => {
      e.preventDefault();
      try {
        const res = await window.ParkEaseAPI.login({
          email: document.getElementById('admin-login-email').value,
          password: document.getElementById('admin-login-password').value,
          expectedRole: 'admin'
        });
        window.ParkEaseAPI.setToken(res.token);
        showToast('Signed in to Administrator Console.', 'success');
        await enterApp(res.user, res.settings);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    // Customer Registration Submit
    forms['customer-register'].addEventListener('submit', async e => {
      e.preventDefault();
      const pw = document.getElementById('reg-password').value;
      const confirmPw = document.getElementById('reg-confirm').value;
      if (pw !== confirmPw) {
        showToast('Passwords do not match.', 'error');
        return;
      }
      try {
        const res = await window.ParkEaseAPI.register({
          name: document.getElementById('reg-name').value,
          phone: document.getElementById('reg-phone').value,
          email: document.getElementById('reg-email').value,
          defaultPlate: document.getElementById('reg-plate').value,
          password: pw
        });
        window.ParkEaseAPI.setToken(res.token);
        showToast('Account created! Welcome to ParkEase.', 'success');
        await enterApp(res.user, res.settings);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  function setupGlobalListeners() {
    // Theme toggles (Auth, Sidebar, Topbar)
    ['auth-theme-toggle', 'sidebar-theme-btn', 'topbar-theme-toggle'].forEach(id => {
      const btn = document.getElementById(id);
      if (btn) btn.addEventListener('click', toggleTheme);
    });

    // Mobile sidebar controls
    document.getElementById('mobile-menu-btn').addEventListener('click', openMobileSidebar);
    document.getElementById('sidebar-close-btn').addEventListener('click', closeMobileSidebar);
    document.getElementById('sidebar-backdrop').addEventListener('click', closeMobileSidebar);

    // Quick Guide
    document.getElementById('open-quick-guide').addEventListener('click', openQuickGuide);

    // New Vehicle Entry CTA
    document.getElementById('btn-new-entry').addEventListener('click', () => openVehicleEntryModal());

    // Submit New Vehicle Entry Form
    document.getElementById('form-vehicle-entry').addEventListener('submit', async e => {
      e.preventDefault();
      try {
        const payload = {
          vehicleNumber: document.getElementById('entry-plate').value,
          ownerName: document.getElementById('entry-owner').value,
          contact: document.getElementById('entry-contact').value,
          vehicleType: document.getElementById('entry-type').value,
          slotId: document.getElementById('entry-slot').value,
          customerEmail: document.getElementById('entry-customer-email').value
        };
        const res = await window.ParkEaseAPI.checkinVehicle(payload);
        closeModal('modal-entry');
        showToast(`Vehicle ${res.vehicle.vehicleNumber} parked in slot ${res.vehicle.slotId}.`, 'success');
        await loadCurrentView();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    // Receipt Modal Actions
    document.getElementById('btn-download-pdf').addEventListener('click', () => {
      if (!state.activeReceiptTxn) return;
      window.ParkEaseReceipt.downloadReceiptPdf(state.activeReceiptTxn, state.settings.facilityName);
      showToast(`PDF Receipt downloaded for ${state.activeReceiptTxn.vehicleNumber}.`, 'success');
    });

    document.getElementById('btn-print-receipt').addEventListener('click', () => {
      window.print();
    });

    // Close modals via X / Cancel / Overlay click
    document.querySelectorAll('[data-close-modal]').forEach(btn => {
      btn.addEventListener('click', () => closeModal(btn.getAttribute('data-close-modal')));
    });

    document.querySelectorAll('.modal-overlay').forEach(overlay => {
      overlay.addEventListener('click', e => {
        if (e.target === overlay) overlay.classList.add('hidden');
      });
    });

    // Sign out
    document.getElementById('logout-btn').addEventListener('click', () => {
      window.ParkEaseAPI.setToken(null);
      state.user = null;
      showToast('Signed out successfully.', 'info');
      showAuthScreen();
    });
  }

  // ---------------- App Initialization ----------------
  async function init() {
    applyTheme(localStorage.getItem(THEME_KEY) || 'light');
    setupAuthListeners();
    setupGlobalListeners();

    const token = window.ParkEaseAPI.getToken();
    if (token) {
      try {
        const res = await window.ParkEaseAPI.me();
        await enterApp(res.user, res.settings);
        return;
      } catch {
        window.ParkEaseAPI.setToken(null);
      }
    }
    showAuthScreen();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
