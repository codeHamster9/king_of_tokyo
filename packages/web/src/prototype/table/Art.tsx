import { useId } from "react";
import type { DiceFace } from "./data";

const INK = "#15120e";
const PAPER = "#f3e7ca";
const RED = "#e23d28";
const YELLOW = "#f3b229";
const TEAL = "#1e8a8a";

/**
 * THROWAWAY PROTOTYPE ART — hand-authored vector stand-ins for the ink &
 * halftone direction (not final illustrations). Shared across the three table
 * variants so only layout/voice varies.
 */

function useSafeId(): string {
  return useId().replace(/[^a-zA-Z0-9_-]/g, "");
}

export function MonsterPortrait({
  monsterId,
  className,
}: {
  monsterId: string;
  className?: string;
}) {
  switch (monsterId) {
    case "cyber-bunny":
      return <CyberBunnyPortrait className={className} />;
    case "gigazaur":
      return <GigazaurPortrait className={className} />;
    case "kraken":
      return <KrakenPortrait className={className} />;
    case "meka-dragon":
      return <MekaDragonPortrait className={className} />;
    case "the-king":
      return <TheKingPortrait className={className} />;
    default:
      return <AlienoidPortrait className={className} />;
  }
}

function AlienoidPortrait({ className }: { className?: string | undefined }) {
  const uid = useSafeId();
  const dots = `${uid}-dots`;
  const headClip = `${uid}-head`;
  return (
    <svg className={className} viewBox="0 0 200 200" role="img" aria-label="Alienoid">
      <defs>
        <pattern
          id={dots}
          width="7"
          height="7"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(28)"
        >
          <circle cx="2.4" cy="2.4" r="1.7" fill={INK} />
        </pattern>
        <clipPath id={headClip}>
          <path d="M50 98C46 44 72 22 100 22s54 22 50 76c-2 40-22 60-50 60s-48-20-50-60Z" />
        </clipPath>
      </defs>
      <path
        d="M27 200c0-34 30-50 73-50s73 16 73 50Z"
        fill={TEAL}
        stroke={INK}
        strokeWidth="7"
        strokeLinejoin="round"
      />
      <path d="M61 200c2-18 16-28 39-28s37 10 39 28Z" fill={PAPER} opacity=".92" />
      <path d="M120 158c22 4 44 16 50 42h-22c-4-16-16-26-34-30Z" fill={`url(#${dots})`} />
      <path
        d="M78 34C70 20 66 12 56 8"
        fill="none"
        stroke={INK}
        strokeWidth="7"
        strokeLinecap="round"
      />
      <path
        d="M122 34c8-14 12-22 22-26"
        fill="none"
        stroke={INK}
        strokeWidth="7"
        strokeLinecap="round"
      />
      <circle cx="53" cy="7" r="11" fill={RED} stroke={INK} strokeWidth="6" />
      <circle cx="148" cy="5" r="11" fill={YELLOW} stroke={INK} strokeWidth="6" />
      <path
        d="M50 98C46 44 72 22 100 22s54 22 50 76c-2 40-22 60-50 60s-48-20-50-60Z"
        fill="#6cc24a"
        stroke={INK}
        strokeWidth="7"
        strokeLinejoin="round"
      />
      <g clipPath={`url(#${headClip})`}>
        <path d="M110 16h60v150h-42c18-30 14-96-18-150Z" fill={`url(#${dots})`} />
        <path d="M118 150c14-8 26-20 32-38 8 20 2 44-18 56Z" fill={INK} opacity=".22" />
      </g>
      <path
        d="M70 60c6-14 18-22 32-24"
        fill="none"
        stroke={PAPER}
        strokeWidth="6"
        strokeLinecap="round"
        opacity=".85"
      />
      <ellipse cx="78" cy="90" rx="18" ry="25" transform="rotate(-8 78 90)" fill={INK} />
      <ellipse cx="122" cy="90" rx="18" ry="25" transform="rotate(8 122 90)" fill={INK} />
      <circle cx="72" cy="81" r="5.5" fill={PAPER} />
      <circle cx="116" cy="81" r="5.5" fill={PAPER} />
      <path d="M74 124c10 12 42 12 52 0-4 18-16 26-26 26s-22-8-26-26Z" fill={INK} />
      <path d="M84 126l5 10 4-10ZM107 126l4 10 5-10Z" fill={PAPER} />
      <path d="M93 143c5-3 9-3 14 0-4 6-10 6-14 0Z" fill="#ef476f" />
    </svg>
  );
}

