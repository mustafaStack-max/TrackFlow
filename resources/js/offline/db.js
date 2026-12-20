// resources/js/offline/db.js — القاعدة المحلية (Dexie) + طابور Outbox
/*
 * ★ الطبقة 2 من خطة PWA (الفصل 5) — قاعدة IndexedDB محلية تحاكي جداول
 * الخادم للكيانات الخمسة مع أعمدة تشغيل المزامنة، وطابور Outbox مستقل
 * لا يعرف نوع الكيان («سجل النوايا» الذي يمنع الفجوة بين ما تراه على
 * الشاشة وما رأى الخادم فعلاً).
 *
 * قواعد الخطة المطبقة حرفيًا:
 *  - المبالغ نصوص عشرية بدقة ثابتة (لا float — التقريب العائم طريق
 *    فروق السنتات بين الهاتف والخادم بعد كل مزامنة).
 *  - التواريخ ISO-8601 UTC، والعرض محليًا.
 *  - كل كتابة أوفلاين = خطوتان ذريتان داخل معاملة Dexie واحدة:
 *    صف الكيان بحالة pending + أمره في Outbox.
 *
 * الجداول: transactions / accounts / categories / goals / budgets
 * الأعمدة التشغيلية (مشتركة عبر مزيج sync mixin):
 *   local_status: pending | synced | conflict
 *   client_updated_at: طابع الهاتف عند آخر تعديل محلي (أساس حل التعارض)
 *   remote_updated_at: نسخة updated_at كما وصلت من الخادم آخر مرة
 *   op_id: uuid معرف العملية — مفتاح idempotency الخادمي
 */
import Dexie from 'dexie';
import { uuidv4 } from './uuid.js';

export const ENTITY_TABLES = {
    transactions: 'uuid, local_status, client_updated_at, remote_updated_at, [uuid+local_status]',
    accounts:     'uuid, local_status, client_updated_at, remote_updated_at, [uuid+local_status]',
    categories:  'uuid, local_status, client_updated_at, remote_updated_at, [uuid+local_status]',
    goals:       'uuid, local_status, client_updated_at, remote_updated_at, [uuid+local_status]',
    budgets:     'uuid, local_status, client_updated_at, remote_updated_at, [uuid+local_status]',
};

export const OUTBOX_SCHEMA = '++seq, op_id, entity, uuid, status, next_attempt_at';
export const OP_CREATE = 'create';
export const OP_UPDATE = 'update';
export const OP_DELETE = 'delete';

export class TrackFlowDB extends Dexie {
    constructor(name = 'trackflow-offline') {
        super(name);
        this.version(1).stores({
            ...ENTITY_TABLES,
            outbox: OUTBOX_SCHEMA,
            /* meta: مفاتيح مزامنة عامة (since آخر مزامنة ناجحة، device_id) */
            meta: 'key',
        });
    }
}

/* المزيج التشغيلي الموحد — أعمدة التشغيل الأربعة لكل جدول كيان */
export const syncMixin = {
    local_status: undefined,
    client_updated_at: null,
    remote_updated_at: null,
    op_id: null,
};

/* ── تطبيع القيم وفق قواعد الخطة ── */

/** المبلغ: نص عشري بدقة ثابتة — النقطة الفاصلة، بلا float إطلاقًا */
export function normalizeAmount(amount) {
    const s = String(amount ?? '0').trim();
    if (!/^-?\d+(\.\d+)?$/.test(s)) return '0.00';
    const [int, frac = ''] = s.replace('-', '').split('.');
    const sign = s.startsWith('-') ? '-' : '';
    return `${sign}${int}.${(frac + '00').slice(0, 2)}`;
}

/** التاريخ: ISO-8601 بتوقيت UTC */
export function normalizeDate(value) {
    if (!value) return null;
    const d = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(d.getTime())) return null;
    return d.toISOString();
}

/** عزل حقول الكيان من الحقول التشغيلية قبل الإرسال للخادم */
export function stripOperationalFields(row) {
    const { local_status, client_updated_at, remote_updated_at, op_id, ...entity } = row;
    return entity;
}

/* ── الكتابة الذرية: صف الكيان + أمر Outbox في معاملة واحدة ── */

/**
 * كتابة أوفلاين ذرية — قلب عقد «سجل النوايا»:
 * تحديث صف الكيان بحالة pending وإلحاق أمره في الطابور داخل
 * معاملة Dexie واحدة؛ إما كلاهما أو لا شيء.
 */
export async function writeWithOutbox(db, table, entity, op, payload) {
    const now = new Date().toISOString();
    const opId = uuidv4();

    await db.transaction('rw', db.table(table), db.outbox, async () => {
        const t = db.table(table);
        const row = {
            ...syncMixin,
            ...entity,
            local_status: 'pending',
            client_updated_at: now,
        };
        await t.put(row); // uuid هو المفتاح داخل الحمولة

        await db.outbox.put({
            seq: undefined, // auto-increment
            op_id: opId,
            entity: table,
            uuid: entity.uuid,
            op, // create | update | delete
            payload,
            status: 'waiting',
            attempts: 0,
            next_attempt_at: null,
            created_at: now,
        });
    });

    return opId;
}

/** قراءة الأوامر المعلقة مرتبة تسلسليًا — ترتيب الإرسال مضمون */
export async function pendingOps(db, limit = 50) {
    return db.outbox
        .where('status')
        .anyOf(['waiting', 'retry'])
        .and((op) => !op.next_attempt_at || op.next_attempt_at <= new Date().toISOString())
        .limit(limit)
        .toArray()
        .then((rows) => rows.sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0)));
}

/** عدّاد المعلق — لشريط الحالة «غير متزامن» (الفصل 7: لا تخدع) */
export async function pendingCount(db) {
    return db.outbox.where('status').anyOf(['waiting', 'retry']).count();
}

/* meta: since آخر مزامنة ناجحة + device_id */
export async function getMeta(db, key) {
    const row = await db.meta.get(key);
    return row ? row.value : null;
}

export async function setMeta(db, key, value) {
    await db.meta.put({ key, value });
}

/* نسخة مفردة للتطبيق — المزامنة تشاركها عبر الوحدات */
let sharedDb = null;
export function getDB() {
    if (!sharedDb) sharedDb = new TrackFlowDB();
    return sharedDb;
}
