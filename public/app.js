const state = {
  view: 'venta',
  categories: [],
  products: [],
  filter: { category: null, search: '' },
  accounts: [],
  activeAccountId: null,
  historyDate: new Date().toISOString().slice(0, 10),
  historyData: null,
  historyDates: [],
  saving: false,
};

const app = document.getElementById('app');
const toastEl = document.getElementById('toast');

function money(n) {
  return new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 }).format(n || 0);
}

function showToast(msg, isError) {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  toastEl.style.background = isError ? '#dc2626' : '#1c1f26';
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => toastEl.classList.add('hidden'), 2800);
}

async function api(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    showToast(data.error || 'Ocurrió un error', true);
    throw new Error(data.error || 'request failed');
  }
  return data;
}

async function loadCategories() {
  state.categories = await api('GET', '/api/categories');
}

async function loadProducts() {
  state.products = await api('GET', '/api/products?includeInactive=1');
}

async function loadAccounts() {
  state.accounts = await api('GET', '/api/accounts?status=open');
  if (!state.accounts.find((a) => a.id === state.activeAccountId)) {
    state.activeAccountId = state.accounts[0] ? state.accounts[0].id : null;
  }
}

async function loadHistory() {
  state.historyData = await api('GET', `/api/sales?date=${state.historyDate}`);
  state.historyDates = await api('GET', '/api/sales/dates');
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

// ---------------- Venta (POS) ----------------

function renderVenta() {
  const filtered = state.products.filter((p) => {
    if (!p.active) return false;
    if (state.filter.category && String(p.category_id) !== String(state.filter.category)) return false;
    if (state.filter.search) {
      const term = state.filter.search.toLowerCase();
      if (!p.name.toLowerCase().includes(term)) return false;
    }
    return true;
  });

  const chips = [`<button class="chip ${!state.filter.category ? 'active' : ''}" data-action="set-category" data-value="">Todas</button>`]
    .concat(state.categories.map((c) => `
      <button class="chip ${String(state.filter.category) === String(c.id) ? 'active' : ''}" data-action="set-category" data-value="${c.id}">${escapeHtml(c.name)}</button>
    `)).join('');

  const cards = filtered.length ? filtered.map((p) => `
    <button class="product-card" data-action="add-item" data-product-id="${p.id}">
      <span class="add-icon" aria-hidden="true">+</span>
      <div class="name">${escapeHtml(p.name)}</div>
      <div class="price">${money(p.price)}</div>
      <div class="sold-badge ${p.sold_today > 0 ? 'active' : ''}">Vendidos: ${p.sold_today}</div>
    </button>
  `).join('') : '<div class="empty-msg">No hay productos que coincidan con el filtro.</div>';

  const activeAccount = state.accounts.find((a) => a.id === state.activeAccountId);

  const accountTabs = state.accounts.map((a) => `
    <button class="account-tab ${a.id === state.activeAccountId ? 'active' : ''}" data-action="select-account" data-id="${a.id}">
      ${escapeHtml(a.label)} · ${money(a.total)}
    </button>
  `).join('');

  let cartHtml;
  if (!activeAccount) {
    cartHtml = '<p class="empty-msg">No hay cuentas abiertas. Creá una para empezar a cargar una venta.</p>';
  } else {
    const items = activeAccount.items.length ? activeAccount.items.map((it) => `
      <div class="cart-item">
        <div class="info">
          <div class="n">${escapeHtml(it.name)}</div>
          <div class="p">${it.quantity} × ${money(it.unit_price)}</div>
        </div>
        <div class="qty-controls">
          <button class="qty-btn" data-action="remove-item" data-product-id="${it.product_id}">−</button>
          <span>${it.quantity}</span>
          <button class="qty-btn" data-action="add-item" data-product-id="${it.product_id}">+</button>
        </div>
        <div class="subtotal">${money(it.subtotal)}</div>
      </div>
    `).join('') : '<p class="empty-msg">Todavía no agregaste nada.</p>';

    cartHtml = `
      <input class="account-label-input" data-action="rename-account" value="${escapeHtml(activeAccount.label)}" placeholder="Nombre / mesa" />
      <div class="cart-items">${items}</div>
      <div class="cart-total"><span>Total</span><span>${money(activeAccount.total)}</span></div>
      <div class="cart-actions">
        <button class="primary" data-action="close-account" ${activeAccount.items.length ? '' : 'disabled'}>Cerrar cuenta</button>
        <button class="ghost" data-action="cancel-account">Cancelar</button>
      </div>
    `;
  }

  app.innerHTML = `
    <div class="pos-layout">
      <div>
        <div class="catalog-controls">
          <input class="search-input" data-action="search" placeholder="Buscar por nombre..." value="${escapeHtml(state.filter.search)}" />
        </div>
        <div class="category-chips">${chips}</div>
        <p class="catalog-hint">Tocá un producto para sumarlo a la cuenta activa${activeAccount ? ` (<strong>${escapeHtml(activeAccount.label)}</strong>)` : ''}.</p>
        <div class="product-grid">${cards}</div>
      </div>
      <div class="accounts-panel">
        <div class="account-tabs">
          ${accountTabs}
          <button class="new-account-btn" data-action="new-account">+ Nueva cuenta</button>
        </div>
        ${cartHtml}
      </div>
    </div>
  `;
}

// ---------------- Admin ----------------

function renderAdmin() {
  const catOptions = state.categories.map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');

  const rows = state.products.map((p) => `
    <tr data-product-id="${p.id}" class="${p.active ? '' : 'inactive'}">
      <td>${escapeHtml(p.category_name)}</td>
      <td><input data-field="base_name" value="${escapeHtml(p.base_name)}" /></td>
      <td><input data-field="variant" value="${escapeHtml(p.variant || '')}" placeholder="—" /></td>
      <td><input data-field="unit" value="${escapeHtml(p.unit)}" /></td>
      <td><input data-field="price" type="number" min="0" step="1" value="${p.price}" /></td>
      <td class="sold-cell">${p.sold_today}</td>
      <td><button class="icon-btn" data-action="save-product" data-id="${p.id}">💾</button></td>
      <td><button class="icon-btn" data-action="${p.active ? 'deactivate-product' : 'activate-product'}" data-id="${p.id}">${p.active ? '🗑️' : '↩️'}</button></td>
    </tr>
  `).join('');

  app.innerHTML = `
    <div class="section-title">Agregar producto nuevo</div>
    <form class="add-product-form" data-form="new-product">
      <select name="category_id" required>${catOptions}</select>
      <input name="base_name" placeholder="Nombre" required />
      <input name="variant" placeholder="Sabor / variante (opcional)" />
      <input name="unit" placeholder="Unidad" value="unidad" />
      <input name="price" type="number" min="0" step="1" placeholder="Precio" required />
      <button class="primary" type="submit">Agregar</button>
    </form>

    <div class="section-title">Catálogo (${state.products.filter(p => p.active).length} activos)</div>
    <div class="admin-table-wrap">
      <table class="admin-table">
        <thead>
          <tr>
            <th>Categoría</th><th>Nombre</th><th>Sabor/variante</th><th>Unidad</th>
            <th>Precio</th><th>Vendidos hoy</th><th></th><th></th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  `;
}

// ---------------- Historial ----------------

function renderHistorial() {
  const data = state.historyData;
  const dateOptions = state.historyDates.map((d) => `<option value="${d}" ${d === state.historyDate ? 'selected' : ''}>${d}</option>`).join('');

  const sales = data && data.accounts.length ? data.accounts.map((a) => `
    <div class="sale-card">
      <div class="head"><span>${escapeHtml(a.label)}</span><span>${money(a.total)}</span></div>
      <div class="items">${a.items.map((it) => `${it.quantity}× ${escapeHtml(it.name)}`).join(' · ')}</div>
    </div>
  `).join('') : '<p class="empty-msg">No hay ventas cerradas ese día.</p>';

  const summaryRows = data && data.summary.length
    ? data.summary.map((s) => `
        <tr>
          <td>${escapeHtml(s.category_name)}</td>
          <td>${escapeHtml(s.name)}</td>
          <td>${s.quantity}</td>
          <td>${money(s.revenue)}</td>
        </tr>
      `).join('')
    : '';

  app.innerHTML = `
    <div class="history-controls">
      <input type="date" data-action="pick-date" value="${state.historyDate}" />
      ${state.historyDates.length ? `<select data-action="pick-date-select"><option value="">Fechas con ventas...</option>${dateOptions}</select>` : ''}
    </div>
    <div class="summary-cards">
      <div class="summary-card"><div class="value">${data ? money(data.totalRevenue) : '—'}</div><div class="label">Total del día</div></div>
      <div class="summary-card"><div class="value">${data ? data.count : '—'}</div><div class="label">Cuentas cerradas</div></div>
    </div>

    <div class="section-title">Contador por producto (para pasar al stock real)</div>
    ${summaryRows ? `
      <div class="admin-table-wrap">
        <table class="admin-table">
          <thead><tr><th>Categoría</th><th>Producto</th><th>Cantidad vendida</th><th>Total</th></tr></thead>
          <tbody>${summaryRows}</tbody>
        </table>
      </div>
    ` : '<p class="empty-msg">No hay ventas cerradas ese día.</p>'}

    <div class="section-title">Cuentas cerradas</div>
    ${sales}
  `;
}

function render() {
  document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b.dataset.view === state.view));
  if (state.view === 'venta') renderVenta();
  else if (state.view === 'admin') renderAdmin();
  else renderHistorial();
}

