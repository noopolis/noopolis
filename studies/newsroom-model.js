import { drawRobot, robotHardware } from "../src/robot-design.js";
import { floorWalls } from "../src/floor-architecture.js";
import { plant, streetBlock } from "./street-block.js";
import { modelKit } from "./model-kit.js";

const enamel = "#426565",
  dark = "#334b48",
  paper = "#fff2d5",
  oak = "#cda778",
  brick = "#bc785c";
const desks = [
  [
    [-5.15, -0.45],
    [-2.7, 1.37],
  ],
  [
    [1.05, -0.65],
    [4.65, -0.4],
    [3.12, 1.86],
  ],
];
const centers = [-3.9, 3.15];

function windows(m, x, z, length, bays, side = false) {
  const b = (u, y, v, w, h, d, c) =>
    side ? m.box(x + v, y, z + u, d, h, w, c) : m.box(x + u, y, z + v, w, h, d, c);
  const bay = length / bays;
  b(length / 2, 0.51, 0, length, 0.94, 0.29, "#ddc9a6");
  b(length / 2, 0.22, 0.16, length, 0.19, 0.052, "#66817b");
  b(length / 2, 2.94, 0, length, 0.43, 0.3, brick);
  b(length / 2, 3.19, 0, length + 0.12, 0.13, 0.42, "#e3c3a1");
  b(length / 2, 3.3, 0, length + 0.16, 0.09, 0.45, enamel);
  for (let i = 0; i <= bays; i++) {
    const u = i * bay;
    b(u, 1.63, 0, 0.28, 3.06, 0.36, brick);
    b(u, 1.11, 0.21, 0.33, 0.11, 0.13, "#dbb291");
    b(u, 2.74, 0.15, 0.4, 0.14, 0.17, "#dfbc95");
  }
  for (let i = 0; i < bays; i++) {
    const u = (i + 0.5) * bay,
      w = bay - 0.34;
    b(u, 1.87, 0.005, w, 1.84, 0.06, "#8fb8ae");
    b(u, 1.48, 0.048, w - 0.1, 0.76, 0.018, "#aac8b8");
    for (const p of [-0.5, 0, 0.5]) b(u + w * p, 1.85, 0.082, 0.062, 1.79, 0.085, enamel);
    for (const y of [1.02, 2.17, 2.69]) b(u, y, 0.082, w, 0.067, 0.085, enamel);
    b(u, 0.96, 0.18, w + 0.13, 0.1, 0.28, "#e5c8a2");
  }
}

function cutWall(m, x, z, w, d) {
  m.box(x, 0.31, z, w, 0.46, d, brick);
  m.box(x, 0.58, z, w + 0.04, 0.085, d + 0.04, "#eab591");
  m.box(x, 0.12, z, w + 0.015, 0.08, d + 0.015, "#9d6e57");
  const along = w > d,
    length = along ? w : d;
  for (let i = 0.4; i < length - 0.15; i += 0.6) {
    const u = i - length / 2;
    m.box(
      x + (along ? u : 0),
      0.32,
      z + (along ? 0 : u),
      along ? 0.018 : w + 0.009,
      0.19,
      along ? d + 0.009 : 0.018,
      "#a76e53",
    );
  }
}

