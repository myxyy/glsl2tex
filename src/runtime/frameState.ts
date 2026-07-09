export interface FrameState {
  /** iTime in seconds. */
  time: number;
  timeDelta: number;
  frame: number;
  frameRate: number;
  /** ShaderToy convention, canvas pixels with bottom-left origin. */
  mouse: [number, number, number, number];
  /** [year, month(0-11), day, seconds-in-day] */
  date: [number, number, number, number];
}

export function nowDate(): [number, number, number, number] {
  const d = new Date();
  return [
    d.getFullYear(),
    d.getMonth(),
    d.getDate(),
    d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds() + d.getMilliseconds() / 1000,
  ];
}
