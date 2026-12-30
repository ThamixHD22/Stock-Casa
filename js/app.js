import { supabase } from './database.js';

import {
    getCategories,
    getProducts,
    addProduct,
    updateProduct,
    deleteProduct,
    needsShopping
} from './products.js';

import {
    getFinances,
    addFinance,
    updateFinance,
    deleteFinance,
    isUsingLocalFallback,
    FINANZAS_SQL
} from './finances.js';

import {
    getKcdMembers,
    addKcdMember,
    updateKcdMember,
    deleteKcdMember,
    getKcdInvestments,
    addKcdInvestment,
    updateKcdInvestment,
    deleteKcdInvestment,
    getLevelInfo,
    getDailyIncome,
    getNetAfterFee,
    getNextWithdrawInfo,
    calculateInvestment,
    getKcdStatusConfig,
    saveKcdStatusConfig,
    getTodayIso,
    getTodayWorkStatus,
    getCurrentWeekHolidaysCount,
    countWorkingDaysBetween,
    getNextMidnightProjection,
    KCD_WITHDRAW_TIERS,
    getMaxWithdrawableTier,
    getMemberCommissionBreakdown,
    getMemberAccent,
    getMemberAccentByName,
    sortKcdMembers,
    getWithdrawalProjection,
    WORKING_DAYS_PER_WEEK,
    isKcdUsingLocal,
    KCD_SQL
} from './kcd.js';

// =====================================
// ELEMENTOS PRINCIPALES
// =====================================

const loginScreen = document.getElementById('login-screen');
const appScreen = document.getElementById('app-screen');
const loginForm = document.getElementById('login-form');
const loginError = document.getElementById('login-error');
const logoutButton = document.getElementById('logout-button');
const userBadge = document.getElementById('user-badge');

const productsList = document.getElementById('products-list');
const shoppingList = document.getElementById('shopping-list');
const productModal = document.getElementById('product-modal');
const productForm = document.getElementById('product-form');

const confirmModal = document.getElementById('confirm-modal');
const confirmMessage = document.getElementById('confirm-message');
const confirmAccept = document.getElementById('confirm-accept');
const confirmCancel = document.getElementById('confirm-cancel');
const closeConfirm = document.getElementById('close-confirm');

const searchInput = document.getElementById('search-product');
const filterCategory = document.getElementById('filter-category');
const sortSelect = document.getElementById('sort-products');
const categoryPills = document.getElementById('category-pills');

const themeToggle = document.getElementById('theme-toggle');
const viewToggle = document.getElementById('view-toggle');

let products = [];
let categories = [];
let finances = [];
let kcdMembers = [];
let kcdInvestments = [];
let kcdLoaded = false;
let pendingDelete = null; // { type: 'product' | 'finance' | 'kcd-member' | 'kcd-inv', id: number }
let activeSection = 'inicio';
let toastTimer = null;

// =====================================
// MODO ANDROID TV (?tv=1, SOLO LECTURA)
// =====================================

const tvQueryParam = new URLSearchParams(window.location.search).get('tv');
const isTvMode = tvQueryParam === '1' || (tvQueryParam !== '0' && navigator.userAgent.includes('StockCasaTV'));
const TV_SECTIONS = ['inicio', 'finanzas', 'kcd'];
let realtimeChannel = null;
let tvRefreshTimer = null;

const tvLiveBadge = document.getElementById('tv-live-badge');
const tvLiveText = document.getElementById('tv-live-text');
const tvRemoteHint = document.getElementById('tv-remote-hint');

function enforceTvReadOnlyFocus() {
    if (!isTvMode || !appScreen) return;
    appScreen.querySelectorAll('button, input, select, textarea, a, [tabindex]').forEach(el => {
        if (el === themeToggle) {
            el.setAttribute('tabindex', '0');
            return;
        }
        el.setAttribute('tabindex', '-1');
        if (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA') {
            el.readOnly = true;
            el.disabled = true;
        }
    });
}

if (isTvMode) {
    document.body.classList.add('tv-mode');
    tvLiveBadge?.classList.remove('hidden');
    tvRemoteHint?.classList.remove('hidden');

    if (appScreen) {
        enforceTvReadOnlyFocus();
        const tvObserver = new MutationObserver(() => enforceTvReadOnlyFocus());
        tvObserver.observe(appScreen, { childList: true, subtree: true });
    }
}

// =====================================
// TEMA (OSCURO / CLARO)
// =====================================

function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('stockcasa-theme', theme);

    const sunIcon = themeToggle?.querySelector('.sun-icon');
    const moonIcon = themeToggle?.querySelector('.moon-icon');
    if (sunIcon && moonIcon) {
        sunIcon.classList.toggle('hidden', theme === 'dark');
        moonIcon.classList.toggle('hidden', theme === 'light');
    }

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
        metaTheme.setAttribute('content', theme === 'light' ? '#f6f7f9' : '#09090b');
    }
}

applyTheme(localStorage.getItem('stockcasa-theme') || 'dark');

if (themeToggle) {
    themeToggle.addEventListener('click', () => {
        const current = document.documentElement.getAttribute('data-theme') || 'dark';
        applyTheme(current === 'dark' ? 'light' : 'dark');
    });
}

// =====================================
// VISTA (CUADRÍCULA / LISTA)
// =====================================

function applyViewMode(mode) {
    productsList.classList.toggle('list-view', mode === 'list');
    localStorage.setItem('stockcasa-view', mode);

    const gridIcon = viewToggle?.querySelector('.grid-icon');
    const listIcon = viewToggle?.querySelector('.list-icon');
    if (gridIcon && listIcon) {
        gridIcon.classList.toggle('hidden', mode !== 'list');
        listIcon.classList.toggle('hidden', mode === 'list');
    }
}

applyViewMode(localStorage.getItem('stockcasa-view') || 'grid');

if (viewToggle) {
    viewToggle.addEventListener('click', () => {
        const isList = productsList.classList.contains('list-view');
        applyViewMode(isList ? 'grid' : 'list');
    });
}

// =====================================
// MOSTRAR / OCULTAR CONTRASEÑA
// =====================================

const togglePasswordBtn = document.getElementById('toggle-password');
const passwordInput = document.getElementById('password');

if (togglePasswordBtn && passwordInput) {
    togglePasswordBtn.addEventListener('click', () => {
        const isPassword = passwordInput.type === 'password';
        passwordInput.type = isPassword ? 'text' : 'password';

        const eyeOpen = togglePasswordBtn.querySelector('.eye-open');
        const eyeClosed = togglePasswordBtn.querySelector('.eye-closed');
        eyeOpen?.classList.toggle('hidden', isPassword);
        eyeClosed?.classList.toggle('hidden', !isPassword);
    });
}

// =====================================
// MENSAJES
// =====================================

function showToast(message) {
    const toast = document.getElementById('toast');
    if (!toast) return;

    toast.textContent = message;
    toast.classList.add('show');

    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
        toast.classList.remove('show');
    }, 3000);
}

function showError(element, message) {
    if (element) {
        element.textContent = message;
    }
}

// =====================================
// CAMBIAR PANTALLA
// =====================================

function showApp(isLoggedIn) {
    loginScreen.classList.toggle('hidden', isLoggedIn);
    appScreen.classList.toggle('hidden', !isLoggedIn);
}

// =====================================
// ESCAPAR HTML
// =====================================

function escapeHTML(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    })[char]);
}

// =====================================
// CARGAR CATEGORÍAS Y CHIPS
// =====================================

async function loadCategories() {
    categories = await getCategories();

    const categorySelect = document.getElementById('product-category');
    const previousFilter = filterCategory.value;

    categorySelect.innerHTML = `<option value="">Seleccionar categoría</option>`;
    filterCategory.innerHTML = `<option value="">Todas las categorías</option>`;

    categories.forEach(category => {
        const name = escapeHTML(category.nombre);
        categorySelect.innerHTML += `<option value="${category.id}">${name}</option>`;
        filterCategory.innerHTML += `<option value="${category.id}">${name}</option>`;
    });

    filterCategory.innerHTML += `
        <option value="comprar">🛒 Por comprar</option>
        <option value="agotados">⚠️ Agotados</option>
    `;

    filterCategory.value = previousFilter;
    renderCategoryPills();
}

function renderCategoryPills() {
    if (!categoryPills) return;

    const current = filterCategory.value;

    const pills = [
        { value: '', label: 'Todos' },
        { value: 'comprar', label: '🛒 Por comprar', alert: true },
        { value: 'agotados', label: '⚠️ Agotados', alert: true },
        ...categories.map(c => ({ value: String(c.id), label: c.nombre }))
    ];

    categoryPills.innerHTML = pills.map(pill => `
        <button
            type="button"
            class="pill-btn ${pill.alert ? 'pill-alert' : ''} ${current === pill.value ? 'active' : ''}"
            data-filter="${escapeHTML(pill.value)}"
            role="tab"
            aria-selected="${current === pill.value}">
            ${escapeHTML(pill.label)}
        </button>
    `).join('');
}

if (categoryPills) {
    categoryPills.addEventListener('click', event => {
        const btn = event.target.closest('button[data-filter]');
        if (!btn) return;

        filterCategory.value = btn.dataset.filter;
        renderCategoryPills();
        renderProducts();
    });
}

// =====================================
// CARGAR PRODUCTOS
// =====================================

async function loadProducts() {
    try {
        products = await getProducts();

        renderProducts();
        renderShoppingList();
        updateCounters();
    } catch (error) {
        console.error(error);
        showToast('Error al cargar productos');
    }
}

// =====================================
// ORDENAR Y DIBUJAR PRODUCTOS
// =====================================

function getSortedProducts(list) {
    const sortBy = sortSelect ? sortSelect.value : 'name-asc';
    const copy = [...list];

    if (sortBy === 'stock-asc') {
        return copy.sort((a, b) => Number(a.cantidad) - Number(b.cantidad));
    }
    if (sortBy === 'stock-desc') {
        return copy.sort((a, b) => Number(b.cantidad) - Number(a.cantidad));
    }
    if (sortBy === 'recent') {
        return copy.sort((a, b) => {
            const dateA = new Date(a.actualizado_en || 0).getTime();
            const dateB = new Date(b.actualizado_en || 0).getTime();
            return dateB - dateA;
        });
    }
    return copy.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}

