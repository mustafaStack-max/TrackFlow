import { useMemo, useState } from 'react';
import { router } from '@inertiajs/react';
import { COLORS as C, FONT as F } from '@/shared/lib/theme';
import { relativeFromIso } from '@/shared/hooks/useNotifications';

/**
 * ★ NotificationCenter — بديل القائمة المنسدلة القديمة للجرس.
 *
 * - عرض غني: عنوان/نص/شريط نسبة/أيقونة ميزانية
 * - فلتر (الكل / غير المقروء) + "قراءة الكل" + "عرض المزيد"
 * - النقر على إشعار: تعليمه مقروءًا ثم الانتقال إلى action.url
 * - سطر حالة حي: آخر مزامنة + العدّاد
 */
export default function NotificationCenter({
    items, unreadCount, hasMore, loadingMore,
    loadMore, markOneRead, markAllRead,
    status, lastSyncedAt,
    open, onClose,
}) {
    const [filter, setFilter] = useState('all');

    const shown = useMemo(() => {
        const base = filter === 'unread' ? items.filter(n => !n.read_at) : items;
        return base;
    }, [items, filter]);

    if (!open) return null;

    return (
        <div
            dir="rtl"
            role="region"
            aria-label="مركز الإشعارات"
            className="absolute left-0 top-11 z-[300] w-[380px] overflow-hidden border shadow-2xl rounded-lg"
            style={{ background: C.card, borderColor: C.bHot }}
        >
            {/* — الترويسة — */}
            <div className="flex items-center justify-between border-b px-4 py-2.5" style={{ borderColor: C.b }}>
                <div className="flex items-center gap-2">
                    <span className={`${F.mono} text-[0.62rem] tracking-[2px]`} style={{ color: C.green }}>// الإشعارات</span>
                    {unreadCount > 0 && (
                        <span className={`${F.mono} text-[0.55rem] border px-1.5 py-0.5 rounded-sm`}
                            style={{ borderColor: `${C.red}44`, color: C.red, background: `${C.red}0d` }}>
                            {unreadCount} جديد
                        </span>
                    )}
                </div>
                <div className="flex items-center gap-2">
                    {items.length > 0 && unreadCount > 0 && (
                        <button type="button" onClick={markAllRead}
                            className={`${F.ar} text-[0.68rem] font-semibold transition-colors hover:text-white`} style={{ color: C.t4 }}>
                            قراءة الكل
                            </button>
                    )}
                    <button type="button" onClick={onClose} aria-label="إغلاق"
                        className="rounded p-1 transition-colors hover:bg-white/10" style={{ color: C.t4 }}>
                        <IcoX />
                    </button>
                </div>
            </div>

            {/* — فلتر الكل/غير المقروء — */}
            <div className="flex items-center gap-1 border-b px-3 py-2" style={{ borderColor: C.b, background: `${C.void}66` }}>
                {[
                    ['all', 'الكل'],
                    ['unread', 'غير المقروء'],
                ].map(([key, label]) => {
                    const active = filter === key;
                    return (
                        <button key={key} type="button" onClick={() => setFilter(key)}
                            className={`${F.ar} rounded-sm px-2.5 py-1 text-[0.68rem] font-semibold transition-colors`}
                            style={{
                                color: active ? C.t1 : C.t4,
                                background: active ? `${C.green}14` : 'transparent',
                                border: `1px solid ${active ? `${C.green}44` : 'transparent'}`,
                            }}>
                            {label}
                            {key === 'unread' && unreadCount > 0 && (
                                <span className={`${F.mono} ms-1`} style={{ color: C.red }}>{unreadCount}</span>
                            )}
                        </button>
                    );
                })}
            </div>

            {/* — القائمة — */}
            {shown.length === 0 ? (
                <div className="px-6 py-10 text-center">
                    <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-full" style={{ background: `${C.green}0d`, color: C.t4 }}>
                        <IcoBell />
                    </div>
                    <div className={`${F.ar} text-[0.82rem] font-semibold`} style={{ color: C.t2 }}>
                        {filter === 'unread' ? 'لا توجد إشعارات غير مقروءة' : 'لا توجد إشعارات بعد'}
                    </div>
                    <div className={`${F.ar} mt-1 text-[0.7rem]`} style={{ color: C.t4 }}>
                        ستظهر هنا تنبيهات الميزانية لحظة تجاوزها الحدود
                    </div>
                </div>
            ) : (
                <div className="max-h-[420px] overflow-y-auto">
                    {shown.map(n => <Row key={n.id} n={n} onRead={markOneRead} />)}

                    {hasMore && (
                        <button type="button" onClick={loadMore} disabled={loadingMore}
                            className="flex w-full items-center justify-center gap-2 border-t px-4 py-2.5 text-[0.7rem] transition-colors hover:bg-white/[0.03] disabled:opacity-50"
                            style={{ borderColor: C.b, color: C.t3 }}>
                            {loadingMore ? (
                                <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-current border-t-transparent" />
                            ) : (
                                <IcoChevron />
                            )}
                            <span className={F.ar}>{loadingMore ? 'جارٍ التحميل...' : 'عرض المزيد'}</span>
                        </button>
                    )}
                </div>
            )}

            {/* — سطر الحالة: العدد الكلي + حالة المزامنة الحية — */}
            <div className="flex items-center justify-between border-t px-4 py-2" style={{ borderColor: C.b, background: `${C.void}66` }}>
                <span className={`${F.mono} flex items-center gap-1.5 text-[0.55rem]`} style={{ color: C.t4 }}>
                    {items.length} إشعار محفوظ
                    <SyncBadge status={status} lastSyncedAt={lastSyncedAt} />
                </span>
                <span className={`${F.mono} text-[0.55rem]`} style={{ color: C.t4 }}>
                    TRACKFLOW/NOTIF
                </span>
            </div>
        </div>
    );
}

