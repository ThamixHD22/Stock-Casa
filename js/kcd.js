import { supabase } from './database.js';

const MEMBERS_KEY = 'stockcasa-kcd-members-v1';
const INVESTMENTS_KEY = 'stockcasa-kcd-investments-v1';
const KCD_STATUS_KEY = 'stockcasa-kcd-status-v1';

export const WORKING_DAYS_PER_WEEK = 6; // Lunes a Sábado (domingos no se trabaja)

let usingLocalMembers = false;
let usingLocalInvestments = false;

export const KCD_LEVELS = {
    P1: {
        label: 'P1',
        perTask: 250,
        tasksPerDay: 5,
        withdrawDay: 1, // Lunes (0=Dom, 1=Lun, 2=Mar, 3=Mie, 4=Jue, 5=Vie, 6=Sab)
        withdrawDayName: 'Lunes',
        withdrawHours: '9:30 a 17:30'
    },
    P2: {
        label: 'P2',
        perTask: 480,
        tasksPerDay: 10,
        withdrawDay: 2, // Martes
        withdrawDayName: 'Martes',
        withdrawHours: '9:30 a 17:30'
    },
    P3: {
        label: 'P3',
        perTask: 800,
        tasksPerDay: 20,
        withdrawDay: 4, // Jueves
        withdrawDayName: 'Jueves',
        withdrawHours: '9:30 a 17:30'
    }
};

const DEFAULT_MEMBERS = [
    { nombre: 'Pablo', nivel: 'P3', saldo_actual: 0, saldo_fecha: null, notas: '' },
    { nombre: 'Sandra', nivel: 'P3', saldo_actual: 0, saldo_fecha: null, notas: '' },
    { nombre: 'Gusti', nivel: 'P3', saldo_actual: 0, saldo_fecha: null, notas: '' },
    { nombre: 'Flor', nivel: 'P3', saldo_actual: 0, saldo_fecha: null, notas: '' },
    { nombre: 'Enrique', nivel: 'P3', saldo_actual: 0, saldo_fecha: null, notas: '' },
    { nombre: 'Micaela', nivel: 'P2', saldo_actual: 0, saldo_fecha: null, notas: '' },
    { nombre: 'Silverio', nivel: 'P2', saldo_actual: 0, saldo_fecha: null, notas: '' }
];

export function isKcdUsingLocal() {
    return usingLocalMembers || usingLocalInvestments;
}

function readLocal(key, fallback = []) {
    try {
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
    } catch {
        return fallback;
    }
}

function writeLocal(key, data) {
    localStorage.setItem(key, JSON.stringify(data));
}

function isTableOrPermissionError(error) {
    if (!error) return false;
    const msg = `${error.message || ''} ${error.details || ''} ${error.code || ''}`.toLowerCase();
    return (
        error.code === '42P01' ||
        error.code === 'PGRST205' ||
        error.code === '42501' ||
        msg.includes('permission denied') ||
        msg.includes('row-level security') ||
        msg.includes('does not exist') ||
        msg.includes('not found') ||
        msg.includes('could not find')
    );
}

// =====================================
// CÁLCULOS DE NIVEL Y RETIROS
// =====================================

export const KCD_WITHDRAW_FEE = 0.10; // 10% de comisión al retirar

export const KCD_WITHDRAW_TIERS = [
    3100, 12000, 32000, 60000, 200000, 500000,
    1200000, 2000000, 5000000, 10000000, 20000000
];

// Comisiones diarias por tarea de referidos (A: 5%, B: 2%, C: 1%)
export const KCD_COMMISSION_TABLE = {
    P1: { A: 77.5, B: 31, C: 15.5 },
    P2: { A: 240, B: 96, C: 48 },
    P3: { A: 800, B: 320, C: 160 },
    P4: { A: 2550, B: 1020, C: 510 },
    P5: { A: 5250, B: 2100, C: 1050 },
    P6: { A: 12250, B: 4900, C: 2450 },
    P7: { A: 25000, B: 10000, C: 5000 },
    P8: { A: 51000, B: 20400, C: 10200 },
    P9: { A: 100000, B: 40000, C: 20000 }
};