function renderProducts() {
    const search = searchInput.value.trim().toLowerCase();
    const category = filterCategory.value;

    const filtered = products.filter(product => {
        const matchesText =
            product.nombre.toLowerCase().includes(search) ||
            (product.observaciones || '').toLowerCase().includes(search);

        let matchesCategory = true;
        if (category === 'comprar') {
            matchesCategory = needsShopping(product);
        } else if (category === 'agotados') {
            matchesCategory = Number(product.cantidad) <= 0;
        } else if (category) {
            matchesCategory = String(product.categoria_id) === category;
        }

        return matchesText && matchesCategory;
    });

    const sorted = getSortedProducts(filtered);

    document.getElementById('product-counter').textContent =
        sorted.length === 1 ? '1 producto' : `${sorted.length} productos`;

    if (sorted.length === 0) {
        productsList.innerHTML = `
            <p class="empty-state">
                No se encontraron productos con ese filtro.
            </p>
        `;
        return;
    }

    productsList.innerHTML = sorted.map(product => {
        const qty = Number(product.cantidad);
        const min = Number(product.stock_minimo);
        const isEmpty = qty <= 0;
        const lowStock = needsShopping(product);

        const statusClass = isEmpty
            ? 'status-empty'
            : (lowStock ? 'status-low' : 'status-ok');

        const statusLabel = isEmpty
            ? 'AGOTADO'
            : (lowStock ? 'COMPRAR' : 'STOCK OK');

        const barClass = isEmpty ? 'empty' : (lowStock ? 'low' : 'ok');
        const target = Math.max(min * 2, 1);
        const percent = isEmpty ? 0 : Math.min(100, Math.max(8, Math.round((qty / target) * 100)));

        const notesHTML = product.observaciones
            ? `<p class="product-notes">📝 ${escapeHTML(product.observaciones)}</p>`
            : '';

        return `
            <article class="product-card">
                <div class="product-info">
                    <div class="product-top">
                        <h3>${escapeHTML(product.nombre)}</h3>
                        <span class="product-status ${statusClass}">
                            ${statusLabel}
                        </span>
                    </div>

                    <span class="product-category-tag">
                        ${escapeHTML(product.categorias?.nombre || 'Sin categoría')}
                    </span>

                    <div class="product-stock-row">
                        <strong>${qty} ${escapeHTML(product.unidad)}</strong>
                        <span class="product-min-hint">Mín: ${min}</span>
                    </div>

                    <div class="stock-bar" aria-hidden="true">
                        <div class="stock-bar-fill ${barClass}" style="width: ${percent}%"></div>
                    </div>

                    ${notesHTML}
                </div>

                <div class="product-actions">
                    <button
                        type="button"
                        data-action="minus"
                        data-id="${product.id}"
                        aria-label="Restar 1 a ${escapeHTML(product.nombre)}"
                        ${isEmpty ? 'disabled' : ''}>
                        −
                    </button>

                    <button
                        type="button"
                        data-action="plus"
                        data-id="${product.id}"
                        aria-label="Sumar 1 a ${escapeHTML(product.nombre)}">
                        +
                    </button>

                    <button
                        type="button"
                        data-action="edit"
                        data-id="${product.id}">
                        Editar
                    </button>

                    <button
                        type="button"
                        data-action="delete"
                        data-id="${product.id}">
                        Eliminar
                    </button>
                </div>
            </article>
        `;
    }).join('');
}

// =====================================
// LISTA DE COMPRAS
// =====================================

function renderShoppingList() {
    const shoppingProducts = products.filter(needsShopping);

    if (shoppingProducts.length === 0) {
        shoppingList.innerHTML = `
            <p class="empty-state">¡Todo en orden! No hay productos pendientes de compra.</p>
        `;
        return;
    }

    // Agrupar por categoría para mantener la lista prolija y ordenada
    const groups = new Map();
    shoppingProducts.forEach(product => {
        const catName = product.categorias?.nombre || 'Sin categoría';
        if (!groups.has(catName)) groups.set(catName, []);
        groups.get(catName).push(product);
    });

    const sortedGroups = Array.from(groups.entries()).sort((a, b) => a[0].localeCompare(b[0], 'es'));

    shoppingList.innerHTML = sortedGroups.map(([catName, items]) => `
        <div class="shopping-group">
            <div class="shopping-group-header">
                <span>${escapeHTML(catName)}</span>
                <span class="shopping-group-count">${items.length}</span>
            </div>
            ${items.map(product => {
                const qty = Number(product.cantidad);
                const isEmpty = qty <= 0;
                return `
                    <div class="shopping-item">
                        <div class="shopping-item-info">
                            <div class="shopping-item-title-row">
                                <span class="shopping-item-name">${escapeHTML(product.nombre)}</span>
                                <span class="product-status ${isEmpty ? 'status-empty' : 'status-low'}">
                                    ${isEmpty ? 'AGOTADO' : 'BAJO'}
                                </span>
                            </div>
                            <span class="shopping-item-meta">
                                Mín: ${Number(product.stock_minimo)} ${escapeHTML(product.unidad)}${product.observaciones ? ` · 📝 ${escapeHTML(product.observaciones)}` : ''}
                            </span>
                        </div>

                        <div class="shopping-item-right">
                            <div class="shopping-controls">
                                <button
                                    type="button"
                                    class="shopping-step-btn"
                                    data-shop-action="minus"
                                    data-id="${product.id}"
                                    aria-label="Restar 1 a ${escapeHTML(product.nombre)}"
                                    ${isEmpty ? 'disabled' : ''}>
                                    −
                                </button>
                                <span class="shopping-item-qty">
                                    ${qty} ${escapeHTML(product.unidad)}
                                </span>
                                <button
                                    type="button"
                                    class="shopping-step-btn plus"
                                    data-shop-action="plus"
                                    data-id="${product.id}"
                                    title="Sumar 1 unidad al stock"
                                    aria-label="Sumar 1 a ${escapeHTML(product.nombre)}">
                                    +
                                </button>
                                <button
                                    type="button"
                                    class="shopping-edit-btn"
                                    data-shop-action="edit"
                                    data-id="${product.id}"
                                    title="Editar producto"
                                    aria-label="Editar ${escapeHTML(product.nombre)}">
                                    ✏️
                                </button>
                            </div>
                        </div>
                    </div>
                `;
            }).join('')}
        </div>
    `).join('');
}

if (shoppingList) {
    shoppingList.addEventListener('click', async event => {
        const btn = event.target.closest('button[data-shop-action]');
        if (!btn) return;

        const id = Number(btn.dataset.id);
        const action = btn.dataset.shopAction;
        const product = products.find(item => item.id === id);
        if (!product) return;

        if (action === 'edit') {
            openProductModal(product);
            return;
        }

        const currentQty = Number(product.cantidad);
        if (action === 'minus' && currentQty <= 0) return;

        const nextQty = action === 'plus' ? currentQty + 1 : Math.max(0, currentQty - 1);

        btn.disabled = true;
        try {
            await updateProduct(id, { cantidad: nextQty });
            showToast(action === 'plus' ? `+1 ${product.nombre}` : `-1 ${product.nombre}`);
            await loadProducts();
        } catch (error) {
            console.error(error);
            showToast('No se pudo actualizar el stock');
            btn.disabled = false;
        }
    });
}

// =====================================
// COPIAR LISTA PARA WHATSAPP
// =====================================

const copyShoppingBtn = document.getElementById('copy-shopping-list');

if (copyShoppingBtn) {
    copyShoppingBtn.addEventListener('click', async () => {
        const shoppingProducts = products.filter(needsShopping);

        if (shoppingProducts.length === 0) {
            showToast('No hay productos para copiar');
            return;
        }

        const lines = shoppingProducts.map(p =>
            `• ${p.nombre} (hay ${p.cantidad} ${p.unidad})`
        );

        const text = `🛒 *Lista de compras - StockCasa*\n\n${lines.join('\n')}`;

        try {
            await navigator.clipboard.writeText(text);
            showToast('Lista copiada al portapapeles');
        } catch {
            showToast('No se pudo copiar automáticamente');
        }
    });
}

// =====================================
// GENERAR PDF DE LA LISTA DE COMPRAS
// =====================================

function exportShoppingPDF() {
    const shoppingProducts = products.filter(needsShopping);

    const printWindow = window.open('', '_blank');

    if (!printWindow) {
        showToast('Permití las ventanas emergentes para generar el PDF');
        return;
    }

    const today = new Date().toLocaleDateString('es-AR');

    const rows = shoppingProducts.map(product => `
        <tr>
            <td>${escapeHTML(product.nombre)}</td>
            <td>${escapeHTML(product.categorias?.nombre || 'Sin categoría')}</td>
            <td>${product.cantidad} ${escapeHTML(product.unidad)}</td>
            <td class="check">☐</td>
        </tr>
    `).join('');

    printWindow.document.write(`
        <!DOCTYPE html>
        <html lang="es">
        <head>
            <meta charset="UTF-8">
            <title>Lista de compras - StockCasa</title>
            <style>
                body {
                    font-family: "Segoe UI", Arial, sans-serif;
                    color: #18181b;
                    padding: 32px;
                    max-width: 800px;
                    margin: auto;
                }
                h1 {
                    text-align: center;
                    margin-bottom: 4px;
                    letter-spacing: 1px;
                }
                .date {
                    text-align: center;
                    color: #71717a;
                    margin-bottom: 28px;
                    font-size: 13px;
                }
                table {
                    width: 100%;
                    border-collapse: collapse;
                }
                th, td {
                    border: 1px solid #d4d4d8;
                    padding: 11px 12px;
                    text-align: left;
                    font-size: 14px;
                }
                th {
                    background: #f4f4f5;
                    font-weight: 700;
                }
                .check {
                    width: 75px;
                    text-align: center;
                    font-size: 18px;
                }
                .summary {
                    margin-top: 22px;
                    font-weight: 700;
                    font-size: 14px;
                }
                .empty {
                    text-align: center;
                    padding: 30px;
                }
                @media print {
                    body { padding: 10px; }
                }
            </style>
        </head>
        <body>
            <h1>STOCKCASA</h1>
            <p class="date">LISTA DE COMPRAS — ${today}</p>
            ${
                shoppingProducts.length > 0
                ? `
                    <table>
                        <thead>
                            <tr>
                                <th>Producto</th>
                                <th>Categoría</th>
                                <th>Stock actual</th>
                                <th>Comprado</th>
                            </tr>
                        </thead>
                        <tbody>${rows}</tbody>
                    </table>
                `
                : `<p class="empty">¡No hay productos para comprar!</p>`
            }
            <p class="summary">Total de productos: ${shoppingProducts.length}</p>
        </body>
        </html>
    `);

    printWindow.document.close();
    printWindow.focus();

    setTimeout(() => {
        printWindow.print();
    }, 300);
}

const exportPDFButton = document.getElementById('export-shopping-pdf');
if (exportPDFButton) {
    exportPDFButton.addEventListener('click', exportShoppingPDF);
}

// =====================================
// ACTUALIZAR CONTADORES
// =====================================

function updateCounters() {
    const total = products.length;
    const toBuy = products.filter(needsShopping).length;
    const outOfStock = products.filter(p => Number(p.cantidad) <= 0).length;
    const healthy = total - toBuy;

    document.getElementById('total-products').textContent = total;
    document.getElementById('healthy-count').textContent = healthy;
    document.getElementById('shopping-count').textContent = toBuy;
    document.getElementById('out-of-stock-count').textContent = outOfStock;

    const mobileBadge = document.getElementById('mobile-shopping-badge');
    if (mobileBadge) {
        mobileBadge.textContent = toBuy;
        mobileBadge.classList.toggle('hidden', toBuy === 0);
    }
}

const statShoppingCard = document.getElementById('stat-shopping-card');
if (statShoppingCard) {
    const scrollToShopping = () => {
        document.getElementById('shopping-section')?.scrollIntoView({ behavior: 'smooth' });
    };
    statShoppingCard.addEventListener('click', scrollToShopping);
    statShoppingCard.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            scrollToShopping();
        }
    });
}

// =====================================
// MODALES (PRODUCTO Y CONFIRMACIÓN)
// =====================================

function openProductModal(product = null) {
    if (isTvMode) return;
    productForm.reset();

    document.getElementById('modal-title').textContent =
        product ? 'Editar producto' : 'Agregar producto';

    document.getElementById('product-id').value = product?.id || '';
    document.getElementById('product-name').value = product?.nombre || '';
    document.getElementById('product-category').value = product?.categoria_id || '';
    document.getElementById('product-quantity').value = product?.cantidad ?? 1;
    document.getElementById('product-unit').value = product?.unidad || 'unidades';
    document.getElementById('product-minimum').value = product?.stock_minimo ?? 1;
    document.getElementById('product-notes').value = product?.observaciones || '';

    showError(document.getElementById('form-error'), '');
    productModal.classList.remove('hidden');

    setTimeout(() => {
        document.getElementById('product-name').focus();
    }, 50);
}

function closeProductModal() {
    productModal.classList.add('hidden');
}

