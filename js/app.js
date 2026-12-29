
import { supabase } from './database.js';

import {
    getCategories,
    getProducts,
    addProduct,
    updateProduct,
    deleteProduct,
    needsShopping
} from './products.js';

// Elementos principales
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

// Mostrar mensajes
function showToast(message) {
    const toast = document.getElementById('toast');
    toast.textContent = message;
    toast.classList.add('show');

    setTimeout(() => toast.classList.remove('show'), 3000);
}

// Mostrar errores
function showError(element, message) {
    if (element) element.textContent = message;
}

// Cambiar pantalla
function showApp(isLoggedIn) {
    loginScreen.classList.toggle('hidden', isLoggedIn);
    appScreen.classList.toggle('hidden', !isLoggedIn);
}

// Cargar categorías
async function loadCategories() {
    categories = await getCategories();

    const categorySelect = document.getElementById('product-category');

    categorySelect.innerHTML = '<option value="">Seleccionar categoría</option>';

    filterCategory.innerHTML = '<option value="">Todas las categorías</option>';

    categories.forEach(category => {
        categorySelect.innerHTML += `
            <option value="${category.id}">${category.nombre}</option>
        `;

        filterCategory.innerHTML += `
            <option value="${category.id}">${category.nombre}</option>
        `;
    });
}

// Cargar productos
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

// Dibujar productos
function renderProducts() {
    const search = searchInput.value.toLowerCase();
    const category = filterCategory.value;

    const filtered = products.filter(product => {
        const matchesName = product.nombre.toLowerCase().includes(search);
        const matchesCategory = !category ||
            String(product.categoria_id) === category;

        return matchesName && matchesCategory;
    });

    if (filtered.length === 0) {
        productsList.innerHTML = `
            <p class="empty-state">No hay productos para mostrar.</p>
        `;
        return;
    }

    productsList.innerHTML = filtered.map(product => {
        const lowStock = needsShopping(product);

        return `
            <article class="product-card">
                <div class="product-info">
                    <h3>${escapeHTML(product.nombre)}</h3>
                    <p>${escapeHTML(product.categorias?.nombre || 'Sin categoría')}</p>
                    <strong>
                        ${product.cantidad} ${escapeHTML(product.unidad)}
                    </strong>
                    <span class="product-status ${lowStock ? 'status-low' : 'status-ok'}">
                        ${lowStock ? 'COMPRAR' : 'STOCK OK'}
                    </span>
                </div>

                <div class="product-actions">
                    <button data-action="minus" data-id="${product.id}">−</button>
                    <button data-action="plus" data-id="${product.id}">+</button>
                    <button data-action="edit" data-id="${product.id}">Editar</button>
                    <button data-action="delete" data-id="${product.id}">Eliminar</button>
                </div>
            </article>
        `;
    }).join('');
}

// Evitar insertar HTML desde nombres de productos
function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, char => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    })[char]);
}

// Lista de compras
function renderShoppingList() {
    const shoppingProducts = products.filter(needsShopping);

    if (shoppingProducts.length === 0) {
        shoppingList.innerHTML = '<p>No hay productos pendientes de compra.</p>';
        return;
    }

    shoppingList.innerHTML = shoppingProducts.map(product => `
        <div class="shopping-item">
            <span>${escapeHTML(product.nombre)}</span>
            <strong>${product.cantidad} ${escapeHTML(product.unidad)}</strong>
        </div>
    `).join('');
}

// Actualizar contadores
function updateCounters() {
    document.getElementById('total-products').textContent = products.length;

    document.getElementById('shopping-count').textContent =
        products.filter(needsShopping).length;

    document.getElementById('product-counter').textContent =
        `${products.length} productos`;
}

// Abrir formulario
function openProductModal(product = null) {
    productForm.reset();

    document.getElementById('product-id').value = product?.id || '';
    document.getElementById('product-name').value = product?.nombre || '';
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

    showError(document.getElementById('form-error'), '');

    productModal.classList.remove('hidden');
}

// Cerrar formulario
function closeProductModal() {
    productModal.classList.add('hidden');
}

// Guardar producto
productForm.addEventListener('submit', async event => {
    event.preventDefault();

    const id = document.getElementById('product-id').value;

    const product = {
        nombre: document.getElementById('product-name').value.trim(),
        categoria_id: Number(document.getElementById('product-category').value),
        cantidad: Number(document.getElementById('product-quantity').value),
        unidad: document.getElementById('product-unit').value,
        stock_minimo: Number(document.getElementById('product-minimum').value),
        observaciones: document.getElementById('product-notes').value.trim()
    };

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
    }
});

// Acciones sobre productos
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
            if (!confirm(`¿Eliminar ${product.nombre}?`)) return;

            await deleteProduct(id);
            showToast('Producto eliminado');
        }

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
    }
});

// Botón agregar
document.getElementById('add-product-button')
    .addEventListener('click', () => openProductModal());

// Buscar y filtrar
searchInput.addEventListener('input', renderProducts);
filterCategory.addEventListener('change', renderProducts);

// Cerrar modal con la X
const closeModalButton = document.getElementById('close-modal');

closeModalButton.onclick = function () {
    productModal.classList.add('hidden');
};

// Cerrar modal al hacer clic fuera
productModal.onclick = function (event) {
    if (event.target === productModal) {
        productModal.classList.add('hidden');
    }
};

// Cerrar con Escape
document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') {
        productModal.classList.add('hidden');
    }
});

// Inicio de sesión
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

        if (error) throw error;

        showError(loginError, '');

    } catch (error) {
    console.error('Error de inicio de sesión:', error);
    showError(loginError, error.message || 'No se pudo iniciar sesión.');
} finally {
        loginButton.disabled = false;
    }
});

// Cerrar sesión
logoutButton.addEventListener('click', async () => {
    await supabase.auth.signOut();
});

// Controlar sesión
supabase.auth.onAuthStateChange(async (event, session) => {
    showApp(!!session);

    if (session) {
        try {
            await loadCategories();
            await loadProducts();
        } catch (error) {
            console.error(error);
            showToast('Error al iniciar StockCasa');
        }
    }
});

// Comprobar sesión al abrir
async function initializeApp() {
    const { data, error } = await supabase.auth.getSession();

    if (error) {
        console.error(error);
        showApp(false);
        return;
    }

    showApp(!!data.session);

    if (data.session) {
        try {
            await loadCategories();
            await loadProducts();
        } catch (error) {
            console.error(error);
            showToast('Error al cargar StockCasa');
        }
    }
}

initializeApp();
