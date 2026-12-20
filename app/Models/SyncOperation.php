<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/*
 * ★ سجل خدمة التراكم — الفصل 6 من خطة PWA.
 * كل أمر مزامنة يصل الخادم يُحفظ حكمه هنا: مرجع op_id المكرر يرد
 * skipped-duplicate بلا أي أثر جانبي، ولو انقطعت الشبكة بعد الإرسال
 * وقبل تأكيد الاستلام (السيناريو الكلاسيكي) فالإعادة آمنة.
 */
class SyncOperation extends Model
{
    protected $fillable = [
        'user_id',
        'op_id',
        'verdict',
        'entity',
        'entity_uuid',
        'processed_at',
    ];

    protected $casts = [
        'processed_at' => 'datetime',
    ];

    public const VERDICT_APPLIED = 'applied';
    public const VERDICT_SKIPPED_DUPLICATE = 'skipped-duplicate';
    public const VERDICT_CONFLICT = 'conflict';

    public function user()
    {
        return $this->belongsTo(User::class);
    }
}
