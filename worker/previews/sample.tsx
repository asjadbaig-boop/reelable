// A drawn shop owner, a product and a logo. Only for the previews in the web app, so that no real person or shop is shown there.
import { Composition, interpolate, registerRoot, Still, useCurrentFrame, useVideoConfig } from "remotion";
import { HOLDS, WORDS } from "./words.ts";

const SKIN = "#c68552", SHADE = "#a5673f", HAIR = "#2b1d18", KURTA = "#1f6f78", KURTA_DARK = "#185a62", BRAND = "#c2255c";
const CLOTHS = [{ color: "#c2255c", stripe: "#f6d5e0" }, { color: "#f0a202", stripe: "#fff3d6" }, { color: "#1f6f78", stripe: "#d7eef0" }, { color: "#5c4b8a", stripe: "#e4def4" }];

/** One folded piece of cloth, seen from the front. */
function Cloth({ x, y, w, h, color, stripe }: { x: number; y: number; w: number; h: number; color: string; stripe: string }) {
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={h * 0.42} fill={color} />
      {[0.68, 0.76, 0.84].map((k, i) => <rect key={k} x={x + w * k} y={y} width={w * (i === 1 ? 0.045 : 0.02)} height={h} fill={stripe} opacity={0.9} />)}
      {[0.36, 0.66].map((k) => <path key={k} d={`M ${x + h * 0.5} ${y + h * k} H ${x + w - h * 0.12}`} stroke="#000" strokeOpacity={0.2} strokeWidth={h * 0.045} strokeLinecap="round" />)}
      <path d={`M ${x + h * 0.4} ${y + h * 0.12} H ${x + w - h * 0.4}`} stroke="#fff" strokeOpacity={0.35} strokeWidth={h * 0.05} strokeLinecap="round" />
    </g>
  );
}
const Stack = ({ x, y, w, h, count }: { x: number; y: number; w: number; h: number; count: number }) =>
  <>{CLOTHS.slice(0, count).map((c, i) => <Cloth key={c.color} x={x + (i % 2 ? w * 0.03 : 0)} y={y + i * h * 0.97} w={w * (i % 2 ? 0.94 : 1)} h={h} {...c} />)}</>;

function Shop() {
  const shelf = (x: number, y: number, first: number) => (
    <g key={`${x} ${y}`}>
      {[0, 1, 2].map((i) => { const c = [...CLOTHS, { color: "#d95d39", stripe: "" }, { color: "#efe0c4", stripe: "" }][(first + i) % 6]; return <rect key={i} x={x + 18 + i * 4} y={y - 46 * (i + 1)} width={214 - i * 8} height={42} rx={16} fill={c.color} />; })}
      <rect x={x} y={y} width={250} height={20} fill="#b98d62" />
    </g>);
  return (
    <g style={{ filter: "blur(7px)" }}>
      <rect x={-40} y={-40} width={1160} height={2000} fill="#efe3cf" />
      <circle cx={540} cy={640} r={560} fill="#fbf5ea" />
      {[360, 660, 960, 1260].flatMap((y, i) => [shelf(-10, y, i), shelf(840, y + 40, i + 3)])}
    </g>
  );
}