function CyberBunnyPortrait({ className }: { className?: string | undefined }) {
  const uid = useSafeId();
  const dots = `${uid}-dots`;
  return (
    <svg className={className} viewBox="0 0 200 200" role="img" aria-label="Cyber Bunny">
      <defs>
        <pattern
          id={dots}
          width="7"
          height="7"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(28)"
        >
          <circle cx="2.4" cy="2.4" r="1.7" fill={INK} />
        </pattern>
      </defs>
      <path
        d="M27 200c0-28 22-44 55-48h36c33 4 55 20 55 48Z"
        fill="#3b4b5a"
        stroke={INK}
        strokeWidth="7"
        strokeLinejoin="round"
      />
      <path d="M84 156h32v30H84Z" fill="#cfd8dc" stroke={INK} strokeWidth="6" />
      <path d="M120 168c22 4 36 14 42 32h-20c-4-12-12-20-28-24Z" fill={`url(#${dots})`} />
      <path
        d="M72 66C58 42 50 20 56 8c10-4 22 2 30 18 8 14 12 28 12 42Z"
        fill="#cfd8dc"
        stroke={INK}
        strokeWidth="7"
        strokeLinejoin="round"
      />
      <path d="M66 58C58 40 55 24 59 16c5 0 12 7 17 19 4 10 6 19 6 28Z" fill="#ef476f" />
      <path
        d="M118 68c8-24 18-44 32-50 10 6 12 22 6 42-4 16-10 28-18 38Z"
        fill="#cfd8dc"
        stroke={INK}
        strokeWidth="7"
        strokeLinejoin="round"
      />
      <path d="M126 66c7-20 14-32 21-36 4 6 4 18 0 32-3 10-7 18-12 24Z" fill="#ef476f" />
      <path
        d="M50 92c0-26 20-42 50-42s50 16 50 42v34c0 26-20 42-50 42s-50-16-50-42Z"
        fill="#cfd8dc"
        stroke={INK}
        strokeWidth="7"
        strokeLinejoin="round"
      />
      <path
        d="M118 50c18 5 32 20 32 42v34c0 18-10 32-26 39 18-16 24-34 24-56V84c0-16-12-29-30-34Z"
        fill={`url(#${dots})`}
      />
      <path
        d="M62 82h76v30a10 10 0 0 1-10 10H72a10 10 0 0 1-10-10Z"
        fill={INK}
        stroke={INK}
        strokeWidth="5"
        strokeLinejoin="round"
      />
      <path d="M72 92l18-4-6 16-14 2Z" fill="#ef476f" />
      <path d="M128 92l-18-4 6 16 14 2Z" fill="#ef476f" />
      <circle cx="78" cy="94" r="3" fill={PAPER} />
      <circle cx="122" cy="94" r="3" fill={PAPER} />
      <path
        d="M82 128c0-6 6-10 18-10s18 4 18 10v8c0 8-8 14-18 14s-18-6-18-14Z"
        fill="#eef1f2"
        stroke={INK}
        strokeWidth="5"
      />
      <path d="M96 128h8l-4 5Z" fill="#ef476f" stroke={INK} strokeWidth="2" />
      <path d="M91 140h7v11h-7ZM102 140h7v11h-7Z" fill="#fdfaf0" stroke={INK} strokeWidth="3" />
      <circle cx="64" cy="130" r="6" fill={YELLOW} stroke={INK} strokeWidth="4" />
      <circle cx="136" cy="130" r="6" fill={YELLOW} stroke={INK} strokeWidth="4" />
    </svg>
  );
}

