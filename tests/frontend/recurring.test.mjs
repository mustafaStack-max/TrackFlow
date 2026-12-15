/**
 * ★ اختبارات مساعدات عرض الالتزامات المتكررة (node --test).
 * تشغيل: npm test — الملف تحت الاختبار نقية بلا أي استيراد، لذا
 * تعمل مباشرة على Node دون إعداد Vite.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
    FREQUENCY_LABELS,
    TYPE_LABELS,
    RULE_STATUS,
    OCC_STATUS,
    daysUntil,
    dueLabel,
    monthlyEquivalent,
    canApproveOcc,
    canSkipOcc,
    isRuleInactiveTab,
} from '../../resources/js/shared/lib/recurring.js';

/* ── التسميات ── */

test('تسميات الدورية كاملة للثلاث المدعومة', () => {
    assert.equal(FREQUENCY_LABELS.weekly, 'أسبوعي');
    assert.equal(FREQUENCY_LABELS.monthly, 'شهري');
    assert.equal(FREQUENCY_LABELS.yearly, 'سنوي');
});

test('النوع مصروف/دخل — تمييز بنص لا بلون وحده (D4)', () => {
    assert.equal(TYPE_LABELS.expense, 'مصروف');
    assert.equal(TYPE_LABELS.income, 'دخل');
});

test('حالات القاعدة والاستحقاق معرفة كلها', () => {
    for (const k of ['active', 'paused', 'suspended', 'ended']) {
        assert.ok(RULE_STATUS[k], `RULE_STATUS.${k} مفقودة`);
    }
    for (const k of ['pending', 'needs_review', 'failed', 'generated', 'skipped']) {
        assert.ok(OCC_STATUS[k], `OCC_STATUS.${k} مفقودة`);
    }
});

/* ── فرق الأيام (مرساة UTC — لا مفاجآت DST) ── */

test('daysUntil يحسب فرق الأيام الكامل', () => {
    assert.equal(daysUntil('2026-12-16', '2026-12-16'), 0);
    assert.equal(daysUntil('2026-12-17', '2026-12-16'), 1);
    assert.equal(daysUntil('2026-12-31', '2026-12-16'), 15);
    assert.equal(daysUntil('2026-12-01', '2026-12-16'), -15);
});

test('daysUntil يتعامل مع الغياب والتواريخ المعطوبة', () => {
    assert.equal(daysUntil(null, '2026-12-16'), null);
    assert.equal(daysUntil('', '2026-12-16'), null);
    assert.equal(daysUntil('garbage', '2026-12-16'), null);
});

test('daysUntil لا تتأثر بتغيّر الساعات (مرساة UTC)', () => {
    // نفس اليوم مهما كانت التوقيتات المحلية
    assert.equal(daysUntil('2026-12-16', '2026-12-16'), 0);
    // عبور سنة كاملة
    assert.equal(daysUntil('2027-12-16', '2026-12-16'), 365);
});

/* ── تسمية العد التنازلي ── */

test('dueLabel تصف اليوم وغدًا والمستقبل والفائت', () => {
    assert.equal(dueLabel(0), 'اليوم');
    assert.equal(dueLabel(1), 'غدًا');
    assert.equal(dueLabel(3), 'بعد 3 أيام');
    assert.equal(dueLabel(10), 'بعد 10 أيام');
    assert.equal(dueLabel(30), 'بعد 30 يومًا');
    assert.equal(dueLabel(-1), 'متأخر يومًا واحدًا');
    assert.equal(dueLabel(-5), 'متأخر بـ5 أيام');
    assert.equal(dueLabel(-30), 'متأخر بـ30 يومًا');
    assert.equal(dueLabel(null), 'بلا موعد');
});

/* ── المكافئ الشهري التقريبي (عرض فقط — الرسمي من الخادم) ── */

test('monthlyEquivalent يطبّع أسبوعي ×52/12 وسنوي ÷12', () => {
    assert.equal(monthlyEquivalent(1200, 'monthly'), 1200);
    assert.equal(monthlyEquivalent(300, 'weekly'), Math.round(300 * (52 / 12) * 100) / 100);
    assert.equal(monthlyEquivalent(12000, 'yearly'), 1000);
});

test('monthlyEquivalent يرفض القيم غير الموجبة والمعطوبة', () => {
    assert.equal(monthlyEquivalent(0, 'monthly'), 0);
    assert.equal(monthlyEquivalent(-50, 'monthly'), 0);
    assert.equal(monthlyEquivalent(NaN, 'weekly'), 0);
    assert.equal(monthlyEquivalent(undefined, 'monthly'), 0);
    assert.equal(monthlyEquivalent('abc', 'monthly'), 0);
});

/* ── بوابات الأزرار (الخادم يفرضها عبر Policy — هذه للعرض فقط) ── */

test('canApproveOcc: pending وneeds_review فقط', () => {
    assert.equal(canApproveOcc('pending'), true);
    assert.equal(canApproveOcc('needs_review'), true);
    assert.equal(canApproveOcc('generated'), false);
    assert.equal(canApproveOcc('skipped'), false);
    assert.equal(canApproveOcc('failed'), false);
});

test('canSkipOcc: يضم failed (قرر تركها بعد فشل التسجيل)', () => {
    assert.equal(canSkipOcc('pending'), true);
    assert.equal(canSkipOcc('needs_review'), true);
    assert.equal(canSkipOcc('failed'), true);
    assert.equal(canSkipOcc('generated'), false);
    assert.equal(canSkipOcc('skipped'), false);
});

/* ── تصنيف التبويبات ── */

test('isRuleInactiveTab يفصل نشطة عن موقوفة/منتهية', () => {
    assert.equal(isRuleInactiveTab('active'), false);
    assert.equal(isRuleInactiveTab('paused'), true);
    assert.equal(isRuleInactiveTab('suspended'), true);
    assert.equal(isRuleInactiveTab('ended'), true);
});