export function getMaxWithdrawableTier(balance) {
    const bal = Number(balance) || 0;
    let best = 0;
    for (const tier of KCD_WITHDRAW_TIERS) {
        if (bal >= tier) best = tier;
        else break;
    }
    const nextTier = KCD_WITHDRAW_TIERS.find(t => t > bal) || null;
    return {
        tier: best,
        net: best * (1 - KCD_WITHDRAW_FEE),
        nextTier,
        missingForNext: nextTier ? Math.max(0, nextTier - bal) : 0
    };
}

/**
 * Calcula la comisión diaria (A=5%, B=2%, C=1%) que recibe un miembro
 * según los referidos en el equipo + comisión extra manual.
 */
export function getMemberCommissionBreakdown(member, allMembers) {
    const byName = new Map(
        allMembers.map(m => [m.nombre.trim().toLowerCase(), m])
    );
    const targetName = member.nombre.trim().toLowerCase();

    const directA = allMembers.filter(
        m => (m.referido_por || '').trim().toLowerCase() === targetName
    );

    const directB = [];
    directA.forEach(a => {
        const aName = a.nombre.trim().toLowerCase();
        allMembers.forEach(m => {
            if ((m.referido_por || '').trim().toLowerCase() === aName) {
                directB.push(m);
            }
        });
    });

    const directC = [];
    directB.forEach(b => {
        const bName = b.nombre.trim().toLowerCase();
        allMembers.forEach(m => {
            if ((m.referido_por || '').trim().toLowerCase() === bName) {
                directC.push(m);
            }
        });
    });

    const sumA = directA.reduce((s, m) => s + (KCD_COMMISSION_TABLE[m.nivel]?.A || 0), 0);
    const sumB = directB.reduce((s, m) => s + (KCD_COMMISSION_TABLE[m.nivel]?.B || 0), 0);
    const sumC = directC.reduce((s, m) => s + (KCD_COMMISSION_TABLE[m.nivel]?.C || 0), 0);
    const extra = Number(member.comision_extra) || 0;

    return {
        countA: directA.length,
        countB: directB.length,
        countC: directC.length,
        sumA,
        sumB,
        sumC,
        extra,
        total: sumA + sumB + sumC + extra
    };
}

export function getNetAfterFee(amount) {
    return (Number(amount) || 0) * (1 - KCD_WITHDRAW_FEE);
}

export function getKcdStatusConfig() {
    const def = { maintenance: false, maintenanceDates: [], holidays: [] };
    const stored = readLocal(KCD_STATUS_KEY, def);
    return {
        maintenance: Boolean(stored?.maintenance),
        maintenanceDates: Array.isArray(stored?.maintenanceDates) ? stored.maintenanceDates : [],
        holidays: Array.isArray(stored?.holidays) ? stored.holidays : []
    };
}

export function saveKcdStatusConfig(config) {
    writeLocal(KCD_STATUS_KEY, config);
}

export function isNonWorkingDate(dateObj, config = getKcdStatusConfig()) {
    if (dateObj.getDay() === 0) return true; // Domingo
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    const d = String(dateObj.getDate()).padStart(2, '0');
    const iso = `${y}-${m}-${d}`;
    if (config.holidays.some(h => h.fecha === iso)) return true;
    if (config.maintenanceDates.includes(iso)) return true;
    if (iso === getTodayIso() && config.maintenance) return true;
    return false;
}

/**
 * Cuenta cuántos días laborables hubo entre (fromIso + 1 día) y hasta todayIso inclusive.
 */
export function countWorkingDaysBetween(fromIso, toIso = getTodayIso()) {
    if (!fromIso || fromIso >= toIso) return 0;
    const config = getKcdStatusConfig();
    const [fy, fm, fd] = fromIso.split('-').map(Number);
    const [ty, tm, td] = toIso.split('-').map(Number);

    const cursor = new Date(fy, fm - 1, fd + 1);
    const end = new Date(ty, tm - 1, td);
    let count = 0;
    let safety = 0;

    while (cursor <= end && safety < 366) {
        if (!isNonWorkingDate(cursor, config)) {
            count++;
        }
        cursor.setDate(cursor.getDate() + 1);
        safety++;
    }
    return count;
}

