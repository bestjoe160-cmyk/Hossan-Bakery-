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
  fullWidth = false,
  size = 'sm',
  itemLabel = 'item',
}: QuantityStepperProps) {
  const buttonSize = size === 'lg' ? 'h-9 w-9' : 'h-8 w-8';
  const iconSize = size === 'lg' ? 'h-4 w-4' : 'h-3.5 w-3.5';

  return (
    <div
      className={`inline-flex items-center rounded-md border border-neutral-200 bg-white p-0.5 ${
        fullWidth ? 'w-full justify-between' : 'gap-1'
      }`}
    >
      <button
        type="button"
        onClick={onDecrement}
        disabled={disableDecrement}
        aria-label={`Decrease quantity of ${itemLabel}`}
        className={`${buttonSize} inline-flex shrink-0 items-center justify-center rounded bg-[#F68B1E] text-white transition-colors hover:bg-[#E0760C] active:bg-[#CC6908] disabled:bg-neutral-200 disabled:text-neutral-400 disabled:cursor-not-allowed cursor-pointer`}
      >
        <Minus className={iconSize} strokeWidth={2.5} />
      </button>

      <span
        aria-live="polite"
        className={`${
          fullWidth ? 'flex-1' : 'min-w-[28px]'
        } text-center font-bold text-[#282828] tabular-nums select-none ${
          size === 'lg' ? 'text-base' : 'text-sm'
        }`}
      >
        {value}
      </span>

      <button
        type="button"
        onClick={onIncrement}
        disabled={disableIncrement}
        aria-label={`Increase quantity of ${itemLabel}`}
        className={`${buttonSize} inline-flex shrink-0 items-center justify-center rounded bg-[#F68B1E] text-white transition-colors hover:bg-[#E0760C] active:bg-[#CC6908] disabled:bg-neutral-200 disabled:text-neutral-400 disabled:cursor-not-allowed cursor-pointer`}
      >
        <Plus className={iconSize} strokeWidth={2.5} />
      </button>
    </div>
  );
}
