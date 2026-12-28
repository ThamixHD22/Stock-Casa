
import { supabase } from './database.js';

// Obtener todas las categorías
export async function getCategories() {
    const { data, error } = await supabase
        .from('categorias')
        .select('*')
        .order('nombre');

    if (error) throw error;
    return data;
}

// Obtener todos los productos
export async function getProducts() {
    const { data, error } = await supabase
        .from('productos')
        .select(`
            *,
            categorias (
                id,
                nombre
            )
        `)
        .order('nombre');

    if (error) throw error;
    return data;
}

// Agregar un producto
export async function addProduct(product) {
    const { data, error } = await supabase
        .from('productos')
        .insert([product])
        .select()
        .single();

    if (error) throw error;
    return data;
}

// Actualizar un producto
export async function updateProduct(id, changes) {
    const { data, error } = await supabase
        .from('productos')
        .update({
            ...changes,
            actualizado_en: new Date().toISOString()
        })
        .eq('id', id)
        .select()
        .single();

    if (error) throw error;
    return data;
}

// Eliminar un producto
export async function deleteProduct(id) {
    const { error } = await supabase
        .from('productos')
        .delete()
        .eq('id', id);

    if (error) throw error;
}

// Comprobar si necesita compra
export function needsShopping(product) {
    return product.necesita_compra ||
        Number(product.cantidad) <= Number(product.stock_minimo);
}