/**
 * Calcula cuánto sumará el próximo día laborable después de las 00:00.
 */
export function getNextMidnightProjection(nivel, commissionDaily = 0) {
    const config = getKcdStatusConfig();
    const now = new Date();
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const isTomorrowWorking = !isNonWorkingDate(tomorrow, config);
    const daily = getDailyIncome(nivel) + (Number(commissionDaily) || 0);
    return {
        isTomorrowWorking,
        amount: isTomorrowWorking ? daily : 0,
        label: isTomorrowWorking
            ? `A las 00:00 suma +${daily.toLocaleString('es-AR')}`
            : 'Mañana no suma (domingo/feriado)'
    };
}

export const MEMBER_ACCENTS = [
    { hex: '#38bdf8', bg: 'rgba(56, 189, 248, 0.06)', border: 'rgba(56, 189, 248, 0.28)' },
    { hex: '#fbbf24', bg: 'rgba(251, 191, 36, 0.06)', border: 'rgba(251, 191, 36, 0.28)' },
    { hex: '#2dd4bf', bg: 'rgba(45, 212, 191, 0.06)', border: 'rgba(45, 212, 191, 0.28)' },
    { hex: '#818cf8', bg: 'rgba(129, 140, 248, 0.06)', border: 'rgba(129, 140, 248, 0.28)' },
    { hex: '#fb923c', bg: 'rgba(251, 146, 60, 0.06)', border: 'rgba(251, 146, 60, 0.28)' }
];

const NAMED_MEMBER_ACCENTS = {
    pablo: { hex: '#e4e4e7', bg: 'rgba(244, 244, 245, 0.07)', border: 'rgba(244, 244, 245, 0.34)' },      // Blanco
    gusti: { hex: '#f87171', bg: 'rgba(248, 113, 113, 0.08)', border: 'rgba(248, 113, 113, 0.36)' },    // Rojo
    gustavo: { hex: '#f87171', bg: 'rgba(248, 113, 113, 0.08)', border: 'rgba(248, 113, 113, 0.36)' },  // Rojo
    sandra: { hex: '#f472b6', bg: 'rgba(244, 114, 182, 0.08)', border: 'rgba(244, 114, 182, 0.36)' },   // Rosa
    flor: { hex: '#16a34a', bg: 'rgba(21, 128, 61, 0.13)', border: 'rgba(22, 163, 74, 0.40)' },        // Verde oscuro
    florencia: { hex: '#16a34a', bg: 'rgba(21, 128, 61, 0.13)', border: 'rgba(22, 163, 74, 0.40)' },   // Verde oscuro
    micaela: { hex: '#a855f7', bg: 'rgba(168, 85, 247, 0.08)', border: 'rgba(168, 85, 247, 0.36)' }    // Morado
};

export function getMemberAccent(index, name = '') {
    const key = String(name || '').trim().toLowerCase();
    if (key && NAMED_MEMBER_ACCENTS[key]) {
        return NAMED_MEMBER_ACCENTS[key];
    }
    for (const [prefix, accent] of Object.entries(NAMED_MEMBER_ACCENTS)) {
        if (key && key.startsWith(prefix)) return accent;
    }
    return MEMBER_ACCENTS[Math.abs(index) % MEMBER_ACCENTS.length];
}

export function getMemberAccentByName(name, membersList = []) {
    const key = String(name || '').trim().toLowerCase();
    if (!key) return null;
    const idx = membersList.findIndex(m => m.nombre.trim().toLowerCase() === key);
    return getMemberAccent(idx >= 0 ? idx : 0, key);
}

export function sortKcdMembers(members) {
    const priority = name => {
        const n = String(name || '').trim().toLowerCase();
        if (n === 'pablo' || n.startsWith('pablo ')) return 0;
        if (n === 'gusti' || n === 'gustavo' || n.startsWith('gustav')) return 1;
        return 2;
    };
    return [...members].sort((a, b) => {
        const pa = priority(a.nombre);
        const pb = priority(b.nombre);
        if (pa !== pb) return pa - pb;
        if (a.nivel !== b.nivel) return b.nivel.localeCompare(a.nivel);
        return a.nombre.localeCompare(b.nombre, 'es');
    });
}