function GigazaurPortrait({ className }: { className?: string | undefined }) {
  const uid = useSafeId();
  const dots = `${uid}-dots`;
  return (
    <svg className={className} viewBox="0 0 200 200" role="img" aria-label="Gigazaur">
      <defs>
        <pattern
          id={dots}
          width="7"
          height="7"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(28)"
        >
          <circle cx="2.4" cy="2.4" r="1.7" fill={INK} />
        </pattern>
      </defs>
      <path
        d="M22 200c0-32 32-50 78-50s78 18 78 50Z"
        fill="#2b6fa8"
        stroke={INK}
        strokeWidth="7"
        strokeLinejoin="round"
      />
      <path d="M118 158c24 4 46 16 54 42h-26c-4-16-16-26-34-30Z" fill={`url(#${dots})`} />
      <path
        d="M116 58 142 14l8 38 28-16-8 36 24 8-28 22Z"
        fill={YELLOW}
        stroke={INK}
        strokeWidth="6"
        strokeLinejoin="round"
      />
      <path
        d="M50 120h112l-6 34c-4 16-18 26-36 26H88c-18 0-32-12-34-30Z"
        fill="#7bc043"
        stroke={INK}
        strokeWidth="7"
        strokeLinejoin="round"
      />
      <path
        d="M42 108C38 58 66 26 106 26c38 0 64 26 66 62l-2 24H70c-10 0-18-2-28-4Z"
        fill="#7bc043"
        stroke={INK}
        strokeWidth="7"
        strokeLinejoin="round"
      />
      <path d="M138 46c18 14 28 34 26 58l-2 8h-26c6-22 6-44 2-66Z" fill={`url(#${dots})`} />
      <path d="M58 112h104l-6 18H66Z" fill={INK} />
      <path
        d="M68 112l8 12 8-12 8 12 8-12 8 12 8-12 8 12 8-12 8 12 8-12 8 12 8-12Z"
        fill="#f6ecd5"
        stroke={INK}
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <path
        d="M74 132l7-12 7 12 7-12 7 12 7-12 7 12 7-12 7 12 7-12 7 12 7-12 7 12Z"
        fill="#f6ecd5"
        stroke={INK}
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <path
        d="M108 62c10-4 22-2 30 6"
        fill="none"
        stroke={INK}
        strokeWidth="7"
        strokeLinecap="round"
      />
      <circle cx="126" cy="82" r="15" fill="#f6ecd5" stroke={INK} strokeWidth="5" />
      <ellipse cx="128" cy="83" rx="4.5" ry="9" fill={INK} />
      <circle cx="66" cy="84" r="4.5" fill={INK} />
      <path
        d="M70 48c10-8 22-12 36-12"
        fill="none"
        stroke="#f6ecd5"
        strokeWidth="5"
        strokeLinecap="round"
        opacity=".8"
      />
    </svg>
  );
}

