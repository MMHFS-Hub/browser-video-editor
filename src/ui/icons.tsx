const PATHS = {
  play: "M5 3.2v13.6L16.4 10z",
  pause: "M5 3.5h3.6v13H5zM11.4 3.5H15v13h-3.6z",
  back: "M15 4v12L7.4 10zM5 4h1.6v12H5z",
  on: "M5 4v12l7.6-6zM13.4 4H15v12h-1.600z",
  undo: "M8 5 3.5 9 8 13M4 9h8a4 4 0 0 1 0 8H9",
  redo: "m12 5 4.5 4L12 13M16 9H8a4 4 0 0 0 0 8h3",
  cut: "M6.2 13.2 15 3M13.8 13.2 5 3M7 15a2.2 2.2 0 1 1-4.4 0A2.2 2.2 0 0 1 7 15M17.4 15a2.2 2.2 0 1 1-4.4 0 2.2 2.2 0 0 1 4.4 0",
  bin: "M4 6h12M8 6V4h4v2M5.5 6l.8 11h7.400l.8-11M8.5 9v5M11.5 9v5",
  plus: "M10 4v12M4 10h12",
  minus: "M4 10h12",
  eye: "M2 10s3-5.5 8-5.500S18 10 18 10s-3 5.5-8 5.500S2 10 2 10M12.2 10a2.2 2.2 0 1 1-4.4 0 2.2 2.2 0 0 1 4.4 0",
  hidden: "M2 10s3-5.5 8-5.500S18 10 18 10s-3 5.5-8 5.500S2 10 2 10M3.5 16.500l13-13",
  loud: "M3 7.500v5h3l4 3.500V4L6 7.500zM13 7.500a4 4 0 0 1 0 5M15 5.200a7 7 0 0 1 0 9.6",
  silent: "M3 7.500v5h3l4 3.500V4L6 7.500zM13 8l4 4M17 8l-4 4",
  scope: "M3 16V9M6.5 16V5M10 16v-6M13.5 16V3M17 16V8",
  fit: "M3 7V3h4M13 3h4v4M17 13v4h-4M7 17H3v-4",
  close: "m5 5 10 10M15 5 5 15",
  magnet: "M4 3v7a6 6 0 0 0 12 0V3h-4v7a2 2 0 0 1-4 0V3zM4 7h4M12 7h4",
} as const;

const SOLID = new Set(["play", "pause", "back", "on"]);

export function Icon({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg
      className="icon"
      viewBox="0 0 20 20"
      aria-hidden="true"
      data-solid={SOLID.has(name) || undefined}
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