/**
 * Calcula la proyección de retiro para un día específico (ej. 2=Martes para P2, 4=Jueves para P3),
 * incluyendo saldo actual, días laborables hasta esa fecha e inversiones que vencen antes o ese día.
 */
export function getWithdrawalProjection(targetDow, targetNivel, members, investments) {
    const now = new Date();
    const todayDow = now.getDay();
    const daysUntil = (targetDow - todayDow + 7) % 7;
    const targetDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysUntil);

    const ty = targetDate.getFullYear();
    const tm = String(targetDate.getMonth() + 1).padStart(2, '0');
    const td = String(targetDate.getDate()).padStart(2, '0');
    const targetIso = `${ty}-${tm}-${td}`;
    const todayIso = getTodayIso();

    const workingDaysUntil = countWorkingDaysBetween(todayIso, targetIso);
    const dateLabel = targetDate.toLocaleDateString('es-AR', {
        weekday: 'long',
        day: '2-digit',
        month: '2-digit'
    });

    const filteredMembers = members.filter(m => m.nivel === targetNivel);
    let totalTierGross = 0;
    let totalTierNet = 0;
    let totalProjectedBalance = 0;

    const rows = filteredMembers.map(member => {
        const comm = getMemberCommissionBreakdown(member, members).total;
        const dailyIncome = getDailyIncome(member.nivel) + comm;
        const futureDailyGain = workingDaysUntil * dailyIncome;
        const currentBalance = Number(member.saldo_actual) || 0;

        const maturingInvs = investments.filter(inv => {
            if (inv.estado === 'cobrada') return false;
            if ((inv.titular || '').trim().toLowerCase() !== member.nombre.trim().toLowerCase()) return false;
            const calc = calculateInvestment(inv.monto, inv.plazo_dias, inv.rendimiento_diario, inv.fecha_inicio);
            return calc.payoutDateStr && calc.payoutDateStr <= targetIso;
        });

        const maturingSum = maturingInvs.reduce((sum, inv) => {
            const calc = calculateInvestment(inv.monto, inv.plazo_dias, inv.rendimiento_diario, inv.fecha_inicio);
            return sum + calc.totalReturn;
        }, 0);

        const projectedBalance = currentBalance + futureDailyGain + maturingSum;
        const tierInfo = getMaxWithdrawableTier(projectedBalance);

        totalProjectedBalance += projectedBalance;
        totalTierGross += tierInfo.tier;
        totalTierNet += tierInfo.net;

        return {
            member,
            currentBalance,
            futureDailyGain,
            maturingSum,
            maturingCount: maturingInvs.length,
            projectedBalance,
            tier: tierInfo.tier,
            net: tierInfo.net
        };
    });

    return {
        targetIso,
        dateLabel,
        daysUntil,
        workingDaysUntil,
        rows,
        totalProjectedBalance,
        totalTierGross,
        totalTierNet
    };
}

export function getTodayIso() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

export function getTodayWorkStatus() {
    const now = new Date();
    const config = getKcdStatusConfig();
    const todayIso = getTodayIso();

    if (config.maintenance) {
        return { isWorkingDay: false, reason: 'Mantenimiento en la app', icon: '🔧' };
    }
    if (now.getDay() === 0) {
        return { isWorkingDay: false, reason: 'Domingo (no se trabaja)', icon: '☀️' };
    }
    const holiday = config.holidays.find(h => h.fecha === todayIso);
    if (holiday) {
        return {
            isWorkingDay: false,
            reason: `Feriado${holiday.motivo ? `: ${holiday.motivo}` : ''} (no se trabaja)`,
            icon: '📅'
        };
    }
    return { isWorkingDay: true, reason: 'Día laboral activo', icon: '⚡' };
}