function KrakenPortrait({ className }: { className?: string | undefined }) {
  const uid = useSafeId();
  const dots = `${uid}-dots`;
  const tentacles = [
    "M18 176C28 140 56 128 78 142",
    "M182 178C170 138 144 126 122 140",
    "M38 200C40 166 62 148 88 154",
    "M162 200C160 166 138 148 112 154",
  ];
  return (
    <svg className={className} viewBox="0 0 200 200" role="img" aria-label="Kraken">
      <defs>
        <pattern
          id={dots}
          width="7"
          height="7"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(28)"
        >
          <circle cx="2.4" cy="2.4" r="1.7" fill={INK} />
        </pattern>
      </defs>
      {tentacles.map((d) => (
        <g key={d}>
          <path d={d} fill="none" stroke={INK} strokeWidth="20" strokeLinecap="round" />
          <path d={d} fill="none" stroke="#7a4bb3" strokeWidth="11" strokeLinecap="round" />
        </g>
      ))}
      <circle cx="46" cy="150" r="4" fill="#f6ecd5" stroke={INK} strokeWidth="2" />
      <circle cx="66" cy="138" r="4" fill="#f6ecd5" stroke={INK} strokeWidth="2" />
      <circle cx="154" cy="150" r="4" fill="#f6ecd5" stroke={INK} strokeWidth="2" />
      <circle cx="134" cy="138" r="4" fill="#f6ecd5" stroke={INK} strokeWidth="2" />
      <path
        d="M62 60C42 44 40 24 46 12c18 8 32 24 38 40Z"
        fill="#7a4bb3"
        stroke={INK}
        strokeWidth="7"
        strokeLinejoin="round"
      />
      <path
        d="M138 60c20-16 22-36 16-48-18 8-32 24-38 40Z"
        fill="#7a4bb3"
        stroke={INK}
        strokeWidth="7"
        strokeLinejoin="round"
      />
      <path
        d="M48 100C48 46 72 20 100 20s52 26 52 80c0 42-20 68-52 68s-52-26-52-68Z"
        fill="#8a5bd6"
        stroke={INK}
        strokeWidth="7"
        strokeLinejoin="round"
      />
      <path
        d="M124 30c14 12 24 34 24 70 0 30-10 52-24 62 10-22 16-42 16-64 0-26-6-48-16-68Z"
        fill={`url(#${dots})`}
      />
      <circle cx="76" cy="98" r="20" fill={YELLOW} stroke={INK} strokeWidth="6" />
      <circle cx="124" cy="98" r="20" fill={YELLOW} stroke={INK} strokeWidth="6" />
      <circle cx="78" cy="102" r="8" fill={INK} />
      <circle cx="126" cy="102" r="8" fill={INK} />
      <circle cx="73" cy="92" r="4" fill="#f6ecd5" />
      <circle cx="121" cy="92" r="4" fill="#f6ecd5" />
      <path
        d="M90 126h20l-10 15Z"
        fill="#f6ecd5"
        stroke={INK}
        strokeWidth="4"
        strokeLinejoin="round"
      />
      <circle cx="82" cy="54" r="6" fill="#b98ee8" />
      <circle cx="104" cy="40" r="5" fill="#b98ee8" />
      <circle cx="120" cy="58" r="4" fill="#b98ee8" />
    </svg>
  );
}

function MekaDragonPortrait({ className }: { className?: string | undefined }) {
  const uid = useSafeId();
  const dots = `${uid}-dots`;
  return (
    <svg className={className} viewBox="0 0 200 200" role="img" aria-label="Meka Dragon">
      <defs>
        <pattern
          id={dots}
          width="7"
          height="7"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(28)"
        >
          <circle cx="2.4" cy="2.4" r="1.7" fill={INK} />
        </pattern>
      </defs>
      <path
        d="M24 200c0-30 26-46 58-50h36c32 4 58 20 58 50Z"
        fill="#3b4b5a"
        stroke={INK}
        strokeWidth="7"
        strokeLinejoin="round"
      />
      <path d="M80 152h40v30H80Z" fill="#b8c4cc" stroke={INK} strokeWidth="6" />
      <rect x="90" y="156" width="20" height="8" fill="#3b4b5a" />
      <path d="M120 166c24 4 42 14 48 34h-22c-4-14-14-24-30-28Z" fill={`url(#${dots})`} />
      <path
        d="M62 54 48 14 78 36Z"
        fill={YELLOW}
        stroke={INK}
        strokeWidth="6"
        strokeLinejoin="round"
      />
      <path
        d="M138 54 152 14 122 36Z"
        fill={YELLOW}
        stroke={INK}
        strokeWidth="6"
        strokeLinejoin="round"
      />
      <path
        d="M88 34 100 8 112 34Z"
        fill="#b8c4cc"
        stroke={INK}
        strokeWidth="5"
        strokeLinejoin="round"
      />
      <path
        d="M48 94 64 42 100 28 136 42 158 94 148 136 120 156 80 156 52 136Z"
        fill={RED}
        stroke={INK}
        strokeWidth="7"
        strokeLinejoin="round"
      />
      <path
        d="M134 42 158 94l-10 42-20 16c10-26 12-52-2-82-4-10-8-18-8-28Z"
        fill={`url(#${dots})`}
      />
      <path
        d="M68 86 92 76l-4 20-20 4Z"
        fill={YELLOW}
        stroke={INK}
        strokeWidth="4"
        strokeLinejoin="round"
      />
      <path
        d="M132 86 108 76l4 20 20 4Z"
        fill={YELLOW}
        stroke={INK}
        strokeWidth="4"
        strokeLinejoin="round"
      />
      <path d="M78 86h8v7h-8zM114 86h8v7h-8z" fill={INK} />
      <path
        d="M66 112h68l-8 34-26 12-26-12Z"
        fill="#b8c4cc"
        stroke={INK}
        strokeWidth="6"
        strokeLinejoin="round"
      />
      <path
        d="M78 132h44l-6 12H84Z"
        fill="#f6ecd5"
        stroke={INK}
        strokeWidth="4"
        strokeLinejoin="round"
      />
      <path d="M88 132v12M96 132v12M104 132v12M112 132v12" stroke={INK} strokeWidth="2.5" />
      <circle cx="56" cy="120" r="6" fill={YELLOW} stroke={INK} strokeWidth="4" />
      <circle cx="148" cy="120" r="6" fill={YELLOW} stroke={INK} strokeWidth="4" />
    </svg>
  );
}

