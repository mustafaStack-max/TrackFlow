// resources/js/pwa/sw-sync.js — كود يُدمج في Service Worker (Background Sync)
/*
 * ★ المزامنة الخلفية — الفصل 4 (الطبقة 3) والفصل 9 من خطة PWA.
 *
 * العامل يستيقظ بإشارة «عودة الشبكة» (sync event من Background Sync API)
 * فيبوشر طابور Outbox دون تدخل المستخدم. والمسار الحاسم — الواجهة تسجّل
 * الوسم 'trackflow-sync' عند كل كتابة أوفلاين (sync.register)، والحدث
 * يصل العامل حتى لو أُغلقت الصفحات.
 *
 * ملاحظة البيئة: كروم أندرويد يدعم Background Sync أصيلًا؛ حيث لا يتوفر
 * يبقى السقوط الآمن: المزامنة تدفع أيضًا عند فتح التطبيق وعند حدث online
 * (بؤرة الدفع في sync.js) — فلا سيناريو بلا مسار استيقاظ.
 *
 * الدفع من داخل العامل يقرأ الطابور من IndexedDB مباشرة ويصوّبه إلى
 * /api/sync بتوكن Sanctum المخزن في meta — لا كوكيز (الفصل 7).
 */

self.addEventListener('sync', (event) => {
    if (event.tag === 'trackflow-sync') {
        event.waitUntil(flushOutboxFromSW());
    }
});

async function flushOutboxFromSW() {
    /* Dexie يعمل داخل العامل — نفس الوحدات، المصدر واحد */
    const { getDB, pendingOps, pendingCount } = await import('/build/assets/offline-db.js')
        .catch(() => ({}));

    if (!getDB) {
        /* الأصول بأسماء مبنية تجزئية — السقوط: إيقاظ الصفحة للدفع */
        const clients = await self.clients.matchAll({ includeUncontrolled: true });
        for (const client of clients) {
            client.postMessage({ type: 'FLUSH_OUTBOX' });
        }
        return;
    }

    const db = getDB();
    const ops = await pendingOps(db);
    if (ops.length === 0) return;

    const meta = await db.meta.get('sync_token');
    if (!meta) {
        /* لا توكن بعد — الصفحة ستطلبه عند أول مزامنة تفاعلية */
        const clients = await self.clients.matchAll({ includeUncontrolled: true });
        for (const client of clients) {
            client.postMessage({ type: 'NEED_SYNC_TOKEN' });
        }
        return;
    }

    /* بناء الدفعة بصيغة POST /api/sync ودفعها */
    const body = {
        device_id: (await db.meta.get('device_id'))?.value ?? null,
        since: (await db.meta.get('since'))?.value ?? null,
        ops: ops.map((op) => ({
            op_id: op.op_id,
            entity: op.entity,
            uuid: op.uuid,
            op: op.op,
            payload: op.payload,
        })),
    };

    try {
        const res = await fetch('/api/sync', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Accept': 'application/json',
                'Authorization': `Bearer ${meta.value}`,
            },
            body: JSON.stringify(body),
        });

        if (!res.ok) return; /* إبقاء الطابور — المحاولة القادمة */

        const data = await res.json();
        /* تطبيق الأحكام: applied/skipped يفرغان الأمر؛ conflict يبقى
           معلمًا لحل المستخدم في شاشة التعارضات (امتداد المرحلة 3) */
        for (const verdict of data.verdicts ?? []) {
            const op = ops.find((o) => o.op_id === verdict.op_id);
            if (!op) continue;
            if (verdict.verdict === 'applied' || verdict.verdict === 'skipped-duplicate') {
                await db.outbox.delete(op.seq);
                const row = await db.table(op.entity).get(op.uuid);
                if (row) {
                    await db.table(op.entity).put({
                        ...row,
                        local_status: verdict.verdict === 'applied' ? 'synced' : row.local_status,
                        remote_updated_at: new Date().toISOString(),
                    });
                }
            }
        }
        if (data.server_time) {
            await db.meta.put({ key: 'since', value: data.server_time });
        }
    } catch {
        /* شبكة سقطت أثناء الدفع — الطابور باقٍ والوسم سيعاد */
    }
}

/* استيقاظ عند فتح التطبيق — مضمون ولو قتل أندرويد العامل (الفصل 9) */
self.addEventListener('message', (event) => {
    if (event.data && event.data.type === 'WAKE_SYNC') {
        event.waitUntil?.(flushOutboxFromSW());
    }
});
