/**
 * Treegoh Botanical Assistant Service — Motor Conversacional Avanzado
 *
 * Arquitectura conversacional orgánica y adaptativa a la intención del usuario:
 * - Cadena de modelos flagship en OpenRouter (Claude Sonnet 4, GPT-4o, Gemini 2.5 Pro/Flash)
 *   con salida directa en texto natural (cero envoltura JSON frágil que trunque o rompa respuestas).
 * - Memoria conversacional extendida (últimos 14 turnos) para hilos profundos e instrucciones largas.
 * - Grounding selectivo con el inventario real del hogar, enciclopedia de 173+ especies y 36 síndromes clínicos.
 * - Soporte directo de audio multimodal como respaldo extremo si la transcripción STT falla.
 * - Cero coletillas repetitivas (sin sermones de luz artificial ni listas fijas de utensilios).
 * - Cero emojis en todo el código y respuestas.
 */

import { searchBotanicalSync } from './typesenseService';
import {
  getSpeciesMonograph,
  searchClinicalSymptomsSync,
  BibliaSpeciesMonograph,
  BibliaSymptomEntry,
} from './botanicalEncyclopediaService';

export interface AssistantAction {
  type:
    | 'water_all_in_space'
    | 'water_plant'
    | 'summary_status'
    | 'add_plant_note'
    | 'create_reminder'
    | 'add_plant_to_space'
    | 'toggle_alarm';
  spaceName?: string;
  plantId?: string;
  plantName?: string;
  count?: number;
  noteText?: string;
  dateIso?: string;
  treatmentTag?: string;
  reminderTitle?: string;
  reminderNotes?: string;
  dueDateIso?: string;
  daysFromNow?: number;
  commonName?: string;
  scientificName?: string;
  wateringIntervalDays?: number;
  isPetSafe?: boolean;
  alarmIdOrType?: string;
  alarmEnabled?: boolean;
  alarmHour?: number;
  alarmMinute?: number;
}

export interface AssistantMessage {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  mood?: 'neutral' | 'happy' | 'thirsty' | 'warning' | 'listening' | 'curious';
  timestamp: string;
  action?: AssistantAction;
  actions?: AssistantAction[];
  suggestedFollowUps?: string[];
  imageUri?: string;
  isVoiceNote?: boolean;
  audioDurationSec?: number;
  localAudioUri?: string;
}

export interface AssistantSanctuaryPlantSummary {
  id?: string;
  commonName: string;
  scientificName: string;
  nickname?: string;
  wateringStatus: string;
  daysUntilNextWatering: number;
  isPetSafe: boolean;
  spaceName: string;
  healthAssessment?: string;
  lastWateredDate?: string;
  lastWateredBy?: string;
  substrateType?: string;
  potDiameterCm?: number;
  lightCompatibility?: string;
  lightCompatibilityNote?: string;
  needsPruning?: boolean;
  pruningNote?: string;
  needsRepotting?: boolean;
  repottingNote?: string;
  needsFertilization?: boolean;
  fertilizationNote?: string;
  needsCleaning?: boolean;
  emergencyAlert?: {
    type: string;
    message: string;
    severity: string;
  };
  notes?: string;
  recentClinicalEvents?: string[];
}

export interface AssistantSanctuarySpaceSummary {
  name: string;
  roomType?: string;
  estimatedLux: number;
  orientation: string;
  windowDistance: string;
  humidityLevel?: string;
  directSunHours?: number;
  thermalRisks?: {
    nearRadiator?: boolean;
    nearAC?: boolean;
    drafts?: boolean;
  };
}

export interface AssistantSanctuaryContext {
  userName: string;
  city: string;
  activeSpaceName: string;
  activeSpaceLux: number;
  activeSpaceOrientation: string;
  activeSpaceWindowDistance: string;
  spacesCount: number;
  spacesSummary?: AssistantSanctuarySpaceSummary[];
  plantsCount: number;
  plantsSummary: AssistantSanctuaryPlantSummary[];
  hasPets: boolean;
  petTypes?: string[];
  liveWeather?: {
    temperature: number;
    humidity: number;
    windSpeed?: number;
    description: string;
    isRaining?: boolean;
    isSunny?: boolean;
  };
  waterHardness?: string;
  bioclimaticZone?: string;
  experienceLevel?: string;
  goals?: string[];
  deviceNowIso?: string;
  deviceLocalDateLabel?: string;
  deviceTimezone?: string;
  devicePlatform?: string;
  locationCoords?: {
    latitude?: number;
    longitude?: number;
    altitudeMeters?: number;
    floorOrApt?: string;
  };
  plantReminders?: Array<{
    id: string;
    plantName: string;
    title: string;
    dueDateIso: string;
    completed: boolean;
    syncedToCalendar?: boolean;
    syncedToReminders?: boolean;
  }>;
  iosAlarms?: Array<{
    id: string;
    type: string;
    title: string;
    timeLabel: string;
    enabled: boolean;
  }>;
  deviceAgenda?: {
    calendarEvents: Array<{ title: string; startIso: string }>;
    appleReminders: Array<{ title: string; dueIso: string }>;
    calendarAuthorized?: boolean;
    remindersAuthorized?: boolean;
  };
}

export interface AssistantQueryOptions {
  audioInput?: {
    base64: string;
    format: 'm4a' | 'mp3' | 'wav' | 'webm';
  };
  imageInput?: {
    base64: string;
    mimeType?: string;
  };
  isVoiceInteraction?: boolean;
}

const EMOJI_STRIP_REGEX =
  /[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F1E0}-\u{1F1FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{1F900}-\u{1F9FF}]/gu;