function TheKingPortrait({ className }: { className?: string | undefined }) {
  const uid = useSafeId();
  const dots = `${uid}-dots`;
  return (
    <svg className={className} viewBox="0 0 200 200" role="img" aria-label="The King">
      <defs>
        <pattern
          id={dots}
          width="7"
          height="7"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(28)"
        >
          <circle cx="2.4" cy="2.4" r="1.7" fill={INK} />
        </pattern>
      </defs>
      <path
        d="M20 200c0-34 32-52 80-52s80 18 80 52Z"
        fill="#4a3b33"
        stroke={INK}
        strokeWidth="7"
        strokeLinejoin="round"
      />
      <path d="M116 152c26 4 50 18 60 48h-30c-4-18-16-32-38-38Z" fill={`url(#${dots})`} />
      <circle cx="44" cy="100" r="15" fill="#8a6248" stroke={INK} strokeWidth="6" />
      <circle cx="156" cy="100" r="15" fill="#8a6248" stroke={INK} strokeWidth="6" />
      <path
        d="M46 98c0-40 24-64 54-64s54 24 54 64v22c0 28-22 48-54 48s-54-20-54-48Z"
        fill="#8a6248"
        stroke={INK}
        strokeWidth="7"
        strokeLinejoin="round"
      />
      <path
        d="M134 44c14 10 24 28 26 52 2 20-2 38-16 50 6-18 8-36 4-56-2-16-8-32-14-46Z"
        fill={`url(#${dots})`}
      />
      <path
        d="M60 42 68 12l14 16 18-26 18 26 14-16 8 30Z"
        fill={YELLOW}
        stroke={INK}
        strokeWidth="6"
        strokeLinejoin="round"
      />
      <rect x="58" y="40" width="84" height="15" fill={YELLOW} stroke={INK} strokeWidth="6" />
      <circle cx="68" cy="12" r="5" fill={RED} stroke={INK} strokeWidth="3" />
      <circle cx="100" cy="6" r="5" fill="#2b6fa8" stroke={INK} strokeWidth="3" />
      <circle cx="132" cy="12" r="5" fill={RED} stroke={INK} strokeWidth="3" />
      <rect x="86" y="43" width="8" height="9" fill={RED} />
      <rect x="106" y="43" width="8" height="9" fill="#2b6fa8" />
      <path
        d="M60 92c12-8 26-10 40-6 14-4 28-2 40 6"
        fill="none"
        stroke={INK}
        strokeWidth="10"
        strokeLinecap="round"
      />
      <circle cx="77" cy="103" r="10" fill="#f6ecd5" stroke={INK} strokeWidth="4" />
      <circle cx="123" cy="103" r="10" fill="#f6ecd5" stroke={INK} strokeWidth="4" />
      <circle cx="79" cy="105" r="4.5" fill={INK} />
      <circle cx="125" cy="105" r="4.5" fill={INK} />
      <path
        d="M70 120c0-14 12-22 30-22s30 8 30 22v8c0 16-12 28-30 28s-30-12-30-28Z"
        fill="#c9a27a"
        stroke={INK}
        strokeWidth="6"
      />
      <ellipse cx="88" cy="118" rx="4" ry="3" fill={INK} />
      <ellipse cx="112" cy="118" rx="4" ry="3" fill={INK} />
      <path
        d="M78 138c10 8 34 8 44 0"
        fill="none"
        stroke={INK}
        strokeWidth="7"
        strokeLinecap="round"
      />
      <path
        d="M86 142l5-10 5 10ZM104 142l5-10 5 10Z"
        fill="#f6ecd5"
        stroke={INK}
        strokeWidth="3"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function TokyoSkyline({ className }: { className?: string | undefined }) {
  const uid = useSafeId();
  const dots = `${uid}-dots`;
  return (
    <svg
      className={className}
      viewBox="0 0 640 300"
      preserveAspectRatio="xMidYMax slice"
      role="img"
      aria-label="Tokyo skyline"
    >
      <defs>
        <pattern
          id={dots}
          width="8"
          height="8"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(24)"
        >
          <circle cx="2.6" cy="2.6" r="1.9" fill={INK} />
        </pattern>
      </defs>
      <rect width="640" height="300" fill={YELLOW} />
      <rect width="640" height="120" fill={`url(#${dots})`} opacity=".22" />
      <circle cx="512" cy="84" r="66" fill={RED} stroke={INK} strokeWidth="7" />
      <circle cx="512" cy="84" r="48" fill={`url(#${dots})`} opacity=".55" />
      <path
        d="M34 80c6-20 28-26 44-16 8-20 40-22 50-2 20-2 32 8 32 18Z"
        fill="#f6ecd5"
        stroke={INK}
        strokeWidth="6"
        strokeLinejoin="round"
      />
      <path
        d="M276 52c4-14 20-18 32-10 6-12 26-14 32 0 14-2 22 4 22 10Z"
        fill="#f6ecd5"
        stroke={INK}
        strokeWidth="5"
        strokeLinejoin="round"
      />
      <path
        d="M0 246v-58h38v-34h46v52h34v-58h44v42h40v-50h46v54h38v-62h42v44h44v-40h48v50h40v-34h44v44h36v-42h60v92Z"
        fill={TEAL}
        stroke={INK}
        strokeWidth="6"
        strokeLinejoin="round"
      />
      <path d="M320 246v-44h20v-12h18v28h22v28Z" fill={`url(#${dots})`} opacity=".5" />
      <path
        d="M124 238 150 92h20l26 146Z"
        fill={RED}
        stroke={INK}
        strokeWidth="6"
        strokeLinejoin="round"
      />
      <path d="M147 108h26M139 142h42M131 178h58M125 214h70" stroke="#f6ecd5" strokeWidth="6" />
      <rect x="146" y="82" width="28" height="12" fill="#f6ecd5" stroke={INK} strokeWidth="5" />
      <path d="M160 82V44" stroke={INK} strokeWidth="6" />
      <circle cx="160" cy="38" r="8" fill={YELLOW} stroke={INK} strokeWidth="5" />
      <path d="M124 238h72" stroke={INK} strokeWidth="6" />
      <rect x="40" y="172" width="56" height="72" fill="#f6ecd5" stroke={INK} strokeWidth="6" />
      <path d="M52 186h10v10H52ZM70 186h10v10H70ZM52 206h10v10H52ZM70 206h10v10H70Z" fill={INK} />
      <path
        d="M40 172h56l-8-14H48Z"
        fill="#2b6fa8"
        stroke={INK}
        strokeWidth="5"
        strokeLinejoin="round"
      />
      <rect x="214" y="146" width="64" height="100" fill="#2b6fa8" stroke={INK} strokeWidth="6" />
      <rect x="214" y="146" width="30" height="100" fill={`url(#${dots})`} opacity=".35" />
      <path
        d="M228 162h10v10h-10ZM248 162h14v10h-14ZM228 184h10v10h-10ZM248 184h14v10h-14ZM228 206h10v10h-10ZM248 206h14v10h-14Z"
        fill="#f6ecd5"
      />
      <rect x="314" y="178" width="80" height="68" fill="#ef476f" stroke={INK} strokeWidth="6" />
      <path
        d="M330 192h12v10h-12ZM352 192h12v10h-12ZM330 212h12v10h-12ZM352 212h12v10h-12Z"
        fill="#f6ecd5"
      />
      <path
        d="M314 178h80l-12-16h-56Z"
        fill="#f6ecd5"
        stroke={INK}
        strokeWidth="5"
        strokeLinejoin="round"
      />
      <rect x="428" y="158" width="72" height="88" fill="#f6ecd5" stroke={INK} strokeWidth="6" />
      <rect x="470" y="158" width="30" height="88" fill={`url(#${dots})`} opacity=".4" />
      <path
        d="M442 172h12v10h-12ZM462 172h12v10h-12ZM442 194h12v10h-12ZM462 194h12v10h-12ZM442 216h12v10h-12ZM462 216h12v10h-12Z"
        fill={INK}
      />
      <rect x="516" y="196" width="86" height="50" fill="#3b4b5a" stroke={INK} strokeWidth="6" />
      <path
        d="M532 208h14v8h-14ZM558 208h14v8h-14ZM532 222h14v8h-14ZM558 222h14v8h-14Z"
        fill={YELLOW}
      />
      <rect x="0" y="244" width="640" height="56" fill={INK} />
      <path
        d="M0 252c30-10 54-8 82 0 26-8 50-10 78 0 28-8 52-8 78 0 30-8 54-8 84 0 28-8 54-8 80 0 26-8 52-8 78 0 28-8 54-8 80 0 28-8 52-6 80 0v10H0Z"
        fill={`url(#${dots})`}
        opacity=".3"
      />
    </svg>
  );
}

export function HeartIcon({ className }: { className?: string | undefined }) {
  return (
    <svg className={className} viewBox="0 0 48 48" aria-hidden="true">
      <path
        d="M24 43C10 33 4 25 4 16a10 10 0 0 1 20-4 10 10 0 0 1 20 4c0 9-6 17-20 27Z"
        fill={RED}
        stroke={INK}
        strokeWidth="4"
        strokeLinejoin="round"
      />
      <path
        d="M13 16c1-4 5-6 8-4"
        fill="none"
        stroke="#f6ecd5"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function CrownIcon({ className }: { className?: string | undefined }) {
  return (
    <svg className={className} viewBox="0 0 48 48" aria-hidden="true">
      <path
        d="M8 16l8 10 8-14 8 14 8-10-4 22H12Z"
        fill={YELLOW}
        stroke={INK}
        strokeWidth="4"
        strokeLinejoin="round"
      />
      <path d="M12 38h24v5H12Z" fill={RED} stroke={INK} strokeWidth="3" strokeLinejoin="round" />
      <circle cx="8" cy="15" r="4" fill="#f6ecd5" stroke={INK} strokeWidth="3" />
      <circle cx="24" cy="10" r="4" fill={RED} stroke={INK} strokeWidth="3" />
      <circle cx="40" cy="15" r="4" fill="#f6ecd5" stroke={INK} strokeWidth="3" />
    </svg>
  );
}

export function EnergyIcon({ className }: { className?: string | undefined }) {
  return (
    <svg className={className} viewBox="0 0 48 48" aria-hidden="true">
      <path
        d="M27 3 9 27h13l-4 18 22-27H26l6-15Z"
        fill={YELLOW}
        stroke={INK}
        strokeWidth="4"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function SmashIcon({ className }: { className?: string | undefined }) {
  const slashes = ["M12 8c8 10 11 21 9 34", "M25 6c8 11 11 23 9 36", "M38 8c7 10 10 21 8 34"];
  return (
    <svg className={className} viewBox="0 0 48 48" aria-hidden="true">
      {slashes.map((d) => (
        <path
          key={`under-${d}`}
          d={d}
          fill="none"
          stroke={INK}
          strokeWidth="12"
          strokeLinecap="round"
        />
      ))}
      {slashes.map((d) => (
        <path
          key={`slash-${d}`}
          d={d}
          fill="none"
          stroke={RED}
          strokeWidth="5"
          strokeLinecap="round"
        />
      ))}
    </svg>
  );
}

const PIPS: Record<"1" | "2" | "3", ReadonlyArray<readonly [number, number]>> = {
  "1": [[20, 20]],
  "2": [
    [12, 12],
    [28, 28],
  ],
  "3": [
    [11, 11],
    [20, 20],
    [29, 29],
  ],
};

export function Die({ face, className }: { face: DiceFace; className?: string | undefined }) {
  const classes = className === undefined ? "proto-die" : `proto-die ${className}`;
  return (
    <div className={classes} role="img" aria-label={`Die: ${face}`}>
      {face === "heart" ? <HeartIcon className="proto-die-glyph" /> : null}
      {face === "energy" ? <EnergyIcon className="proto-die-glyph" /> : null}
      {face === "smash" ? <SmashIcon className="proto-die-glyph" /> : null}
      {face === "1" || face === "2" || face === "3" ? (
        <svg className="proto-die-glyph" viewBox="0 0 40 40" aria-hidden="true">
          {PIPS[face].map(([cx, cy]) => (
            <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="4.6" fill={INK} />
          ))}
        </svg>
      ) : null}
    </div>
  );
}

export function CardEmblem({
  cardId,
  className,
}: {
  cardId: string;
  className?: string | undefined;
}) {
  switch (cardId) {
    case "card.fire-blast":
      return <FireBlastEmblem className={className} />;
    case "card.armor-plating":
      return <ArmorPlatingEmblem className={className} />;
    case "card.energize":
      return <EnergizeEmblem className={className} />;
    case "card.stretchy":
      return <StretchyEmblem className={className} />;
    default:
      return <CrownIcon className={className} />;
  }
}

function FireBlastEmblem({ className }: { className?: string | undefined }) {
  return (
    <svg className={className} viewBox="0 0 100 100" aria-hidden="true">
      <path
        d="M50 3 61 31 88 17 76 43 97 57 70 63 79 92 52 75 33 96 33 65 3 63 27 47 11 21 39 33Z"
        fill={RED}
        stroke={INK}
        strokeWidth="5"
        strokeLinejoin="round"
      />
      <path
        d="M50 27 59 43 77 41 65 55 72 72 55 64 43 78 43 60 27 55 41 47Z"
        fill={YELLOW}
        stroke={INK}
        strokeWidth="4"
        strokeLinejoin="round"
      />
      <circle cx="50" cy="53" r="8" fill="#f6ecd5" stroke={INK} strokeWidth="4" />
    </svg>
  );
}

function ArmorPlatingEmblem({ className }: { className?: string | undefined }) {
  return (
    <svg className={className} viewBox="0 0 100 100" aria-hidden="true">
      <path
        d="M50 6 86 19v31c0 24-16 39-36 45-20-6-36-21-36-45V19Z"
        fill="#2b6fa8"
        stroke={INK}
        strokeWidth="5"
        strokeLinejoin="round"
      />
      <path
        d="M50 17 75 27v23c0 17-11 28-25 33-14-5-25-16-25-33V27Z"
        fill="#f6ecd5"
        stroke={INK}
        strokeWidth="4"
        strokeLinejoin="round"
      />
      <circle cx="50" cy="44" r="9" fill={YELLOW} stroke={INK} strokeWidth="4" />
      <path d="M50 53v14M43 60h14" stroke={INK} strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}

function EnergizeEmblem({ className }: { className?: string | undefined }) {
  return (
    <svg className={className} viewBox="0 0 100 100" aria-hidden="true">
      <circle cx="50" cy="50" r="42" fill={YELLOW} stroke={INK} strokeWidth="5" />
      <path
        d="M56 18 30 54h16l-6 28 30-40H54l8-24Z"
        fill="#f6ecd5"
        stroke={INK}
        strokeWidth="5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function StretchyEmblem({ className }: { className?: string | undefined }) {
  return (
    <svg className={className} viewBox="0 0 100 100" aria-hidden="true">
      <rect x="8" y="8" width="84" height="84" rx="14" fill={TEAL} stroke={INK} strokeWidth="5" />
      <path
        d="M22 72C34 38 66 28 80 42"
        fill="none"
        stroke={INK}
        strokeWidth="14"
        strokeLinecap="round"
      />
      <path
        d="M22 72C34 38 66 28 80 42"
        fill="none"
        stroke={YELLOW}
        strokeWidth="7"
        strokeLinecap="round"
      />
      <path
        d="M76 26 94 48 68 52Z"
        fill={RED}
        stroke={INK}
        strokeWidth="4"
        strokeLinejoin="round"
      />
      <path d="M20 19v18M11 28h18" stroke={INK} strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}