function Speaker() {
  const frame = useCurrentFrame(), { fps } = useVideoConfig(), t = frame / fps, ease = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
  const talking = WORDS.some((w) => t >= w.start && t < w.end), open = talking ? 0.3 + 0.7 * Math.abs(Math.sin(t * 13)) : 0;
  const turn = Math.sin(t * 1.7) * 1.6, sway = Math.sin(t * 1.1) * 7, blink = t % 2.9 < 0.12 ? 0.08 : 1;
  const up = interpolate(t, [HOLDS.start - 0.1, HOLDS.start + 0.4, HOLDS.end - 0.4, HOLDS.end], [1, 0, 0, 1], ease), lift = up * up * (3 - 2 * up) * 1000;
  return (
    <svg viewBox="0 0 1080 1920" width={1080} height={1920}>
      <Shop />
      <g transform={`translate(${sway} 0)`}>
        <path d="M468 860V1015C468 1075 612 1075 612 1015V860Z" fill={SHADE} />
        <path d="M540 1012C640 1012 700 1034 770 1070C905 1140 962 1300 990 1960H90C118 1300 175 1140 310 1070C380 1034 440 1012 540 1012Z" fill={KURTA} />
        <path d="M770 1070C905 1140 962 1300 990 1960H860C850 1500 830 1230 770 1070Z" fill={KURTA_DARK} opacity={0.6} />
        <path d="M452 1004C476 1082 604 1082 628 1004L664 1040C628 1142 452 1142 416 1040Z" fill={KURTA_DARK} />
        <rect x={520} y={1112} width={40} height={380} rx={12} fill={KURTA_DARK} />
        {[1160, 1250, 1340].map((y) => <circle key={y} cx={540} cy={y} r={9} fill="#f3deb0" />)}
        <g transform={`rotate(${turn} 540 960)`}>
          <ellipse cx={362} cy={706} rx={30} ry={46} fill={SHADE} /><ellipse cx={718} cy={706} rx={30} ry={46} fill={SHADE} />
          <path d="M362 640C362 500 440 440 540 440S718 500 718 640C718 800 650 930 540 930S362 800 362 640Z" fill={SKIN} />
          <path d="M600 446C676 470 718 540 718 640C718 800 650 930 540 930C640 880 668 700 600 446Z" fill={SHADE} opacity={0.28} />
          <path d="M346 676C318 470 424 372 556 376C694 380 762 480 734 676C726 632 712 600 692 566C620 578 522 566 452 516C408 546 372 600 346 676Z" fill={HAIR} />
          <path d="M430 630Q468 602 508 624M572 624Q612 602 650 630" stroke={HAIR} strokeWidth={13} strokeLinecap="round" fill="none" />
          {[470, 610].map((x) => <g key={x} transform={`translate(${x} 672) scale(1 ${blink})`}><ellipse rx={27} ry={18} fill="#fff" /><circle r={13.5} fill={HAIR} /><circle cx={5} cy={-5} r={4} fill="#fff" /></g>)}
          <path d="M541 694C534 730 520 752 528 764C536 772 548 772 556 764" stroke={SHADE} strokeWidth={8} strokeLinecap="round" fill="none" />
          <ellipse cx={440} cy={776} rx={40} ry={24} fill="#d9694f" opacity={0.18} /><ellipse cx={640} cy={776} rx={40} ry={24} fill="#d9694f" opacity={0.18} />
          <path d={`M472 818Q540 ${846} 608 818Q${596} ${858 + 34 * open} 540 ${866 + 40 * open}Q${484} ${858 + 34 * open} 472 818Z`} fill="#7a2a2a" />
          <path d={`M484 824Q540 846 596 824Q${590} ${838 + 6 * open} 540 ${850 + 6 * open}Q490 ${838 + 6 * open} 484 824Z`} fill="#fff" />
        </g>
      </g>
      <g transform={`translate(${sway * 0.6} ${lift}) rotate(${-5 + Math.sin(t * 2.3) * 1.5} 780 1300)`}>
        <path d="M985 1900L850 1420" stroke={KURTA_DARK} strokeWidth={170} strokeLinecap="round" />
        <path d="M840 1400L812 1330" stroke={SKIN} strokeWidth={96} strokeLinecap="round" />
        <Stack x={590} y={1010} w={410} h={104} count={3} />
        <path d="M842 1338C836 1290 822 1262 800 1250" stroke={SKIN} strokeWidth={44} strokeLinecap="round" fill="none" />
      </g>
    </svg>
  );
}
const Product = () => <svg viewBox="0 0 1000 1000" width={1000} height={1000}><rect width={1000} height={1000} fill="#fff" /><Stack x={130} y={160} w={740} h={176} count={4} /></svg>;
const Logo = () => (
  <svg viewBox="0 0 600 600" width={600} height={600}>
    <circle cx={300} cy={300} r={296} fill={BRAND} />
    <path d="M176 246H424L452 456Q454 478 432 478H168Q146 478 148 456Z" fill="#fff" />
    <path d="M232 290V212A68 68 0 0 1 368 212V290" stroke="#fff" strokeWidth={28} strokeLinecap="round" fill="none" />
    <path d="M232 262V290M368 262V290" stroke={BRAND} strokeWidth={28} strokeLinecap="round" />
  </svg>);

const last = WORDS.at(-1)!.end + 0.5;
registerRoot(() => <>
  <Composition id="Speaker" component={Speaker} width={1080} height={1920} fps={30} durationInFrames={Math.round(last * 30)} />
  <Still id="Product" component={Product} width={1000} height={1000} />
  <Still id="Logo" component={Logo} width={600} height={600} />
</>);