function newsroomShell(m, s, rooms) {
  m.tag(s.rootGroupId);
  m.box(0, -0.18, 0, 14.67, 0.48, 8.0, "#ab8a6b");
  m.box(0, 0.06, 0, 14.5, 0.09, 7.92, "#e5d6b9");
  windows(m, -7, -3.68, 14, 6);
  windows(m, -7, -3.68, 7.41, 3, true);
  cutWall(m, -4.46, 3.78, 5.3, 0.26);
  cutWall(m, 3.63, 3.78, 6.85, 0.26);
  cutWall(m, 7.04, 0, 0.25, 7.56);
  for (let i = 0; i < 3; i++) m.box(-0.82, -0.31 + i * 0.13, 4.49 - i * 0.27, 1.94, 0.12, 0.44, "#d7c9ad");
  for (const x of [-1.79, 0.15]) m.box(x, 0.24, 3.82, 0.23, 0.5, 0.39, "#cdab85");
  for (const x of [-1.79, 0.15]) m.box(x, 1.15, 3.73, 0.13, 2.05, 0.14, enamel);
  m.box(-0.82, 2.17, 3.91, 2.34, 0.13, 0.96, "#a15445");
  for (let j = 0; j < 7; j++) m.box(-1.78 + j * 0.32, 2.25, 3.93, 0.15, 0.035, 0.98, "#ead4a9");
  m.box(-0.82, 2.08, 4.4, 2.37, 0.24, 0.1, enamel);
  m.panel(-0.82, 2.08, 4.457, 2.24, 0.19, (c, w, h) => {
    c.fillStyle = "#f9edce";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.font = "bold " + Math.round(h * 0.88) + "px Georgia";
    c.fillText(s.name, w * 0.5, h * 0.53, w * 0.97);
  });
  // A high wall at the back, a doorway, then a low cut face between the rooms.
  m.box(-0.7, 1.35, -2.2, 0.18, 2.49, 2.87, "#688d83");
  m.box(-0.7, 2.64, -2.2, 0.26, 0.11, 3.04, "#355f59");
  m.box(-0.7, 0.47, 2.39, 0.19, 0.71, 2.7, "#86a498");
  m.box(-0.7, 0.86, 2.39, 0.235, 0.09, 2.71, "#426b61");
  m.box(-0.7, 2.26, 0.12, 0.2, 0.22, 1.95, "#6f8f7f");
  for (const z of [-0.77, 1.04]) m.box(-0.7, 1.19, z, 0.21, 2.15, 0.13, enamel);
  for (const [i, room] of rooms.entries()) {
    m.tag(room.id);
    const left = i ? -0.59 : -6.81,
      right = i ? 6.88 : -0.82,
      lo = -3.47,
      hi = 3.59;
    m.box((left + right) / 2, 0.105, (lo + hi) / 2, right - left, 0.06, hi - lo, i ? "#b1be9b" : "#dcc39e");
    if (i === 0) {
      for (let z = lo + 0.31; z < hi; z += 0.37)
        m.box((left + right) / 2, 0.14, z, right - left, 0.008, 0.014, "#c3a783");
      for (let k = 0; k < 19; k++)
        for (let n = 0; n < 2; n++) {
          const x = left + 0.95 + n * 2.54 + (k % 3) * 0.64;
          m.box(x, 0.141, lo + 0.13 + k * 0.37, 0.014, 0.008, 0.34, "#c1a782");
        }
    } else {
      for (let x = left + 0.78; x < right; x += 0.89)
        m.box(x, 0.14, (lo + hi) / 2, 0.016, 0.01, hi - lo, "#9da98f");
      for (let z = lo + 0.75; z < hi; z += 0.89)
        m.box((left + right) / 2, 0.141, z, right - left, 0.01, 0.017, "#9da98f");
    }
  }
}

function bulletin(m, x, z, field) {
  m.box(x, 1.94, z, 2.58, 1.63, 0.12, oak);
  m.panel(x, 1.94, z + 0.073, 2.45, 1.52, (c, w, h) => {
    c.fillStyle = field ? "#bcc9a9" : "#ae8566";
    c.fillRect(0, 0, w, h);
    if (field) {
      c.strokeStyle = "#84aaa0";
      c.lineWidth = w * 0.1;
      c.beginPath();
      c.moveTo(w * 0.2, 0);
      c.bezierCurveTo(w * 0.99, h * 0.3, -w * 0.09, h * 0.66, w * 0.7, h);
      c.stroke();
      for (let i = -2; i < 9; i++) {
        c.strokeStyle = "#f2e0b6";
        c.lineWidth = 6;
        c.beginPath();
        c.moveTo(i * w * 0.19, 0);
        c.lineTo((i + 0.9) * w * 0.19, h);
        c.stroke();
      }
      for (let j = 1; j < 5; j++) {
        c.beginPath();
        c.moveTo(0, j * h * 0.17);
        c.lineTo(w, (j + 0.9) * h * 0.17);
        c.stroke();
      }
      for (const [u, v] of [
        [0.24, 0.34],
        [0.59, 0.55],
        [0.77, 0.29],
      ]) {
        c.fillStyle = "#ad5943";
        c.beginPath();
        c.arc(u * w, v * h, 10, 0, Math.PI * 2);
        c.fill();
      }
    } else
      for (let i = 0; i < 6; i++) {
        const px = (0.055 + (i % 3) * 0.31) * w,
          py = (0.07 + Math.floor(i / 3) * 0.47) * h;
        c.fillStyle = i % 3 === 1 ? "#d9dbc1" : "#fff0d4";
        c.fillRect(px, py, w * 0.26, h * 0.37);
        c.fillStyle = "#6c8076";
        c.fillRect(px + w * 0.025, py + h * 0.03, w * 0.19, h * 0.038);
        for (let j = 0; j < 4; j++)
          c.fillRect(px + w * 0.025, py + h * (0.12 + j * 0.042), w * (j === 3 ? 0.12 : 0.2), h * 0.012);
        c.fillStyle = "#ac5947";
        c.beginPath();
        c.arc(px + w * 0.13, py + 7, 4, 0, Math.PI * 2);
        c.fill();
      }
  });
}