export function getCurrentWeekHolidaysCount() {
    const config = getKcdStatusConfig();
    if (!config.holidays.length) return 0;

    const now = new Date();
    const day = now.getDay();
    const diffToMonday = day === 0 ? -6 : 1 - day;
    const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diffToMonday);
    const saturday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 5);

    const toIso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const minIso = toIso(monday);
    const maxIso = toIso(saturday);

    return config.holidays.filter(h => h.fecha >= minIso && h.fecha <= maxIso).length;
}

export function getLevelInfo(nivel) {
    return KCD_LEVELS[nivel] || KCD_LEVELS.P2;
}

export function getDailyIncome(nivel) {
    const info = getLevelInfo(nivel);
    return info.perTask * info.tasksPerDay;
}

export function getNextWithdrawInfo(nivel) {
    const info = getLevelInfo(nivel);
    const now = new Date();
    const todayDow = now.getDay();
    const targetDow = info.withdrawDay;

    let daysUntil = (targetDow - todayDow + 7) % 7;

    const targetDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysUntil);
    const dateLabel = targetDate.toLocaleDateString('es-AR', {
        day: '2-digit',
        month: '2-digit'
    });

    const currentMinutes = now.getHours() * 60 + now.getMinutes();
    const openMinutes = 9 * 60 + 30;
    const closeMinutes = 17 * 60 + 30;

    if (daysUntil === 0) {
        const isOpenNow = currentMinutes >= openMinutes && currentMinutes <= closeMinutes;
        const isBeforeOpen = currentMinutes < openMinutes;
        return {
            isToday: true,
            isOpenNow,
            daysUntil: 0,
            badgeText: isOpenNow
                ? `RETIRO ABIERTO HOY · ${info.withdrawHours}`
                : (isBeforeOpen
                    ? `RETIRO HOY · ${info.withdrawHours}`
                    : `Hoy ${info.withdrawDayName} (cerró 17:30)`),
            subText: `${info.withdrawDayName} ${dateLabel}`
        };
    }

    const dayWord = daysUntil === 1 ? 'Mañana' : `En ${daysUntil} días`;
    return {
        isToday: false,
        isOpenNow: false,
        daysUntil,
        badgeText: `${dayWord} · ${info.withdrawDayName} ${dateLabel}`,
        subText: info.withdrawHours
    };
}

// =====================================
// CÁLCULOS DE FONDOS DE INVERSIÓN
// =====================================

/**
 * Calcula fecha de cobro (fecha_inicio + plazo + 1 día),
 * ganancia diaria, ganancia total y monto total a recibir.
 */
export function calculateInvestment(capital, days, dailyRatePct, startDateStr) {
    const cap = Number(capital) || 0;
    const plazo = Math.max(1, parseInt(days, 10) || 1);
    const rate = Number(dailyRatePct) || 0;

    const dailyGain = cap * (rate / 100);
    const totalGain = dailyGain * plazo;
    const totalReturn = cap + totalGain;

    let payoutDateStr = '';
    let payoutDateFormatted = '—';
    let daysRemaining = plazo + 1;
    let progressPct = 0;
    let isReady = false;

    if (startDateStr) {
        const [y, m, d] = startDateStr.split('-').map(Number);
        const start = new Date(y, m - 1, d);
        // Regla: fecha_inicio + plazo + 1 día
        const payout = new Date(y, m - 1, d + plazo + 1);

        const py = payout.getFullYear();
        const pm = String(payout.getMonth() + 1).padStart(2, '0');
        const pd = String(payout.getDate()).padStart(2, '0');
        payoutDateStr = `${py}-${pm}-${pd}`;
        payoutDateFormatted = payout.toLocaleDateString('es-AR', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric'
        });

        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const totalSpanDays = plazo + 1;
        const elapsedDays = Math.max(0, Math.round((today - start) / (1000 * 60 * 60 * 24)));
        daysRemaining = Math.round((payout - today) / (1000 * 60 * 60 * 24));
        progressPct = Math.min(100, Math.max(0, Math.round((elapsedDays / totalSpanDays) * 100)));
        isReady = daysRemaining <= 0;
    }

    return {
        capital: cap,
        plazo,
        rate,
        dailyGain,
        totalGain,
        totalReturn,
        payoutDateStr,
        payoutDateFormatted,
        daysRemaining,
        progressPct,
        isReady
    };
}

