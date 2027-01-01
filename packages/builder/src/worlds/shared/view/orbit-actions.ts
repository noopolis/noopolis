// The view state the pointer and keys steer: the camera tool, the angles, the pan and the zoom.
export interface OrbitUi { cameraTool?: string | undefined; yaw: number; tilt: number; zoom: number; orbitPan: { x: number; y: number } }
// What the pointer and keys ask the view to do.
export interface OrbitActions {
  draw(): void;
  zoom(step: number, at?: { x: number; y: number }, id?: string): void;
  open(id: string, roomKey?: string, fromKeyboard?: boolean): void;
  fit(): void;
  up(): void;
  interrupt?(): void;
  pan?(): void;
  groundTurn?: boolean;
  orbitStart?(at?: { x: number; y: number }): void;
  orbit?(): void;
  minTilt?: number | undefined;
  panOnly?(): boolean;
  orbitOnly?(): boolean;
  look?(dx: number, dy: number): boolean;
}
