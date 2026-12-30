import { supabase } from './database.js';

import {
    getCategories,
    getProducts,
    addProduct,
    updateProduct,
    deleteProduct,
    needsShopping
} from './products.js';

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
let pendingDeleteId = null;
let toastTimer = null;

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

    shoppingList.innerHTML = shoppingProducts.map(product => `
        <div class="shopping-item">
            <div class="shopping-item-info">
                <span class="shopping-item-name">${escapeHTML(product.nombre)}</span>
                <span class="shopping-item-meta">
                    ${escapeHTML(product.categorias?.nombre || 'Sin categoría')}
                    · Mínimo: ${Number(product.stock_minimo)} ${escapeHTML(product.unidad)}
                </span>
            </div>

            <div class="shopping-item-right">
                <span class="shopping-item-qty">
                    ${Number(product.cantidad)} ${escapeHTML(product.unidad)}
                </span>
                <button
                    type="button"
                    class="restock-btn"
                    data-restock-id="${product.id}"
                    title="Sumar 1 unidad al stock">
                    +1 Reponer
                </button>
            </div>
        </div>
    `).join('');
}

if (shoppingList) {
    shoppingList.addEventListener('click', async event => {
        const btn = event.target.closest('button[data-restock-id]');
        if (!btn) return;

        const id = Number(btn.dataset.restockId);
        const product = products.find(item => item.id === id);
        if (!product) return;

        btn.disabled = true;
        try {
            await updateProduct(id, {
                cantidad: Number(product.cantidad) + 1
            });
            showToast(`+1 ${product.nombre} repuesto`);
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

function openConfirmModal(product) {
    pendingDeleteId = product.id;
    confirmMessage.textContent = `¿Estás seguro de que querés eliminar "${product.nombre}" del inventario?`;
    confirmModal.classList.remove('hidden');
}

function closeConfirmModal() {
    pendingDeleteId = null;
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
        if (!pendingDeleteId) return;

        confirmAccept.disabled = true;
        try {
            await deleteProduct(pendingDeleteId);
            closeConfirmModal();
            showToast('Producto eliminado');
            await loadProducts();
        } catch (error) {
            console.error(error);
            showToast('No se pudo eliminar el producto');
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
        openConfirmModal(product);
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
// BOTÓN AGREGAR PRODUCTO (PC Y MÓVIL)
// =====================================

document.getElementById('add-product-button')?.addEventListener('click', () => openProductModal());
document.getElementById('mobile-add-btn')?.addEventListener('click', () => openProductModal());

// =====================================
// NAVEGACIÓN MÓVIL INFERIOR
// =====================================

document.querySelectorAll('.mobile-nav-item[data-target]').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.mobile-nav-item[data-target]')
            .forEach(item => item.classList.remove('active'));
        btn.classList.add('active');

        const targetId = btn.dataset.target;
        document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth' });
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
        closeConfirmModal();
    }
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
            } catch (error) {
                console.error(error);
                showToast('Error al iniciar StockCasa');
            }
        }, 0);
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
