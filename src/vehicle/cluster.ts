import * as T from "three";
import type { Drive } from "./drive";

const maxSpeedKmh = 180;
const maxTachRpm = 7000;
const redlineRpm = 5750;
const compassLabels = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const forwardVec = new T.Vector3();

function drawDial(
  title: string,
  max: number,
  step: number,
  major: number,
  redStart: number,
  scaleLabel?: number,
) {
  const size = 256;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  const cx = size / 2;
  const cy = size / 2;

  // Deep Wrangler JL instrument face with subtle metallic rim.
  const bg = g.createRadialGradient(cx, cy, 12, cx, cy, 124);
  bg.addColorStop(0, "#0c0f14");
  bg.addColorStop(0.72, "#07090c");
  bg.addColorStop(0.95, "#11151b");
  bg.addColorStop(1, "#050608");
  g.fillStyle = bg;
  g.beginPath();
  g.arc(cx, cy, 126, 0, Math.PI * 2);
  g.fill();

  // Subtle amber inner accent ring matching the original cluster styling.
  g.strokeStyle = "rgba(235, 130, 38, 0.58)";
  g.lineWidth = 2.5;
  g.beginPath();
  g.arc(cx, cy, 56, 0, Math.PI * 2);
  g.stroke();

  g.strokeStyle = "rgba(180, 192, 204, 0.25)";
  g.lineWidth = 1.5;
  g.beginPath();
  g.arc(cx, cy, 120, 0, Math.PI * 2);
  g.stroke();

  // Scale sweep: 135 deg (7:30) clockwise to 405 deg (4:30) = 270 deg total.
  const aStart = (135 * Math.PI) / 180;
  const sweep = (270 * Math.PI) / 180;
  const redAngle = aStart + (redStart / max) * sweep;
  const endAngle = aStart + sweep;

  // Outer amber halo ring + redline arc.
  g.strokeStyle = "rgba(245, 138, 32, 0.72)";
  g.lineWidth = 3;
  g.beginPath();
  g.arc(cx, cy, 108, aStart, Math.min(redAngle, endAngle));
  g.stroke();

  if (redStart < max) {
    g.strokeStyle = "#ef4444";
    g.lineWidth = 6;
    g.beginPath();
    g.arc(cx, cy, 106.5, redAngle, endAngle);
    g.stroke();
  }

  // Ticks & numerals.
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = "700 22px 'Barlow Condensed', Arial, sans-serif";
  for (let v = 0; v <= max; v += step) {
    const t = v / max;
    const a = aStart + t * sweep;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    const isMaj = Math.abs(v % major) < 1e-6;
    const isRed = v >= redStart;
    const rOut = 105;
    const rIn = isMaj ? 89 : 97;
    g.strokeStyle = isRed ? "#f87171" : isMaj ? "#f3f6fa" : "#8b95a0";
    g.lineWidth = isMaj ? 3.2 : 1.7;
    g.beginPath();
    g.moveTo(cx + rIn * cos, cy + rIn * sin);
    g.lineTo(cx + rOut * cos, cy + rOut * sin);
    g.stroke();

    if (isMaj) {
      const rTxt = 74;
      g.fillStyle = isRed ? "#fca5a5" : "#eef2f6";
      const label = scaleLabel ? String(v / scaleLabel) : String(v);
      g.fillText(label, cx + rTxt * cos, cy + rTxt * sin + 1);
    }
  }

  // Unit legend.
  g.fillStyle = "rgba(214, 222, 232, 0.85)";
  g.font = "700 13px Inter, Arial, sans-serif";
  g.fillText(title, cx, cy + 84);

  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeNeedle(radius: number, mat: T.MeshBasicMaterial) {
  const pivot = new T.Group();
  const shape = new T.Shape();
  shape.moveTo(-radius * 0.042, -radius * 0.14);
  shape.lineTo(radius * 0.042, -radius * 0.14);
  shape.lineTo(radius * 0.012, radius * 0.84);
  shape.lineTo(-radius * 0.012, radius * 0.84);
  shape.closePath();
  const needle = new T.Mesh(new T.ShapeGeometry(shape), mat);
  needle.position.z = 0.0014;
  const cap = new T.Mesh(
    new T.CircleGeometry(radius * 0.115, 20),
    new T.MeshBasicMaterial({ color: 0x1a1f26 }),
  );
  cap.position.z = 0.002;
  const capRing = new T.Mesh(
    new T.RingGeometry(radius * 0.095, radius * 0.125, 20),
    new T.MeshBasicMaterial({ color: 0x737d87 }),
  );
  capRing.position.z = 0.0021;
  pivot.add(needle, cap, capRing);
  return pivot;
}

function orientOnPlane(
  group: T.Group,
  assetPos: T.Vector3,
  assetNormal: T.Vector3,
  transform: T.Matrix4,
  offset = 0.0016,
) {
  const worldPos = assetPos.clone().applyMatrix4(transform);
  const worldNorm = assetNormal.clone().transformDirection(transform).normalize();
  group.position.copy(worldPos).addScaledVector(worldNorm, offset);
  group.lookAt(group.position.clone().add(worldNorm));
}

export function createCluster(transform: T.Matrix4) {
  const root = new T.Group();
  root.name = "instrument-cluster";

  const scaleFactor = new T.Vector3().setFromMatrixScale(transform).x;
  const dialRadius = 0.043562 * scaleFactor;
  const dialNormal = new T.Vector3(0, 0.12507, -0.99215);

  const tachTex = drawDial("RPM x1000", maxTachRpm, 250, 1000, redlineRpm, 1000);
  const speedTex = drawDial("KM/H", maxSpeedKmh, 10, 20, 160);

  const tachFaceMat = new T.MeshBasicMaterial({
    map: tachTex,
    color: 0xffffff,
  });
  const speedFaceMat = new T.MeshBasicMaterial({
    map: speedTex,
    color: 0xffffff,
  });
  const needleMat = new T.MeshBasicMaterial({ color: 0xff8224 });

  const discGeo = new T.CircleGeometry(dialRadius * 0.96, 32);

  // Left dial from driver POV: Tachometer
  const tachGroup = new T.Group();
  orientOnPlane(
    tachGroup,
    new T.Vector3(0.475976, 1.267968, 0.589391),
    dialNormal,
    transform,
  );
  const tachFace = new T.Mesh(discGeo, tachFaceMat);
  const tachNeedle = makeNeedle(dialRadius, needleMat);
  tachGroup.add(tachFace, tachNeedle);

  // Right dial from driver POV: Speedometer
  const speedGroup = new T.Group();
  orientOnPlane(
    speedGroup,
    new T.Vector3(0.28963, 1.267968, 0.580688),
    dialNormal,
    transform,
  );
  const speedFace = new T.Mesh(discGeo, speedFaceMat);
  const speedNeedle = makeNeedle(dialRadius, needleMat);
  speedGroup.add(speedFace, speedNeedle);

  // Center EVIC digital display between the dials
  const lcdCanvas = document.createElement("canvas");
  lcdCanvas.width = 256;
  lcdCanvas.height = 360;
  const lcdCtx = lcdCanvas.getContext("2d")!;
  const lcdTex = new T.CanvasTexture(lcdCanvas);
  lcdTex.colorSpace = T.SRGBColorSpace;
  lcdTex.anisotropy = 4;
  const lcdMat = new T.MeshBasicMaterial({
    map: lcdTex,
    color: 0xffffff,
  });
  const lcdGroup = new T.Group();
  orientOnPlane(
    lcdGroup,
    new T.Vector3(0.3849, 1.2796, 0.5924),
    new T.Vector3(0.01133, 0.14321, -0.98963),
    transform,
    0.0018,
  );
  const lcdMesh = new T.Mesh(
    new T.PlaneGeometry(0.0505 * scaleFactor * 0.94, 0.0726 * scaleFactor * 0.9),
    lcdMat,
  );
  lcdGroup.add(lcdMesh);

  root.add(tachGroup, speedGroup, lcdGroup);

  let lastKey = "";
  let lastIllum = -1;

  function renderLcd(
    kmh: number,
    gearText: string,
    driveText: string,
    modeText: string,
    rpmText: number,
    compass: string,
    parking: boolean,
    slipping: boolean,
    four: boolean,
    low: boolean,
  ) {
    const g = lcdCtx;
    const W = lcdCanvas.width;
    const H = lcdCanvas.height;

    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#101824");
    bg.addColorStop(0.5, "#090e15");
    bg.addColorStop(1, "#0d131c");
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);

    // Subtle bezel border
    g.strokeStyle = "rgba(130, 158, 190, 0.25)";
    g.lineWidth = 4;
    g.strokeRect(2, 2, W - 4, H - 4);

    // Top status bar: compass | gear | drivetrain
    g.fillStyle = "rgba(255, 255, 255, 0.06)";
    g.fillRect(4, 4, W - 8, 52);
    g.textBaseline = "middle";
    g.font = "700 24px Inter, Arial, sans-serif";
    g.textAlign = "left";
    g.fillStyle = "#b8c7d8";
    g.fillText(compass, 18, 31);

    // Gear badge centered
    g.textAlign = "center";
    g.fillStyle = parking ? "#ef4444" : "#f59e0b";
    g.font = "800 32px 'Barlow Condensed', Arial, sans-serif";
    g.fillText(gearText, W / 2, 31);

    // Drivetrain badge right
    g.textAlign = "right";
    g.fillStyle = low ? "#fbbf24" : four ? "#f59e0b" : "#9aa8b8";
    g.font = "700 22px 'Barlow Condensed', Arial, sans-serif";
    g.fillText(driveText, W - 18, 31);

    // Divider line
    g.fillStyle = "rgba(245, 158, 11, 0.45)";
    g.fillRect(16, 58, W - 32, 2);

    // Digital speed hero
    g.textAlign = "center";
    g.fillStyle = "#f4f7fb";
    g.font = "900 116px 'Barlow Condensed', Arial, sans-serif";
    g.fillText(String(kmh), W / 2, 168);

    g.fillStyle = "#94a6b8";
    g.font = "700 24px Inter, Arial, sans-serif";
    g.fillText("KM/H", W / 2, 232);

    // Status warning strip (parking / slip)
    if (parking || slipping) {
      g.fillStyle = parking
        ? "rgba(239, 68, 68, 0.85)"
        : "rgba(245, 158, 11, 0.85)";
      g.fillRect(28, 256, W - 56, 32);
      g.fillStyle = "#0b0f14";
      g.font = "800 20px Inter, Arial, sans-serif";
      g.fillText(parking ? "BRAKE" : "SLIP", W / 2, 272);
    } else {
      g.fillStyle = "rgba(148, 166, 184, 0.35)";
      g.fillRect(40, 270, W - 80, 2);
    }

    // Bottom bar: transmission mode + live RPM
    g.textAlign = "left";
    g.fillStyle = modeText === "MAN" ? "#fbbf24" : "#b8c7d8";
    g.font = "700 22px 'Barlow Condensed', Arial, sans-serif";
    g.fillText(modeText, 18, 324);

    g.textAlign = "right";
    g.fillStyle = rpmText >= redlineRpm ? "#f87171" : "#d9e2ec";
    g.font = "700 22px 'Barlow Condensed', Arial, sans-serif";
    g.fillText(rpmText + " RPM", W - 18, 324);

    lcdTex.needsUpdate = true;
  }

  return {
    root,
    update(d: Drive, night: number) {
      const kmhFloat = Math.abs(d.speed) * 3.6;
      const kmh = Math.round(kmhFloat);
      const speedFrac = Math.min(1, kmhFloat / maxSpeedKmh);
      const rpmFrac = Math.min(1, Math.max(0, d.rpm) / maxTachRpm);

      // Zero at 7:30 (+135 deg CCW from +Y), full scale at 4:30 (-135 deg CW).
      speedNeedle.rotation.z = ((135 - speedFrac * 270) * Math.PI) / 180;
      tachNeedle.rotation.z = ((135 - rpmFrac * 270) * Math.PI) / 180;

      // Subtle, realistic illumination: readable by day, soft dim at night without
      // lights, crisp amber-white backlight when headlights or dusk illumination engage.
      const illum = night > 0.02
        ? d.lights
          ? 0.94
          : 0.56 + (1 - night) * 0.34
        : d.lights
          ? 1.0
          : 0.92;
      if (Math.abs(illum - lastIllum) > 0.01) {
        lastIllum = illum;
        tachFaceMat.color.setScalar(illum);
        speedFaceMat.color.setScalar(illum);
        lcdMat.color.setScalar(0.18 + illum * 0.82);
        needleMat.color.setRGB(
          Math.min(1, 0.95 * (0.65 + illum * 0.45)),
          Math.min(1, 0.48 * (0.65 + illum * 0.45)),
          Math.min(1, 0.12 * (0.65 + illum * 0.45)),
        );
      }

      // Compute compass heading octant from vehicle forward (-Z) vector.
      forwardVec.set(0, 0, -1).applyQuaternion(d.rotation);
      const yaw = Math.atan2(forwardVec.x, -forwardVec.z);
      const octant = (Math.round(yaw / (Math.PI / 4)) + 8) % 8;
      const compass = compassLabels[octant];

      const gearText = d.gear < 0 ? "R" : d.gear === 0 ? "N" : String(d.gear);
      const driveText = d.four ? (d.low ? "4L" : "4H") : "2H";
      const modeText = d.manual ? "MAN" : "AUTO";
      const rpmBucket = Math.round(d.rpm / 50) * 50;
      const slipping = !d.justReset && d.wheels.some((w) => w.slip > 0.08);
      const key = `${kmh}|${gearText}|${driveText}|${modeText}|${rpmBucket}|${compass}|${+d.parking}|${+slipping}`;
      if (key !== lastKey) {
        lastKey = key;
        renderLcd(
          kmh,
          gearText,
          driveText,
          modeText,
          rpmBucket,
          compass,
          d.parking,
          slipping,
          d.four,
          d.low,
        );
      }
    },
  };
}