function table(m, x, z, w, d) {
  m.box(x, 1.0, z, w, 0.14, d, oak);
  for (const dx of [-1, 1])
    for (const dz of [-1, 1])
      m.box(x + dx * (w / 2 - 0.13), 0.54, z + dz * (d / 2 - 0.13), 0.09, 0.86, 0.09, enamel);
}

function desk(m, x, z, index) {
  table(m, x, z, 1.92, 1.02);
  const monitorX = x - 0.05,
    monitorZ = z + 0.27;
  m.box(monitorX, 1.105, monitorZ - 0.1, 0.53, 0.065, 0.29, dark);
  m.box(monitorX, 1.28, monitorZ - 0.03, 0.11, 0.34, 0.075, enamel);
  m.box(monitorX, 1.49, monitorZ, 0.83, 0.49, 0.1, dark);
  m.box(monitorX, 1.5, monitorZ - 0.061, 0.73, 0.395, 0.022, index % 2 ? "#8ab7a4" : "#92b3be");
  m.box(x + 0.06, 1.088, z - 0.14, 0.64, 0.029, 0.215, "#657a70");
  m.box(x - 0.58, 1.087, z - 0.17, 0.33, 0.024, 0.3, paper, index * 0.15);
  m.tube(x + 0.65, 1.14, z + 0.06, 0.075, 0.16, index % 2 ? "#b77662" : "#5e8e81");
}

function chair(m, x, z, color) {
  m.box(x, 0.68, z, 0.67, 0.14, 0.61, color);
  m.box(x, 1.0, z - 0.27, 0.65, 0.54, 0.105, color);
  m.tube(x, 0.41, z, 0.08, 0.46, dark);
  for (let i = 0; i < 3; i++) m.box(x, 0.205, z, 0.61, 0.052, 0.065, dark, (i * Math.PI) / 3);
}

function agent(m, p, x, z) {
  const hardware = robotHardware(p.id),
    finish = ["#aebdc0", "#678e91", "#b3ad8c", "#a88c74", "#84a287", "#8591aa"][hardware.finish % 6];
  m.tag(p.id);
  m.box(x, 1.01, z, 0.44, 0.51, 0.36, finish);
  m.box(x, 1.29, z, 0.16, 0.14, 0.16, dark);
  m.box(x, 1.52, z, 0.58, 0.43, 0.42, finish);
  m.panel(x, 1.53, z + 0.216, 0.52, 0.35, (c, w, h) => {
    const original = document.createElement("canvas");
    original.width = original.height = 200;
    drawRobot(original.getContext("2d"), hardware);
    c.drawImage(original, 32, 59, 137, 84, 0, 0, w, h);
  });
  for (const dx of [-0.3, 0.3]) m.box(x + dx, 1.0, z + 0.035, 0.12, 0.35, 0.14, finish);
  if (hardware.aerial % 3) {
    m.tube(x - 0.14, 1.84, z, 0.018, 0.21, dark);
    m.leaf(x - 0.14, 1.96, z, 0.055, 0.052, 0.055, "#dba665");
  }
}

function shelf(m, x, z) {
  for (const dx of [-1.28, 1.28]) m.box(x + dx, 1.02, z, 0.085, 1.8, 0.53, dark);
  for (const y of [0.23, 0.84, 1.53, 1.94]) m.box(x, y, z, 2.67, 0.078, 0.56, oak);
  const colors = ["#ba765c", "#c0ae88", "#728b79", "#819aa0"];
  for (let r = 0; r < 2; r++)
    for (let i = 0; i < 9; i++) {
      const h = 0.34 + (i % 3) * 0.065,
        px = x - 1.1 + i * 0.225;
      m.box(px, (r ? 0.88 : 0.27) + h / 2, z, 0.175, h, 0.36, colors[(i + r) % 4]);
      m.box(px, (r ? 0.88 : 0.27) + h * 0.7, z + 0.19, 0.085, 0.044, 0.012, paper);
    }
}

