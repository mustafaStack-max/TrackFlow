import { COLORS as C } from '@/shared/lib/theme';
import { IcoZoomIn, IcoZoomOut, IcoZoomReset } from '@/shared/icons';

/**
 * ★ أزرار تكبير عائمة — داخل زاوية الرسم نفسه، لا شريط أسفله.
 * ثلاثة أزرار أيقونية فقط (+/−/↺) بحجم اللمس (36px) تظهر دائمًا:
 * زر − والمعادلة يُعطّلان حين لا يوجد زوم — إشارة الحالة نفسها.
 */
export default function ZoomControls({
  canZoomOut = false,
  isDirty = false,
  onZoomIn,
  onZoomOut,
  onReset,
}) {
  const btn = (icon, label, onClick, disabled) => (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      className="flex items-center justify-center w-9 h-9 border transition-colors"
      style={{
        borderColor: C.b,
        color: disabled ? C.t4 : C.t3,
        cursor: disabled ? 'not-allowed' : 'pointer',
        opacity: disabled ? 0.4 : 1,
        background: 'rgba(0,0,0,0.25)',
        backdropFilter: 'blur(2px)',
      }}
    >
      {icon}
    </button>
  );

  return (
    <div
      className="absolute flex flex-col gap-1 z-10"
      style={{ top: 8, left: 8 }}
      role="group"
      aria-label="تكبير المخطط"
    >
      {btn(<IcoZoomIn />, 'تقريب', onZoomIn, false)}
      {btn(<IcoZoomOut />, 'تبعيد', onZoomOut, !canZoomOut)}
      {btn(<IcoZoomReset />, 'إعادة الضبط', onReset, !isDirty)}
    </div>
  );
}
