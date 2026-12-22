import { illuminated } from "./city-mesh.ts";
import type { MeshSink, Posture } from "./city-mesh.ts";
import type { Chassis } from "../layout/index.ts";
import { alloy, capsule, graphite, instanceEnamel as enamel, joint, panel, shell } from "./robot-body-geometry.ts";

import { robotSeatHeight } from "../layout/index.ts";

function boot(mesh: MeshSink, z: number, x: number): void {
  shell(mesh, "y", [
    [x + .041, .012, z, .112, .077], [x + .045, .044, z, .128, .084], [x + .009, .103, z, .086, .067],
  ], graphite, 8, .70);
  shell(mesh, "y", [
    [x + .034, .046, z, .108, .076], [x + .036, .073, z, .113, .079], [x + .009, .099, z, .081, .066],
  ], enamel, 8, .66);
}

function standingLeg(mesh: MeshSink, z: number): void {
  boot(mesh, z, 0);
  shell(mesh, "y", [
    [0, .10, z, .052, .050], [0, .155, z, .067, .061], [-.005, .275, z, .057, .055],
  ], enamel, 8, .75);
  shell(mesh, "x", [
    [.058, .259, z, .052, .050], [.070, .259, z, .058, .054], [.078, .259, z, .045, .042],
  ], alloy, 8, .85);
  shell(mesh, "y", [
    [0, .260, z, .046, .044], [-.003, .30, z, .050, .052], [-.022, .408, z, .069, .067],
  ], graphite, 8, .82);
}

function seatedLeg(mesh: MeshSink, z: number): void {
  boot(mesh, z, .220);
  // Shin above the boot, kneecap in front, then the thigh returns to the pelvis.
  shell(mesh, "y", [
    [.230, .10, z, .052, .050], [.224, .17, z, .067, .061], [.208, .355, z, .057, .055],
  ], enamel, 8, .75);
  shell(mesh, "x", [
    [.233, .359, z, .055, .057], [.262, .360, z, .059, .059], [.280, .360, z, .045, .046],
  ], alloy, 8, .85);
  shell(mesh, "x", [
    [-.028, .430, z, .070, .064], [.040, .424, z, .070, .061],
    [.174, .374, z, .057, .052], [.228, .360, z, .054, .054],
  ], graphite, 8, .82);
}

function shoulder(mesh: MeshSink, z: number): void {
  shell(mesh, "y", [
    [-.005, .651, z, .066, .058], [-.015, .685, z, .096, .095],
    [-.016, .729, z, .100, .091], [-.017, .762, z, .068, .055],
  ], enamel, 10, .76);
}

function restingArm(mesh: MeshSink, z: number): void {
  shell(mesh, "y", [
    [.023, .444, z, .046, .044], [.032, .478, z, .065, .059],
    [.021, .569, z, .072, .061], [.012, .595, z, .054, .050],
  ], enamel, 8, .8);
  shell(mesh, "y", [
    [.022, .564, z, .043, .040], [.015, .629, z, .052, .047], [-.009, .691, z, .057, .052],
  ], joint, 8, .84);
  shoulder(mesh, z);
  shell(mesh, "y", [
    [.033, .391, z, .042, .042], [.040, .417, z, .06, .057], [.035, .452, z, .047, .046],
  ], alloy, 8, .79);
}

function reachingArm(mesh: MeshSink, z: number, riding: boolean): void {
  // The worktop sits higher than handlebars or reins. Both poses reach forward
  // from the same shoulder and bend inward towards the controls.
  const elbow = riding ? .493 : .625;
  const wrist = riding ? .507 : .758;
  const palm = wrist + (riding ? .002 : .018);
  const gripZ = Math.sign(z) * .179;
  shell(mesh, "x", [
    [-.021, .692, z, .056, .053], [.025, .658, z, .055, .054],
    [.117, elbow, z * .94, .055, .052], [.153, elbow, z * .94, .050, .050],
  ], joint, 8, .84);
  shell(mesh, "x", [
    [.109, elbow, z * .94, .048, .051], [.167, elbow, z * .94, .066, .064],
    [.326, wrist - .022, gripZ * 1.10, .066, .061], [.389, wrist, gripZ, .051, .044],
  ], enamel, 8, .8);
  shoulder(mesh, z);
  shell(mesh, "x", [
    [.369, wrist, gripZ, .043, .041], [.413, palm, gripZ, .060, .045],
    [.467, palm, gripZ, .050, .033], [.486, palm - .006, gripZ, .035, .024],
  ], alloy, 8, .79);
}

function lapArm(mesh: MeshSink, z: number): void {
  const gripZ = Math.sign(z) * .175;
  shell(mesh, "y", [
    [.018, .515, z * .95, .046, .044], [.010, .615, z * .98, .052, .048], [-.010, .690, z, .056, .052],
  ], joint, 8, .84);
  shell(mesh, "x", [
    [.015, .515, z * .95, .050, .050], [.095, .462, z * .82, .062, .058], [.175, .435, gripZ, .048, .044],
  ], enamel, 8, .8);
  shoulder(mesh, z);
  shell(mesh, "x", [
    [.165, .435, gripZ, .042, .040], [.215, .426, gripZ, .054, .044], [.248, .422, gripZ, .036, .026],
  ], alloy, 8, .79);
}

export function drawChassis(mesh: MeshSink, kind: Chassis, posture: Posture, relaxed = false): void {
  const armoured = kind === "armoured";
  const trim = kind === "scout" ? .84 : armoured ? 1.13 : 1;
  const seated = posture === "seated" || posture === "riding";
  for (const side of [-1, 1]) {
    const legZ = side * (armoured ? .154 : .136), armZ = side * (.244 * trim + .025);
    if (seated) seatedLeg(mesh, legZ);
    else standingLeg(mesh, legZ);
    if (posture === "standing") restingArm(mesh, armZ);
    else if (posture === "seated" && relaxed) lapArm(mesh, armZ);
    else reachingArm(mesh, armZ, posture === "riding");
    if (armoured) shell(mesh, "y", [
      [-.014, .681, armZ, .098, .090], [-.014, .697, armZ, .103, .094],
    ], alloy, 8, .76);
  }
  shell(mesh, "y", [
    [-.022, robotSeatHeight, 0, .082, .148 * trim], [-.020, .420, 0, .115, .174 * trim],
    [-.012, .480, 0, .116, .142 * trim],
  ], graphite, 10, .70);
  shell(mesh, "y", [
    [-.012, .453, 0, .101, .125 * trim], [-.008, .525, 0, .141, .176 * trim],
    [-.006, .649, 0, .157, .201 * trim], [-.014, .718, 0, .128, .184 * trim],
    [-.006, .741, 0, .08, .133 * trim],
  ], enamel, 12, .67);
  shell(mesh, "y", [[-.01, .716, 0, .068, .095], [-.01, .780, 0, .070, .097]], joint, 8, .78);
  for (let i = 0; i < 2; i++) mesh.box(-.008, .738 + i * .021, 0, .140, .006, .177, alloy);
  capsule(mesh, .155, .599, 0, armoured ? .085 : .061, .025, .02, graphite, 8);
  if (armoured) {
    for (let i = -2; i <= 2; i++) panel(mesh, .157, .6, i * .024, .009, .018, alloy);
  } else {
    panel(mesh, .157, .600, -.017, .026, .007, illuminated("#a5e3c6"));
  }
}
