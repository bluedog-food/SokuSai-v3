import { type ComponentProps, useId } from 'react';

const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

function Select({ label, options, unit, ...rest }: { label: string; options: number[]; unit: string } & Omit<ComponentProps<'select'>, 'className' | 'id'>) {
  const id = useId();
  return (
    <div className="flex flex-col gap-2">
      <label className="text-std-16B-170" htmlFor={id}>
        {label}
      </label>
      <select
        className="h-12 min-w-24 rounded-8 border border-solid-gray-600 bg-white px-4 text-std-16N-170 text-solid-gray-800 hover:border-black focus:outline-4 focus:outline-black focus:outline-offset-[calc(2/16*1rem)] focus:ring-[calc(2/16*1rem)] focus:ring-yellow-300"
        id={id}
        {...rest}
      >
        <option value="">選択</option>
        {options.map((n) => (
          <option key={n} value={n}>
            {n}
            {unit}
          </option>
        ))}
      </select>
    </div>
  );
}

export function MonthDayFields({ month, day }: { month?: number; day?: number }) {
  return (
    <div className="flex gap-2">
      <Select defaultValue={month ?? ''} label="月" name="month" options={range(12)} unit="月" />
      <Select defaultValue={day ?? ''} label="日" name="day" options={range(31)} unit="日" />
    </div>
  );
}