/* ★ شارة حالة المزامنة: نقطة خضراء "حي" / نابضة "إعادة محاولة" / رمادية أولية */
function SyncBadge({ status, lastSyncedAt }) {
    const label = status === 'retry' ? 'إعادة مزامنة' : status === 'live' ? 'متزامن' : '...';
    const color = status === 'retry' ? C.amber : status === 'live' ? C.green : C.t4;
    return (
        <span className="inline-flex items-center gap-1" title={lastSyncedAt ? `آخر مزامنة ${relativeFromIso(lastSyncedAt)}` : undefined}>
            <span className={`inline-block h-1.5 w-1.5 rounded-full ${status === 'retry' ? 'animate-pulse' : ''}`}
                style={{ background: color, boxShadow: status === 'live' ? `0 0 6px ${color}88` : 'none' }} />
            <span style={{ color }}>{label}</span>
        </span>
    );
}

/* ——— صف الإشعار ——— */
function Row({ n, onRead }) {
    const isUnread = !n.read_at;
    const isCritical = n.level === 'critical';
    const accent = { red: C.red, amber: C.amber, green: C.green }[n.color] ?? (isCritical ? C.red : C.green);

    const pct = typeof n.pct === 'number' ? Math.min(100, Math.max(0, n.pct)) : null;
    const pctColor = pct >= 100 ? C.red : pct >= 80 ? C.amber : C.green;

    const handleClick = () => {
        if (isUnread) onRead(n.id);
        if (n.action?.url) router.visit(n.action.url);
    };

    return (
        <button type="button" onClick={handleClick}
            className="flex w-full gap-2.5 border-b px-4 py-3 text-start transition-colors hover:bg-white/[0.03] last:border-b-0"
            style={{ borderColor: C.b, background: isUnread ? `${accent}08` : 'transparent' }}>

            <span className="mt-1 h-2 w-2 shrink-0 rounded-full"
                style={{ background: isUnread ? accent : C.t4, boxShadow: isUnread ? `0 0 8px ${accent}aa` : 'none' }} />

            <div className="min-w-0 flex-1">
                <div className={`${F.ar} text-[0.76rem] font-bold leading-5`} style={{ color: isUnread ? C.t1 : C.t3 }}>
                    {n.title || n.message}
                </div>
                <div className={`${F.ar} mt-0.5 text-[0.7rem] leading-5`} style={{ color: C.t4 }}>
                    {n.body || n.message}
                </div>

                {pct !== null && (
                    <div className="mt-2 flex items-center gap-2">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full" style={{ background: `${C.void}cc` }}>
                            <div className="h-full rounded-full" style={{ width: `${pct}%`, background: pctColor }} />
                        </div>
                        <span className={`${F.mono} text-[0.6rem]`} style={{ color: pctColor }}>{Math.round(pct)}%</span>
                    </div>
                )}

                <div className="mt-1.5 flex items-center gap-2">
                    {n.created_at && (
                        <span className={`${F.mono} text-[0.58rem]`} style={{ color: C.t4 }}>{n.created_at}</span>
                    )}
                    {n.action?.label && (
                        <span className={`${F.ar} text-[0.62rem] font-semibold`} style={{ color: C.green }}>
                            {n.action.label} ←
                        </span>
                    )}
                </div>
            </div>
        </button>
    );
}

/* ——— أيقونات ——— */
const IcoBell = (p) => (<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" {...p}><path d="M5 9a5 5 0 0 1 10 0c0 5 2 6 2 6H3s2-1 2-6" strokeLinejoin="round" /><path d="M8.5 17.5a1.7 1.7 0 0 0 3 0" strokeLinecap="round" /></svg>);
const IcoX = (p) => (<svg width="12" height="12" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" {...p}><path d="M5 5l10 10M15 5L5 15" strokeLinecap="round" /></svg>);
const IcoChevron = (p) => (<svg width="12" height="12" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" {...p}><path d="M10 5l5 5-5 5" strokeLinecap="round" strokeLinejoin="round" /></svg>);
