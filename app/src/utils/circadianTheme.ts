export type CircadianPhaseId =
  | 'dawn'
  | 'morning'
  | 'midday'
  | 'sunset'
  | 'night';

export interface CircadianQuote {
  text: string;
  author: string;
}

export interface CircadianThemeConfig {
  id: CircadianPhaseId;
  label: string;
  subLabel: string;
  gradientColors: [string, string, string, ...string[]];
  meshColors: [string, string, string, string, string];
  ambientOrbTop: string;
  ambientOrbCenter: string;
  ambientOrbBottom: string;
  sunElevationAngle: number; // 0° en horizonte a 75° en mediodía
  sunAzimuthDegrees: number;
  statusBadgeColor: string;
  quote: CircadianQuote;
  biologicalNote: string;
}

export interface DynamicMeshShaderConfig {
  colors: [string, string, string, string, string];
  shape: number;
  speed: number;
  scale: number;
  warp: number;
  grain: number;
  grainSize: number;
  intensity: number;
  vignette: number;
  contrast: number;
  seed: number;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [45, 75, 85];
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clampByte = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clampByte(r), clampByte(g), clampByte(b)]
      .map(v => v.toString(16).padStart(2, '0'))
      .join('')
  );
}

function mixHexColor(a: string, b: string, t: number): string {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  return rgbToHex(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
}

/**
 * Calcula los 5 colores y parámetros físicos del shader fluid mesh + film grain
 * cruzando la fase solar del día con la condición meteorológica real.
 */
export function getDynamicMeshShaderConfig(
  theme: CircadianThemeConfig,
  weatherCondition: 'lluvia' | 'sol' | 'viento' | 'nublado' | 'despejado' = 'despejado'
): DynamicMeshShaderConfig {
  const base = theme.meshColors || ['#2B4658', '#56808E', '#84A9A6', '#A9C8BA', '#BCD2C2'];
  let colors: [string, string, string, string, string] = [...base] as [
    string,
    string,
    string,
    string,
    string,
  ];

  // Valores base del preset Gradient Lab (shape: 5, speed: 0.55, scale: 1.1, warp: 1.6, grain: 0.09, intensity: 1.35, vignette: 0.35)
  let speed = theme.id === 'night' ? 0.38 : 0.55;
  let warp = theme.id === 'night' ? 1.45 : 1.6;
  let intensity = theme.id === 'night' ? 1.18 : 1.35;
  let vignette = theme.id === 'night' ? 0.44 : 0.35;
  const scale = 1.1;
  const grain = 0.09;

  if (weatherCondition === 'lluvia') {
    const rainTint: [string, string, string, string, string] = [
      '#1F303D',
      '#3A5566',
      '#587584',
      '#7B99A4',
      '#99B2BA',
    ];
    colors = colors.map((c, idx) => mixHexColor(c, rainTint[idx], 0.48)) as [
      string,
      string,
      string,
      string,
      string,
    ];
    speed = 0.44;
    warp = 1.42;
    intensity = 1.24;
    vignette = 0.42;
  } else if (weatherCondition === 'nublado') {
    const mistTint: [string, string, string, string, string] = [
      '#2E393F',
      '#55666A',
      '#7A8C8D',
      '#9BAEA9',
      '#B6C6BE',
    ];
    colors = colors.map((c, idx) => mixHexColor(c, mistTint[idx], 0.42)) as [
      string,
      string,
      string,
      string,
      string,
    ];
    speed = 0.36;
    warp = 1.35;
    intensity = 1.26;
    vignette = 0.4;
  } else if (weatherCondition === 'viento') {
    const breezeTint: [string, string, string, string, string] = [
      '#263E4D',
      '#4E7B86',
      '#7BA8A8',
      '#B2D2CB',
      '#CEE3DA',
    ];
    colors = colors.map((c, idx) => mixHexColor(c, breezeTint[idx], 0.25)) as [
      string,
      string,
      string,
      string,
      string,
    ];
    speed = 0.88;
    warp = 2.02;
    intensity = 1.38;
  } else if (weatherCondition === 'sol') {
    const sunTint: [string, string, string, string, string] = [
      '#2B4A42',
      '#5B8B77',
      '#8AB5A2',
      '#C6DDC8',
      '#DCEAD6',
    ];
    const mixWeight = theme.id === 'night' ? 0.0 : theme.id === 'sunset' ? 0.16 : 0.28;
    if (mixWeight > 0) {
      colors = colors.map((c, idx) => mixHexColor(c, sunTint[idx], mixWeight)) as [
        string,
        string,
        string,
        string,
        string,
      ];
    }
    speed = 0.58;
    intensity = theme.id === 'night' ? 1.18 : 1.4;
    vignette = 0.32;
  }

  return {
    colors,
    shape: 5,
    speed,
    scale,
    warp,
    grain,
    grainSize: 1,
    intensity,
    vignette,
    contrast: 1,
    seed: 1.3,
  };
}

const CIRCADIAN_QUOTES: Record<CircadianPhaseId, CircadianQuote[]> = {
  dawn: [
    {
      text: 'Cada mañana las hojas se orientan de nuevo hacia el horizonte.',
      author: 'Observación Botánica',
    },
    {
      text: 'El amanecer abre los estomas y renueva el intercambio de vida.',
      author: 'Fisiología Vegetal',
    },
  ],
  morning: [
    {
      text: 'Este es un día maravilloso; nunca antes había visto uno igual.',
      author: 'Maya Angelou',
    },
    {
      text: 'La luz de la mañana es la caricia más pura para el verdor de tu hogar.',
      author: 'Sabiduría Biofílica',
    },
  ],
  midday: [
    {
      text: 'La naturaleza no se apresura; sin embargo, todo florece a su debido tiempo.',
      author: 'Lao Tsé',
    },
    {
      text: 'El sol en el cenit culmina la síntesis de luz y quietud.',
      author: 'Ritmo Circadiano',
    },
  ],
  sunset: [
    {
      text: 'La memoria afectiva trae la luz de otros días a nuestro alrededor.',
      author: 'Thomas Moore',
    },
    {
      text: 'Al caer la tarde, las plantas suspiran y reposan su transpiración.',
      author: 'Guía Fenológica',
    },
    {
      text: 'El ocaso tiñe de ámbar cada rincón, recordándonos la belleza de la calma.',
      author: 'Santuario Treegoh',
    },
  ],
  night: [
    {
      text: 'En el silencio nocturno, las raíces continúan bebiendo en calma.',
      author: 'Metabolismo CAM',
    },
    {
      text: 'La noche es el tiempo donde la vida respira hacia adentro.',
      author: 'Reposo Botánico',
    },
  ],
};

export function resolveCircadianPhaseId(
  forcedPhase?: CircadianPhaseId,
  date: Date = new Date()
): CircadianPhaseId {
  if (forcedPhase) return forcedPhase;
  const hours = date.getHours() + date.getMinutes() / 60;
  if (hours >= 6 && hours < 8.5) return 'dawn';
  if (hours >= 8.5 && hours < 13) return 'morning';
  if (hours >= 13 && hours < 17.5) return 'midday';
  if (hours >= 17.5 && hours < 21) return 'sunset';
  return 'night';
}

export function getCircadianTheme(
  forcedPhase?: CircadianPhaseId,
  date: Date = new Date(),
  _coords?: { latitude?: number; longitude?: number }
): CircadianThemeConfig {
  const phase = resolveCircadianPhaseId(forcedPhase, date);

  const quotes = CIRCADIAN_QUOTES[phase];
  const quote = quotes[Math.floor(Math.random() * quotes.length)] || quotes[0];

  switch (phase) {
    case 'dawn':
      return {
        id: 'dawn',
        label: 'Amanecer Dorado',
        subLabel: '6:00 AM – 8:30 AM · Despertar de estomas',
        gradientColors: ['#3B5266', '#4E6E85', '#6C8FA6', '#A3B5BC'],
        meshColors: ['#2E3E4B', '#5F7F91', '#95B0AC', '#CEAF89', '#C7D3C0'],
        ambientOrbTop: 'rgba(235, 186, 122, 0.28)',
        ambientOrbCenter: 'rgba(100, 154, 185, 0.24)',
        ambientOrbBottom: 'rgba(240, 204, 156, 0.30)',
        sunElevationAngle: 15,
        sunAzimuthDegrees: 85,
        statusBadgeColor: '#F7D070',
        quote,
        biologicalNote: 'Luz difusa de baja intensidad. Momento óptimo para hidratar sin choque térmico.',
      };

    case 'morning':
      // Referencia 1: Azul Matinal Sereno & Salvia Eucalipto (armonizado con texto blanco y preset Gradient Lab)
      return {
        id: 'morning',
        label: 'Mañana Serena',
        subLabel: '8:30 AM – 1:00 PM · Fotosíntesis activa',
        gradientColors: ['#34566E', '#46708E', '#5B8CAE', '#7CA6C2'],
        meshColors: ['#2A4557', '#537E8D', '#80A8A5', '#A8C8BA', '#BCD2C2'],
        ambientOrbTop: 'rgba(125, 185, 215, 0.32)',
        ambientOrbCenter: 'rgba(92, 148, 178, 0.26)',
        ambientOrbBottom: 'rgba(178, 208, 224, 0.28)',
        sunElevationAngle: 45,
        sunAzimuthDegrees: 125,
        statusBadgeColor: '#93C5FD',
        quote,
        biologicalNote: 'Pico de asimilación de fotones azules y activación de clorofila A.',
      };

    case 'midday':
      // Referencia: Luz Cenital Diurna / Verde Mineral Salvia & Bruma Botánica (#bcd2c2 / #abc2c4 / #cfe3d4)
      return {
        id: 'midday',
        label: 'Luz Cenital',
        subLabel: '1:00 PM – 5:30 PM · Máxima irradiancia',
        gradientColors: ['#2D5242', '#3D6B57', '#50856E', '#6DA188'],
        meshColors: ['#254539', '#4C7A68', '#7AA494', '#A7C7B8', '#C2DBCA'],
        ambientOrbTop: 'rgba(255, 248, 220, 0.36)',
        ambientOrbCenter: 'rgba(134, 239, 172, 0.28)',
        ambientOrbBottom: 'rgba(215, 232, 210, 0.30)',
        sunElevationAngle: 68,
        sunAzimuthDegrees: 180,
        statusBadgeColor: '#86EFAC',
        quote,
        biologicalNote: 'Vigila la radiación directa en ventanas orientadas al Sur.',
      };

    case 'sunset':
      // Referencia 2: Ocaso Rojizo, Teja y Ámbar Cálido (TIDE Good Day 5:46 PM)
      return {
        id: 'sunset',
        label: 'Ocaso Cálido',
        subLabel: '5:30 PM – 9:00 PM · Crepúsculo botánico',
        gradientColors: ['#443B4F', '#634A52', '#8C5858', '#BD6E5D', '#D99177'],
        meshColors: ['#362D3E', '#6A4954', '#9A5F5A', '#C87E68', '#DBA288'],
        ambientOrbTop: 'rgba(138, 92, 126, 0.28)',
        ambientOrbCenter: 'rgba(202, 98, 76, 0.32)',
        ambientOrbBottom: 'rgba(235, 142, 106, 0.38)',
        sunElevationAngle: 12,
        sunAzimuthDegrees: 255,
        statusBadgeColor: '#F97316',
        quote,
        biologicalNote: 'El sol se inclina. Las hojas reducen transpiración y se preparan para la noche.',
      };

    case 'night':
    default:
      // Referencia 4: Azul Noche Botánico Sereno (No negro de inicio para que el 80% del Asistente destaque al cambiar)
      return {
        id: 'night',
        label: 'Reposo Nocturno',
        subLabel: '9:00 PM – 6:00 AM · Respiración y calma',
        gradientColors: ['#263244', '#314159', '#3E526E', '#2C3B50'],
        meshColors: ['#182230', '#243449', '#354A64', '#4B637D', '#627B93'],
        ambientOrbTop: 'rgba(96, 125, 165, 0.24)',
        ambientOrbCenter: 'rgba(65, 92, 128, 0.28)',
        ambientOrbBottom: 'rgba(85, 115, 152, 0.24)',
        sunElevationAngle: -25,
        sunAzimuthDegrees: 0,
        statusBadgeColor: '#C4B5FD',
        quote,
        biologicalNote: 'Fase oscura fotosintética. Plantas CAM absorben CO₂ y purifican el aire.',
      };
  }
}

