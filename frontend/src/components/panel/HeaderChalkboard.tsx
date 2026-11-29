/**
 * Fondo de pizarra del taller para la cabecera: apuntes de tiza medio borrados y
 * manchas de borrador. Puramente decorativo (aria-hidden) y genérico: no muestra
 * datos del vehículo, para no confundirse con la información real.
 */
export function HeaderChalkboard() {
  return (
    <div className="header-chalk" aria-hidden>
      <svg className="header-chalk-art" viewBox="0 0 1440 200" preserveAspectRatio="xMidYMid slice" focusable="false">
        {/* manchas de borrador: pasadas anchas y muy tenues */}
        <g className="hc-smudge">
          <path d="M455 70 C560 55 660 80 760 62" />
          <path d="M980 150 C1080 138 1170 160 1290 146" />
          <path d="M600 178 C690 170 760 184 850 176" />
        </g>
        {/* apuntes a tiza */}
        <g className="hc-notes">
          <text x="470" y="62" transform="rotate(-4 470 62)">2,3 bar</text>
          <text x="560" y="96" transform="rotate(3 560 96)">par 120 Nm</text>
          <text x="1010" y="56" transform="rotate(-2 1010 56)">rota els pneumàtics</text>
          <text x="1210" y="186" transform="rotate(2 1210 186)">DOT ✓</text>
          <text x="660" y="186" transform="rotate(-3 660 186)">revisa la pressió</text>
        </g>
        <g className="hc-lines">
          {/* flecha */}
          <path d="M760 92 C800 80 840 84 872 104" />
          <path d="M858 92 L873 105 L855 110" />
          {/* neumático esbozado */}
          <circle cx="930" cy="160" r="22" />
          <circle cx="930" cy="160" r="11" />
          <path d="M930 138 V149 M952 160 H941 M930 182 V171 M908 160 H919" />
          {/* rayitas de conteo */}
          <path d="M1300 50 V74 M1309 50 V74 M1318 50 V74 M1327 50 V74 M1294 70 L1334 54" />
        </g>
      </svg>
    </div>
  );
}
