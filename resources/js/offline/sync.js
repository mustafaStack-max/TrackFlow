// resources/js/offline/sync.js — محرك المزامنة (المرحلة 3: /api/sync)
/*
 * ★ المرحلة 3 من docs/PWA_TASKS.md — المزامنة عبر واجهة الخادم الواحدة
 * POST /api/sync بتوكن Sanctum بقدرة sync (لا كوكي الجلسة المنتهية)،
 * مع Background Sync: كل كتابة أوفلاين تسجّل وسم 'trackflow-sync' في
 * المتصفح فيستيقظ العامل عند عودة الشبكة ويبوشر الطابور دون تدخل.
 *
 * التسلسل:
 *   1. ensureSyncToken(): توكن شخصي يُصدر عبر جلسة الويب ويخزن في meta
 *      للقاعدة المحلية — واحد نظيف دائمًا (القديم يُسقط عند الإصدار).
 *   2. flushOutbox(): دفعة واحدة ثنائية الاتجاه — الطلب يحمل كل أوامر
 *      الطابور، الرد يحمل الأحكام + changes منذ آخر مزامنة.
 *   3. applied / skipped-duplicate يفرغان الأمر؛ conflict يبقى معلمًا
 *      لشاشة التعارضات؛ فشل الشبكة يبقي الطابور بمهلة تدرّجية.
 *   4. على 401 (توكن منتهي): إعادة إصدار التوكن ثم إعادة المحاولة مرة
 *      واحدة — رسالة «أعد تسجيل الدخول» تبقى السقوط الأخير.
 */
import { getDB, pendingOps, pendingCount, OP_CREATE } from './db.js';
import { getMeta, setMeta } from './db.js';
import { uuidv4 } from './uuid.js';

const MAX_ATTEMPTS = 5;
const BACKOFF_MS = [0, 15_000, 60_000, 5 * 60_000, 30 * 60_000];
const SYNC_TAG = 'trackflow-sync';

export const SYNC_STATUS = { idle: 'idle', syncing: 'syncing', error: 'error' };

/* ── توكن المزامنة (قدرة sync حصرًا — الفصل 7) ── */

async function ensureSyncToken(db, csrfFetch) {
    const existing = await getMeta(db, 'sync_token');
    if (existing) return existing;

    /* الإصدار عبر جلسة الويب: CSRF + كوكيز — ثم يعيش مستقلًا */
    const res = await csrfFetch('/api/sync/token');
    if (!res.ok || !res.data?.token) {
        throw Object.assign(new Error('token-issue-failed'), { status: res.status });
    }
    await setMeta(db, 'sync_token', res.data.token);
    await setMeta(db, 'sync_token_expires_at', res.data.expires_at ?? null);
    return res.data.token;
}

/* ── تسجيل Background Sync — يستيقظ العامل عند عودة الشبكة ── */

export async function registerBackgroundSync() {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    try {
        const reg = await navigator.serviceWorker.ready;
        /* sync متاح؟ كروم/أندرويد أصيل؛ غير المتاح — السقوط: حدث online
           وفتح التطبيق يدفعان أيضًا (لا سيناريو بلا مسار استيقاظ) */
        if ('sync' in reg) {
            await reg.sync.register(SYNC_TAG);
        }
    } catch { /* تسجيل فشل — الدفع التفاعلي يغطي */ }
}

/* ── استيقاظ الصفحة من العامل (رسائل FLUSH/NEED_TOKEN) ── */

export function listenWorkerMessages({ onFlush, onNeedToken } = {}) {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return () => {};
    const handler = (event) => {
        const t = event.data?.type;
        if (t === 'FLUSH_OUTBOX' && onFlush) onFlush();
        if (t === 'NEED_SYNC_TOKEN' && onNeedToken) onNeedToken();
    };
    navigator.serviceWorker.addEventListener('message', handler);
    return () => navigator.serviceWorker.removeEventListener('message', handler);
}

/* ── الدفعة الكاملة عبر /api/sync ── */