// =====================================
// CRUD MIEMBROS KCD
// =====================================

export async function getKcdMembers() {
    const { data, error } = await supabase
        .from('kcd_miembros')
        .select('*')
        .order('nivel', { ascending: false })
        .order('nombre', { ascending: true });

    if (error) {
        if (isTableOrPermissionError(error)) {
            usingLocalMembers = true;
            let local = readLocal(MEMBERS_KEY, null);
            if (!local) {
                local = DEFAULT_MEMBERS.map((m, idx) => ({
                    ...m,
                    id: Date.now() + idx,
                    creado_en: new Date().toISOString()
                }));
                writeLocal(MEMBERS_KEY, local);
            }
            return local;
        }
        throw error;
    }

    usingLocalMembers = false;

    // Si la tabla existe en Supabase pero está vacía, sembrar los miembros iniciales una sola vez
    if (!data || data.length === 0) {
        const seeded = [];
        for (const m of DEFAULT_MEMBERS) {
            try {
                const inserted = await addKcdMember(m);
                seeded.push(inserted);
            } catch {
                // ignorar si falla alguno
            }
        }
        return seeded;
    }

    return data;
}

export async function addKcdMember(member) {
    if (usingLocalMembers) {
        const all = readLocal(MEMBERS_KEY, []);
        const created = {
            ...member,
            id: Date.now() + Math.floor(Math.random() * 1000),
            creado_en: new Date().toISOString()
        };
        all.push(created);
        writeLocal(MEMBERS_KEY, all);
        return created;
    }

    const { data, error } = await supabase
        .from('kcd_miembros')
        .insert([member])
        .select()
        .single();

    if (error) {
        if (isTableOrPermissionError(error)) {
            usingLocalMembers = true;
            return addKcdMember(member);
        }
        throw error;
    }

    return data;
}

export async function updateKcdMember(id, changes) {
    if (usingLocalMembers) {
        const all = readLocal(MEMBERS_KEY, []);
        const idx = all.findIndex(m => Number(m.id) === Number(id));
        if (idx === -1) throw new Error('Miembro no encontrado');
        all[idx] = { ...all[idx], ...changes };
        writeLocal(MEMBERS_KEY, all);
        return all[idx];
    }

    const { data, error } = await supabase
        .from('kcd_miembros')
        .update(changes)
        .eq('id', id)
        .select()
        .single();

    if (error) {
        if (isTableOrPermissionError(error)) {
            usingLocalMembers = true;
            return updateKcdMember(id, changes);
        }
        throw error;
    }

    return data;
}

export async function deleteKcdMember(id) {
    if (usingLocalMembers) {
        const all = readLocal(MEMBERS_KEY, []).filter(m => Number(m.id) !== Number(id));
        writeLocal(MEMBERS_KEY, all);
        return;
    }

    const { error } = await supabase
        .from('kcd_miembros')
        .delete()
        .eq('id', id);

    if (error) {
        if (isTableOrPermissionError(error)) {
            usingLocalMembers = true;
            return deleteKcdMember(id);
        }
        throw error;
    }
}

// =====================================
// CRUD FONDOS DE INVERSIÓN KCD
// =====================================

export async function getKcdInvestments() {
    const { data, error } = await supabase
        .from('kcd_inversiones')
        .select('*')
        .order('fecha_inicio', { ascending: false });

    if (error) {
        if (isTableOrPermissionError(error)) {
            usingLocalInvestments = true;
            return readLocal(INVESTMENTS_KEY, []);
        }
        throw error;
    }

    usingLocalInvestments = false;
    return data || [];
}

