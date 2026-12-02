/**
 * Plant Treatment Notes, Smart Follow-Up Suggestions & iOS Native Agenda Sync — Treegoh
 *
 * - Detecta tratamientos botánicos típicos en notas (jabón potásico, aceite de neem, fungicida,
 *   tierra de diatomeas, fertilizante, poda, trasplante, control de plagas) y sugiere
 *   automáticamente el seguimiento óptimo con fecha calculada desde la aplicación.
 * - Almacena recordatorios vinculados a cada planta en AsyncStorage (`@treegoh_plant_reminders_v1`).
 * - Sincroniza en iOS nativo con Apple Calendario, Apple Recordatorios y Notificaciones locales
 *   mediante `TreegohCalendarBridge` (EventKit + UserNotifications).
 * - Proporciona al Asistente Multifuncional una lectura completa de la agenda y alarmas del teléfono.
 */

import { NativeModules, Platform } from 'react-native';
import { getItem, setItem } from './storageService';
import { getIOSAlarms, IOSAlarmConfig } from './iosNotificationAlarmService';

const STORAGE_PLANT_REMINDERS_KEY = '@treegoh_plant_reminders_v1';

export interface PlantFollowUpReminder {
  id: string;
  plantId?: string;
  plantName: string;
  spaceName?: string;
  title: string;
  notes: string;
  dueDateIso: string;
  createdAtIso: string;
  completed: boolean;
  treatmentTag?: string;
  syncedToCalendar?: boolean;
  syncedToReminders?: boolean;
  syncedToNotification?: boolean;
}

export interface TreatmentPreset {
  id: string;
  label: string;
  defaultNote: string;
  followUpDays: number;
  followUpTitlePrefix: string;
  followUpAdvice: string;
  keywords: string[];
}

export const TYPICAL_TREATMENT_PRESETS: TreatmentPreset[] = [
  {
    id: 'jabon_potasico',
    label: 'Jabón potásico',
    defaultNote: 'Apliqué jabón potásico diluido en haz y envés de las hojas.',
    followUpDays: 5,
    followUpTitlePrefix: 'Repetir jabón potásico',
    followUpAdvice:
      'Repite la pulverización en el envés de las hojas al atardecer para cortar el ciclo de cochinilla, pulgón o araña roja.',
    keywords: ['jabon potasico', 'potasico', 'jabon'],
  },
  {
    id: 'aceite_neem',
    label: 'Aceite de Neem',
    defaultNote: 'Apliqué aceite de neem emulsionado fuera del sol directo.',
    followUpDays: 7,
    followUpTitlePrefix: 'Refuerzo de aceite de Neem',
    followUpAdvice:
      'Revisa el envés foliar y realiza la segunda aplicación preventiva de aceite de neem al caer la tarde.',
    keywords: ['neem', 'aceite de neem'],
  },
  {
    id: 'fungicida',
    label: 'Fungicida / Cobre',
    defaultNote: 'Apliqué tratamiento antifúngico preventivo en hojas afectadas.',
    followUpDays: 7,
    followUpTitlePrefix: 'Revisión antifúngica',
    followUpAdvice:
      'Comprueba que las manchas no avancen, mantén buena ventilación y valora segunda aplicación.',
    keywords: ['fungicida', 'hongo', 'hongos', 'oidio', 'cobre', 'canela', 'mildi'],
  },
  {
    id: 'tierra_diatomeas',
    label: 'Diatomeas',
    defaultNote: 'Espolvoreé tierra de diatomeas sobre el sustrato y base del tallo.',
    followUpDays: 10,
    followUpTitlePrefix: 'Revisar sustrato tras diatomeas',
    followUpAdvice:
      'Comprueba si desaparecieron mosquitas de sustrato o cochinillas; reaplica solo con sustrato seco.',
    keywords: ['diatomeas', 'diatomea', 'mosquita', 'sciarid'],
  },
  {
    id: 'abono_fertilizante',
    label: 'Abono / Humus',
    defaultNote: 'Apliqué fertilizante líquido / humus de lombriz con el riego.',
    followUpDays: 15,
    followUpTitlePrefix: 'Siguiente dosis de nutrición',
    followUpAdvice:
      'Evalúa brotes nuevos y aplica la siguiente dosis ligera de abono si la planta sigue en crecimiento activo.',
    keywords: ['abono', 'fertilizante', 'humus', 'nutriente', 'guano', 'npk'],
  },
  {
    id: 'poda_esqueje',
    label: 'Poda / Esqueje',
    defaultNote: 'Realicé poda sanitaria de hojas secas o tallos dañados.',
    followUpDays: 7,
    followUpTitlePrefix: 'Revisar cicatrización tras poda',
    followUpAdvice:
      'Verifica que los cortes hayan sellado limpios sin pudrición y observa nuevos brotes axilares.',
    keywords: ['poda', 'pode', 'corte', 'esqueje', 'despunte'],
  },
  {
    id: 'trasplante',
    label: 'Trasplante',
    defaultNote: 'Renové sustrato y revisé el estado de las raíces.',
    followUpDays: 5,
    followUpTitlePrefix: 'Control post-trasplante',
    followUpAdvice:
      'Comprueba turgencia foliar, evita abonar todavía y revisa si el sustrato ya necesita el primer riego suave.',
    keywords: ['trasplante', 'trasplante', 'maceta nueva', 'cambio de sustrato', 'sustrato nuevo'],
  },
  {
    id: 'control_plaga',
    label: 'Revisión plaga',
    defaultNote: 'Detecté signos de plaga y limpié las hojas manualmente.',
    followUpDays: 4,
    followUpTitlePrefix: 'Revisión de control de plaga',
    followUpAdvice:
      'Inspecciona brotes tiernos y envés con buena luz para confirmar que la plaga esté bajo control.',
    keywords: ['plaga', 'cochinilla', 'pulgon', 'arana roja', 'trips', 'mosca blanca', 'acaro'],
  },
];