function openConfirmModal(type, item) {
    if (isTvMode) return;
    pendingDelete = { type, id: item.id };
    let label = `"${item.nombre}" del inventario`;
    if (type === 'finance') label = `el pago "${item.nombre}"`;
    if (type === 'kcd-member') label = `a "${item.nombre}" del equipo KCD`;
    if (type === 'kcd-inv') label = `la inversión "${item.nombre}"`;
    confirmMessage.textContent = `¿Estás seguro de que querés eliminar ${label}?`;
    confirmModal.classList.remove('hidden');
}

function closeConfirmModal() {
    pendingDelete = null;
    confirmModal.classList.add('hidden');
}

if (confirmCancel) confirmCancel.addEventListener('click', closeConfirmModal);
if (closeConfirm) closeConfirm.addEventListener('click', closeConfirmModal);
if (confirmModal) {
    confirmModal.addEventListener('click', event => {
        if (event.target === confirmModal) closeConfirmModal();
    });
}

if (confirmAccept) {
    confirmAccept.addEventListener('click', async () => {
        if (!pendingDelete) return;

        confirmAccept.disabled = true;
        try {
            if (pendingDelete.type === 'finance') {
                await deleteFinance(pendingDelete.id);
                closeConfirmModal();
                showToast('Pago eliminado');
                await loadFinances();
            } else if (pendingDelete.type === 'kcd-member') {
                await deleteKcdMember(pendingDelete.id);
                closeConfirmModal();
                showToast('Miembro eliminado');
                await loadKcdData();
            } else if (pendingDelete.type === 'kcd-inv') {
                await deleteKcdInvestment(pendingDelete.id);
                closeConfirmModal();
                showToast('Inversión eliminada');
                await loadKcdData();
            } else {
                await deleteProduct(pendingDelete.id);
                closeConfirmModal();
                showToast('Producto eliminado');
                await loadProducts();
            }
        } catch (error) {
            console.error(error);
            showToast('No se pudo eliminar');
        } finally {
            confirmAccept.disabled = false;
        }
    });
}

// =====================================
// GUARDAR PRODUCTO
// =====================================

productForm.addEventListener('submit', async event => {
    event.preventDefault();

    const id = document.getElementById('product-id').value;
    const saveButton = document.getElementById('save-product-button');

    const product = {
        nombre: document.getElementById('product-name').value.trim(),
        categoria_id: Number(document.getElementById('product-category').value),
        cantidad: Number(document.getElementById('product-quantity').value),
        unidad: document.getElementById('product-unit').value.trim(),
        stock_minimo: Number(document.getElementById('product-minimum').value),
        observaciones: document.getElementById('product-notes').value.trim()
    };

    saveButton.disabled = true;

    try {
        if (!product.nombre || !product.categoria_id) {
            throw new Error('Completá el nombre y la categoría.');
        }

        if (product.cantidad < 0 || product.stock_minimo < 0) {
            throw new Error('Las cantidades no pueden ser negativas.');
        }

        if (id) {
            await updateProduct(Number(id), product);
            showToast('Producto actualizado');
        } else {
            await addProduct(product);
            showToast('Producto agregado');
        }

        closeProductModal();
        await loadProducts();
    } catch (error) {
        showError(document.getElementById('form-error'), error.message);
    } finally {
        saveButton.disabled = false;
    }
});

// =====================================
// ACCIONES SOBRE PRODUCTOS
// =====================================

productsList.addEventListener('click', async event => {
    const button = event.target.closest('button[data-action]');
    if (!button) return;

    const id = Number(button.dataset.id);
    const action = button.dataset.action;
    const product = products.find(item => item.id === id);

    if (!product) return;

    if (action === 'edit') {
        openProductModal(product);
        return;
    }

    if (action === 'delete') {
        openConfirmModal('product', product);
        return;
    }

    button.disabled = true;
    try {
        if (action === 'plus') {
            await updateProduct(id, {
                cantidad: Number(product.cantidad) + 1
            });
        }

        if (action === 'minus') {
            if (Number(product.cantidad) <= 0) return;

            await updateProduct(id, {
                cantidad: Number(product.cantidad) - 1
            });
        }

        await loadProducts();
    } catch (error) {
        console.error(error);
        showToast('No se pudo realizar la operación');
        button.disabled = false;
    }
});

// =====================================
// BOTÓN AGREGAR (PC Y MÓVIL)
// =====================================

document.getElementById('add-product-button')?.addEventListener('click', () => openProductModal());
document.getElementById('mobile-add-btn')?.addEventListener('click', () => {
    if (activeSection === 'finanzas') {
        if (sessionStorage.getItem('stockcasa-finanzas-auth') === 'true') {
            openFinanceModal();
        } else {
            showToast('Primero desbloqueá Finanzas');
        }
    } else if (activeSection === 'kcd') {
        openKcdInvModal();
    } else {
        openProductModal();
    }
});

// =====================================
// NAVEGACIÓN ENTRE INICIO, FINANZAS Y KCD
// =====================================

const viewInicio = document.getElementById('view-inicio');
const viewFinanzas = document.getElementById('view-finanzas');
const viewKcd = document.getElementById('view-kcd');

function switchSection(section) {
    activeSection = section;

    viewInicio?.classList.toggle('hidden', section !== 'inicio');
    viewFinanzas?.classList.toggle('hidden', section !== 'finanzas');
    viewKcd?.classList.toggle('hidden', section !== 'kcd');

    document.querySelectorAll('.nav-tab').forEach(tab => {
        tab.classList.toggle('active', tab.dataset.section === section);
    });

    document.querySelectorAll('.mobile-nav-item[data-mobile-section]').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.mobileSection === section);
    });

    if (section === 'finanzas') {
        checkFinanzasLock();
    }
    if (section === 'kcd' && !kcdLoaded) {
        loadKcdData();
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
}

document.querySelectorAll('.nav-tab').forEach(tab => {
    tab.addEventListener('click', () => switchSection(tab.dataset.section));
});

document.querySelectorAll('.mobile-nav-item[data-mobile-section]').forEach(btn => {
    btn.addEventListener('click', () => {
        const target = btn.dataset.mobileSection;
        if (target === 'shopping') {
            switchSection('inicio');
            setTimeout(() => {
                document.getElementById('shopping-section')?.scrollIntoView({ behavior: 'smooth' });
            }, 60);
            document.querySelectorAll('.mobile-nav-item[data-mobile-section]')
                .forEach(item => item.classList.remove('active'));
            btn.classList.add('active');
        } else {
            switchSection(target);
        }
    });
});

// =====================================
// BUSCADOR, FILTROS Y ORDEN
// =====================================

searchInput.addEventListener('input', renderProducts);

filterCategory.addEventListener('change', () => {
    renderCategoryPills();
    renderProducts();
});

sortSelect?.addEventListener('change', renderProducts);

// =====================================
// CERRAR MODALES
// =====================================

document.getElementById('close-modal')?.addEventListener('click', closeProductModal);

productModal.addEventListener('click', event => {
    if (event.target === productModal) closeProductModal();
});

document.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
        closeProductModal();
        closeFinanceModal();
        closeKcdMemberModal();
        closeKcdInvModal();
        closeKcdHolidaysModal();
        closeKcdWithdrawModal();
        closeConfirmModal();
        return;
    }

    if (!isTvMode) return;
    if (!loginScreen.classList.contains('hidden')) return;

    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    const onThemeToggle = document.activeElement === themeToggle;

    if (event.key === 'ArrowRight' || event.key === 'MediaTrackNext') {
        event.preventDefault();
        if (onThemeToggle) themeToggle?.blur();
        const idx = TV_SECTIONS.indexOf(activeSection);
        const nextSection = TV_SECTIONS[(idx + 1) % TV_SECTIONS.length];
        switchSection(nextSection);
    } else if (event.key === 'ArrowLeft' || event.key === 'MediaTrackPrevious') {
        event.preventDefault();
        if (onThemeToggle) themeToggle?.blur();
        const idx = TV_SECTIONS.indexOf(activeSection);
        const prevSection = TV_SECTIONS[(idx - 1 + TV_SECTIONS.length) % TV_SECTIONS.length];
        switchSection(prevSection);
    } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        if (onThemeToggle) {
            themeToggle?.blur();
        }
        window.scrollBy({ top: 260, behavior: 'smooth' });
    } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        if (window.scrollY <= 5 && themeToggle) {
            themeToggle.focus();
            return;
        }
        window.scrollBy({ top: -260, behavior: 'smooth' });
    } else if ((event.key === 'Enter' || event.key === 'NumpadEnter') && onThemeToggle) {
        event.preventDefault();
        themeToggle?.click();
    }
});

// =====================================
// MÓDULO DE FINANZAS
// =====================================

const finanzasLock = document.getElementById('finanzas-lock');
const finanzasContent = document.getElementById('finanzas-content');
const finanzasLoginForm = document.getElementById('finanzas-login-form');
const finanzasLoginError = document.getElementById('finanzas-login-error');
const financeMonthInput = document.getElementById('finance-month-input');
const financeSearchInput = document.getElementById('finance-search');
const financeFreqFilter = document.getElementById('finance-frequency-filter');
const financeStatusPills = document.getElementById('finance-status-pills');
const financesList = document.getElementById('finances-list');
const financeModal = document.getElementById('finance-modal');
const financeForm = document.getElementById('finance-form');

let financeStatusFilter = '';

function getCurrentYearMonth() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    return `${y}-${m}`;
}

if (financeMonthInput && !financeMonthInput.value) {
    financeMonthInput.value = getCurrentYearMonth();
}

function checkFinanzasLock() {
    const unlocked = isTvMode || sessionStorage.getItem('stockcasa-finanzas-auth') === 'true';
    finanzasLock?.classList.toggle('hidden', unlocked);
    finanzasContent?.classList.toggle('hidden', !unlocked);

    if (unlocked && finances.length === 0) {
        loadFinances();
    }
}

document.getElementById('toggle-fin-password')?.addEventListener('click', () => {
    const input = document.getElementById('fin-pass');
    const btn = document.getElementById('toggle-fin-password');
    if (!input || !btn) return;
    const isPass = input.type === 'password';
    input.type = isPass ? 'text' : 'password';
    btn.querySelector('.eye-open')?.classList.toggle('hidden', isPass);
    btn.querySelector('.eye-closed')?.classList.toggle('hidden', !isPass);
});

finanzasLoginForm?.addEventListener('submit', event => {
    event.preventDefault();
    const user = document.getElementById('fin-user').value.trim();
    const pass = document.getElementById('fin-pass').value;

    if (user.toLowerCase() === 'gusti' && pass === '123456') {
        sessionStorage.setItem('stockcasa-finanzas-auth', 'true');
        showError(finanzasLoginError, '');
        finanzasLoginForm.reset();
        checkFinanzasLock();
        loadFinances();
    } else {
        showError(finanzasLoginError, 'Usuario o contraseña incorrectos.');
    }
});

document.getElementById('lock-finanzas-btn')?.addEventListener('click', () => {
    sessionStorage.removeItem('stockcasa-finanzas-auth');
    checkFinanzasLock();
    showToast('Sección Finanzas bloqueada');
});

document.getElementById('copy-sql-btn')?.addEventListener('click', async () => {
    try {
        await navigator.clipboard.writeText(FINANZAS_SQL);
        showToast('SQL copiado. Pegalo en Supabase > SQL Editor');
    } catch {
        showToast('No se pudo copiar automáticamente');
    }
});

function formatCurrency(value) {
    const num = Number(value) || 0;
    return '$ ' + num.toLocaleString('es-AR', {
        minimumFractionDigits: num % 1 === 0 ? 0 : 2,
        maximumFractionDigits: 2
    });
}

function formatCompactMoney(value) {
    const num = Number(value) || 0;
    if (num >= 1000000) return `$${(num / 1000000).toFixed(1)}M`;
    if (num >= 1000) return `$${Math.round(num / 1000)}k`;
    return `$${Math.round(num)}`;
}