async function postSync(db, token, csrfFetch) {
    const ops = await pendingOps(db);
    if (ops.length === 0) return { pushed: 0, failed: 0, remaining: 0 };

    const body = {
        device_id: (await getMeta(db, 'device_id')) ?? null,
        since: (await getMeta(db, 'since')) ?? null,
        ops: ops.map((op) => ({
            op_id: op.op_id,
            entity: op.entity,
            uuid: op.uuid,
            op: op.op,
            payload: op.payload,
        })),
    };

    const res = await fetch('/api/sync', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Accept': 'application/json',
            'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify(body),
    });

    if (!res.ok) {
        const err = Object.assign(new Error(`http-${res.status}`), { status: res.status });
        throw err;
    }
    const data = await res.json();

    /* تطبيق الأحكام على القاعدة المحلية */
    let pushed = 0;
    for (const verdict of data.verdicts ?? []) {
        const op = ops.find((o) => o.op_id === verdict.op_id);
        if (!op) continue;
        if (verdict.verdict === 'applied' || verdict.verdict === 'skipped-duplicate') {
            await db.transaction('rw', db.table(op.entity), db.outbox, async () => {
                const row = await db.table(op.entity).get(op.uuid);
                if (row) {
                    await db.table(op.entity).put({
                        ...row,
                        local_status: 'synced',
                        remote_updated_at: new Date().toISOString(),
                    });
                }
                await db.outbox.delete(op.seq);
            });
            pushed += 1;
        } else {
            /* conflict: يبقى في الطابور معلمًا لحل المستخدم */
            await db.outbox.update(op.seq, {
                status: 'failed',
                last_error: verdict.reason ?? 'conflict',
            });
        }
    }

    /* since للدفعة القادمة — تقدم زمن الخادم لا ساعة الهاتف */
    if (data.server_time) {
        await setMeta(db, 'since', data.server_time);
    }
    /* changes: تحديث القراءة المحلية عند توفرها (تعبئة من الخادم) */
    if (data.changes) {
        await applyChanges(db, data.changes);
    }

    return { pushed, failed: 0, remaining: await pendingCount(db) };
}

/** تطبيق تغييرات الخادم على القراءة المحلية (stale-while-revalidate) */
async function applyChanges(db, changes) {
    for (const [entity, rows] of Object.entries(changes)) {
        if (!Array.isArray(rows) || !db.table(entity)) continue;
        for (const row of rows) {
            const existing = await db.table(entity).get(row.uuid);
            /* صف محلي pending؟ لا نطحن نية المستخدم غير المدفوعة —
               هو أصل التغيير حتى يُحكم عليه في /api/sync */
            if (existing?.local_status === 'pending') continue;
            await db.table(entity).put({
                ...row,
                local_status: 'synced',
                remote_updated_at: row.updated_at ?? new Date().toISOString(),
            });
        }
    }
}

/**
 * flushOutbox — الدفعة الكاملة عبر /api/sync.
 * csrfFetch: دالة جلسة-الويب (زر «زامن الآن»): لإصدار التوكن فقط.
 */
export async function flushOutbox(db = getDB(), csrfFetch = defaultCsrfFetch) {
    const result = { pushed: 0, failed: 0, remaining: 0 };
    try {
        const token = await ensureSyncToken(db, csrfFetch);
        const res = await postSync(db, token, csrfFetch);
        return res;
    } catch (err) {
        if (err.status === 401) {
            /* توكن منتهي — إعادة إصدار مرة واحدة ثم محاولة أخيرة */
            await setMeta(db, 'sync_token', null);
            try {
                const token = await ensureSyncToken(db, csrfFetch);
                return await postSync(db, token, csrfFetch);
            } catch (err2) {
                result.failed = await pendingCount(db);
                result.remaining = result.failed;
                result.reason = 'reauth-failed';
                return result;
            }
        }
        /* فشل مؤقت: مهلة تدرّجية على الأوامر — الطابور لا يُفرَّغ إلا
           بتأكيد الخادم (الفصل 9) */
        const ops = await pendingOps(db);
        for (const op of ops) {
            const attempts = (op.attempts ?? 0) + 1;
            if (attempts >= MAX_ATTEMPTS) {
                await db.outbox.update(op.seq, { status: 'failed', attempts, last_error: String(err.message ?? err) });
            } else {
                await db.outbox.update(op.seq, {
                    status: 'retry',
                    attempts,
                    next_attempt_at: new Date(Date.now() + BACKOFF_MS[attempts]).toISOString(),
                });
            }
        }
        result.failed = ops.length;
        result.remaining = await pendingCount(db);
        result.reason = err.message ?? 'network';
        return result;
    }
}

/* إصدار التوكن عبر جلسة الويب — نفس شكل طبقة http الموحّدة */
async function defaultCsrfFetch(url) {
    const headers = {
        'Accept': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        ...(await csrfHeaders()),
    };
    try {
        const res = await fetch(url, { headers, credentials: 'same-origin' });
        const data = await res.json().catch(() => null);
        return { ok: res.ok, status: res.status, data };
    } catch {
        return { ok: false, status: 0, data: null };
    }
}

async function csrfHeaders() {
    if (typeof document === 'undefined') return {};
    const meta = document.querySelector('meta[name="csrf-token"]');
    if (!meta) return {};
    const token = meta.getAttribute('content');
    return token ? { 'X-XSRF-TOKEN': token } : {};
}

/** شريط الحالة: { pending, failed } — «أيقونة الحالة لا تخدع» */
export async function syncStatus(db = getDB()) {
    const pending = await pendingCount(db);
    const failed = await db.outbox.where('status').equals('failed').count();
    return { pending, failed };
}

/** عودة الشبكة ترجّح الدفع — مزدوج مع Background Sync في العامل */
export function onNetworkRestored(callback) {
    if (typeof window === 'undefined') return () => {};
    const handler = () => { if (navigator.onLine) callback(); };
    window.addEventListener('online', handler);
    return () => window.removeEventListener('online', handler);
}
