
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

// Datos de conexión de Supabase
const SUPABASE_URL = 'PEGAR_AQUI_TU_URL';
const SUPABASE_PUBLISHABLE_KEY = 'PEGAR_AQUI_TU_CLAVE_PUBLICABLE';

// Crear conexión
export const supabase = createClient(
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY
);