function cameraStand(m, x, z) {
  for (let i = 0; i < 3; i++) {
    const a = (i * 2 * Math.PI) / 3;
    m.rod([x + Math.cos(a) * 0.49, 0.16, z + Math.sin(a) * 0.49], [x, 1.44, z], 0.041, dark);
  }
  m.box(x, 1.6, z, 0.45, 0.26, 0.27, enamel);
  m.box(x, 1.63, z + 0.2, 0.2, 0.19, 0.2, dark);
}

function printCart(m, x, z) {
  for (const dx of [-0.48, 0.48])
    for (const dz of [-0.22, 0.22]) m.leaf(x + dx, 0.23, z + dz, 0.085, 0.1, 0.055, dark);
  m.box(x, 0.53, z, 1.2, 0.48, 0.67, "#58756f");
  m.box(x, 0.84, z, 1.24, 0.14, 0.73, oak);
  m.box(x - 0.25, 1.01, z, 0.62, 0.27, 0.5, "#597475");
  m.box(x - 0.25, 1.16, z, 0.62, 0.055, 0.5, "#c5c7ad");
  m.box(x - 0.25, 1.02, z + 0.255, 0.46, 0.05, 0.025, dark);
  for (let i = 0; i < 4; i++) m.box(x + 0.32, 0.94 + i * 0.041, z, 0.43, 0.034, 0.48, paper, i * 0.035);
  m.box(x + 0.32, 1.086, z + 0.09, 0.34, 0.008, 0.052, enamel);
}

export function roomWorkstations(m, room, roomIndex, people) {
  const roster = people.filter((p) => p.teamIds.includes(room.id)),
    members = [];
  for (const [j, [x, z]] of desks[roomIndex].entries()) {
    const seatZ = z - 0.71,
      person = roster[j];
    m.tag(room.id);
    desk(m, x, z, j + roomIndex);
    chair(m, x, seatZ, roomIndex ? "#507f75" : "#b47660");
    if (person) {
      agent(m, person, x, seatZ);
      members.push({ id: person.id, name: person.name, room: room.id, at: [x, 1.96, seatZ] });
    }
  }
  return members;
}

export function newsroomModel(s, rooms) {
  const m = modelKit(),
    members = [];
  streetBlock(m);
  newsroomShell(m, s, rooms);
  rooms.forEach((room, i) => {
    m.tag(room.id);
    bulletin(m, i ? 4.96 : -4.82, -3.4, Boolean(i));
    shelf(m, i ? 0.98 : -4.8, -2.98);
    if (i) cameraStand(m, 5.95, 2.15);
    else printCart(m, -5.42, 2.48);
    plant(m, i ? 6.32 : -6.38, 0.14, i ? -2.86 : 2.42, 0.86);
    members.push(...roomWorkstations(m, room, i, s.people));
  });
  m.tag(s.rootGroupId);
  m.panel(-4.55, 0.352, 3.929, 2.97, 0.35, (c, w, h) => {
    c.fillStyle = "#3a6460";
    c.fillRect(0, 0, w, h);
    c.fillStyle = "#fff1cf";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.font = "bold " + Math.floor(h * 0.76) + "px Georgia";
    c.fillText(s.name, w / 2, h * 0.54, w * 0.93);
  });
  return {
    group: m.build(),
    walls: floorWalls(
      0.02,
      0.05,
      14.04,
      7.46,
      0.62,
      3.32,
      [
        [
          [-0.7, 0.91, 1.04],
          [-0.7, 0.91, 3.74],
        ],
      ],
      1,
      1,
    ),
    dispose: m.dispose,
    members,
    rooms: rooms.map((r, i) => ({
      id: r.id,
      name: r.name,
      color: r.color,
      center: centers[i],
      count: s.people.filter((p) => p.teamIds.includes(r.id)).length,
      at: [centers[i], 3.64, -3.62],
    })),
  };
}
