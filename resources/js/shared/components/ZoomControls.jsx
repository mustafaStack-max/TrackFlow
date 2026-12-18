import { COLORS as C, FONT as F } from '@/shared/lib/theme';
import { IcoZoomIn, IcoZoomOut, IcoZoomReset } from '@/shared/icons';
import { zoomStatus } from '@/shared/lib/analytics/zoom';

/**
 * ★ شريط التحكم بالتكبير — للجوال أولًا (بلا عجلة) وللحاسوب أيضًا.
 * عرض الحالة «12 من 30 فترة» يثبّت فهم المستخدم لما يراه بعد الزوم.
 */
export default function ZoomControls({
  window: xWindow = null,
  total = 0,
  yDomain = null,
  onZoomInX,
  onZoomOutX,
  onZoomInY,
  onZoomOutY,
  onReset,
  compact = false,
}) {
  const status = zoomStatus(xWindow, total);

  const btn = (icon, label, onClick, disabled) => (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      className="flex items-center gap-1 px-2 py-1 border transition-colors"
      style={{
        borderColor: C.b,
        color: disabled ? C.t4 : C.t3,
        cursor: disabled ? 'not-allowed' : 'pointer',
        opacity: disabled ? 0.45 : 1,
      }}
    >
      {icon}
      {!compact && <span className={`${F.ar} text-[0.65rem] font-semibold`}>{label}</span>}
    </button>
  );

  return (
    <div className="flex flex-wrap items-center justify-center gap-1.5">
      {btn(<IcoZoomIn />, 'قرّب X', onZoomInX, !total)}
      {btn(<IcoZoomOut />, 'بعّد X', onZoomOutX, !status)}
      {onZoomInY && btn(<IcoZoomIn />, 'قرّب Y', onZoomInY, false)}
      {onZoomOutY && btn(<IcoZoomOut />, 'بعّد Y', onZoomOutY, !yDomain)}
      {btn(<IcoZoomReset />, 'إعادة', onReset, !status && !yDomain)}

      {status && (
        <span
          className={`${F.mono} text-[0.6rem] tabular-nums`}
          style={{ color: C.t4 }}
        >
          {status.visible} / {status.total}
        </span>
      )}
    </div>
  );
}
