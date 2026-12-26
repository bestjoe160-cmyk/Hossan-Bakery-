import { Minus, Plus } from 'lucide-react';

interface QuantityStepperProps {
  value: number;
  onDecrement: () => void;
  onIncrement: () => void;
  disableDecrement?: boolean;
  disableIncrement?: boolean;
  fullWidth?: boolean;
  size?: 'sm' | 'lg';
  itemLabel?: string;
}

export function QuantityStepper({
  value,
  onDecrement,
  onIncrement,
  disableDecrement = false,
  disableIncrement = false,
  size = 'sm',
  itemLabel = 'item',
}: QuantityStepperProps) {
  const buttonSize = size === 'lg' ? 'h-9 w-9' : 'h-8 w-8';
  const iconSize = size === 'lg' ? 'h-4 w-4' : 'h-3.5 w-3.5';
  const countWidth = size === 'lg' ? 'w-9 text-base' : 'w-8 text-sm';

  return (
    <div className="inline-flex shrink-0 items-center">
      <button
        type="button"
        onClick={onDecrement}
        disabled={disableDecrement}
        aria-label={`Decrease quantity of ${itemLabel}`}
        className={`${buttonSize} inline-flex shrink-0 items-center justify-center rounded bg-[#F68B1E] text-white shadow-sm transition-colors hover:bg-[#E0760C] active:bg-[#CC6908] disabled:bg-neutral-200 disabled:text-neutral-400 disabled:shadow-none disabled:cursor-not-allowed cursor-pointer`}
      >
        <Minus className={iconSize} strokeWidth={2.5} />
      </button>

      <span
        aria-live="polite"
        className={`${countWidth} text-center font-bold text-[#282828] tabular-nums select-none`}
      >
        {value}
      </span>

      <button
        type="button"
        onClick={onIncrement}
        disabled={disableIncrement}
        aria-label={`Increase quantity of ${itemLabel}`}
        className={`${buttonSize} inline-flex shrink-0 items-center justify-center rounded bg-[#F68B1E] text-white shadow-sm transition-colors hover:bg-[#E0760C] active:bg-[#CC6908] disabled:bg-neutral-200 disabled:text-neutral-400 disabled:shadow-none disabled:cursor-not-allowed cursor-pointer`}
      >
        <Plus className={iconSize} strokeWidth={2.5} />
      </button>
    </div>
  );
}