function shiftYearMonth(ym, delta) {
    const [y, m] = ym.split('-').map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function getDueInfo(item) {
    if (item.estado === 'pagado') {
        return { label: 'Pagado', className: 'paid', isUrgent: false, isOverdue: false };
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const [y, m, d] = String(item.fecha_vencimiento).split('-').map(Number);
    const due = new Date(y, m - 1, d);
    const diffDays = Math.round((due - today) / (1000 * 60 * 60 * 24));

    if (diffDays < 0) {
        return {
            label: `Vencido (${Math.abs(diffDays)}d)`,
            className: 'overdue',
            isUrgent: true,
            isOverdue: true
        };
    }
    if (diffDays === 0) {
        return { label: 'Vence hoy', className: 'overdue', isUrgent: true, isOverdue: false };
    }
    if (diffDays <= 5) {
        return { label: `Vence en ${diffDays}d`, className: 'soon', isUrgent: true, isOverdue: false };
    }

    const formatted = due.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' });
    return { label: `Vence ${formatted}`, className: 'normal', isUrgent: false, isOverdue: false };
}

async function loadFinances() {
    try {
        finances = await getFinances();
        document.getElementById('supabase-sync-banner')?.classList.toggle('hidden', !isUsingLocalFallback());
        renderFinances();
        renderFinanceChart();
    } catch (error) {
        console.error(error);
        showToast('Error al cargar finanzas');
    }
}

function renderFinances() {
    const selectedMonth = financeMonthInput?.value || getCurrentYearMonth();
    const search = (financeSearchInput?.value || '').trim().toLowerCase();
    const freq = financeFreqFilter?.value || '';

    const monthItems = finances.filter(item =>
        (item.mes_referencia || String(item.fecha_vencimiento).slice(0, 7)) === selectedMonth
    );

    const totalMonth = monthItems.reduce((acc, i) => acc + Number(i.monto || 0), 0);
    const paidItems = monthItems.filter(i => i.estado === 'pagado');
    const pendingItems = monthItems.filter(i => i.estado !== 'pagado');

    const paidSum = paidItems.reduce((acc, i) => acc + Number(i.monto || 0), 0);
    const pendingSum = pendingItems.reduce((acc, i) => acc + Number(i.monto || 0), 0);
    const urgentCount = pendingItems.filter(i => {
        const info = getDueInfo(i);
        return info.isUrgent && !info.isOverdue;
    }).length;
    const overdueCount = pendingItems.filter(i => getDueInfo(i).isOverdue).length;
    const paidPct = totalMonth > 0 ? Math.round((paidSum / totalMonth) * 100) : 0;

    document.getElementById('fin-total-month').textContent = formatCurrency(totalMonth);
    document.getElementById('fin-total-count').textContent =
        monthItems.length === 1 ? '1 compromiso' : `${monthItems.length} compromisos`;
    document.getElementById('fin-paid-month').textContent = formatCurrency(paidSum);
    document.getElementById('fin-paid-percent').textContent = `${paidPct}% completado`;
    document.getElementById('fin-pending-month').textContent = formatCurrency(pendingSum);
    document.getElementById('fin-pending-count').textContent =
        pendingItems.length === 1 ? '1 por pagar' : `${pendingItems.length} por pagar`;
    document.getElementById('fin-urgent-count').textContent = urgentCount;
    document.getElementById('fin-overdue-count').textContent = overdueCount;

    const filtered = monthItems.filter(item => {
        const matchesSearch =
            item.nombre.toLowerCase().includes(search) ||
            (item.notas || '').toLowerCase().includes(search);

        const matchesFreq = !freq || item.frecuencia === freq;

        let matchesStatus = true;
        if (financeStatusFilter === 'pagado') {
            matchesStatus = item.estado === 'pagado';
        } else if (financeStatusFilter === 'pendiente') {
            matchesStatus = item.estado !== 'pagado';
        } else if (financeStatusFilter === 'urgente') {
            const info = getDueInfo(item);
            matchesStatus = item.estado !== 'pagado' && info.isUrgent && !info.isOverdue;
        } else if (financeStatusFilter === 'vencido') {
            matchesStatus = item.estado !== 'pagado' && getDueInfo(item).isOverdue;
        }

        return matchesSearch && matchesFreq && matchesStatus;
    });

    document.getElementById('finance-counter').textContent =
        filtered.length === 1 ? '1 pago' : `${filtered.length} pagos`;

    if (filtered.length === 0) {
        financesList.innerHTML = `
            <p class="empty-state">
                No hay pagos registrados para este mes o filtro.
            </p>
        `;
        return;
    }

    financesList.innerHTML = filtered.map(item => {
        const isPaid = item.estado === 'pagado';
        const due = getDueInfo(item);
        const notesHTML = item.notas
            ? `<p class="product-notes">📝 ${escapeHTML(item.notas)}</p>`
            : '';

        return `
            <article class="finance-card ${isPaid ? 'is-paid' : ''}">
                <div>
                    <div class="finance-card-top">
                        <h3>${escapeHTML(item.nombre)}</h3>
                        <span class="product-status ${isPaid ? 'status-ok' : 'status-low'}">
                            ${isPaid ? 'PAGADO' : 'PENDIENTE'}
                        </span>
                    </div>

                    <div class="finance-amount">${formatCurrency(item.monto)}</div>

                    <div class="finance-meta-row">
                        <span class="freq-badge">${escapeHTML(item.frecuencia || 'mensual')}</span>
                        <span class="due-badge ${due.className}">${escapeHTML(due.label)}</span>
                    </div>

                    ${notesHTML}
                </div>

                <div class="finance-actions">
                    <button
                        type="button"
                        class="toggle-paid-btn ${isPaid ? 'mark-pending' : 'mark-paid'}"
                        data-fin-action="toggle"
                        data-id="${item.id}">
                        ${isPaid ? '↺ Pendiente' : '✓ Pagado'}
                    </button>

                    <button
                        type="button"
                        data-fin-action="edit"
                        data-id="${item.id}">
                        Editar
                    </button>

                    <button
                        type="button"
                        data-fin-action="delete"
                        data-id="${item.id}">
                        Eliminar
                    </button>
                </div>
            </article>
        `;
    }).join('');
}

function renderFinanceChart() {
    const container = document.getElementById('finance-chart-container');
    if (!container) return;

    const selectedMonth = financeMonthInput?.value || getCurrentYearMonth();
    const months = [];
    for (let i = -5; i <= 0; i++) {
        months.push(shiftYearMonth(selectedMonth, i));
    }

    const monthData = months.map(ym => {
        const items = finances.filter(item =>
            (item.mes_referencia || String(item.fecha_vencimiento).slice(0, 7)) === ym
        );
        const paid = items
            .filter(i => i.estado === 'pagado')
            .reduce((acc, i) => acc + Number(i.monto || 0), 0);
        const pending = items
            .filter(i => i.estado !== 'pagado')
            .reduce((acc, i) => acc + Number(i.monto || 0), 0);

        const [y, m] = ym.split('-').map(Number);
        const label = new Date(y, m - 1, 1).toLocaleDateString('es-AR', { month: 'short' });

        return { ym, label, paid, pending, total: paid + pending };
    });

    const maxTotal = Math.max(...monthData.map(d => d.total), 1);

    container.innerHTML = `
        <div class="bar-chart-grid">
            ${monthData.map(d => {
                const paidPct = Math.round((d.paid / maxTotal) * 100);
                const pendingPct = Math.round((d.pending / maxTotal) * 100);
                const isCurrent = d.ym === selectedMonth;

                return `
                    <div class="chart-col ${isCurrent ? 'current-month' : ''}" title="${d.ym}: Pagado ${formatCurrency(d.paid)} · Pendiente ${formatCurrency(d.pending)}">
                        <span class="chart-col-value">${d.total > 0 ? formatCompactMoney(d.total) : '—'}</span>
                        <div class="chart-bars-wrap">
                            <div class="chart-bar-paid" style="height: ${paidPct}%"></div>
                            <div class="chart-bar-pending" style="height: ${pendingPct}%"></div>
                        </div>
                        <span class="chart-col-label">${escapeHTML(d.label)}</span>
                    </div>
                `;
            }).join('')}
        </div>
    `;
}

function openFinanceModal(item = null) {
    if (isTvMode) return;
    financeForm.reset();

    const selectedMonth = financeMonthInput?.value || getCurrentYearMonth();
    const defaultDate = `${selectedMonth}-${String(new Date().getDate()).padStart(2, '0')}`;

    document.getElementById('finance-modal-title').textContent =
        item ? 'Editar pago' : 'Nuevo pago o gasto';

    document.getElementById('finance-id').value = item?.id || '';
    document.getElementById('finance-name').value = item?.nombre || '';
    document.getElementById('finance-amount').value = item?.monto ?? '';
    document.getElementById('finance-due-date').value = item?.fecha_vencimiento || defaultDate;
    document.getElementById('finance-frequency').value = item?.frecuencia || 'mensual';
    document.getElementById('finance-status').value = item?.estado || 'pendiente';
    document.getElementById('finance-notes').value = item?.notas || '';

    showError(document.getElementById('finance-form-error'), '');
    financeModal.classList.remove('hidden');

    setTimeout(() => {
        document.getElementById('finance-name').focus();
    }, 50);
}

function closeFinanceModal() {
    financeModal?.classList.add('hidden');
}

document.getElementById('close-finance-modal')?.addEventListener('click', closeFinanceModal);
financeModal?.addEventListener('click', event => {
    if (event.target === financeModal) closeFinanceModal();
});

document.getElementById('add-finance-button')?.addEventListener('click', () => openFinanceModal());

financeForm?.addEventListener('submit', async event => {
    event.preventDefault();

    const id = document.getElementById('finance-id').value;
    const saveBtn = document.getElementById('save-finance-button');
    const dueDate = document.getElementById('finance-due-date').value;

    const payload = {
        nombre: document.getElementById('finance-name').value.trim(),
        monto: Number(document.getElementById('finance-amount').value),
        fecha_vencimiento: dueDate,
        frecuencia: document.getElementById('finance-frequency').value,
        estado: document.getElementById('finance-status').value,
        notas: document.getElementById('finance-notes').value.trim(),
        mes_referencia: dueDate ? dueDate.slice(0, 7) : getCurrentYearMonth()
    };

    saveBtn.disabled = true;
    try {
        if (!payload.nombre || !payload.fecha_vencimiento) {
            throw new Error('Completá el concepto y la fecha límite.');
        }
        if (payload.monto < 0) {
            throw new Error('El monto no puede ser negativo.');
        }

        if (id) {
            await updateFinance(Number(id), payload);
            showToast('Pago actualizado');
        } else {
            await addFinance(payload);
            showToast('Pago agregado');
        }

        closeFinanceModal();
        await loadFinances();
    } catch (error) {
        showError(document.getElementById('finance-form-error'), error.message);
    } finally {
        saveBtn.disabled = false;
    }
});

financesList?.addEventListener('click', async event => {
    const button = event.target.closest('button[data-fin-action]');
    if (!button) return;

    const id = Number(button.dataset.id);
    const action = button.dataset.finAction;
    const item = finances.find(f => Number(f.id) === id);
    if (!item) return;

    if (action === 'edit') {
        openFinanceModal(item);
        return;
    }

    if (action === 'delete') {
        openConfirmModal('finance', item);
        return;
    }

    if (action === 'toggle') {
        button.disabled = true;
        const nextStatus = item.estado === 'pagado' ? 'pendiente' : 'pagado';
        try {
            await updateFinance(id, { estado: nextStatus });
            showToast(nextStatus === 'pagado' ? 'Marcado como pagado' : 'Marcado como pendiente');
            await loadFinances();
        } catch (error) {
            console.error(error);
            showToast('No se pudo actualizar el estado');
            button.disabled = false;
        }
    }
});

document.getElementById('generate-recurring-btn')?.addEventListener('click', async () => {
    const selectedMonth = financeMonthInput?.value || getCurrentYearMonth();
    const prevMonth = shiftYearMonth(selectedMonth, -1);

    const prevRecurring = finances.filter(item => {
        const ym = item.mes_referencia || String(item.fecha_vencimiento).slice(0, 7);
        return ym === prevMonth && item.frecuencia && item.frecuencia !== 'unica';
    });

    if (prevRecurring.length === 0) {
        showToast('No hay pagos recurrentes en el mes anterior');
        return;
    }

    const existingNames = new Set(
        finances
            .filter(item => (item.mes_referencia || String(item.fecha_vencimiento).slice(0, 7)) === selectedMonth)
            .map(item => item.nombre.toLowerCase())
    );

    const toCreate = prevRecurring.filter(item => !existingNames.has(item.nombre.toLowerCase()));

    if (toCreate.length === 0) {
        showToast('Los pagos recurrentes ya están cargados en este mes');
        return;
    }

    try {
        for (const item of toCreate) {
            const day = String(item.fecha_vencimiento).split('-')[2] || '10';
            await addFinance({
                nombre: item.nombre,
                monto: Number(item.monto),
                fecha_vencimiento: `${selectedMonth}-${day}`,
                frecuencia: item.frecuencia,
                estado: 'pendiente',
                notas: item.notas || '',
                mes_referencia: selectedMonth
            });
        }
        showToast(`Se trajeron ${toCreate.length} pagos recurrentes`);
        await loadFinances();
    } catch (error) {
        console.error(error);
        showToast('Error al traer pagos recurrentes');
    }
});

document.getElementById('finance-prev-month')?.addEventListener('click', () => {
    financeMonthInput.value = shiftYearMonth(financeMonthInput.value || getCurrentYearMonth(), -1);
    renderFinances();
    renderFinanceChart();
});

document.getElementById('finance-next-month')?.addEventListener('click', () => {
    financeMonthInput.value = shiftYearMonth(financeMonthInput.value || getCurrentYearMonth(), 1);
    renderFinances();
    renderFinanceChart();
});

financeMonthInput?.addEventListener('change', () => {
    renderFinances();
    renderFinanceChart();
});

financeSearchInput?.addEventListener('input', renderFinances);
financeFreqFilter?.addEventListener('change', renderFinances);

financeStatusPills?.addEventListener('click', event => {
    const btn = event.target.closest('button[data-fin-status]');
    if (!btn) return;

    financeStatusFilter = btn.dataset.finStatus;
    financeStatusPills.querySelectorAll('.pill-btn').forEach(p => {
        p.classList.toggle('active', p === btn);
    });
    renderFinances();
});

// =====================================
// INICIO DE SESIÓN
// =====================================

loginForm.addEventListener('submit', async event => {
    event.preventDefault();

    const email = document.getElementById('email').value.trim();
    const password = document.getElementById('password').value;
    const loginButton = document.getElementById('login-button');
    const loginLabel = loginButton.querySelector('span');

    loginButton.disabled = true;
    if (loginLabel) loginLabel.textContent = 'Ingresando...';

    try {
        const { error } = await supabase.auth.signInWithPassword({
            email,
            password
        });

        if (error) throw error;

        showError(loginError, '');
    } catch (error) {
        console.error('Error de inicio de sesión:', error);
        showError(
            loginError,
            error.message === 'Invalid login credentials'
                ? 'Correo o contraseña incorrectos.'
                : (error.message || 'No se pudo iniciar sesión.')
        );
    } finally {
        loginButton.disabled = false;
        if (loginLabel) loginLabel.textContent = 'Ingresar';
    }
});

// =====================================
// CERRAR SESIÓN
// =====================================

logoutButton.addEventListener('click', async () => {
    const { error } = await supabase.auth.signOut();

    if (error) {
        console.error(error);
        showToast('No se pudo cerrar la sesión');
    }
});

// =====================================
// CONTROLAR SESIÓN
// =====================================

function setTvLiveStatus(connected) {
    if (!tvLiveBadge || !tvLiveText) return;
    tvLiveBadge.classList.toggle('reconnecting', !connected);
    tvLiveText.textContent = connected ? 'TV · EN VIVO' : 'TV · SINCRONIZANDO';
}

function setupRealtimeSync() {
    if (realtimeChannel) return;

    let productsDebounce = null;
    let categoriesDebounce = null;
    let financesDebounce = null;
    let kcdDebounce = null;

    const scheduleReload = (timerRef, fn) => {
        clearTimeout(timerRef);
        return setTimeout(() => {
            fn().catch(err => console.warn('Error en sincronización Realtime:', err));
        }, 250);
    };

    realtimeChannel = supabase
        .channel('stockcasa-realtime-sync')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'productos' }, () => {
            productsDebounce = scheduleReload(productsDebounce, loadProducts);
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'categorias' }, () => {
            categoriesDebounce = scheduleReload(categoriesDebounce, async () => {
                await loadCategories();
                await loadProducts();
            });
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'finanzas' }, () => {
            financesDebounce = scheduleReload(financesDebounce, loadFinances);
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'kcd_miembros' }, () => {
            kcdDebounce = scheduleReload(kcdDebounce, loadKcdData);
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'kcd_inversiones' }, () => {
            kcdDebounce = scheduleReload(kcdDebounce, loadKcdData);
        })
        .subscribe(status => {
            setTvLiveStatus(status === 'SUBSCRIBED');
        });

    if (isTvMode && !tvRefreshTimer) {
        tvRefreshTimer = setInterval(() => {
            loadCategories().then(loadProducts).catch(() => {});
            loadFinances().catch(() => {});
            loadKcdData().catch(() => {});
        }, 30000);
    }
}