// ---------------- Actions ----------------

async function handleAddItem(productId) {
  if (!state.activeAccountId) {
    showToast('Primero creá una cuenta', true);
    return;
  }
  await api('POST', `/api/accounts/${state.activeAccountId}/items`, { product_id: Number(productId) });
  await Promise.all([loadAccounts(), loadProducts()]);
  render();
}

async function handleRemoveItem(productId) {
  if (!state.activeAccountId) return;
  await api('DELETE', `/api/accounts/${state.activeAccountId}/items/${productId}`);
  await Promise.all([loadAccounts(), loadProducts()]);
  render();
}

async function handleNewAccount() {
  const acc = await api('POST', '/api/accounts', {});
  state.activeAccountId = acc.id;
  await loadAccounts();
  render();
}

async function handleCloseAccount() {
  if (!state.activeAccountId) return;
  if (!confirm('¿Cerrar esta cuenta? Se registra la venta y no se puede modificar más.')) return;
  await api('POST', `/api/accounts/${state.activeAccountId}/close`);
  showToast('Cuenta cerrada');
  await loadAccounts();
  render();
}

async function handleCancelAccount() {
  if (!state.activeAccountId) return;
  if (!confirm('¿Cancelar esta cuenta? Se borra sin quedar registrada.')) return;
  await api('POST', `/api/accounts/${state.activeAccountId}/cancel`);
  await Promise.all([loadAccounts(), loadProducts()]);
  render();
}

