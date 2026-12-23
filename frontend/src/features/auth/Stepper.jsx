import { Check } from 'lucide-react';

// Numbered progress for the signup steps: a finished step shows a tick, the current one is filled, the rest are grey.
// steps: [{ key, label }], current: index of the step being filled in.
export default function Stepper({ steps, current, label }) {
  return (
    <ol aria-label={label} className="flex items-start">
      {steps.map((s, i) => {
        const done = i < current; const active = i === current;
        return (
          <li key={s.key} className="relative flex flex-1 flex-col items-center text-center" aria-current={active ? 'step' : undefined}>
            {i > 0 && <span aria-hidden="true" className={`absolute right-1/2 top-4 h-0.5 w-full -translate-y-1/2 ${i <= current ? 'bg-leaf' : 'bg-earth/20'}`} />}
            <span className={`relative z-10 flex h-8 w-8 items-center justify-center rounded-full text-sm font-bold ${done ? 'bg-leaf text-white' : active ? 'bg-forest text-white ring-4 ring-leaf-light' : 'bg-earth-light text-ink/50'}`}>
              {done ? <Check className="h-4 w-4" aria-hidden="true" /> : i + 1}
            </span>
            <span className={`mt-1.5 text-xs ${active ? 'font-semibold text-forest-dark' : done ? 'text-ink/70' : 'text-ink/50'}`}>{s.label}</span>
          </li>
        );
      })}
    </ol>
  );
}