function teardownRealtimeSync() {
    if (realtimeChannel) {
        supabase.removeChannel(realtimeChannel);
        realtimeChannel = null;
    }
    if (tvRefreshTimer) {
        clearInterval(tvRefreshTimer);
        tvRefreshTimer = null;
    }
    setTvLiveStatus(false);
}

supabase.auth.onAuthStateChange((event, session) => {
    showApp(!!session);

    if (session) {
        if (userBadge) {
            userBadge.textContent = session.user?.email || '';
        }

        setTimeout(async () => {
            try {
                await loadCategories();
                await loadProducts();
                if (isTvMode) {
                    await Promise.allSettled([loadFinances(), loadKcdData()]);
                }
                setupRealtimeSync();
            } catch (error) {
                console.error(error);
                showToast('Error al iniciar StockCasa');
            }
        }, 0);
    } else {
        teardownRealtimeSync();
    }
});

// =====================================
// COMPROBAR SESIÓN AL ABRIR
// =====================================

async function initializeApp() {
    const { data, error } = await supabase.auth.getSession();

    if (error) {
        console.error(error);
        showApp(false);
        return;
    }

    if (!data.session) {
        showApp(false);
    }
}

initializeApp();


// =====================================
// MÓDULO KCD & INVERSIONES
// =====================================

const kcdMembersList = document.getElementById('kcd-members-list');
const kcdInvestmentsList = document.getElementById('kcd-investments-list');
const kcdInvPills = document.getElementById('kcd-inv-pills');

const kcdMemberModal = document.getElementById('kcd-member-modal');
const kcdMemberForm = document.getElementById('kcd-member-form');
const kcdInvModal = document.getElementById('kcd-inv-modal');
const kcdInvForm = document.getElementById('kcd-inv-form');

let kcdInvFilter = 'activa';

document.getElementById('copy-kcd-sql-btn')?.addEventListener('click', async () => {
    try {
        await navigator.clipboard.writeText(KCD_SQL);
        showToast('SQL de KCD copiado. Pegalo en Supabase > SQL Editor');
    } catch {
        showToast('No se pudo copiar automáticamente');
    }
});

async function loadKcdData() {
    try {
        const [members, investments] = await Promise.all([
            getKcdMembers(),
            getKcdInvestments()
        ]);

        const todayIso = getTodayIso();

        // 1) Impactar automáticamente inversiones cuyo vencimiento (plazo + 1 día) ya llegó
        for (const inv of investments) {
            if (inv.estado !== 'cobrada') {
                const calc = calculateInvestment(inv.monto, inv.plazo_dias, inv.rendimiento_diario, inv.fecha_inicio);
                if (calc.payoutDateStr && calc.payoutDateStr <= todayIso) {
                    inv.estado = 'cobrada';
                    try {
                        await updateKcdInvestment(inv.id, { estado: 'cobrada' });
                    } catch { /* ignore */ }

                    if (inv.titular) {
                        const owner = members.find(m => m.nombre.trim().toLowerCase() === inv.titular.trim().toLowerCase());
                        if (owner) {
                            owner.saldo_actual = (Number(owner.saldo_actual) || 0) + calc.totalReturn;
                            owner.saldo_fecha = todayIso;
                            try {
                                await updateKcdMember(owner.id, {
                                    saldo_actual: owner.saldo_actual,
                                    saldo_fecha: todayIso
                                });
                            } catch { /* ignore */ }
                        }
                    }
                }
            }
        }

        // 2) Aplicar acreditación automática al pasar las 00:00 por cada día laboral transcurrido (tareas + comisiones A/B/C)
        for (const m of members) {
            const lastDate = m.saldo_fecha || todayIso;
            if (lastDate < todayIso) {
                const daysPassed = countWorkingDaysBetween(lastDate, todayIso);
                const comm = getMemberCommissionBreakdown(m, members).total;
                const added = daysPassed * (getDailyIncome(m.nivel) + comm);
                const newBalance = (Number(m.saldo_actual) || 0) + added;
                m.saldo_actual = newBalance;
                m.saldo_fecha = todayIso;
                try {
                    await updateKcdMember(m.id, {
                        saldo_actual: newBalance,
                        saldo_fecha: todayIso
                    });
                } catch { /* ignore */ }
            } else if (!m.saldo_fecha) {
                m.saldo_fecha = todayIso;
            }
        }

        kcdMembers = sortKcdMembers(members);
        kcdInvestments = investments;
        kcdLoaded = true;

        document.getElementById('kcd-sync-banner')?.classList.toggle('hidden', !isKcdUsingLocal());

        renderKcdSummary();
        renderKcdInvestments();
        renderKcdMembers();
        renderKcdWithdrawProjection();
    } catch (error) {
        console.error(error);
        showToast('Error al cargar KCD e inversiones');
    }
}