async function handleRenameAccount(id, label) {
  await api('PUT', `/api/accounts/${id}`, { label });
  await loadAccounts();
}

async function handleSaveProduct(id) {
  const row = document.querySelector(`tr[data-product-id="${id}"]`);
  const get = (f) => row.querySelector(`[data-field="${f}"]`).value;
  await api('PUT', `/api/products/${id}`, {
    base_name: get('base_name'),
    variant: get('variant') || null,
    unit: get('unit'),
    price: Number(get('price')),
  });
  showToast('Producto guardado');
  await loadProducts();
  render();
}

async function handleToggleActive(id, active) {
  await api('PUT', `/api/products/${id}`, { active });
  await loadProducts();
  render();
}

async function handleNewProduct(form) {
  const fd = new FormData(form);
  await api('POST', '/api/products', {
    category_id: Number(fd.get('category_id')),
    base_name: fd.get('base_name'),
    variant: fd.get('variant') || null,
    unit: fd.get('unit') || 'unidad',
    price: Number(fd.get('price')),
  });
  showToast('Producto agregado');
  form.reset();
  await loadProducts();
  render();
}

// ---------------- Event delegation ----------------

document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', async () => {
    state.view = btn.dataset.view;
    if (state.view === 'historial') await loadHistory();
    render();
  });
});

app.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const { action } = el.dataset;
  try {
    if (action === 'add-item') await handleAddItem(el.dataset.productId);
    else if (action === 'remove-item') await handleRemoveItem(el.dataset.productId);
    else if (action === 'new-account') await handleNewAccount();
    else if (action === 'select-account') { state.activeAccountId = Number(el.dataset.id); render(); }
    else if (action === 'close-account') await handleCloseAccount();
    else if (action === 'cancel-account') await handleCancelAccount();
    else if (action === 'set-category') { state.filter.category = el.dataset.value || null; render(); }
    else if (action === 'save-product') await handleSaveProduct(el.dataset.id);
    else if (action === 'deactivate-product') await handleToggleActive(el.dataset.id, false);
    else if (action === 'activate-product') await handleToggleActive(el.dataset.id, true);
  } catch (err) {
    // el error ya se muestra en el toast desde api()
  }
});

app.addEventListener('input', (e) => {
  if (e.target.dataset.action === 'search') {
    state.filter.search = e.target.value;
    renderVenta();
    // devolver el foco al buscador tras el rerender
    const input = app.querySelector('[data-action="search"]');
    if (input) {
      input.focus();
      input.selectionStart = input.selectionEnd = input.value.length;
    }
  }
});

app.addEventListener('change', async (e) => {
  if (e.target.dataset.action === 'rename-account') {
    await handleRenameAccount(state.activeAccountId, e.target.value);
  } else if (e.target.dataset.action === 'pick-date') {
    state.historyDate = e.target.value;
    await loadHistory();
    render();
  } else if (e.target.dataset.action === 'pick-date-select') {
    if (e.target.value) {
      state.historyDate = e.target.value;
      await loadHistory();
      render();
    }
  }
});

app.addEventListener('submit', async (e) => {
  if (e.target.dataset.form === 'new-product') {
    e.preventDefault();
    await handleNewProduct(e.target);
  }
});

// ---------------- Init ----------------

function syncTopbarHeight() {
  const topbar = document.querySelector('.topbar');
  if (topbar) document.documentElement.style.setProperty('--topbar-h', `${topbar.offsetHeight}px`);
}
window.addEventListener('resize', syncTopbarHeight);
new ResizeObserver(syncTopbarHeight).observe(document.querySelector('.topbar'));

(async function init() {
  syncTopbarHeight();
  await Promise.all([loadCategories(), loadProducts(), loadAccounts()]);
  render();
})();
