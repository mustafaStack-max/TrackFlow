// resources/js/offline/transactionWriter.js — كتابة المعاملة أوفلاين أولًا
/*
 * ★ المرحلة 2 من الخطة: كل كتابة تمر عبر Outbox — مسار واحد موحد.
 * الواجهة تستدعي createTransactionOffline():
 *   - متصل: يكتب محليًا pending ثم يتركه للدفع (زر «زامن الآن» أو
 *     الأتمتة لاحقًا) — سلوك موحد لا مسارين.
 *   - أوفلاين: نفس المسار تمامًا — هذا جوهر الخطة.
 * بعد نجاح الدفع يصل refresh عبر Inertia فيعيد الخادم عرض الحقيقة.
 */
import { getDB, writeWithOutbox, OP_CREATE, normalizeAmount, normalizeDate } from './db.js';
import { uuidv4 } from './uuid.js';

/**
 * createTransactionOffline(formData) — يكتب معاملة جديدة في القاعدة
 * المحلية + أمرها في Outbox ذريًا. يعيد uuid الصف (مفتاح العميل-الخادم).
 * formData: نفس حقول نموذج Transactions.jsx بعد تطبيع الواجهة.
 */
export async function createTransactionOffline(formData) {
    const db = getDB();
    const uuid = uuidv4();

    const entity = {
        uuid,
        type: formData.type,
        category_id: formData.category_id ? Number(formData.category_id) : null,
        account_id: formData.account_id ? Number(formData.account_id) : null,
        /* قاعدة الفصل 5: المبلغ نص عشري بدقة ثابتة */
        amount: normalizeAmount(formData.amount),
        description: formData.description ?? null,
        /* التاريخ ISO-8601 UTC (النموذج يعطي قيمة datetime-local) */
        transaction_date: normalizeDate(formData.transaction_date),
        payment_method: formData.payment_method ?? 'cash',
        notes: formData.notes || null,
        receipt_url: formData.receipt_url || null,
        location: formData.location || null,
        tags: Array.isArray(formData.tags) ? formData.tags : [],
    };

    await writeWithOutbox(
        db,
        'transactions',
        entity,
        OP_CREATE,
        /* الحمولة بصيغة StoreTransactionRequest الحالية — الدفع
           المباشر في المهمة 3، وعقد /api/sync الكامل في المهمة 4 */
        { ...entity },
    );

    return uuid;
}