function renderKcdSummary() {
    const workStatus = getTodayWorkStatus();
    const config = getKcdStatusConfig();
    const weekHolidays = getCurrentWeekHolidaysCount();
    const effectiveWeekDays = Math.max(0, WORKING_DAYS_PER_WEEK - weekHolidays);

    const maintBtn = document.getElementById('kcd-maintenance-btn');
    if (maintBtn) {
        maintBtn.textContent = config.maintenance ? '🔧 Mantenimiento: ON' : '🔧 Mantenimiento: OFF';
        maintBtn.classList.toggle('is-active-alert', config.maintenance);
    }

    const holidaysBtn = document.getElementById('kcd-holidays-btn');
    if (holidaysBtn) {
        holidaysBtn.textContent = `📅 Feriados (${config.holidays.length})`;
    }

    const nonWorkingBanner = document.getElementById('kcd-nonworking-banner');
    const nonWorkingText = document.getElementById('kcd-nonworking-text');
    if (nonWorkingBanner && nonWorkingText) {
        nonWorkingBanner.classList.toggle('hidden', workStatus.isWorkingDay);
        if (!workStatus.isWorkingDay) {
            nonWorkingText.innerHTML = `<strong>${workStatus.icon} Hoy no se realizan tareas:</strong> ${escapeHTML(workStatus.reason)}.`;
        }
    }

    const baseDailyTotal = kcdMembers.reduce((sum, m) => {
        const comm = getMemberCommissionBreakdown(m, kcdMembers).total;
        return sum + getDailyIncome(m.nivel) + comm;
    }, 0);
    const todayTotal = workStatus.isWorkingDay ? baseDailyTotal : 0;
    const todayNet = getNetAfterFee(todayTotal);
    const baseNet = getNetAfterFee(baseDailyTotal);

    document.getElementById('kcd-daily-total').innerHTML = workStatus.isWorkingDay
        ? `${formatCurrency(todayTotal)} <span class="net-inline">(${formatCurrency(todayNet)} neto -10%)</span>`
        : `$ 0 <span class="net-inline">(Base: ${formatCurrency(baseDailyTotal)} / ${formatCurrency(baseNet)} neto)</span>`;

    document.getElementById('kcd-members-count').textContent =
        `${kcdMembers.length} miembros · Semana ${effectiveWeekDays}d`;

    const activeInvs = kcdInvestments.filter(i => i.estado !== 'cobrada');
    let capitalSum = 0;
    let returnSum = 0;
    let profitSum = 0;
    let earliest = null;

    activeInvs.forEach(inv => {
        const calc = calculateInvestment(inv.monto, inv.plazo_dias, inv.rendimiento_diario, inv.fecha_inicio);
        capitalSum += calc.capital;
        returnSum += calc.totalReturn;
        profitSum += calc.totalGain;

        if (!earliest || calc.daysRemaining < earliest.daysRemaining) {
            earliest = { nombre: inv.nombre, ...calc };
        }
    });

    document.getElementById('kcd-invested-total').textContent = formatCurrency(capitalSum);
    document.getElementById('kcd-active-inv-count').textContent =
        activeInvs.length === 1 ? '1 fondo activo' : `${activeInvs.length} fondos activos`;

    const returnNet = getNetAfterFee(returnSum);
    document.getElementById('kcd-return-total').innerHTML =
        `${formatCurrency(returnSum)} <span class="net-inline">(${formatCurrency(returnNet)} neto -10%)</span>`;
    document.getElementById('kcd-profit-total').textContent = `+ ${formatCurrency(profitSum)} ganancia`;

    if (earliest) {
        document.getElementById('kcd-next-payout').textContent = earliest.payoutDateFormatted;
        const when = earliest.daysRemaining <= 0
            ? '¡Lista para cobrar!'
            : (earliest.daysRemaining === 1 ? 'Falta 1 día' : `Faltan ${earliest.daysRemaining} días`);
        document.getElementById('kcd-next-payout-name').textContent = `${earliest.nombre} · ${when}`;
    } else {
        document.getElementById('kcd-next-payout').textContent = '—';
        document.getElementById('kcd-next-payout-name').textContent = 'Sin fondos activos';
    }
}

function renderKcdInvestments() {
    if (!kcdInvestmentsList) return;

    const filtered = kcdInvestments.filter(inv => {
        if (!kcdInvFilter) return true;
        return inv.estado === kcdInvFilter;
    });

    if (filtered.length === 0) {
        kcdInvestmentsList.innerHTML = `
            <p class="empty-state">
                No hay inversiones ${kcdInvFilter === 'activa' ? 'activas' : (kcdInvFilter === 'cobrada' ? 'cobradas' : 'registradas')}. Tocá "+ Nueva inversión" para cargar una.
            </p>
        `;
        return;
    }

    kcdInvestmentsList.innerHTML = filtered.map(inv => {
        const isCollected = inv.estado === 'cobrada';
        const calc = calculateInvestment(inv.monto, inv.plazo_dias, inv.rendimiento_diario, inv.fecha_inicio);

        let statusBadgeClass = 'status-low';
        let statusLabel = 'ACTIVA';
        if (isCollected) {
            statusBadgeClass = 'status-ok';
            statusLabel = 'COBRADA';
        } else if (calc.isReady) {
            statusBadgeClass = 'status-ok';
            statusLabel = 'LISTA P/ COBRAR';
        }

        const daysLabel = isCollected
            ? 'Finalizada'
            : (calc.daysRemaining <= 0
                ? '¡Ya se puede cobrar!'
                : (calc.daysRemaining === 1 ? 'Falta 1 día' : `Faltan ${calc.daysRemaining} días`));

        const ownerAccent = inv.titular ? getMemberAccentByName(inv.titular, kcdMembers) : null;
        const cardStyle = ownerAccent
            ? `style="background: linear-gradient(160deg, ${ownerAccent.bg}, var(--surface) 65%); border-color: ${ownerAccent.border};"`
            : '';

        const titularHTML = inv.titular
            ? `<span class="freq-badge"><span class="proj-dot" style="display:inline-block; margin-right:5px; background:${ownerAccent?.hex || '#818cf8'};"></span>${escapeHTML(inv.titular)}</span>`
            : '';

        const notesHTML = inv.notas
            ? `<p class="product-notes">📝 ${escapeHTML(inv.notas)}</p>`
            : '';

        return `
            <article class="finance-card ${isCollected ? 'is-paid' : ''}" ${cardStyle}>
                <div>
                    <div class="finance-card-top">
                        <h3>${escapeHTML(inv.nombre)}</h3>
                        <span class="product-status ${statusBadgeClass}">${statusLabel}</span>
                    </div>

                    <div class="finance-meta-row">
                        ${titularHTML}
                        <span class="freq-badge">${calc.plazo} días · ${calc.rate}%/día</span>
                    </div>

                    <div class="kcd-member-stats">
                        <div class="kcd-mini-box">
                            <span>Invertido</span>
                            <strong>${formatCurrency(calc.capital)}</strong>
                        </div>
                        <div class="kcd-mini-box">
                            <span>Ganancia (${calc.plazo}d)</span>
                            <strong style="color: var(--success);">+ ${formatCurrency(calc.totalGain)}</strong>
                        </div>
                    </div>

                    <div class="inv-payout-box ${!isCollected && calc.isReady ? 'ready' : ''}">
                        <div>
                            <span class="inv-payout-label">Total a cobrar</span>
                            <span class="inv-payout-value">${formatCurrency(calc.totalReturn)}</span>
                            <span class="net-sub">Al retirar (-10%): ${formatCurrency(getNetAfterFee(calc.totalReturn))}</span>
                        </div>
                        <div class="inv-payout-date">
                            <strong>${calc.payoutDateFormatted}</strong>
                            <span>${daysLabel}</span>
                        </div>
                    </div>

                    <div class="stock-bar" aria-hidden="true">
                        <div class="stock-bar-fill ${isCollected || calc.isReady ? 'ok' : 'low'}" style="width: ${isCollected ? 100 : calc.progressPct}%"></div>
                    </div>

                    ${notesHTML}
                </div>

                <div class="finance-actions">
                    <button
                        type="button"
                        class="toggle-paid-btn ${isCollected ? 'mark-pending' : 'mark-paid'}"
                        data-inv-action="toggle"
                        data-id="${inv.id}">
                        ${isCollected ? '↺ Reactivar' : '✓ Cobrada'}
                    </button>

                    <button
                        type="button"
                        data-inv-action="edit"
                        data-id="${inv.id}">
                        Editar
                    </button>

                    <button
                        type="button"
                        data-inv-action="delete"
                        data-id="${inv.id}">
                        Eliminar
                    </button>
                </div>
            </article>
        `;
    }).join('');
}

function renderKcdMembers() {
    if (!kcdMembersList) return;

    if (kcdMembers.length === 0) {
        kcdMembersList.innerHTML = `<p class="empty-state">No hay miembros cargados en el equipo KCD.</p>`;
        return;
    }

    const workStatus = getTodayWorkStatus();
    const weekHolidays = getCurrentWeekHolidaysCount();
    const effectiveWeekDays = Math.max(0, WORKING_DAYS_PER_WEEK - weekHolidays);

    kcdMembersList.innerHTML = kcdMembers.map((member, index) => {
        const accent = getMemberAccent(index, member.nombre);
        const initial = (member.nombre || '?').trim().charAt(0).toUpperCase();
        const info = getLevelInfo(member.nivel);
        const comm = getMemberCommissionBreakdown(member, kcdMembers);
        const baseDaily = getDailyIncome(member.nivel);
        const totalDaily = baseDaily + comm.total;
        const dailyNet = getNetAfterFee(totalDaily);
        const weekly = totalDaily * effectiveWeekDays;
        const weeklyNet = getNetAfterFee(weekly);
        const withdraw = getNextWithdrawInfo(member.nivel);
        const midnight = getNextMidnightProjection(member.nivel, comm.total);

        // Saldo real en cuenta (NO incluye inversiones activas hasta que impacten)
        const accountBalance = Number(member.saldo_actual) || 0;
        const accountNet = getNetAfterFee(accountBalance);
        const tierInfo = getMaxWithdrawableTier(accountBalance);

        const memberActiveInvs = kcdInvestments.filter(
            inv => inv.estado !== 'cobrada' && (inv.titular || '').trim().toLowerCase() === member.nombre.trim().toLowerCase()
        );
        const investedInAccount = memberActiveInvs.reduce((sum, inv) => sum + (Number(inv.monto) || 0), 0);

        const commParts = [];
        if (comm.countA > 0) commParts.push(`A:${comm.countA}`);
        if (comm.countB > 0) commParts.push(`B:${comm.countB}`);
        if (comm.countC > 0) commParts.push(`C:${comm.countC}`);

        const notesHTML = member.notas
            ? `<p class="product-notes">📝 ${escapeHTML(member.notas)}</p>`
            : '';

        return `
            <article class="finance-card kcd-member-card" style="background: linear-gradient(160deg, ${accent.bg}, var(--surface) 65%); border-color: ${accent.border};">
                <div>
                    <div class="finance-card-top">
                        <div class="member-title-wrap">
                            <span class="member-avatar" style="background: ${accent.bg}; color: ${accent.hex}; border-color: ${accent.border};">${escapeHTML(initial)}</span>
                            <h3>${escapeHTML(member.nombre)}</h3>
                        </div>
                        <span class="level-badge level-${escapeHTML(member.nivel)}">${escapeHTML(member.nivel)}</span>
                    </div>

                    <div class="finance-meta-row">
                        <span class="withdraw-badge ${withdraw.isToday ? 'is-today' : ''}">
                            ${withdraw.isToday ? '🟢' : '📅'} ${escapeHTML(withdraw.badgeText)}
                        </span>
                        ${investedInAccount > 0 ? `<span class="freq-badge">📈 En inversión: ${formatCurrency(investedInAccount)}</span>` : ''}
                    </div>

                    <div class="inv-payout-box ${accountBalance > 0 ? 'ready' : ''}">
                        <div>
                            <span class="inv-payout-label">Saldo en cuenta</span>
                            <span class="inv-payout-value">${formatCurrency(accountBalance)}</span>
                            <span class="net-sub">Neto -10%: ${formatCurrency(accountNet)}</span>
                        </div>
                        <div class="inv-payout-date">
                            <strong>${midnight.isTomorrowWorking ? `+ ${formatCurrency(midnight.amount)}` : '$ 0'}</strong>
                            <span>${midnight.isTomorrowWorking ? 'A las 00:00' : 'Mañana no suma'}</span>
                        </div>
                    </div>

                    <div class="tier-status-line">
                        ${tierInfo.tier > 0
                            ? `💵 Retiro máx: <strong>${formatCurrency(tierInfo.tier)}</strong> (${formatCurrency(tierInfo.net)} neto)`
                            : `⏳ Mínimo retiro: <strong>$ 3.100</strong>`}
                        ${tierInfo.nextTier
                            ? ` · Faltan ${formatCurrency(tierInfo.missingForNext)} p/ ${formatCurrency(tierInfo.nextTier)}`
                            : ''}
                    </div>

                    <div class="kcd-member-stats">
                        <div class="kcd-mini-box">
                            <span>${workStatus.isWorkingDay ? `Hoy (${info.tasksPerDay}×$${info.perTask}${comm.total > 0 ? ` + com.` : ''})` : 'Hoy (Sin tareas)'}</span>
                            <strong>${formatCurrency(workStatus.isWorkingDay ? totalDaily : 0)}</strong>
                            <small class="net-sub">Neto -10%: ${formatCurrency(workStatus.isWorkingDay ? dailyNet : 0)}</small>
                        </div>
                        <div class="kcd-mini-box">
                            <span>Semanal (${effectiveWeekDays}d sin dom.)</span>
                            <strong>${formatCurrency(weekly)}</strong>
                            <small class="net-sub">Neto -10%: ${formatCurrency(weeklyNet)}</small>
                        </div>
                    </div>

                    ${comm.total > 0 ? `<div class="tier-status-line">🤝 Comisiones 5%-2%-1% (${commParts.join(' · ')}${comm.extra > 0 ? ` + extra` : ''}): <strong>+ ${formatCurrency(comm.total)}/día</strong></div>` : ''}

                    ${notesHTML}
                </div>

                <div class="kcd-card-actions three-cols">
                    <button type="button" class="toggle-paid-btn mark-paid" data-member-action="withdraw" data-id="${member.id}" ${tierInfo.tier === 0 ? 'disabled' : ''}>
                        💸 Retirar
                    </button>
                    <button type="button" data-action-edit data-member-action="edit" data-id="${member.id}">
                        Editar
                    </button>
                    <button type="button" data-action-delete data-member-action="delete" data-id="${member.id}">
                        Eliminar
                    </button>
                </div>
            </article>
        `;
    }).join('');
}

