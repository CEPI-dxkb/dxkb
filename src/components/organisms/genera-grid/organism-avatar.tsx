import { organismAvatarColors } from "./avatar-colors";

const viewBoxSize = 36;

function hashCode(name: string): number {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash << 5) - hash + name.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash);
}

function getDigit(value: number, index: number): number {
  return Math.floor((value / 10 ** index) % 10);
}

function getBoolean(value: number, index: number): boolean {
  return getDigit(value, index) % 2 === 0;
}

function getUnit(value: number, range: number, index?: number): number {
  const unit = value % range;
  return index !== undefined && getBoolean(value, index) ? -unit : unit;
}

function getContrast(hexColor: string): string {
  const hex = hexColor.startsWith("#") ? hexColor.slice(1) : hexColor;
  const r = Number.parseInt(hex.slice(0, 2), 16);
  const g = Number.parseInt(hex.slice(2, 4), 16);
  const b = Number.parseInt(hex.slice(4, 6), 16);
  const yiq = (r * 299 + g * 587 + b * 114) / 1000;
  return yiq >= 128 ? "#000000" : "#FFFFFF";
}

function generateAvatarGeometry(name: string, colors: readonly string[]) {
  const palette = colors.length > 0 ? colors : organismAvatarColors;
  const seed = hashCode(name);
  const wrapperColor = palette[seed % palette.length];
  const backgroundColor = palette[(seed + 1) % palette.length];
  const preTranslateX = getUnit(seed, 10, 1);
  const wrapperTranslateX =
    preTranslateX < 5 ? preTranslateX + viewBoxSize / 9 : preTranslateX;
  const preTranslateY = getUnit(seed, 10, 2);
  const wrapperTranslateY =
    preTranslateY < 5 ? preTranslateY + viewBoxSize / 9 : preTranslateY;

  return {
    wrapperColor,
    faceColor: getContrast(wrapperColor),
    backgroundColor,
    wrapperTranslateX,
    wrapperTranslateY,
    wrapperRotate: getUnit(seed, 360),
    wrapperScale: 1 + getUnit(seed, viewBoxSize / 12) / 10,
    isMouthOpen: getBoolean(seed, 2),
    isCircle: getBoolean(seed, 1),
    eyeSpread: getUnit(seed, 5),
    mouthSpread: getUnit(seed, 3),
    faceRotate: getUnit(seed, 10, 3),
    faceTranslateX:
      wrapperTranslateX > viewBoxSize / 6
        ? wrapperTranslateX / 2
        : getUnit(seed, 8, 1),
    faceTranslateY:
      wrapperTranslateY > viewBoxSize / 6
        ? wrapperTranslateY / 2
        : getUnit(seed, 7, 2),
  };
}

export interface OrganismAvatarProps {
  name: string;
  size: number;
  colors?: readonly string[];
}

/** Deterministic geometric SVG face for organism, genus, family, and pathogen tiles. */
export function OrganismAvatar({
  name,
  size,
  colors = organismAvatarColors,
}: OrganismAvatarProps) {
  const data = generateAvatarGeometry(name, colors);
  const half = viewBoxSize / 2;
  const wrapperTransform = `translate(${String(data.wrapperTranslateX)} ${String(data.wrapperTranslateY)}) rotate(${String(data.wrapperRotate)} ${String(half)} ${String(half)}) scale(${String(data.wrapperScale)})`;
  const faceTransform = `translate(${String(data.faceTranslateX)} ${String(data.faceTranslateY)}) rotate(${String(data.faceRotate)} ${String(half)} ${String(half)})`;
  const mouthY = 19 + data.mouthSpread;

  return (
    <svg
      viewBox={`0 0 ${String(viewBoxSize)} ${String(viewBoxSize)}`}
      fill="none"
      width={size}
      height={size}
      className="shrink-0 rounded-full"
      aria-hidden
    >
      <rect
        width={viewBoxSize}
        height={viewBoxSize}
        fill={data.backgroundColor}
      />
      <rect
        x={0}
        y={0}
        width={viewBoxSize}
        height={viewBoxSize}
        transform={wrapperTransform}
        fill={data.wrapperColor}
        rx={data.isCircle ? viewBoxSize : viewBoxSize / 6}
      />
      <g transform={faceTransform}>
        {data.isMouthOpen ? (
          <path
            d={`M15 ${String(mouthY)}c2 1 4 1 6 0`}
            stroke={data.faceColor}
            fill="none"
            strokeLinecap="round"
          />
        ) : (
          <path
            d={`M13,${String(mouthY)} a1,0.75 0 0,0 10,0`}
            fill={data.faceColor}
          />
        )}
        <rect
          x={14 - data.eyeSpread}
          y={14}
          width={1.5}
          height={2}
          rx={1}
          fill={data.faceColor}
        />
        <rect
          x={20 + data.eyeSpread}
          y={14}
          width={1.5}
          height={2}
          rx={1}
          fill={data.faceColor}
        />
      </g>
    </svg>
  );
}
