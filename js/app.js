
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

const productsList = document.getElementById('products-list');
const shoppingList = document.getElementById('shopping-list');
const productModal = document.getElementById('product-modal');
const productForm = document.getElementById('product-form');

const searchInput = document.getElementById('search-product');
const filterCategory = document.getElementById('filter-category');

let products = [];
let categories = [];

// =====================================
// COLORES DE LOS BOTONES
// =====================================

const buttonStyles = {
    minus: `
        color: #e5bd72;
        background: rgba(229, 189, 114, 0.13);
        border: 1px solid #e5bd72;
    `,
    plus: `
        color: #75d69a;
        background: rgba(117, 214, 154, 0.13);
        border: 1px solid #75d69a;
    `,
    edit: `
        color: #eeeeef;
        background: #242427;
        border: 1px solid #414146;
    `,
    delete: `
        color: #ed8585;
        background: rgba(237, 133, 133, 0.13);
        border: 1px solid #ed8585;
    `
};

// =====================================
// MENSAJES
// =====================================

function showToast(message) {
    const toast = document.getElementById('toast');

    if (!toast) return;

    toast.textContent = message;
    toast.classList.add('show');

    setTimeout(() => {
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
// CARGAR CATEGORÍAS
// =====================================

async function loadCategories() {
    categories = await getCategories();

    const categorySelect = document.getElementById('product-category');

    categorySelect.innerHTML = `
        <option value="">Seleccionar categoría</option>
    `;

    filterCategory.innerHTML = `
        <option value="">Todas las categorías</option>
    `;

    categories.forEach(category => {
        categorySelect.innerHTML += `
            <option value="${category.id}">
                ${escapeHTML(category.nombre)}
            </option>
        `;

        filterCategory.innerHTML += `
            <option value="${category.id}">
                ${escapeHTML(category.nombre)}
            </option>
        `;
    });

    // Filtro especial para productos que necesitan reposición
    filterCategory.innerHTML += `
        <option value="comprar">🛒 COMPRAR</option>
    `;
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
// DIBUJAR PRODUCTOS
// =====================================

function renderProducts() {
    const search = searchInput.value.toLowerCase();
    const category = filterCategory.value;

    const filtered = products.filter(product => {
        const matchesName = product.nombre
            .toLowerCase()
            .includes(search);

        const matchesCategory = category === 'comprar'
            ? needsShopping(product)
            : (
                !category ||
                String(product.categoria_id) === category
            );

        return matchesName && matchesCategory;
    });

    if (filtered.length === 0) {
        productsList.innerHTML = `
            <p class="empty-state">
                No hay productos para mostrar.
            </p>
        `;
        return;
    }

    productsList.innerHTML = filtered.map(product => {
        const lowStock = needsShopping(product);

        return `
            <article class="product-card">

                <div class="product-info">

                    <h3>${escapeHTML(product.nombre)}</h3>

                    <p>
                        ${escapeHTML(
                            product.categorias?.nombre || 'Sin categoría'
                        )}
                    </p>

                    <strong>
                        ${product.cantidad}
                        ${escapeHTML(product.unidad)}
                    </strong>

                    <span class="product-status ${
                        lowStock ? 'status-low' : 'status-ok'
                    }">
                        ${lowStock ? 'COMPRAR' : 'STOCK OK'}
                    </span>

                </div>

                <div class="product-actions">

                    <button
                        type="button"
                        data-action="minus"
                        data-id="${product.id}"
                        style="${buttonStyles.minus}">
                        −
                    </button>

                    <button
                        type="button"
                        data-action="plus"
                        data-id="${product.id}"
                        style="${buttonStyles.plus}">
                        +
                    </button>

                    <button
                        type="button"
                        data-action="edit"
                        data-id="${product.id}"
                        style="${buttonStyles.edit}">
                        Editar
                    </button>

                    <button
                        type="button"
                        data-action="delete"
                        data-id="${product.id}"
                        style="${buttonStyles.delete}">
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
            <p>No hay productos pendientes de compra.</p>
        `;
        return;
    }

    shoppingList.innerHTML = shoppingProducts.map(product => `
        <div class="shopping-item">

            <span>
                ${escapeHTML(product.nombre)}
            </span>

            <strong>
                ${product.cantidad}
                ${escapeHTML(product.unidad)}
            </strong>

        </div>
    `).join('');
}

// =====================================
// GENERAR PDF DE LA LISTA DE COMPRAS
// =====================================

function exportShoppingPDF() {

    // Mantengo el criterio original: productos con 0 o 1 unidades.
    const shoppingProducts = products.filter(product =>
        Number(product.cantidad) <= 1
    );

    const printWindow = window.open('', '_blank');

    if (!printWindow) {
        showToast('Permití las ventanas emergentes para generar el PDF');
        return;
    }

    const today = new Date().toLocaleDateString('es-AR');

    const rows = shoppingProducts.map(product => `
        <tr>
            <td>${escapeHTML(product.nombre)}</td>

            <td>
                ${escapeHTML(
                    product.categorias?.nombre || 'Sin categoría'
                )}
            </td>

            <td>
                ${product.cantidad}
                ${escapeHTML(product.unidad)}
            </td>

            <td class="check"></td>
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
                    font-family: Arial, sans-serif;
                    color: #222;
                    padding: 30px;
                }

                h1 {
                    text-align: center;
                    margin-bottom: 5px;
                }

                .date {
                    text-align: center;
                    color: #666;
                    margin-bottom: 30px;
                }

                table {
                    width: 100%;
                    border-collapse: collapse;
                }

                th, td {
                    border: 1px solid #ccc;
                    padding: 12px;
                    text-align: left;
                }

                th {
                    background: #eee;
                }

                .check {
                    width: 65px;
                    height: 30px;
                }

                .summary {
                    margin-top: 25px;
                    font-weight: bold;
                }

                .empty {
                    text-align: center;
                    padding: 30px;
                }

                @media print {
                    body {
                        padding: 10px;
                    }
                }
            </style>
        </head>

        <body>

            <h1>STOCKCASA</h1>

            <p class="date">
                LISTA DE COMPRAS - ${today}
            </p>

            ${
                shoppingProducts.length > 0
                ? `
                    <table>
                        <thead>
                            <tr>
                                <th>Producto</th>
                                <th>Categoría</th>
                                <th>Cantidad actual</th>
                                <th>Comprado</th>
                            </tr>
                        </thead>

                        <tbody>
                            ${rows}
                        </tbody>
                    </table>
                `
                : `
                    <p class="empty">
                        ¡No hay productos para comprar!
                    </p>
                `
            }

            <p class="summary">
                Total de productos: ${shoppingProducts.length}
            </p>

        </body>
        </html>
    `);

    printWindow.document.close();
    printWindow.focus();

    setTimeout(() => {
        printWindow.print();
    }, 300);
}

// Conectar botón de descarga
const exportPDFButton = document.getElementById('export-shopping-pdf');

if (exportPDFButton) {
    exportPDFButton.addEventListener('click', exportShoppingPDF);
}

// =====================================
// ACTUALIZAR CONTADORES
// =====================================

function updateCounters() {
    document.getElementById('total-products').textContent =
        products.length;

    document.getElementById('shopping-count').textContent =
        products.filter(needsShopping).length;

    document.getElementById('product-counter').textContent =
        `${products.length} productos`;
}

// =====================================
// ABRIR FORMULARIO
// =====================================

function openProductModal(product = null) {
    productForm.reset();

    document.getElementById('product-id').value =
        product?.id || '';

    document.getElementById('product-name').value =
        product?.nombre || '';

    document.getElementById('product-category').value =
        product?.categoria_id || '';

    document.getElementById('product-quantity').value =
        product?.cantidad ?? 0;

    document.getElementById('product-unit').value =
        product?.unidad || 'unidades';

    document.getElementById('product-minimum').value =
        product?.stock_minimo ?? 1;

    document.getElementById('product-notes').value =
        product?.observaciones || '';

    showError(
        document.getElementById('form-error'),
        ''
    );

    productModal.classList.remove('hidden');
}

// =====================================
// CERRAR FORMULARIO
// =====================================

function closeProductModal() {
    productModal.classList.add('hidden');
}

// =====================================
// GUARDAR PRODUCTO
// =====================================

productForm.addEventListener('submit', async event => {
    event.preventDefault();

    const id = document.getElementById('product-id').value;

    const product = {
        nombre: document.getElementById('product-name').value.trim(),

        categoria_id: Number(
            document.getElementById('product-category').value
        ),

        cantidad: Number(
            document.getElementById('product-quantity').value
        ),

        unidad: document.getElementById('product-unit').value,

        stock_minimo: Number(
            document.getElementById('product-minimum').value
        ),

        observaciones: document.getElementById('product-notes').value.trim()
    };

    try {
        if (!product.nombre || !product.categoria_id) {
            throw new Error('Completá el nombre y la categoría.');
        }

        if (
            product.cantidad < 0 ||
            product.stock_minimo < 0
        ) {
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
        showError(
            document.getElementById('form-error'),
            error.message
        );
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

    try {
        if (action === 'edit') {
            openProductModal(product);
            return;
        }

        if (action === 'delete') {
            if (!confirm(`¿Eliminar ${product.nombre}?`)) {
                return;
            }

            await deleteProduct(id);

            showToast('Producto eliminado');
        }

        if (action === 'plus') {
            await updateProduct(id, {
                cantidad: Number(product.cantidad) + 1
            });
        }

        if (action === 'minus') {
            if (Number(product.cantidad) <= 0) {
                return;
            }

            await updateProduct(id, {
                cantidad: Number(product.cantidad) - 1
            });
        }

        await loadProducts();

    } catch (error) {
        console.error(error);
        showToast('No se pudo realizar la operación');
    }
});

// =====================================
// BOTÓN AGREGAR PRODUCTO
// =====================================

document.getElementById('add-product-button')
    .addEventListener('click', () => {
        openProductModal();
    });

// =====================================
// BUSCADOR Y FILTROS
// =====================================

searchInput.addEventListener('input', renderProducts);

filterCategory.addEventListener('change', renderProducts);

// =====================================
// CERRAR MODAL
// =====================================

// Cerrar con la X
const closeModalButton = document.getElementById('close-modal');

if (closeModalButton) {
    closeModalButton.addEventListener('click', closeProductModal);
}

// Cerrar al hacer clic fuera
productModal.addEventListener('click', event => {
    if (event.target === productModal) {
        closeProductModal();
    }
});

// Cerrar con Escape
document.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
        closeProductModal();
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

    loginButton.disabled = true;

    try {
        const { error } = await supabase.auth.signInWithPassword({
            email,
            password
        });

        if (error) {
            throw error;
        }

        showError(loginError, '');

    } catch (error) {
        console.error('Error de inicio de sesión:', error);

        showError(
            loginError,
            error.message || 'No se pudo iniciar sesión.'
        );

    } finally {
        loginButton.disabled = false;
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
        // Ejecutar fuera del callback de autenticación.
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

    // Si no hay sesión, mostrar el inicio de sesión.
    // Si hay sesión, el evento INITIAL_SESSION
    // se encarga de cargar categorías y productos.
    if (!data.session) {
        showApp(false);
    }
}

initializeApp();