kcdInvPills?.addEventListener('click', event => {
    const btn = event.target.closest('button[data-inv-filter]');
    if (!btn) return;
    kcdInvFilter = btn.dataset.invFilter;
    kcdInvPills.querySelectorAll('.pill-btn').forEach(p => p.classList.toggle('active', p === btn));
    renderKcdInvestments();
});

// =====================================
// MODALES DE KCD (MIEMBRO E INVERSIÓN)
// =====================================

function openKcdMemberModal(member = null) {
    if (isTvMode) return;
    kcdMemberForm.reset();
    document.getElementById('kcd-member-modal-title').textContent =
        member ? 'Editar miembro KCD' : 'Agregar miembro KCD';

    const refSelect = document.getElementById('kcd-member-referrer');
    if (refSelect) {
        const currentName = (member?.nombre || '').trim().toLowerCase();
        refSelect.innerHTML = `<option value="">Nadie (cuenta raíz)</option>` +
            kcdMembers
                .filter(m => m.nombre.trim().toLowerCase() !== currentName)
                .map(m => `<option value="${escapeHTML(m.nombre)}">${escapeHTML(m.nombre)} (${escapeHTML(m.nivel)})</option>`)
                .join('');
    }

    document.getElementById('kcd-member-id').value = member?.id || '';
    document.getElementById('kcd-member-name').value = member?.nombre || '';
    document.getElementById('kcd-member-level').value = member?.nivel || 'P3';
    document.getElementById('kcd-member-balance').value = member?.saldo_actual ?? 0;
    document.getElementById('kcd-member-referrer').value = member?.referido_por || '';
    document.getElementById('kcd-member-extra-comm').value = member?.comision_extra ?? 0;
    document.getElementById('kcd-member-notes').value = member?.notas || '';

    showError(document.getElementById('kcd-member-error'), '');
    kcdMemberModal.classList.remove('hidden');
}

function closeKcdMemberModal() {
    kcdMemberModal?.classList.add('hidden');
}

document.getElementById('add-kcd-member-btn')?.addEventListener('click', () => openKcdMemberModal());
document.getElementById('close-kcd-member-modal')?.addEventListener('click', closeKcdMemberModal);
kcdMemberModal?.addEventListener('click', event => {
    if (event.target === kcdMemberModal) closeKcdMemberModal();
});

kcdMemberForm?.addEventListener('submit', async event => {
    event.preventDefault();
    const id = document.getElementById('kcd-member-id').value;
    const btn = document.getElementById('save-kcd-member-btn');

    const payload = {
        nombre: document.getElementById('kcd-member-name').value.trim(),
        nivel: document.getElementById('kcd-member-level').value,
        saldo_actual: Number(document.getElementById('kcd-member-balance').value) || 0,
        saldo_fecha: getTodayIso(),
        referido_por: document.getElementById('kcd-member-referrer').value,
        comision_extra: Number(document.getElementById('kcd-member-extra-comm').value) || 0,
        notas: document.getElementById('kcd-member-notes').value.trim()
    };

    btn.disabled = true;
    try {
        if (!payload.nombre) throw new Error('Ingresá el nombre.');

        if (id) {
            await updateKcdMember(Number(id), payload);
            showToast('Miembro actualizado');
        } else {
            await addKcdMember(payload);
            showToast('Miembro agregado');
        }
        closeKcdMemberModal();
        await loadKcdData();
    } catch (error) {
        showError(document.getElementById('kcd-member-error'), error.message);
    } finally {
        btn.disabled = false;
    }
});

kcdMembersList?.addEventListener('click', event => {
    const btn = event.target.closest('button[data-member-action]');
    if (!btn) return;
    const id = Number(btn.dataset.id);
    const member = kcdMembers.find(m => Number(m.id) === id);
    if (!member) return;

    if (btn.dataset.memberAction === 'edit') {
        openKcdMemberModal(member);
    } else if (btn.dataset.memberAction === 'withdraw') {
        openKcdWithdrawModal(member);
    } else if (btn.dataset.memberAction === 'delete') {
        openConfirmModal('kcd-member', member);
    }
});

function updateInvPreview() {
    const preview = document.getElementById('kcd-inv-preview');
    if (!preview) return;

    const amount = Number(document.getElementById('kcd-inv-amount').value);
    const days = Number(document.getElementById('kcd-inv-days').value);
    const rate = Number(document.getElementById('kcd-inv-rate').value);
    const start = document.getElementById('kcd-inv-start').value;

    if (!amount || !days || !rate || !start) {
        preview.innerHTML = `<span>Completá monto, plazo, % y fecha para ver el cálculo exacto.</span>`;
        return;
    }

    const calc = calculateInvestment(amount, days, rate, start);
    preview.innerHTML = `
        <div>📅 Fecha de cobro (plazo + 1 día): <strong>${calc.payoutDateFormatted}</strong></div>
        <div>💵 Ganancia diaria: <strong>${formatCurrency(calc.dailyGain)}</strong> · Ganancia total: <strong>${formatCurrency(calc.totalGain)}</strong></div>
        <div>✅ Total a recibir: <strong>${formatCurrency(calc.totalReturn)}</strong></div>
    `;
}

function openKcdInvModal(inv = null) {
    if (isTvMode) return;
    kcdInvForm.reset();
    const today = new Date();
    const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

    document.getElementById('kcd-inv-modal-title').textContent =
        inv ? 'Editar inversión' : 'Nueva inversión';

    const holderSelect = document.getElementById('kcd-inv-holder');
    if (holderSelect) {
        holderSelect.innerHTML = `<option value="">Seleccionar miembro...</option>` +
            kcdMembers.map(m => `<option value="${escapeHTML(m.nombre)}">${escapeHTML(m.nombre)} (${escapeHTML(m.nivel)})</option>`).join('');
    }

    document.getElementById('kcd-inv-id').value = inv?.id || '';
    document.getElementById('kcd-inv-name').value = inv?.nombre || '';
    document.getElementById('kcd-inv-amount').value = inv?.monto ?? '';
    document.getElementById('kcd-inv-holder').value = inv?.titular || '';
    document.getElementById('kcd-inv-days').value = inv?.plazo_dias ?? '';
    document.getElementById('kcd-inv-rate').value = inv?.rendimiento_diario ?? '';
    document.getElementById('kcd-inv-start').value = inv?.fecha_inicio || todayStr;
    document.getElementById('kcd-inv-status').value = inv?.estado || 'activa';
    document.getElementById('kcd-inv-notes').value = inv?.notas || '';

    showError(document.getElementById('kcd-inv-error'), '');
    updateInvPreview();
    kcdInvModal.classList.remove('hidden');
}

function closeKcdInvModal() {
    kcdInvModal?.classList.add('hidden');
}

document.getElementById('add-kcd-inv-btn')?.addEventListener('click', () => openKcdInvModal());
document.getElementById('close-kcd-inv-modal')?.addEventListener('click', closeKcdInvModal);
kcdInvModal?.addEventListener('click', event => {
    if (event.target === kcdInvModal) closeKcdInvModal();
});

['kcd-inv-amount', 'kcd-inv-days', 'kcd-inv-rate', 'kcd-inv-start'].forEach(id => {
    document.getElementById(id)?.addEventListener('input', updateInvPreview);
});

kcdInvForm?.addEventListener('submit', async event => {
    event.preventDefault();
    const id = document.getElementById('kcd-inv-id').value;
    const btn = document.getElementById('save-kcd-inv-btn');

    const payload = {
        nombre: document.getElementById('kcd-inv-name').value.trim(),
        titular: document.getElementById('kcd-inv-holder').value.trim(),
        monto: Number(document.getElementById('kcd-inv-amount').value),
        plazo_dias: parseInt(document.getElementById('kcd-inv-days').value, 10),
        rendimiento_diario: Number(document.getElementById('kcd-inv-rate').value),
        fecha_inicio: document.getElementById('kcd-inv-start').value,
        estado: document.getElementById('kcd-inv-status').value,
        notas: document.getElementById('kcd-inv-notes').value.trim()
    };

    btn.disabled = true;
    try {
        if (!payload.nombre || !payload.fecha_inicio) {
            throw new Error('Completá el nombre y la fecha de inversión.');
        }
        if (payload.monto <= 0 || payload.plazo_dias <= 0 || payload.rendimiento_diario <= 0) {
            throw new Error('El monto, plazo y rendimiento deben ser mayores a 0.');
        }

        if (id) {
            await updateKcdInvestment(Number(id), payload);
            showToast('Inversión actualizada');
        } else {
            await addKcdInvestment(payload);
            showToast('Inversión agregada');
        }
        closeKcdInvModal();
        await loadKcdData();
    } catch (error) {
        showError(document.getElementById('kcd-inv-error'), error.message);
    } finally {
        btn.disabled = false;
    }
});

kcdInvestmentsList?.addEventListener('click', async event => {
    const btn = event.target.closest('button[data-inv-action]');
    if (!btn) return;

    const id = Number(btn.dataset.id);
    const action = btn.dataset.invAction;
    const inv = kcdInvestments.find(i => Number(i.id) === id);
    if (!inv) return;

    if (action === 'edit') {
        openKcdInvModal(inv);
        return;
    }

    if (action === 'delete') {
        openConfirmModal('kcd-inv', inv);
        return;
    }

    if (action === 'toggle') {
        btn.disabled = true;
        const nextStatus = inv.estado === 'cobrada' ? 'activa' : 'cobrada';
        try {
            await updateKcdInvestment(id, { estado: nextStatus });

            if (nextStatus === 'cobrada' && inv.titular) {
                const owner = kcdMembers.find(m => m.nombre.trim().toLowerCase() === inv.titular.trim().toLowerCase());
                if (owner) {
                    const calc = calculateInvestment(inv.monto, inv.plazo_dias, inv.rendimiento_diario, inv.fecha_inicio);
                    const updatedBalance = (Number(owner.saldo_actual) || 0) + calc.totalReturn;
                    await updateKcdMember(owner.id, {
                        saldo_actual: updatedBalance,
                        saldo_fecha: getTodayIso()
                    });
                    showToast(`Cobrada: +${formatCurrency(calc.totalReturn)} sumado al saldo de ${owner.nombre}`);
                } else {
                    showToast('Inversión marcada como cobrada');
                }
            } else {
                showToast(nextStatus === 'cobrada' ? 'Inversión marcada como cobrada' : 'Inversión reactivada');
            }
            await loadKcdData();
        } catch (error) {
            console.error(error);
            showToast('No se pudo actualizar la inversión');
            btn.disabled = false;
        }
    }
});