export interface FollowUpSuggestion {
  treatmentId: string;
  treatmentLabel: string;
  title: string;
  notes: string;
  recommendedDays: number;
  dueDateIso: string;
}

function normalizeStr(s: string): string {
  return (s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

/**
 * Analiza cualquier nota clínica o instrucción del usuario y genera una sugerencia
 * de recordatorio de seguimiento con fecha calculada desde la fecha de aplicación.
 */
export function inferFollowUpSuggestion(
  noteText: string,
  plantName: string,
  appliedDateIso?: string
): FollowUpSuggestion {
  const norm = normalizeStr(noteText);
  const baseDate = appliedDateIso ? new Date(appliedDateIso) : new Date();
  const safeBase = isNaN(baseDate.getTime()) ? new Date() : baseDate;

  let matched: TreatmentPreset | null = null;
  for (const preset of TYPICAL_TREATMENT_PRESETS) {
    if (preset.keywords.some(kw => norm.includes(kw))) {
      matched = preset;
      break;
    }
  }

  const days = matched ? matched.followUpDays : 7;
  const due = new Date(safeBase.getTime() + days * 86400000);
  // Programar a las 10:00 AM locales para una alerta cómoda
  due.setHours(10, 0, 0, 0);
  if (due.getTime() < Date.now() + 3600000) {
    // Si la nota era de una fecha pasada y el seguimiento ya venció o es hoy, programar mañana 10:00
    const tomorrow = new Date(Date.now() + 86400000);
    tomorrow.setHours(10, 0, 0, 0);
    due.setTime(tomorrow.getTime());
  }

  if (matched) {
    return {
      treatmentId: matched.id,
      treatmentLabel: matched.label,
      title: `${matched.followUpTitlePrefix} · ${plantName}`,
      notes: `${matched.followUpAdvice} (Origen: ${noteText.trim()})`,
      recommendedDays: days,
      dueDateIso: due.toISOString(),
    };
  }

  return {
    treatmentId: 'seguimiento_general',
    treatmentLabel: 'Seguimiento',
    title: `Revisar evolución de ${plantName}`,
    notes: `Seguimiento de nota: ${noteText.trim()}`,
    recommendedDays: 7,
    dueDateIso: due.toISOString(),
  };
}

function getCalendarBridge(): any | null {
  if (Platform.OS !== 'ios') return null;
  const mod = NativeModules?.TreegohCalendarBridge;
  if (mod && typeof mod.createCalendarEvent === 'function') {
    return mod;
  }
  return null;
}

export async function getAllPlantReminders(): Promise<PlantFollowUpReminder[]> {
  try {
    const saved = await getItem<PlantFollowUpReminder[]>(STORAGE_PLANT_REMINDERS_KEY);
    if (Array.isArray(saved)) {
      return saved.sort((a, b) => a.dueDateIso.localeCompare(b.dueDateIso));
    }
    return [];
  } catch (_e) {
    return [];
  }
}

export async function getRemindersForPlant(plantId: string): Promise<PlantFollowUpReminder[]> {
  const all = await getAllPlantReminders();
  return all.filter(r => r.plantId === plantId);
}

export async function togglePlantReminderCompleted(
  reminderId: string
): Promise<PlantFollowUpReminder[]> {
  const all = await getAllPlantReminders();
  const updated = all.map(r => (r.id === reminderId ? { ...r, completed: !r.completed } : r));
  await setItem(STORAGE_PLANT_REMINDERS_KEY, updated);
  return updated;
}

export async function deletePlantReminder(reminderId: string): Promise<PlantFollowUpReminder[]> {
  const all = await getAllPlantReminders();
  const updated = all.filter(r => r.id !== reminderId);
  await setItem(STORAGE_PLANT_REMINDERS_KEY, updated);
  return updated;
}

/**
 * Crea un recordatorio en Treegoh y lo vincula automáticamente con el Calendario de iPhone,
 * Apple Recordatorios y Notificación local (EventKit + UserNotifications).
 */
export async function createSyncedPlantReminder(params: {
  plantId?: string;
  plantName: string;
  spaceName?: string;
  title: string;
  notes: string;
  dueDateIso: string;
  treatmentTag?: string;
  syncToCalendar?: boolean;
  syncToReminders?: boolean;
}): Promise<{
  ok: boolean;
  reminder: PlantFollowUpReminder;
  syncedCalendar: boolean;
  syncedReminders: boolean;
  syncedNotification: boolean;
}> {
  const dueDate = new Date(params.dueDateIso);
  const safeDue = isNaN(dueDate.getTime())
    ? new Date(Date.now() + 5 * 86400000)
    : dueDate;
  const dueMs = safeDue.getTime();
  const reminderId = `rem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

  let syncedCalendar = false;
  let syncedReminders = false;
  let syncedNotification = false;

  const bridge = getCalendarBridge();
  if (bridge) {
    if (params.syncToCalendar !== false) {
      try {
        const calRes = await bridge.createCalendarEvent(
          params.title,
          params.notes,
          dueMs,
          30,
          15
        );
        syncedCalendar = Boolean(calRes?.ok);
      } catch (_e) {}
    }

    if (params.syncToReminders !== false) {
      try {
        const remRes = await bridge.createReminder(params.title, params.notes, dueMs);
        syncedReminders = Boolean(remRes?.ok);
      } catch (_e) {}
    }

    try {
      const notifRes = await bridge.scheduleLocalNotification(
        reminderId,
        params.title,
        params.notes,
        dueMs
      );
      syncedNotification = Boolean(notifRes?.ok);
    } catch (_e) {}
  }

  const newReminder: PlantFollowUpReminder = {
    id: reminderId,
    plantId: params.plantId,
    plantName: params.plantName,
    spaceName: params.spaceName,
    title: params.title,
    notes: params.notes,
    dueDateIso: safeDue.toISOString(),
    createdAtIso: new Date().toISOString(),
    completed: false,
    treatmentTag: params.treatmentTag,
    syncedToCalendar: syncedCalendar,
    syncedToReminders: syncedReminders,
    syncedToNotification: syncedNotification,
  };

  const existing = await getAllPlantReminders();
  const nextList = [newReminder, ...existing].slice(0, 80);
  await setItem(STORAGE_PLANT_REMINDERS_KEY, nextList);

  return {
    ok: true,
    reminder: newReminder,
    syncedCalendar,
    syncedReminders,
    syncedNotification,
  };
}

export interface DeviceAgendaSnapshot {
  plantReminders: PlantFollowUpReminder[];
  iosAlarms: IOSAlarmConfig[];
  calendarEvents: Array<{ title: string; startIso: string; notes?: string }>;
  appleReminders: Array<{ title: string; dueIso: string; notes?: string }>;
  calendarAuthorized: boolean;
  remindersAuthorized: boolean;
}

/**
 * Lee en un solo paso todos los recordatorios de Treegoh, las alarmas circadianas
 * y (si el usuario otorgó permiso) los próximos eventos y recordatorios del iPhone.
 */
export async function getDeviceAgendaSnapshot(daysAhead = 14): Promise<DeviceAgendaSnapshot> {
  const [plantReminders, iosAlarms] = await Promise.all([
    getAllPlantReminders().catch(() => []),
    getIOSAlarms().catch(() => []),
  ]);

  let calendarEvents: Array<{ title: string; startIso: string; notes?: string }> = [];
  let appleReminders: Array<{ title: string; dueIso: string; notes?: string }> = [];
  let calendarAuthorized = false;
  let remindersAuthorized = false;

  const bridge = getCalendarBridge();
  if (bridge && typeof bridge.listUpcomingAgenda === 'function') {
    try {
      const nativeRes = await bridge.listUpcomingAgenda(daysAhead);
      calendarAuthorized = Boolean(nativeRes?.calendarAuthorized);
      remindersAuthorized = Boolean(nativeRes?.remindersAuthorized);
      if (Array.isArray(nativeRes?.events)) {
        calendarEvents = nativeRes.events;
      }
      if (Array.isArray(nativeRes?.reminders)) {
        appleReminders = nativeRes.reminders;
      }
    } catch (_e) {}
  }

  return {
    plantReminders,
    iosAlarms,
    calendarEvents,
    appleReminders,
    calendarAuthorized,
    remindersAuthorized,
  };
}
