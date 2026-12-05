import { COLORS } from "@/lib/map/style";

type PinProps = {
  x: number;
  y: number;
  color: string;
  selected?: boolean;
  label?: string;
};

export function Pin({ x, y, color, selected = false, label }: PinProps) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <g className="pin-scale">
        <circle
          r={selected ? 17 : 14}
          fill={selected ? COLORS.accent : "#ffffff"}
          filter="url(#pin-shadow)"
        />
        <g
          transform="translate(-8 -8) scale(0.667)"
          fill="none"
          stroke={selected ? "#ffffff" : color}
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
          <circle cx="12" cy="10" r="3" />
        </g>
        {label && (
          <text className="lbl-text" y={selected ? 38 : 34}>
            {label}
          </text>
        )}
      </g>
    </g>
  );
}