export async function addKcdInvestment(inv) {
    if (usingLocalInvestments) {
        const all = readLocal(INVESTMENTS_KEY, []);
        const created = {
            ...inv,
            id: Date.now() + Math.floor(Math.random() * 1000),
            creado_en: new Date().toISOString()
        };
        all.unshift(created);
        writeLocal(INVESTMENTS_KEY, all);
        return created;
    }

    const { data, error } = await supabase
        .from('kcd_inversiones')
        .insert([inv])
        .select()
        .single();

    if (error) {
        if (isTableOrPermissionError(error)) {
            usingLocalInvestments = true;
            return addKcdInvestment(inv);
        }
        throw error;
    }

    return data;
}

export async function updateKcdInvestment(id, changes) {
    if (usingLocalInvestments) {
        const all = readLocal(INVESTMENTS_KEY, []);
        const idx = all.findIndex(item => Number(item.id) === Number(id));
        if (idx === -1) throw new Error('Inversión no encontrada');
        all[idx] = { ...all[idx], ...changes };
        writeLocal(INVESTMENTS_KEY, all);
        return all[idx];
    }

    const { data, error } = await supabase
        .from('kcd_inversiones')
        .update(changes)
        .eq('id', id)
        .select()
        .single();

    if (error) {
        if (isTableOrPermissionError(error)) {
            usingLocalInvestments = true;
            return updateKcdInvestment(id, changes);
        }
        throw error;
    }

    return data;
}

export async function deleteKcdInvestment(id) {
    if (usingLocalInvestments) {
        const all = readLocal(INVESTMENTS_KEY, []).filter(item => Number(item.id) !== Number(id));
        writeLocal(INVESTMENTS_KEY, all);
        return;
    }

    const { error } = await supabase
        .from('kcd_inversiones')
        .delete()
        .eq('id', id);

    if (error) {
        if (isTableOrPermissionError(error)) {
            usingLocalInvestments = true;
            return deleteKcdInvestment(id);
        }
        throw error;
    }
}

export const KCD_SQL = `CREATE TABLE IF NOT EXISTS public.kcd_miembros (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    nombre TEXT NOT NULL,
    nivel TEXT NOT NULL DEFAULT 'P2',
    saldo_actual NUMERIC(12, 2) NOT NULL DEFAULT 0,
    saldo_fecha DATE DEFAULT CURRENT_DATE,
    referido_por TEXT DEFAULT '',
    comision_extra NUMERIC(12, 2) NOT NULL DEFAULT 0,
    notas TEXT DEFAULT '',
    creado_en TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.kcd_miembros ADD COLUMN IF NOT EXISTS saldo_actual NUMERIC(12, 2) NOT NULL DEFAULT 0;
ALTER TABLE public.kcd_miembros ADD COLUMN IF NOT EXISTS saldo_fecha DATE DEFAULT CURRENT_DATE;
ALTER TABLE public.kcd_miembros ADD COLUMN IF NOT EXISTS referido_por TEXT DEFAULT '';
ALTER TABLE public.kcd_miembros ADD COLUMN IF NOT EXISTS comision_extra NUMERIC(12, 2) NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS public.kcd_inversiones (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    nombre TEXT NOT NULL,
    titular TEXT DEFAULT '',
    monto NUMERIC(12, 2) NOT NULL DEFAULT 0,
    plazo_dias INTEGER NOT NULL DEFAULT 1,
    rendimiento_diario NUMERIC(8, 4) NOT NULL DEFAULT 0,
    fecha_inicio DATE NOT NULL,
    estado TEXT NOT NULL DEFAULT 'activa',
    notas TEXT DEFAULT '',
    creado_en TIMESTAMPTZ DEFAULT NOW()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.kcd_miembros TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.kcd_miembros_id_seq TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.kcd_inversiones TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.kcd_inversiones_id_seq TO authenticated;

ALTER TABLE public.kcd_miembros ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kcd_inversiones ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Usuarios autenticados gestionan kcd_miembros" ON public.kcd_miembros;
CREATE POLICY "Usuarios autenticados gestionan kcd_miembros"
ON public.kcd_miembros FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Usuarios autenticados gestionan kcd_inversiones" ON public.kcd_inversiones;
CREATE POLICY "Usuarios autenticados gestionan kcd_inversiones"
ON public.kcd_inversiones FOR ALL TO authenticated USING (true) WITH CHECK (true);`;