// =====================================
// MANTENIMIENTO Y FERIADOS KCD
// =====================================

const kcdHolidaysModal = document.getElementById('kcd-holidays-modal');
const kcdHolidayForm = document.getElementById('kcd-holiday-form');
const kcdHolidaysList = document.getElementById('kcd-holidays-list');

document.getElementById('kcd-maintenance-btn')?.addEventListener('click', () => {
    const config = getKcdStatusConfig();
    config.maintenance = !config.maintenance;
    const todayIso = getTodayIso();
    if (config.maintenance && !config.maintenanceDates.includes(todayIso)) {
        config.maintenanceDates.push(todayIso);
    } else if (!config.maintenance) {
        config.maintenanceDates = config.maintenanceDates.filter(d => d !== todayIso);
    }
    saveKcdStatusConfig(config);
    renderKcdSummary();
    renderKcdMembers();
    showToast(config.maintenance ? 'Modo mantenimiento activado' : 'Modo mantenimiento desactivado');
});

function renderKcdHolidaysList() {
    if (!kcdHolidaysList) return;
    const { holidays } = getKcdStatusConfig();

    if (holidays.length === 0) {
        kcdHolidaysList.innerHTML = `<p class="empty-state">No hay feriados cargados.</p>`;
        return;
    }

    const sorted = [...holidays].sort((a, b) => a.fecha.localeCompare(b.fecha));
    kcdHolidaysList.innerHTML = sorted.map(h => {
        const [y, m, d] = h.fecha.split('-').map(Number);
        const formatted = new Date(y, m - 1, d).toLocaleDateString('es-AR', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric'
        });
        return `
            <div class="shopping-item">
                <div class="shopping-item-info">
                    <span class="shopping-item-name">${formatted}</span>
                    <span class="shopping-item-meta">${escapeHTML(h.motivo || 'Feriado')}</span>
                </div>
                <button type="button" class="secondary-button" data-del-holiday="${h.fecha}">
                    Quitar
                </button>
            </div>
        `;
    }).join('');
}

function openKcdHolidaysModal() {
    if (isTvMode) return;
    const dateInput = document.getElementById('kcd-holiday-date');
    if (dateInput && !dateInput.value) dateInput.value = getTodayIso();
    renderKcdHolidaysList();
    kcdHolidaysModal?.classList.remove('hidden');
}

function closeKcdHolidaysModal() {
    kcdHolidaysModal?.classList.add('hidden');
}

document.getElementById('kcd-holidays-btn')?.addEventListener('click', openKcdHolidaysModal);
document.getElementById('close-kcd-holidays-modal')?.addEventListener('click', closeKcdHolidaysModal);
kcdHolidaysModal?.addEventListener('click', event => {
    if (event.target === kcdHolidaysModal) closeKcdHolidaysModal();
});

kcdHolidayForm?.addEventListener('submit', event => {
    event.preventDefault();
    const fecha = document.getElementById('kcd-holiday-date').value;
    const motivo = document.getElementById('kcd-holiday-reason').value.trim();
    if (!fecha) return;

    const config = getKcdStatusConfig();
    if (config.holidays.some(h => h.fecha === fecha)) {
        showToast('Esa fecha ya está cargada como feriado');
        return;
    }
    config.holidays.push({ fecha, motivo });
    saveKcdStatusConfig(config);
    document.getElementById('kcd-holiday-reason').value = '';
    renderKcdHolidaysList();
    renderKcdSummary();
    renderKcdMembers();
    renderKcdWithdrawProjection();
    showToast('Feriado agregado');
});

kcdHolidaysList?.addEventListener('click', event => {
    const btn = event.target.closest('button[data-del-holiday]');
    if (!btn) return;
    const fecha = btn.dataset.delHoliday;
    const config = getKcdStatusConfig();
    config.holidays = config.holidays.filter(h => h.fecha !== fecha);
    saveKcdStatusConfig(config);
    renderKcdHolidaysList();
    renderKcdSummary();
    renderKcdMembers();
    renderKcdWithdrawProjection();
    showToast('Feriado quitado');
});


// =====================================
// PWA: SERVICE WORKER E INSTALACIÓN
// =====================================

if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch(err => {
            console.warn('No se pudo registrar el Service Worker:', err);
        });
    });
}

let deferredInstallPrompt = null;
const installAppBtn = document.getElementById('install-app-btn');

window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    deferredInstallPrompt = event;
    installAppBtn?.classList.remove('hidden');
});

installAppBtn?.addEventListener('click', async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    const choice = await deferredInstallPrompt.userChoice;
    if (choice?.outcome === 'accepted') {
        installAppBtn.classList.add('hidden');
    }
    deferredInstallPrompt = null;
});

window.addEventListener('appinstalled', () => {
    installAppBtn?.classList.add('hidden');
    deferredInstallPrompt = null;
    showToast('¡StockCasa instalada correctamente!');
});


// =====================================
// MODAL DE RETIRO KCD (ESCALONES FIJOS)
// =====================================

const kcdWithdrawModal = document.getElementById('kcd-withdraw-modal');
const kcdWithdrawForm = document.getElementById('kcd-withdraw-form');
const kcdWithdrawTierSelect = document.getElementById('kcd-withdraw-tier');

function updateWithdrawPreview() {
    const preview = document.getElementById('kcd-withdraw-preview');
    const id = Number(document.getElementById('kcd-withdraw-member-id').value);
    const member = kcdMembers.find(m => Number(m.id) === id);
    if (!preview || !member) return;

    const amount = Number(kcdWithdrawTierSelect.value) || 0;
    const net = getNetAfterFee(amount);
    const remaining = Math.max(0, (Number(member.saldo_actual) || 0) - amount);

    preview.innerHTML = `
        <div>💸 Retirás: <strong>${formatCurrency(amount)}</strong></div>
        <div>✅ Recibís en mano (-10%): <strong>${formatCurrency(net)}</strong></div>
        <div>💼 Saldo restante en cuenta: <strong>${formatCurrency(remaining)}</strong></div>
    `;
}

function openKcdWithdrawModal(member) {
    if (isTvMode) return;
    const balance = Number(member.saldo_actual) || 0;
    const availableTiers = KCD_WITHDRAW_TIERS.filter(t => t <= balance);

    if (availableTiers.length === 0) {
        showToast('Saldo insuficiente (mínimo $ 3.100)');
        return;
    }

    document.getElementById('kcd-withdraw-member-id').value = member.id;
    document.getElementById('kcd-withdraw-info').textContent =
        `Cuenta: ${member.nombre} (${member.nivel}) · Saldo disponible: ${formatCurrency(balance)}`;

    kcdWithdrawTierSelect.innerHTML = availableTiers
        .slice()
        .reverse()
        .map(t => `<option value="${t}">${formatCurrency(t)} (recibís ${formatCurrency(getNetAfterFee(t))} neto)</option>`)
        .join('');

    updateWithdrawPreview();
    kcdWithdrawModal?.classList.remove('hidden');
}

function closeKcdWithdrawModal() {
    kcdWithdrawModal?.classList.add('hidden');
}

kcdWithdrawTierSelect?.addEventListener('change', updateWithdrawPreview);
document.getElementById('close-kcd-withdraw-modal')?.addEventListener('click', closeKcdWithdrawModal);
kcdWithdrawModal?.addEventListener('click', event => {
    if (event.target === kcdWithdrawModal) closeKcdWithdrawModal();
});

kcdWithdrawForm?.addEventListener('submit', async event => {
    event.preventDefault();
    const id = Number(document.getElementById('kcd-withdraw-member-id').value);
    const member = kcdMembers.find(m => Number(m.id) === id);
    const amount = Number(kcdWithdrawTierSelect.value) || 0;
    if (!member || amount <= 0) return;

    const newBalance = Math.max(0, (Number(member.saldo_actual) || 0) - amount);
    try {
        await updateKcdMember(id, {
            saldo_actual: newBalance,
            saldo_fecha: getTodayIso()
        });
        closeKcdWithdrawModal();
        showToast(`Retiro registrado: ${formatCurrency(getNetAfterFee(amount))} neto (-10%)`);
        await loadKcdData();
    } catch (error) {
        console.error(error);
        showToast('No se pudo registrar el retiro');
    }
});


function renderKcdWithdrawProjection() {
    const container = document.getElementById('kcd-withdraw-projection');
    const grandTotalEl = document.getElementById('kcd-weekly-withdraw-total');
    if (!container) return;

    const tuesday = getWithdrawalProjection(2, 'P2', kcdMembers, kcdInvestments);
    const thursday = getWithdrawalProjection(4, 'P3', kcdMembers, kcdInvestments);

    const grandGross = tuesday.totalTierGross + thursday.totalTierGross;
    const grandNet = tuesday.totalTierNet + thursday.totalTierNet;

    if (grandTotalEl) {
        grandTotalEl.innerHTML = `
            <span>Total Martes + Jueves:</span>
            <strong>${formatCurrency(grandGross)}</strong>
            <small>(${formatCurrency(grandNet)} neto -10%)</small>
        `;
    }

    const memberColorMap = new Map(
        kcdMembers.map((m, idx) => [m.id, getMemberAccent(idx, m.nombre)])
    );

    const renderDayCard = (title, nivel, proj) => {
        const rowsHTML = proj.rows.length === 0
            ? `<p class="empty-state">No hay cuentas ${nivel} registradas.</p>`
            : proj.rows.map(r => {
                const accent = memberColorMap.get(r.member.id) || { hex: '#818cf8' };
                const invTag = r.maturingSum > 0
                    ? `<span class="proj-inv-tag">+ ${formatCurrency(r.maturingSum)} de inversión</span>`
                    : '';
                return `
                    <div class="projection-row">
                        <div class="projection-member">
                            <span class="proj-dot" style="background: ${accent.hex};"></span>
                            <div>
                                <strong>${escapeHTML(r.member.nombre)}</strong>
                                <span class="proj-sub">
                                    Proyectado: ${formatCurrency(r.projectedBalance)} ${invTag}
                                </span>
                            </div>
                        </div>
                        <div class="projection-amount">
                            <strong>${r.tier > 0 ? formatCurrency(r.tier) : 'No llega ($3.100)'}</strong>
                            <span>${r.tier > 0 ? `${formatCurrency(r.net)} neto -10%` : `Faltan ${formatCurrency(3100 - r.projectedBalance)}`}</span>
                        </div>
                    </div>
                `;
            }).join('');

        return `
            <article class="projection-card">
                <div class="projection-card-header">
                    <div>
                        <span class="level-badge level-${nivel}">${nivel}</span>
                        <h3>${title}</h3>
                        <p class="proj-date-sub">${escapeHTML(proj.dateLabel)} · 9:30 a 17:30${proj.daysUntil === 0 ? ' (HOY)' : ` (en ${proj.daysUntil}d)`}</p>
                    </div>
                    <div class="projection-day-total">
                        <span>Total a retirar</span>
                        <strong>${formatCurrency(proj.totalTierGross)}</strong>
                        <small>${formatCurrency(proj.totalTierNet)} neto -10%</small>
                    </div>
                </div>
                <div class="projection-rows">
                    ${rowsHTML}
                </div>
            </article>
        `;
    };

    container.innerHTML =
        renderDayCard('Retiro Martes', 'P2', tuesday) +
        renderDayCard('Retiro Jueves', 'P3', thursday);
}
