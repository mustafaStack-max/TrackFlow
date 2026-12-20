// resources/js/offline/sync.js — محرك المزامنة (المرحلة 2: دفعة يدوية)
/*
 * ★ نصف المرحلة 2 الثاني من docs/PWA_TASKS.md — كتابة أوفلاين للمعاملات
 * عبر Outbox مع «زامن الآن» يدويًا (متعمّد قبل الأتمتة: تشخيص السلوك
 * قبل تعريضه للأتمتة، كما تنص الخطة).
 *
 * المسار: زر «زامن الآن» → flushOutbox():
 *   1. قراءة الأوامر المعلقة بالترتيب التسلسلي.
 *   2. دفعها دفعة واحدة عبر طبقة http الموحّدة إلى مسار Inertia القائم
 *      (transactions.store) — نسخة مبسرة من عقد POST /api/sync تأتي
 *      في المرحلة 3 (المهمة 4).
 *   3. عند نجاح أمر: صف الكيان يصبح synced وحذفه من الطابور.
 *   4. عند الفشل: يبقى في الطابور بحالة retry مع مهلة تدرّجية
 *      (next_attempt_at) — لا Outbox يُفرَّغ إلا بتأكيد من الخادم
 *      (الفصل 9: الإرسال idempotent والتخزين المحلي صامد).
 *   5. أعلى عدد محاولات (MAX_ATTEMPTS) يوقف الدفع ويظهر الخطأ في
 *      الشريط — قرار المستخدم، لا حلقة صامتة.
 */
import { getDB, pendingOps, pendingCount, OP_CREATE } from './db.js';

/* http — نسخة نفس الشكل داخل offline/ بلا alias حتى يُحمّل الملف في
   اختبارات node مباشرة (البند 3.3 من خطة المهام: الدفع عبر طبقة
   الجلسة القائمة؛ alias '@' يُحل عبر Vite فقط). */
import { post as httpPost } from './httpRelay.js';

const MAX_ATTEMPTS = 5;
const BACKOFF_MS = [0, 15_000, 60_000, 5 * 60_000, 30 * 60_000];

export const SYNC_STATUS = {
    idle: 'idle',
    syncing: 'syncing',
    error: 'error',
};

/** بناء حمولة أمر المعاملة بصيغة StoreTransactionRequest الحالية */
function transactionPayload(op) {
    const p = op.payload ?? {};
    return {
        type: p.type,
        category_id: p.category_id,
        account_id: p.account_id,
        amount: p.amount,
        description: p.description ?? null,
        transaction_date: p.transaction_date,
        payment_method: p.payment_method ?? 'cash',
        notes: p.notes ?? null,
        tags: Array.isArray(p.tags) ? p.tags : [],
    };
}

/** دفع أمر واحد عبر مسار Inertia القائم — true يعني "الخادم أكّد" */
async function sendOp(op) {
    if (op.entity !== 'transactions' || op.op !== OP_CREATE) {
        /* توسيع المرحلة 3: بقية الكيانات وأوامر update/delete */
        return { applied: false, reason: 'unsupported-yet' };
    }
    const res = await httpPost(route('transactions.store'), transactionPayload(op));
    /* 422 = خطأ تحقق: البيانات نفسها فاسدة (مثل فئة محذوفة) — إبقاؤها
       في الطابور إلى الأبد عقاب بلا فائدة؛ نعلّمها خطأ نهائيًا. */
    if (res.status === 422) return { applied: false, reason: 'validation', data: res.data };
    if (!res.ok) return { applied: false, reason: `http-${res.status}` };
    return { applied: true, data: res.data };
}

/**
 * flushOutbox — الدفعة اليدوية الكاملة.
 * يعيد { pushed, failed, remaining } للعرض في الشريط.
 */
export async function flushOutbox(db = getDB()) {
    const result = { pushed: 0, failed: 0, remaining: 0 };
    const ops = await pendingOps(db);

    for (const op of ops) {
        const outcome = await sendOp(op);
        if (outcome.applied) {
            /* الصف يصبح synced — انعكاس الخادم وصل */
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
            result.pushed += 1;
        } else {
            /* تدرّج المحاولات مع مهلة — البقاء في الطابور مضمون */
            const attempts = (op.attempts ?? 0) + 1;
            if (attempts >= MAX_ATTEMPTS || outcome.reason === 'validation') {
                await db.outbox.update(op.seq, {
                    status: 'failed',
                    last_error: outcome.reason,
                    attempts,
                });
            } else {
                await db.outbox.update(op.seq, {
                    status: 'retry',
                    attempts,
                    next_attempt_at: new Date(Date.now() + BACKOFF_MS[attempts]).toISOString(),
                });
            }
            result.failed += 1;
        }
    }
    result.remaining = await pendingCount(db);
    return result;
}

/** شريط الحالة: { pending, hasFailure } — «أيقونة الحالة لا تخدع» */
export async function syncStatus(db = getDB()) {
    const pending = await pendingCount(db);
    const failed = await db.outbox.where('status').equals('failed').count();
    return { pending, failed };
}

/** مراقبة الشبكة: عودة الاتصال ترجّح الدفع — الأتمتة الكاملة في المهمة 4 */
export function onNetworkRestored(callback) {
    if (typeof window === 'undefined') return () => {};
    const handler = () => { if (navigator.onLine) callback(); };
    window.addEventListener('online', handler);
    return () => window.removeEventListener('online', handler);
}