function normalizeAccents(str: string): string {
  return (str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

const GENERIC_PLANT_STOPWORDS = new Set([
  'planta', 'plantas', 'arbol', 'flor', 'flores', 'hoja', 'hojas', 'rincon',
  'casa', 'maceta', 'salon', 'terraza', 'verde', 'interior', 'exterior',
  'grande', 'pequena', 'pequeno', 'jardin', 'cinta', 'palma', 'agua', 'vida',
]);

function hasWordBoundaryMatch(haystack: string, needle: string): boolean {
  if (!haystack || !needle) return false;
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|\\s|[,.;:!?()«»"])${escaped}(?:$|\\s|[,.;:!?()«»"])`, 'i').test(
    haystack
  );
}

/**
 * Busca TODAS las plantas del santuario mencionadas explícitamente por el usuario (soporta consultas multi-planta)
 */
function findMentionedUserPlants(
  userQuery: string,
  plants: AssistantSanctuaryPlantSummary[]
): AssistantSanctuaryPlantSummary[] {
  if (!plants || plants.length === 0) return [];
  const qNorm = normalizeAccents(userQuery);
  if (qNorm.length < 3) return [];

  const matched: AssistantSanctuaryPlantSummary[] = [];
  const seenIds = new Set<string>();

  for (const p of plants) {
    const key = p.id || `${p.commonName}_${p.spaceName}`;
    if (seenIds.has(key)) continue;

    const commonNorm = normalizeAccents(p.commonName);
    const sciNorm = normalizeAccents(p.scientificName);
    const nickNorm = p.nickname ? normalizeAccents(p.nickname) : '';

    let isHit =
      (commonNorm.length >= 4 && hasWordBoundaryMatch(qNorm, commonNorm)) ||
      (nickNorm.length >= 4 && hasWordBoundaryMatch(qNorm, nickNorm)) ||
      (sciNorm.length >= 5 && hasWordBoundaryMatch(qNorm, sciNorm));

    if (!isHit) {
      const tokens = [
        ...commonNorm.split(/\s+/),
        ...sciNorm.split(/\s+/),
        ...(nickNorm ? nickNorm.split(/\s+/) : []),
      ].filter(t => t.length >= 5 && !GENERIC_PLANT_STOPWORDS.has(t));

      for (const tk of tokens) {
        if (hasWordBoundaryMatch(qNorm, tk)) {
          isHit = true;
          break;
        }
      }
    }

    if (isHit) {
      seenIds.add(key);
      matched.push(p);
    }
  }

  return matched;
}

/**
 * Detecta si la consulta del usuario pide ejecutar una acción directa sobre el santuario
 */
function detectUserIntentAction(
  userQuery: string,
  context: AssistantSanctuaryContext,
  matchedUserPlant: AssistantSanctuaryPlantSummary | null
): AssistantAction | undefined {
  const qNorm = normalizeAccents(userQuery);

  const isWateringAction =
    qNorm.includes('ya regue') ||
    qNorm.includes('he regado') ||
    qNorm.includes('acabo de regar') ||
    qNorm.includes('marca regad') ||
    qNorm.includes('marcar regad') ||
    qNorm.includes('marca como regad') ||
    qNorm.includes('marcar como regad') ||
    qNorm.includes('regue ') ||
    qNorm.includes('regar todas') ||
    qNorm.includes('hidrate ');

  if (isWateringAction) {
    if (matchedUserPlant && !qNorm.includes('todas')) {
      return {
        type: 'water_plant',
        plantId: matchedUserPlant.id,
        plantName: matchedUserPlant.commonName,
        spaceName: matchedUserPlant.spaceName,
      };
    }

    let targetSpace = context.activeSpaceName || 'Salón';

    // Priorizar coincidencias con los nombres reales de los espacios del usuario
    const knownSpaceNames = Array.from(
      new Set([
        ...(context.spacesSummary || []).map(s => s.name),
        ...context.plantsSummary.map(p => p.spaceName),
      ])
    ).filter(Boolean);

    let foundCustomSpace = false;
    for (const spName of knownSpaceNames) {
      const spNorm = normalizeAccents(spName);
      if (spNorm.length >= 3 && hasWordBoundaryMatch(qNorm, spNorm)) {
        targetSpace = spName;
        foundCustomSpace = true;
        break;
      }
    }

    if (!foundCustomSpace) {
      const candidateSpaces = [
        'salon',
        'terraza',
        'dormitorio',
        'estudio',
        'cocina',
        'bano',
        'patio',
        'balcon',
        'despacho',
      ];
      for (const cand of candidateSpaces) {
        if (hasWordBoundaryMatch(qNorm, cand)) {
          const matchInKnown = knownSpaceNames.find(sp =>
            normalizeAccents(sp).includes(cand)
          );
          targetSpace = matchInKnown
            ? matchInKnown
            : cand.charAt(0).toUpperCase() + cand.slice(1);
          break;
        }
      }
    }

    const count =
      context.plantsSummary.filter(
        p => normalizeAccents(p.spaceName) === normalizeAccents(targetSpace)
      ).length || context.plantsCount;

    return {
      type: 'water_all_in_space',
      spaceName: targetSpace,
      count,
    };
  }

  return undefined;
}

function parseFlexibleDueDate(rawVal: string): { dueDateIso: string; daysFromNow?: number } {
  const clean = (rawVal || '').trim();
  const numDays = Number(clean);
  if (clean.length > 0 && !isNaN(numDays) && numDays >= 0 && numDays <= 365) {
    const due = new Date(Date.now() + numDays * 86400000);
    due.setHours(10, 0, 0, 0);
    return { dueDateIso: due.toISOString(), daysFromNow: numDays };
  }
  const isoMatch = clean.match(/\d{4}-\d{2}-\d{2}/);
  if (isoMatch) {
    const d = new Date(`${isoMatch[0]}T10:00:00`);
    if (!isNaN(d.getTime())) {
      return { dueDateIso: d.toISOString() };
    }
  }
  const fallback = new Date(Date.now() + 5 * 86400000);
  fallback.setHours(10, 0, 0, 0);
  return { dueDateIso: fallback.toISOString(), daysFromNow: 5 };
}

/**
 * Extrae una o varias directivas silenciosas [[ACTION:...]] emitidas por el asistente multifuncional
 */
function extractActionDirectiveAndCleanText(
  rawText: string,
  context: AssistantSanctuaryContext,
  fallbackAction?: AssistantAction
): { text: string; action?: AssistantAction; actions: AssistantAction[] } {
  const actions: AssistantAction[] = [];
  let cleaned = rawText;

  const findPlant = (token: string) => {
    const tNorm = normalizeAccents(token);
    if (!tNorm) return undefined;
    return context.plantsSummary.find(
      p =>
        p.id === token ||
        normalizeAccents(p.commonName) === tNorm ||
        (p.nickname && normalizeAccents(p.nickname) === tNorm) ||
        normalizeAccents(p.commonName).includes(tNorm) ||
        tNorm.includes(normalizeAccents(p.commonName))
    );
  };

  const directiveRegex = /\[\[ACTION:([a-z_]+)(?:\|([^\]]+))?\]\]/gi;
  let match: RegExpExecArray | null;
  while ((match = directiveRegex.exec(rawText)) !== null) {
    const actionType = (match[1] || '').trim().toLowerCase();
    const rawArgs = (match[2] || '').trim();
    const parts = rawArgs.split('|').map(p => p.trim());

    if (actionType === 'water_plant' && parts[0]) {
      const found = findPlant(parts[0]);
      if (found?.id) {
        actions.push({
          type: 'water_plant',
          plantId: found.id,
          plantName: found.commonName,
          spaceName: found.spaceName,
        });
      }
    } else if (actionType === 'water_all_in_space') {
      actions.push({
        type: 'water_all_in_space',
        spaceName: parts[0] || context.activeSpaceName,
      });
    } else if (actionType === 'add_plant_note' && parts[0] && parts[1]) {
      const found = findPlant(parts[0]);
      const rawDate = parts[2] || '';
      const isoDateMatch = rawDate.match(/\d{4}-\d{2}-\d{2}/);
      const parsedDateIso = isoDateMatch
        ? new Date(`${isoDateMatch[0]}T12:00:00`).toISOString()
        : new Date().toISOString();

      if (found) {
        actions.push({
          type: 'add_plant_note',
          plantId: found.id,
          plantName: found.commonName,
          spaceName: found.spaceName,
          noteText: parts[1],
          dateIso: parsedDateIso,
        });
      }
    } else if (actionType === 'create_reminder' && parts.length >= 2) {
      const targetPlant = parts[0] && parts[0].toLowerCase() !== 'general' ? findPlant(parts[0]) : undefined;
      const title = parts[1] || 'Seguimiento botánico';
      const dueParsed = parseFlexibleDueDate(parts[2] || '5');
      const notes = parts[3] || title;
      actions.push({
        type: 'create_reminder',
        plantId: targetPlant?.id,
        plantName: targetPlant?.commonName || (parts[0] !== 'general' ? parts[0] : 'Santuario'),
        spaceName: targetPlant?.spaceName || context.activeSpaceName,
        reminderTitle: title,
        reminderNotes: notes,
        dueDateIso: dueParsed.dueDateIso,
        daysFromNow: dueParsed.daysFromNow,
      });
    } else if (actionType === 'add_plant_to_space' && parts[0] && parts[1]) {
      const spaceName = parts[0] || context.activeSpaceName;
      const commonName = parts[1];
      const scientificName = parts[2] || commonName;
      const wateringDays = Math.max(1, Math.min(45, Number(parts[3]) || 7));
      const petToken = normalizeAccents(parts[4] || '');
      const isPetSafe =
        petToken === 'si' || petToken === 'true' || petToken === 'segura' || petToken === 'yes';
      actions.push({
        type: 'add_plant_to_space',
        spaceName,
        commonName,
        scientificName,
        plantName: commonName,
        wateringIntervalDays: wateringDays,
        isPetSafe,
      });
    } else if (actionType === 'toggle_alarm' && parts[0]) {
      const enabledToken = normalizeAccents(parts[1] || 'on');
      const enabled = !(enabledToken === 'off' || enabledToken === 'false' || enabledToken === 'desactivar');
      let alarmHour: number | undefined;
      let alarmMinute: number | undefined;
      const timeMatch = (parts[2] || '').match(/(\d{1,2}):(\d{2})/);
      if (timeMatch) {
        alarmHour = Math.max(0, Math.min(23, parseInt(timeMatch[1], 10)));
        alarmMinute = Math.max(0, Math.min(59, parseInt(timeMatch[2], 10)));
      }
      actions.push({
        type: 'toggle_alarm',
        alarmIdOrType: parts[0],
        alarmEnabled: enabled,
        alarmHour,
        alarmMinute,
      });
    } else if (actionType === 'summary_status') {
      actions.push({
        type: 'summary_status',
        spaceName: context.activeSpaceName,
      });
    }
  }

  if (actions.length === 0 && fallbackAction) {
    actions.push(fallbackAction);
  }

  cleaned = cleaned
    .replace(directiveRegex, '')
    .replace(EMOJI_STRIP_REGEX, '')
    .trim();

  // Si por algún motivo un modelo devolvió JSON igualmente, rescatar el campo text limpiamente
  if (cleaned.startsWith('{') && cleaned.includes('"text"')) {
    try {
      const parsed = JSON.parse(cleaned);
      if (parsed && typeof parsed.text === 'string') {
        cleaned = parsed.text.replace(EMOJI_STRIP_REGEX, '').trim();
      }
    } catch (_e) {
      const m = cleaned.match(/"text"\s*:\s*"([\s\S]*?)"(?:\s*,|\s*\})/);
      if (m?.[1]) {
        cleaned = m[1].replace(/\\n/g, '\n').replace(/\\"/g, '"').trim();
      }
    }
  }

  return { text: cleaned, action: actions[0], actions };
}

function inferMoodFromText(
  text: string,
  action?: AssistantAction
): 'happy' | 'curious' | 'thirsty' | 'warning' | 'neutral' {
  if (action?.type === 'water_plant' || action?.type === 'water_all_in_space') {
    return 'happy';
  }
  const lower = normalizeAccents(text);
  if (
    lower.includes('plaga') ||
    lower.includes('hongo') ||
    lower.includes('pudricion') ||
    lower.includes('toxica') ||
    lower.includes('urgente')
  ) {
    return 'warning';
  }
  if (lower.includes('riego hoy') || lower.includes('necesita agua') || lower.includes('sedienta')) {
    return 'thirsty';
  }
  return 'neutral';
}

/**
 * Respaldo local honesto y directo solo cuando no hay conexión o el proveedor cloud no responde.
 * Cero coletillas de luz artificial ni discursos genéricos repetitivos.
 */
function generateOfflineBotanicalReply(
  userQuery: string,
  context: AssistantSanctuaryContext,
  matchedUserPlant: AssistantSanctuaryPlantSummary | null,
  detectedAction?: AssistantAction,
  typesenseDoc?: any,
  monograph?: BibliaSpeciesMonograph | null,
  matchedSymptom?: BibliaSymptomEntry | null,
  connectionReason?: string
): {
  text: string;
  mood: 'happy' | 'curious' | 'thirsty' | 'warning' | 'neutral';
  action?: AssistantAction;
  suggestedFollowUps: string[];
} {
  const qNorm = normalizeAccents(userQuery);

  if (detectedAction?.type === 'water_plant' && matchedUserPlant) {
    return {
      text: `Listo, ${context.userName}. He marcado tu **${matchedUserPlant.commonName}**${
        matchedUserPlant.nickname ? ` («${matchedUserPlant.nickname}»)` : ''
      } en **${matchedUserPlant.spaceName}** como hidratada hoy y he activado su protección contra sobre-riego.`,
      mood: 'happy',
      action: detectedAction,
      suggestedFollowUps: [],
    };
  }

  if (detectedAction?.type === 'water_all_in_space') {
    const sp = detectedAction.spaceName || context.activeSpaceName;
    const cnt = detectedAction.count || context.plantsCount;
    return {
      text: `Hecho, ${context.userName}. He actualizado el riego de las **${cnt} plantas de ${sp}** como completado hoy.`,
      mood: 'happy',
      action: detectedAction,
      suggestedFollowUps: [],
    };
  }

  if (matchedUserPlant) {
    const p = matchedUserPlant;
    const waterStateText =
      p.wateringStatus === 'necesita_riego' || p.daysUntilNextWatering <= 0
        ? 'requiere **riego hoy**'
        : p.wateringStatus === 'hidratada'
        ? `está **recién hidratada** (próximo riego en **${p.daysUntilNextWatering} días**)`
        : `tiene humedad estable (próximo riego en **${p.daysUntilNextWatering} días**)`;

    return {
      text: `Tu **${p.commonName}**${p.nickname ? ` («${p.nickname}»)` : ''} en **${
        p.spaceName
      }** ${waterStateText}.${p.healthAssessment ? ` ${p.healthAssessment}` : ''}${
        monograph?.cuidados?.sustrato?.mezcla
          ? `\n\nSustrato recomendado: ${monograph.cuidados.sustrato.mezcla}.`
          : ''
      }`,
      mood: p.wateringStatus === 'necesita_riego' ? 'thirsty' : 'happy',
      suggestedFollowUps: [],
    };
  }

  if (
    qNorm.includes('mis plantas') ||
    qNorm.includes('que regar') ||
    qNorm.includes('toca regar') ||
    qNorm.includes('como estan')
  ) {
    const thirsty = context.plantsSummary.filter(
      p => p.wateringStatus === 'necesita_riego' || p.daysUntilNextWatering <= 0
    );
    if (thirsty.length > 0) {
      const listStr = thirsty
        .map(p => `• **${p.commonName}** (${p.spaceName})`)
        .join('\n');
      return {
        text: `Hoy piden agua **${thirsty.length} ${
          thirsty.length === 1 ? 'planta' : 'plantas'
        }**:\n\n${listStr}\n\nEl resto de tu colección (${
          Math.max(0, context.plantsCount - thirsty.length)
        }) está al día.`,
        mood: 'thirsty',
        action: { type: 'summary_status', spaceName: context.activeSpaceName },
        suggestedFollowUps: [],
      };
    }
    return {
      text: `Tus **${context.plantsCount} plantas** están al día de riego hoy.`,
      mood: 'happy',
      action: { type: 'summary_status', spaceName: context.activeSpaceName },
      suggestedFollowUps: [],
    };
  }

  if (matchedSymptom) {
    const mainCause = matchedSymptom.causas?.[0];
    const treatments = (mainCause?.tratamiento || []).slice(0, 3).map(t => `• ${t}`).join('\n');
    return {
      text: `Los signos que describes encajan con **${matchedSymptom.nombre}** (${
        mainCause?.causa || 'desequilibrio fisiológico'
      }).\n\n**Qué revisar:** ${matchedSymptom.donde_mirar}\n\n**Pasos recomendados:**\n${treatments}`,
      mood: 'warning',
      suggestedFollowUps: [],
    };
  }

  if (typesenseDoc) {
    const substrateMix = monograph?.cuidados?.sustrato?.mezcla;
    return {
      text: `**${typesenseDoc.commonName}** (*${typesenseDoc.scientificName}*): ${
        typesenseDoc.trait || 'especie de interior'
      }.\n\n• **Luz:** ${typesenseDoc.minLux}–${typesenseDoc.maxLux} Lux.\n• **Riego orientativo:** cada ${
        typesenseDoc.wateringIntervalDays || 7
      } días.${substrateMix ? `\n• **Sustrato:** ${substrateMix}.` : ''}\n• **Mascotas (ASPCA):** ${
        typesenseDoc.isPetSafe ? 'Segura para mascotas.' : 'Mantener fuera del alcance de mascotas.'
      }`,
      mood: 'curious',
      suggestedFollowUps: [],
    };
  }

  return {
    text:
      connectionReason === 'missing_key'
        ? `Ahora mismo no tengo conexión activa con el motor conversacional en la nube (falta configurar la clave de OpenRouter en el entorno de compilación). Mientras tanto, puedo consultar tu inventario local, marcar riegos completados o buscar cualquiera de las 173 especies de la enciclopedia.`
        : `No he podido conectar con el servidor de inteligencia botánica en este instante para responder con todo detalle a tu consulta. Revisa tu conexión e inténtalo de nuevo en unos segundos.`,
    mood: 'neutral',
    suggestedFollowUps: [],
  };
}

/**
 * Consulta al Asistente Botánico con modelos avanzados en OpenRouter
 */
export async function queryBotanicalAssistant(
  userQuery: string,
  arg2: AssistantSanctuaryContext | AssistantMessage[],
  arg3?: AssistantSanctuaryContext,
  options?: AssistantQueryOptions
): Promise<{
  text: string;
  mood: 'neutral' | 'happy' | 'thirsty' | 'warning' | 'listening' | 'curious';
  action?: AssistantAction;
  actions?: AssistantAction[];
  suggestedFollowUps: string[];
}> {
  const context: AssistantSanctuaryContext = Array.isArray(arg2)
    ? (arg3 as AssistantSanctuaryContext)
    : (arg2 as AssistantSanctuaryContext);

  const history: AssistantMessage[] = Array.isArray(arg2) ? arg2 : [];
  const apiKey =
    process.env.EXPO_PUBLIC_OPENROUTER_API_KEY ||
    process.env.OPENROUTER_API_KEY ||
    '';

  const envModel = (
    process.env.EXPO_PUBLIC_OPENROUTER_MODEL ||
    process.env.OPENROUTER_DEFAULT_MODEL ||
    ''
  ).trim();

  // 1. Grounding selectivo local (0 ms): datos clínicos y botánicos reales sin falsos positivos
  const matchedUserPlants = findMentionedUserPlants(userQuery, context.plantsSummary);
  const matchedUserPlant = matchedUserPlants[0] || null;
  const detectedAction = detectUserIntentAction(userQuery, context, matchedUserPlant);

  let matchedSpeciesDoc: any = undefined;
  let matchedMonograph: BibliaSpeciesMonograph | null = null;
  let matchedSymptom: BibliaSymptomEntry | null = null;
  let groundingContext = '';

  try {
    const groundingLines: string[] = [];
    const groundedMonographNames = new Set<string>();

    const appendMonographGrounding = (
      labelName: string,
      sciName: string,
      monograph: BibliaSpeciesMonograph | null,
      fallbackDoc?: any
    ) => {
      const key = normalizeAccents(sciName || labelName);
      if (!key || groundedMonographNames.has(key)) return;
      groundedMonographNames.add(key);

      if (monograph) {
        const parts: string[] = [];
        if (monograph.cuidados?.riego?.criterio) {
          parts.push(`criterio riego: ${monograph.cuidados.riego.criterio}`);
        }
        if (monograph.cuidados?.riego?.primavera_verano) {
          parts.push(`verano: ${monograph.cuidados.riego.primavera_verano}`);
        }
        if (monograph.cuidados?.riego?.otono_invierno) {
          parts.push(`invierno: ${monograph.cuidados.riego.otono_invierno}`);
        }
        if (monograph.cuidados?.riego?.calidad_agua) {
          parts.push(`agua: ${monograph.cuidados.riego.calidad_agua}`);
        }
        if (monograph.cuidados?.luz?.tipo) {
          const luxRange =
            monograph.cuidados.luz.lux_min && monograph.cuidados.luz.lux_max
              ? ` (${monograph.cuidados.luz.lux_min}–${monograph.cuidados.luz.lux_max} Lux)`
              : '';
          parts.push(`luz: ${monograph.cuidados.luz.tipo}${luxRange}`);
        }
        if (monograph.cuidados?.humedad?.ideal_pct) {
          parts.push(`humedad ideal: ${monograph.cuidados.humedad.ideal_pct}%`);
        }
        if (monograph.cuidados?.sustrato?.mezcla) {
          parts.push(`sustrato: ${monograph.cuidados.sustrato.mezcla}`);
        }
        if (monograph.toxicidad?.gatos || monograph.toxicidad?.perros) {
          parts.push(
            `toxicidad: gatos=${monograph.toxicidad.gatos || 'n/d'}, perros=${
              monograph.toxicidad.perros || 'n/d'
            }`
          );
        }
        const problems = Array.isArray(monograph.problemas_frecuentes)
          ? monograph.problemas_frecuentes
              .slice(0, 3)
              .map(pr => `${pr.sintoma_id}: ${pr.causa_habitual_en_esta_especie}`)
              .join('; ')
          : '';
        if (problems) {
          parts.push(`problemas frecuentes: ${problems}`);
        }
        groundingLines.push(
          `Ficha enciclopédica ${labelName} (${monograph.nombre_cientifico}): ${parts.join(' | ')}.`
        );
      } else if (fallbackDoc) {
        groundingLines.push(
          `Referencia botánica: ${fallbackDoc.commonName} (${fallbackDoc.scientificName}), riego cada ${fallbackDoc.wateringIntervalDays}d, luz ${fallbackDoc.minLux}–${fallbackDoc.maxLux} Lux, mascotas=${
            fallbackDoc.isPetSafe ? 'Segura' : 'No segura'
          }.`
        );
      }
    };

    // Grounding de TODAS las plantas del hogar mencionadas en la consulta (hasta 4)
    for (const up of matchedUserPlants.slice(0, 4)) {
      const m = getSpeciesMonograph(up.scientificName, up.commonName);
      if (!matchedMonograph && m) matchedMonograph = m;
      appendMonographGrounding(up.commonName, up.scientificName, m);
    }

    // Si el usuario pregunta por una especie que NO está en su inventario, buscarla con umbral estricto
    if (matchedUserPlants.length === 0 && userQuery.trim().length >= 3) {
      const searchRes = searchBotanicalSync(userQuery, { perPage: 2 });
      if (searchRes.hits.length > 0) {
        const topHit = searchRes.hits[0];
        const qNorm = normalizeAccents(userQuery);
        const comNorm = normalizeAccents(topHit.document.commonName || '');
        const sciNorm = normalizeAccents(topHit.document.scientificName || '');
        const genus = sciNorm.split(/\s+/)[0] || '';
        const isStrictMatch =
          topHit.text_match >= 145 ||
          (comNorm.length >= 4 && hasWordBoundaryMatch(qNorm, comNorm)) ||
          (genus.length >= 4 && hasWordBoundaryMatch(qNorm, genus));

        if (isStrictMatch) {
          matchedSpeciesDoc = topHit.document;
          matchedMonograph = getSpeciesMonograph(
            matchedSpeciesDoc.scientificName,
            matchedSpeciesDoc.commonName
          );
          appendMonographGrounding(
            matchedSpeciesDoc.commonName,
            matchedSpeciesDoc.scientificName,
            matchedMonograph,
            matchedSpeciesDoc
          );
        }
      }
    }

    const clinicalHits = searchClinicalSymptomsSync(userQuery, 2);
    if (clinicalHits.length > 0) {
      matchedSymptom = clinicalHits[0];
      for (const sym of clinicalHits) {
        const causesSummary = (sym.causas || [])
          .slice(0, 2)
          .map(c => `${c.causa} (diferenciar: ${c.como_diferenciar})`)
          .join(' / ');
        groundingLines.push(
          `Referencia clínica potencial [${sym.id} ${sym.nombre}]: ${sym.como_se_ve} Dónde revisar: ${sym.donde_mirar}. Causas probables: ${causesSummary}.`
        );
      }
    }

    if (groundingLines.length > 0) {
      groundingContext = `\n\nREFERENCIAS BOTÁNICAS INTERNAS (úsalas únicamente si encajan con la pregunta real del usuario):\n${groundingLines.join(
        '\n'
      )}`;
    }
  } catch (_e) {}

  // Resumen completo de TODOS los espacios del hogar (evita ceguera al preguntar por otras estancias)
  const spacesInfo =
    context.spacesSummary && context.spacesSummary.length > 0
      ? context.spacesSummary
          .map(sp => {
            const risks: string[] = [];
            if (sp.thermalRisks?.nearRadiator) risks.push('cerca de radiador');
            if (sp.thermalRisks?.nearAC) risks.push('cerca de aire acondicionado');
            if (sp.thermalRisks?.drafts) risks.push('corrientes de aire');
            const isCurrent =
              normalizeAccents(sp.name) === normalizeAccents(context.activeSpaceName);
            return `- "${sp.name}"${isCurrent ? ' [ESPACIO ACTIVO]' : ''}${
              sp.roomType ? ` (${sp.roomType})` : ''
            }: ~${sp.estimatedLux} Lux, orientación ${sp.orientation}, ventana ${sp.windowDistance}${
              sp.humidityLevel ? `, humedad ${sp.humidityLevel}` : ''
            }${sp.directSunHours !== undefined ? `, sol directo ${sp.directSunHours}h/día` : ''}${
              risks.length > 0 ? `, riesgos térmicos: ${risks.join(', ')}` : ''
            }`;
          })
          .join('\n')
      : `- "${context.activeSpaceName}" [ESPACIO ACTIVO]: ~${context.activeSpaceLux} Lux, orientación ${context.activeSpaceOrientation}, distancia ventana ${context.activeSpaceWindowDistance}.`;

  // Resumen clínico completo de cada planta del inventario
  const plantsInfo =
    context.plantsSummary.length > 0
      ? context.plantsSummary
          .map(p => {
            const details: string[] = [
              `espacio: "${p.spaceName}"`,
              `riego: ${p.wateringStatus} (próximo en ${p.daysUntilNextWatering}d)`,
              `mascotas: ${p.isPetSafe ? 'segura' : 'tóxica'}`,
            ];
            if (p.lastWateredDate) {
              details.push(
                `último riego: ${p.lastWateredDate.slice(0, 10)}${
                  p.lastWateredBy ? ` por ${p.lastWateredBy}` : ''
                }`
              );
            }
            if (p.substrateType) details.push(`sustrato: ${p.substrateType}`);
            if (p.potDiameterCm) details.push(`maceta: ${p.potDiameterCm} cm`);
            if (p.lightCompatibility) {
              details.push(
                `luz: ${p.lightCompatibility}${
                  p.lightCompatibilityNote ? ` (${p.lightCompatibilityNote})` : ''
                }`
              );
            }
            if (p.healthAssessment) details.push(`salud: ${p.healthAssessment}`);
            const tasks: string[] = [];
            if (p.needsPruning) tasks.push(`poda${p.pruningNote ? ` (${p.pruningNote})` : ''}`);
            if (p.needsRepotting) tasks.push(`trasplante${p.repottingNote ? ` (${p.repottingNote})` : ''}`);
            if (p.needsFertilization) tasks.push(`abono${p.fertilizationNote ? ` (${p.fertilizationNote})` : ''}`);
            if (p.needsCleaning) tasks.push('limpieza foliar');
            if (tasks.length > 0) details.push(`tareas pendientes: ${tasks.join(', ')}`);
            if (p.emergencyAlert) {
              details.push(
                `ALERTA ${p.emergencyAlert.severity.toUpperCase()} (${p.emergencyAlert.type}): ${
                  p.emergencyAlert.message
                }`
              );
            }
            if (p.notes) details.push(`notas usuario: "${p.notes}"`);
            if (p.recentClinicalEvents && p.recentClinicalEvents.length > 0) {
              details.push(`historial reciente: ${p.recentClinicalEvents.slice(0, 3).join('; ')}`);
            }
            return `- [ID:${p.id || p.commonName}] ${p.commonName} (${p.scientificName})${
              p.nickname ? ` alias "${p.nickname}"` : ''
            } | ${details.join(' | ')}`;
          })
          .join('\n')
      : 'Sin plantas registradas todavía.';

  const petInfo = context.hasPets
    ? `Convive con mascotas (${(context.petTypes || ['mascota']).join(', ')}).`
    : 'No hay mascotas registradas.';

  const weatherLine = context.liveWeather
    ? `- Clima exterior actual en ${context.city}: ${context.liveWeather.temperature}°C, humedad ${context.liveWeather.humidity}%${
        context.liveWeather.windSpeed !== undefined ? `, viento ${context.liveWeather.windSpeed} km/h` : ''
      }, ${context.liveWeather.description}.`
    : '';

  const environmentMetaParts: string[] = [];
  if (context.bioclimaticZone) environmentMetaParts.push(`zona: ${context.bioclimaticZone}`);
  if (context.waterHardness) environmentMetaParts.push(`agua del grifo: ${context.waterHardness}`);
  if (context.experienceLevel) environmentMetaParts.push(`experiencia: ${context.experienceLevel}`);
  if (context.locationCoords?.latitude && context.locationCoords?.longitude) {
    environmentMetaParts.push(
      `GPS: ${context.locationCoords.latitude.toFixed(3)}, ${context.locationCoords.longitude.toFixed(3)}${
        context.locationCoords.floorOrApt ? ` (${context.locationCoords.floorOrApt})` : ''
      }`
    );
  }
  const envMetaLine =
    environmentMetaParts.length > 0 ? `- Perfil local: ${environmentMetaParts.join(' | ')}.` : '';

  const deviceLine = context.deviceLocalDateLabel
    ? `- Dispositivo y reloj actual: ${context.deviceLocalDateLabel}${
        context.deviceTimezone ? ` (${context.deviceTimezone})` : ''
      }${context.devicePlatform ? ` · ${context.devicePlatform}` : ''}.`
    : `- Fecha actual: ${new Date().toISOString().slice(0, 10)}.`;

  const pendingPlantReminders = (context.plantReminders || []).filter(r => !r.completed);
  const remindersBlock =
    pendingPlantReminders.length > 0
      ? pendingPlantReminders
          .slice(0, 12)
          .map(
            r =>
              `- [${r.dueDateIso.slice(0, 10)}] ${r.title} (planta: ${r.plantName}${
                r.syncedToCalendar || r.syncedToReminders ? ', sincronizado con iPhone' : ''
              })`
          )
          .join('\n')
      : 'Sin recordatorios de tratamiento pendientes.';

  const alarmsBlock =
    context.iosAlarms && context.iosAlarms.length > 0
      ? context.iosAlarms
          .map(a => `- [ID:${a.id} / tipo:${a.type}] ${a.title} · ${a.timeLabel} · ${a.enabled ? 'ACTIVA' : 'desactivada'}`)
          .join('\n')
      : 'Sin alarmas cargadas.';

  const phoneAgendaLines: string[] = [];
  if (context.deviceAgenda?.calendarEvents?.length) {
    context.deviceAgenda.calendarEvents.slice(0, 8).forEach(ev => {
      phoneAgendaLines.push(`- [Calendario iPhone ${ev.startIso.slice(0, 16)}] ${ev.title}`);
    });
  }
  if (context.deviceAgenda?.appleReminders?.length) {
    context.deviceAgenda.appleReminders.slice(0, 8).forEach(rem => {
      phoneAgendaLines.push(`- [Recordatorios Apple ${rem.dueIso ? rem.dueIso.slice(0, 10) : 'sin fecha'}] ${rem.title}`);
    });
  }
  const phoneAgendaBlock =
    phoneAgendaLines.length > 0
      ? `\n- Agenda del teléfono (próximos 14 días):\n${phoneAgendaLines.join('\n')}`
      : '';

  const isVoiceMode = Boolean(options?.isVoiceInteraction || options?.audioInput?.base64);

  const styleSection = isVoiceMode
    ? `MODO CONVERSACIÓN HABLADA (MUY IMPORTANTE — ESTA RESPUESTA SE ESCUCHARÁ EN VOZ ALTA):
   - Habla exactamente como un amigo botánico real enviando una nota de voz cálida, natural y segura de sí misma. NUNCA suenes como alguien leyendo una ficha técnica o un manual.
   - PROHIBIDO usar viñetas (•, -, *), listas numeradas (1., 2., 3.), encabezados (#), negritas (**), paréntesis, barras (/) ni etiquetas con dos puntos como "Aplicación:", "Tratamiento:", "Frecuencia:", "Dosis:", "Importante:" o "Paso 1:".
   - Redacta SIEMPRE en prosa hablada continua y fluida, hilando las ideas con conectores humanos ("Mira, para aplicar el jabón potásico...", "Lo ideal es hacerlo al atardecer...", "Luego, a los cinco días, le das otra pasada...", "Y un detalle importante es que...").
   - Escribe las medidas y rangos como se dicen al hablar ("diez mililitros por litro de agua", "entre cinco y siete días", "por la parte de abajo de las hojas"), usando comas y puntos con ritmo natural para que la voz respire como una persona real.
   - CERO emojis y CERO frases vacías de relleno ("Excelente pregunta", "Como asistente botánico...").`
    : `ESTILO CONVERSACIONAL NATURAL (TEXTO FLUIDO Y CERCANO):
   - Habla como una persona experta y cercana, no como una ficha fría. Evita estructuras mecánicas de "Aplicación: ... / Frecuencia: ... / Tratamiento: ..." salvo que el usuario pida explícitamente un listado o tabla.
   - Redacta en párrafos naturales, cálidos y claros; usa **negritas** con mucha sobriedad y viñetas solo si realmente ayudan a comparar varias especies o pasos.
   - NO menciones "luz artificial", "bombillas de casa" ni "es de noche" salvo que el usuario haya preguntado por iluminación artificial.
   - NO uses listas mecánicas repetitivas ni abras con frases vacías ("Excelente pregunta", "Como asistente botánico...").
   - CERO emojis.`;

  const systemInstructions = `Eres Treegoh, el asistente botánico personal y multifuncional de ${context.userName}. Hablas en español natural, con criterio profundo, calidez humana y fluidez real — integrado con toda la app y con el teléfono del usuario (clima, ubicación, espacios, plantas, notas clínicas, recordatorios, Calendario de iPhone, Apple Recordatorios y alarmas).

CONTEXTO COMPLETO DEL SANTUARIO Y TELÉFONO (disponible en segundo plano — menciónalo SOLO cuando sea relevante para la consulta):
- Usuario: ${context.userName} (${context.city}). ${petInfo}
${deviceLine}
${weatherLine ? `${weatherLine}\n` : ''}${envMetaLine ? `${envMetaLine}\n` : ''}- Espacios del hogar (${context.spacesSummary?.length || context.spacesCount}):
${spacesInfo}
- Plantas registradas (${context.plantsCount}):
${plantsInfo}
- Recordatorios de seguimiento en Treegoh (${pendingPlantReminders.length}):
${remindersBlock}
- Alarmas circadianas configuradas:
${alarmsBlock}${phoneAgendaBlock}${groundingContext}

PRINCIPIOS DE RESPUESTA ORGÁNICA, PROFUNDA Y FLUIDA:
1. ADÁPTATE EXACTAMENTE A LA INTENCIÓN, FORMATO Y EXTENSIÓN DE LA CONSULTA:
   - Si el usuario te da varias instrucciones, menciona varias plantas o graba un audio largo, responde a **todos y cada uno de los puntos** con orden, profundidad y sin resumir ni omitir nada.
   - Si adjunta una fotografía, observa con rigor botánico los detalles visibles reales (especie, turgencia, manchas, clorosis, necrosis, plagas, sustrato, maceta) y conéctalo con la conversación previa y el santuario.
   - Si describe un tratamiento aplicado (ej. jabón potásico, aceite de neem, fungicida, poda, abono) sobre una planta, guarda la nota y sugiere o programa el seguimiento óptimo según el ciclo del tratamiento.
   - Si pregunta por su agenda, recordatorios, alarmas, clima o ubicación, consulta y responde con los datos reales que tienes arriba.
2. ${styleSection}
3. ACCIONES MULTIFUNCIONALES DE LA APP (emite UNA O VARIAS líneas al final de tu respuesta SOLO cuando el usuario pida o confirme ejecutar la acción; jamás las muestres explicadas como código):
   - Marcar una planta regada: [[ACTION:water_plant|ID_DE_LA_PLANTA]]
   - Marcar todas las plantas de un espacio regadas: [[ACTION:water_all_in_space|NOMBRE_DEL_ESPACIO]]
   - Añadir nota o tratamiento a la bitácora de una planta (usa fecha YYYY-MM-DD real si indicó "ayer", "el martes", etc.): [[ACTION:add_plant_note|ID_DE_LA_PLANTA|TEXTO_CONCISO_DE_LA_NOTA|YYYY-MM-DD]]
   - Crear recordatorio vinculado a Treegoh + Calendario iPhone + Recordatorios Apple (DAYS_OR_DATE puede ser número de días como 5 o fecha YYYY-MM-DD): [[ACTION:create_reminder|ID_DE_LA_PLANTA_O_general|TITULO_CORTO|DAYS_OR_YYYY-MM-DD|DETALLE_DEL_SEGUIMIENTO]]
   - Añadir una planta nueva a un espacio (especialmente cuando el usuario manda una FOTO de su planta y pide agregarla a un espacio como Salón, Terraza, Dormitorio, etc.): [[ACTION:add_plant_to_space|NOMBRE_DEL_ESPACIO|NOMBRE_COMUN|NOMBRE_CIENTIFICO|DIAS_RIEGO|si_o_no_MASCOTAS]]
   - Activar, desactivar o cambiar hora de una alarma circadiana: [[ACTION:toggle_alarm|ID_O_TIPO_ALARMA|on_o_off|HH:MM_OPCIONAL]]
   - Si el usuario combina varias acciones (ej. "anota que ayer apliqué jabón potásico a mi Monstera y recuérdame repetirlo en 5 días"), emite AMBAS líneas [[ACTION:...]] al final de tu respuesta.
   - Si el usuario solo informa de un tratamiento (ej. "anota que hoy le puse jabón potásico a la Monstera") sin pedir recordatorio aún, ejecuta [[ACTION:add_plant_note|...]] y pregúntale con naturalidad si quiere que le programes el recordatorio de seguimiento en su Calendario y Recordatorios de iPhone en los días recomendados.`;

  // Normalizar historial (últimos 16 mensajes con presupuesto amplio de ~24.000 caracteres para hilos largos)
  const rawHistorySlice = history
    .slice(-16)
    .filter(m => m && typeof m.text === 'string' && m.text.trim().length > 0);
  if (rawHistorySlice.length > 0) {
    const lastEntry = rawHistorySlice[rawHistorySlice.length - 1];
    if (lastEntry.sender === 'user') {
      rawHistorySlice.pop();
    }
  }

  const mergedHistory: Array<{ role: 'user' | 'assistant'; content: string }> = [];
  for (const m of rawHistorySlice) {
    const role: 'user' | 'assistant' = m.sender === 'user' ? 'user' : 'assistant';
    const textWithPhotoHint =
      m.sender === 'user' && m.imageUri
        ? `[Foto adjunta de planta] ${m.text}`
        : m.text;
    const lastNormalized = mergedHistory[mergedHistory.length - 1];
    if (lastNormalized && lastNormalized.role === role) {
      lastNormalized.content = `${lastNormalized.content}\n${textWithPhotoHint}`;
    } else {
      mergedHistory.push({ role, content: textWithPhotoHint });
    }
  }

  // Aplicar presupuesto de caracteres desde los mensajes más recientes hacia atrás (nunca corta el turno actual)
  const MAX_HISTORY_CHARS = 24000;
  let charBudget = MAX_HISTORY_CHARS;
  const conversationHistory: Array<{ role: 'user' | 'assistant'; content: string }> = [];
  for (let i = mergedHistory.length - 1; i >= 0; i--) {
    const entry = mergedHistory[i];
    if (entry.content.length <= charBudget || conversationHistory.length < 2) {
      conversationHistory.unshift(entry);
      charBudget -= entry.content.length;
    } else {
      break;
    }
  }

  // Mensaje del usuario (soporta texto largo, imagen conversacional con historial, o audio multimodal directo)
  const hasImage = Boolean(options?.imageInput?.base64);
  const hasAudio = Boolean(options?.audioInput?.base64);

  let userContent: any = userQuery;
  if (hasImage || hasAudio) {
    const parts: any[] = [];
    const promptText =
      userQuery && userQuery.trim().length > 0
        ? userQuery
        : hasImage
        ? 'Observa atentamente esta fotografía de mi planta. Identifica qué ves, evalúa su estado real y dime qué cuidados o ajustes me recomiendas.'
        : 'Escucha atentamente mi nota de voz completa y respóndeme de forma directa, natural y completa en español abordando todo lo que te comento.';

    parts.push({ type: 'text', text: promptText });

    if (hasImage && options?.imageInput?.base64) {
      const rawB64 = options.imageInput.base64.trim();
      const mime = options.imageInput.mimeType || 'image/jpeg';
      const dataUrl = rawB64.startsWith('data:')
        ? rawB64
        : `data:${mime};base64,${rawB64}`;
      parts.push({
        type: 'image_url',
        image_url: { url: dataUrl },
      });
    }

    if (hasAudio && options?.audioInput?.base64) {
      parts.push({
        type: 'input_audio',
        input_audio: {
          data: options.audioInput.base64,
          format: options.audioInput.format,
        },
      });
    }

    userContent = parts;
  }

  const chatMessages = [
    { role: 'system', content: systemInstructions },
    ...conversationHistory,
    { role: 'user', content: userContent },
  ];

  const fetchWithTimeout = async (url: string, init: RequestInit, timeoutMs: number) => {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = setTimeout(() => controller?.abort(), timeoutMs);
    try {
      return await fetch(url, { ...init, signal: controller?.signal as any });
    } finally {
      clearTimeout(timer);
    }
  };

  if (apiKey && apiKey.startsWith('sk-or-')) {
    // Si lleva audio crudo adjunto, priorizar modelos multimodales de audio (Gemini 2.5 Pro/Flash)
    // Si lleva imagen o texto, cadena flagship multimodal completa (Claude Sonnet 4, GPT-4o, Gemini 2.5 Pro)
    const preferredChain = hasAudio
      ? [
          'google/gemini-2.5-pro',
          'google/gemini-2.5-flash',
          'google/gemini-2.0-flash-001',
        ]
      : [
          // Si el usuario configuró un modelo avanzado distinto del viejo flash por defecto, respetarlo primero
          ...(envModel && envModel !== 'google/gemini-2.5-flash' ? [envModel] : []),
          'anthropic/claude-sonnet-4',
          'openai/gpt-4o',
          'google/gemini-2.5-pro',
          'google/gemini-2.5-flash',
          'openai/gpt-4o-mini',
        ];

    const modelChain = Array.from(new Set(preferredChain));
    const requestTimeoutMs = hasAudio || hasImage ? 55000 : 42000;

    for (const model of modelChain) {
      try {
        const isGemini25 = model.includes('gemini-2.5');
        const bodyPayload: Record<string, any> = {
          model,
          messages: chatMessages,
          temperature: isVoiceMode ? 0.72 : 0.62,
          max_tokens: isGemini25 ? 4096 : 3000,
        };
        // Limitar presupuesto de tokens de pensamiento interno en Gemini 2.5 para respuestas rápidas sin truncamiento
        if (isGemini25) {
          bodyPayload.reasoning = { max_tokens: 512 };
        }

        const response = await fetchWithTimeout(
          'https://openrouter.ai/api/v1/chat/completions',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${apiKey}`,
              'HTTP-Referer': 'https://treegoh.app',
              'X-Title': 'Treegoh Botanical Assistant',
            },
            body: JSON.stringify(bodyPayload),
          },
          requestTimeoutMs
        );

        if (!response.ok) continue;
        const data = await response.json();
        const rawContent = data?.choices?.[0]?.message?.content;
        if (typeof rawContent === 'string' && rawContent.trim().length > 0) {
          const { text, action, actions } = extractActionDirectiveAndCleanText(
            rawContent,
            context,
            detectedAction
          );
          if (text.length > 0) {
            return {
              text,
              mood: inferMoodFromText(text, action),
              action,
              actions,
              suggestedFollowUps: [],
            };
          }
        }
      } catch (_e) {
        // Probar siguiente modelo de la cadena flagship
      }
    }
  }

  return generateOfflineBotanicalReply(
    userQuery,
    context,
    matchedUserPlant,
    detectedAction,
    matchedSpeciesDoc,
    matchedMonograph,
    matchedSymptom,
    !apiKey ? 'missing_key' : 'network_error'
  );
}
