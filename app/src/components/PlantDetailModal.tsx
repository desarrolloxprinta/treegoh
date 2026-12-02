/**
 * Plant Detail Modal — Centro de Historia Clínica de la Especie — Treegoh
 * 
 * Centro integral de seguimiento botánico e historia clínica de la planta:
 * - Corrección de especie si la IA se equivocó (búsqueda en catálogo oficial de 173+ especies).
 * - Bitácora clínica de fechas clave: Fecha de compra/adopción, último riego,
 *   última fertilización, último trasplante y sustrato, limpieza foliar de estomas.
 * - Gestión fotográfica: Actualizar foto con cámara/galería o seleccionar automáticamente
 *   la fotografía botánica oficial del catálogo.
 * - Registro cronológico de intervenciones (clinical log) y galería evolutiva.
 * 
 * Reglas de diseño:
 * - Cero emojis en todos los textos e interfaz.
 * - Tipografía institucional Fonts.light (300) y Fonts.regular (400).
 * - Feedback háptico en cada acción clínica.
 */

import React, { useState, useMemo, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ScrollView,
  Image,
  Platform,
  TextInput,
  Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { Fonts } from '../constants/theme';
import { TreegohIcon, IconName } from './TreegohIcon';
import { GlassCardSheen } from './BlobAnimatedCard';
import { BotanicalImage } from './BotanicalImage';
import { UserPlant, PlantClinicalEvent, PlantClinicalEventType } from '../types/plant';
import { BOTANICAL_DATABASE, ComprehensiveSpecies } from '../constants/botanicalDatabase';
import { getPlantOverwateringCooldown } from '../services/reminderService';
import { recordColmenaCareAction } from '../services/sanctuarySyncService';
import {
  TYPICAL_TREATMENT_PRESETS,
  inferFollowUpSuggestion,
  createSyncedPlantReminder,
  getRemindersForPlant,
  togglePlantReminderCompleted,
  deletePlantReminder,
  PlantFollowUpReminder,
  FollowUpSuggestion,
} from '../services/plantTreatmentService';

interface PlantDetailModalProps {
  plant: UserPlant | null;
  spaceLux?: number;
  onClose: () => void;
  onWaterPlant: (plantId: string) => void;
  onDeletePlant: (plantId: string) => void;
  onUpdatePlant?: (updatedPlant: UserPlant) => void;
  onReScanPlantWithCamera?: (plant: UserPlant) => void;
  onOpenScientificMonograph?: (plant: UserPlant) => void;
  onRelocatePlant?: (plant: UserPlant) => void;
  onRemindersChanged?: () => void;
}

type ClinicalTab = 'historia' | 'cuidados' | 'bitacora';

export const PlantDetailModal: React.FC<PlantDetailModalProps> = React.memo(({
  plant,
  spaceLux = 3200,
  onClose,
  onWaterPlant,
  onDeletePlant,
  onUpdatePlant,
  onReScanPlantWithCamera,
  onOpenScientificMonograph,
  onRelocatePlant,
  onRemindersChanged,
}) => {
  const insets = useSafeAreaInsets();
  const safeTop = Math.max(insets.top, Platform.OS === 'ios' ? 48 : 16);
  const safeBottom = Math.max(insets.bottom, Platform.OS === 'ios' ? 28 : 16);
  const isVisible = Boolean(plant);

  // Pestaña activa del centro clínico
  const [activeTab, setActiveTab] = useState<ClinicalTab>('historia');

  // Modales secundarios de interacción clínica
  const [isCorrectSpeciesOpen, setIsCorrectSpeciesOpen] = useState(false);
  const [speciesSearchQuery, setSpeciesSearchQuery] = useState('');
  const [isPhotoMenuOpen, setIsPhotoMenuOpen] = useState(false);
  const [isNicknameEditing, setIsNicknameEditing] = useState(false);
  const [nicknameDraft, setNicknameDraft] = useState('');
  const [isRepotModalOpen, setIsRepotModalOpen] = useState(false);
  const [isDatePickModalOpen, setIsDatePickModalOpen] = useState(false);
  const [datePickTarget, setDatePickTarget] = useState<'compra' | 'riego' | 'fertilizacion' | null>(null);
  const [newClinicalNote, setNewClinicalNote] = useState('');
  const [isAddingNote, setIsAddingNote] = useState(false);
  const [noteDaysAgo, setNoteDaysAgo] = useState<number>(0);
  const [selectedPresetId, setSelectedPresetId] = useState<string | null>(null);
  const [pendingSuggestion, setPendingSuggestion] = useState<FollowUpSuggestion | null>(null);
  const [customFollowUpDays, setCustomFollowUpDays] = useState<number>(5);
  const [isSavingReminder, setIsSavingReminder] = useState<boolean>(false);
  const [plantReminders, setPlantReminders] = useState<PlantFollowUpReminder[]>([]);

  // Inicializar borrador de apodo y cargar recordatorios vinculados a esta planta
  useEffect(() => {
    if (plant) {
      setActiveTab('historia');
      setNicknameDraft(plant.nickname || '');
      setIsNicknameEditing(false);
      setPendingSuggestion(null);
      setIsAddingNote(false);
      setNoteDaysAgo(0);
      setSelectedPresetId(null);
      getRemindersForPlant(plant.id).then(setPlantReminders).catch(() => {});
    }
  }, [plant?.id]);

  const triggerHaptic = (heavy = false) => {
    try {
      if (Platform.OS !== 'web') {
        if (heavy) {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        } else {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        }
      }
    } catch (_e) {}
  };

  // Salida explícita (solo mediante botón Volver o botón hardware atrás — nunca al deslizar)
  const handleDismiss = () => {
    triggerHaptic();
    onClose();
  };

  // Especies filtradas para el modal de corrección de especie (cálculo diferido solo al abrir)
  const matchingSpecies = useMemo(() => {
    if (!isCorrectSpeciesOpen) return [];
    const q = speciesSearchQuery.trim().toLowerCase();
    if (!q) return BOTANICAL_DATABASE.slice(0, 30);
    return BOTANICAL_DATABASE.filter(
      sp =>
        sp.commonName.toLowerCase().includes(q) ||
        sp.scientificName.toLowerCase().includes(q) ||
        sp.family.toLowerCase().includes(q)
    ).slice(0, 30);
  }, [isCorrectSpeciesOpen, speciesSearchQuery]);

  if (!plant) return null;

  // Helper para guardar cambios en la planta (soporta fecha personalizada para tratamientos pasados)
  const savePlantUpdates = (
    updates: Partial<UserPlant>,
    logEvent?: { type: PlantClinicalEventType; title: string; notes?: string; dateIso?: string }
  ) => {
    let nextEvents = [...(plant.clinicalLog || [])];
    if (logEvent) {
      const event: PlantClinicalEvent = {
        id: `event_${Date.now()}`,
        type: logEvent.type,
        date: logEvent.dateIso || new Date().toISOString(),
        title: logEvent.title,
        notes: logEvent.notes,
      };
      nextEvents.unshift(event);
    }

    const updated: UserPlant = {
      ...plant,
      ...updates,
      clinicalLog: nextEvents,
    };

    onUpdatePlant?.(updated);
  };

  // 1. CORREGIR ESPECIE SI LA IA SE EQUIVOCÓ
  const handleSelectCorrectSpecies = (species: ComprehensiveSpecies) => {
    triggerHaptic(true);

    const oldName = plant.commonName;
    const newName = species.commonName;

    // Preguntar al usuario si también desea actualizar la foto con la oficial del catálogo
    Alert.alert(
      'Corregir Especie Botánica',
      `¿Deseas cambiar la especie de «${oldName}» a «${newName}» (${species.scientificName})?\n\nPuedes conservar tu foto actual o usar la imagen oficial del catálogo.`,
      [
        {
          text: 'Conservar mi foto',
          onPress: () => {
            applySpeciesCorrection(species, plant.imageUrl);
          },
        },
        {
          text: 'Usar foto oficial',
          onPress: () => {
            applySpeciesCorrection(species, species.imageUrl);
          },
        },
        { text: 'Cancelar', style: 'cancel' },
      ]
    );
  };

  const applySpeciesCorrection = (species: ComprehensiveSpecies, resolvedImageUrl: string) => {
    savePlantUpdates(
      {
        commonName: species.commonName,
        scientificName: species.scientificName,
        family: species.family,
        estimatedLuxDemand: species.minLux,
        isPetSafe: species.isPetSafe,
        toxicityNote: species.toxicityDetail,
        trait: species.trait,
        imageUrl: resolvedImageUrl,
        lightCompatibility: spaceLux >= species.minLux && spaceLux <= species.maxLux * 1.3 ? 'optima' : 'buena',
      },
      {
        type: 'correccion_especie',
        title: `Especie corregida: ${species.commonName}`,
        notes: `Identificación actualizada a ${species.scientificName} (${species.family}). Requisitos lumínicos: ${species.minLux}–${species.maxLux} lx.`,
      }
    );

    setIsCorrectSpeciesOpen(false);
    setSpeciesSearchQuery('');
  };

  // 2. GESTIÓN FOTOGRÁFICA
  const handlePickFromCamera = async () => {
    setIsPhotoMenuOpen(false);
    try {
      const res = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        allowsEditing: Platform.OS === 'android',
        aspect: [4, 3],
        quality: 0.75,
      });

      if (!res.canceled && res.assets && res.assets[0]?.uri) {
        triggerHaptic(true);
        const newUri = res.assets[0].uri;
        const currentGallery = plant.photoGallery || [];
        const nextGallery = plant.imageUrl ? [plant.imageUrl, ...currentGallery] : currentGallery;

        savePlantUpdates(
          {
            imageUrl: newUri,
            photoGallery: nextGallery.slice(0, 12),
          },
          {
            type: 'foto',
            title: 'Fotografía actualizada desde cámara',
            notes: 'Nuevo registro fotográfico del estado foliar de la planta.',
          }
        );
      }
    } catch (_e) {}
  };

  const handlePickFromGallery = async () => {
    setIsPhotoMenuOpen(false);
    try {
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: Platform.OS === 'android',
        aspect: [4, 3],
        quality: 0.75,
      });

      if (!res.canceled && res.assets && res.assets[0]?.uri) {
        triggerHaptic(true);
        const newUri = res.assets[0].uri;
        const currentGallery = plant.photoGallery || [];
        const nextGallery = plant.imageUrl ? [plant.imageUrl, ...currentGallery] : currentGallery;

        savePlantUpdates(
          {
            imageUrl: newUri,
            photoGallery: nextGallery.slice(0, 12),
          },
          {
            type: 'foto',
            title: 'Fotografía actualizada desde galería',
            notes: 'Imagen renovada en el santuario.',
          }
        );
      }
    } catch (_e) {}
  };

  const handleApplyOfficialPhoto = () => {
    setIsPhotoMenuOpen(false);
    triggerHaptic(true);

    const officialMatch = BOTANICAL_DATABASE.find(
      b =>
        b.scientificName.toLowerCase() === plant.scientificName.toLowerCase() ||
        b.commonName.toLowerCase() === plant.commonName.toLowerCase()
    );

    if (officialMatch?.imageUrl) {
      const currentGallery = plant.photoGallery || [];
      const nextGallery = plant.imageUrl ? [plant.imageUrl, ...currentGallery] : currentGallery;

      savePlantUpdates(
        {
          imageUrl: officialMatch.imageUrl,
          photoGallery: nextGallery.slice(0, 12),
        },
        {
          type: 'foto',
          title: 'Fotografía oficial del catálogo aplicada',
          notes: `Imagen de alta resolución oficial de ${officialMatch.scientificName}.`,
        }
      );
    } else {
      Alert.alert('Fotografía de Catálogo', 'Esta especie ya utiliza la fotografía oficial del repositorio botánico.');
    }
  };

  // 3. REGISTROS RÁPIDOS DE FECHAS CLAVE (con Escudo Anti-Sobre-Riego de Modo Colmena)
  const overwateringCooldown = getPlantOverwateringCooldown(plant, 18);

  const executeWateringNow = () => {
    triggerHaptic(true);
    const nowIso = new Date().toISOString();
    onWaterPlant(plant.id);
    recordColmenaCareAction({
      plant,
      actionType: 'riego',
      performedByName: 'Tú',
    });
    savePlantUpdates(
      {
        wateringStatus: 'hidratada',
        daysUntilNextWatering: 7,
        lastWateredDate: nowIso,
        lastWateredAtIso: nowIso,
        lastWateredBy: 'Tú',
      },
      {
        type: 'riego',
        title: 'Riego hidrodinámico completado (Modo Colmena)',
        notes: 'Sustrato humedecido uniformemente. Escudo Anti-Sobre-Riego activado por 18 horas.',
      }
    );
  };

  const handleLogWateringNow = () => {
    if (overwateringCooldown.isProtected) {
      triggerHaptic(false);
      Alert.alert(
        'Especie protegida contra sobre-riego',
        `Esta planta ya fue hidratada hoy a las ${overwateringCooldown.formattedTime} h por ${overwateringCooldown.wateredBy} (quedan ${overwateringCooldown.hoursRemaining} h de protección).\n\nUn segundo riego saturará el sustrato y podría asfixiar las raíces.`,
        [
          { text: 'Proteger raíces (Cancelar)', style: 'cancel' },
          {
            text: 'Registrar riego igualmente',
            style: 'destructive',
            onPress: executeWateringNow,
          },
        ]
      );
      return;
    }
    executeWateringNow();
  };

  const handleLogFertilizationNow = () => {
    triggerHaptic(true);
    savePlantUpdates(
      {
        needsFertilization: false,
        daysUntilNextFertilization: 21,
        lastFertilizedDate: new Date().toISOString(),
      },
      {
        type: 'fertilizacion',
        title: 'Nutrición mineral aplicada',
        notes: 'Aporte de fertilizante equilibrado con microelementos.',
      }
    );
  };

  const handleLogFoliarCleaningNow = () => {
    triggerHaptic(true);
    savePlantUpdates(
      {
        needsCleaning: false,
        daysUntilNextCleaning: 28,
        lastCleanedDate: new Date().toISOString(),
      },
      {
        type: 'limpieza',
        title: 'Higiene de estomas realizada',
        notes: 'Retirada de polvo del haz foliar con paño húmedo. Fotosíntesis optimizada.',
      }
    );
  };

  // 4. REGISTRAR TRASPLANTE
  const handleApplyRepot = (diameterCm: number, substrate: string) => {
    triggerHaptic(true);
    savePlantUpdates(
      {
        needsRepotting: false,
        lastRepottedDate: new Date().toISOString(),
        potDiameterCm: diameterCm,
        substrateType: substrate,
      },
      {
        type: 'trasplante',
        title: `Trasplante a maceta de ${diameterCm} cm`,
        notes: `Cepellón aireado y renovación con ${substrate}.`,
      }
    );
    setIsRepotModalOpen(false);
  };

  // 5. ASIGNAR FECHA DE COMPRA / ADOPCIÓN
  const handleSetPurchasedRelative = (daysAgo: number, label: string) => {
    triggerHaptic(true);
    const dateObj = new Date(Date.now() - daysAgo * 86400000);
    const isoDate = dateObj.toISOString();

    if (datePickTarget === 'compra') {
      savePlantUpdates(
        { purchasedAt: isoDate },
        {
          type: 'adopcion',
          title: `Fecha de adquisición registrada (${label})`,
          notes: `Planta adoptada formalmente en el santuario.`,
        }
      );
    } else if (datePickTarget === 'riego') {
      savePlantUpdates(
        { lastWateredDate: isoDate, daysUntilNextWatering: Math.max(0, 7 - daysAgo) },
        {
          type: 'riego',
          title: `Riego anterior registrado (${label})`,
        }
      );
    } else if (datePickTarget === 'fertilizacion') {
      savePlantUpdates(
        { lastFertilizedDate: isoDate, daysUntilNextFertilization: Math.max(0, 21 - daysAgo) },
        {
          type: 'fertilizacion',
          title: `Fertilización anterior registrada (${label})`,
        }
      );
    }

    setIsDatePickModalOpen(false);
    setDatePickTarget(null);
  };

  // 6. GUARDAR APODO
  const handleSaveNickname = () => {
    triggerHaptic(false);
    const trimmed = nicknameDraft.trim();
    savePlantUpdates({ nickname: trimmed || undefined });
    setIsNicknameEditing(false);
  };

  // 7. AÑADIR NOTA / TRATAMIENTO CLÍNICO + SUGERENCIA INTELIGENTE DE RECORDATORIO
  const handleSelectTreatmentPreset = (presetId: string) => {
    triggerHaptic(false);
    const preset = TYPICAL_TREATMENT_PRESETS.find(p => p.id === presetId);
    if (!preset) return;
    setSelectedPresetId(preset.id);
    setNewClinicalNote(preset.defaultNote);
    setCustomFollowUpDays(preset.followUpDays);
    setIsAddingNote(true);
  };

  const handleAddCustomNote = () => {
    const trimmed = newClinicalNote.trim();
    if (!trimmed) return;
    triggerHaptic(true);

    const appliedDate = new Date(Date.now() - noteDaysAgo * 86400000);
    const appliedIso = appliedDate.toISOString();
    const suggestion = inferFollowUpSuggestion(trimmed, plant.commonName, appliedIso);
    const isTreatment = suggestion.treatmentId !== 'seguimiento_general';

    savePlantUpdates(
      {
        notes: trimmed,
      },
      {
        type: isTreatment ? 'tratamiento' : 'nota',
        title: isTreatment ? `Tratamiento: ${suggestion.treatmentLabel}` : 'Nota botánica',
        notes: trimmed,
        dateIso: appliedIso,
      }
    );

    setPendingSuggestion(suggestion);
    setCustomFollowUpDays(suggestion.recommendedDays);
    setNewClinicalNote('');
    setSelectedPresetId(null);
    setNoteDaysAgo(0);
    setIsAddingNote(false);
  };

  const handleConfirmSuggestedReminder = async () => {
    if (!pendingSuggestion || isSavingReminder) return;
    setIsSavingReminder(true);
    triggerHaptic(true);

    try {
      const baseDue = new Date(Date.now() + customFollowUpDays * 86400000);
      baseDue.setHours(10, 0, 0, 0);

      const res = await createSyncedPlantReminder({
        plantId: plant.id,
        plantName: plant.commonName,
        spaceName: plant.spaceName,
        title: pendingSuggestion.title,
        notes: pendingSuggestion.notes,
        dueDateIso: baseDue.toISOString(),
        treatmentTag: pendingSuggestion.treatmentLabel,
        syncToCalendar: true,
        syncToReminders: true,
      });

      const refreshed = await getRemindersForPlant(plant.id);
      setPlantReminders(refreshed);
      onRemindersChanged?.();
      setPendingSuggestion(null);

      const syncedChannels: string[] = ['Treegoh'];
      if (res.syncedCalendar) syncedChannels.push('Calendario iPhone');
      if (res.syncedReminders) syncedChannels.push('Recordatorios Apple');
      if (res.syncedNotification) syncedChannels.push('Alarma local');

      Alert.alert(
        'Recordatorio programado',
        `«${pendingSuggestion.title}» guardado para el ${formatShortDate(baseDue.toISOString())}.\n\nSincronizado con: ${syncedChannels.join(' · ')}.`
      );
    } finally {
      setIsSavingReminder(false);
    }
  };

  const handleToggleReminderDone = async (reminderId: string) => {
    triggerHaptic(false);
    await togglePlantReminderCompleted(reminderId);
    const refreshed = await getRemindersForPlant(plant.id);
    setPlantReminders(refreshed);
    onRemindersChanged?.();
  };

  const handleDeleteReminderItem = async (reminderId: string) => {
    triggerHaptic(false);
    await deletePlantReminder(reminderId);
    const refreshed = await getRemindersForPlant(plant.id);
    setPlantReminders(refreshed);
    onRemindersChanged?.();
  };

  // Helpers de fechas
  const formatRelative = (iso?: string) => {
    if (!iso) return 'Sin registrar';
    const target = new Date(iso);
    if (isNaN(target.getTime())) return 'Sin registrar';
    const diffDays = Math.floor((Date.now() - target.getTime()) / 86400000);
    if (diffDays === 0) return 'Hoy';
    if (diffDays === 1) return 'Ayer';
    if (diffDays < 30) return `Hace ${diffDays} días`;
    if (diffDays < 365) {
      const m = Math.floor(diffDays / 30);
      return `Hace ${m} ${m === 1 ? 'mes' : 'meses'}`;
    }
    const y = Math.floor(diffDays / 365);
    return `Hace ${y} ${y === 1 ? 'año' : 'años'}`;
  };

  const formatShortDate = (iso?: string) => {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    const months = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
    return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`;
  };

  if (!plant) {
    return null;
  }

  return (
    <Modal
      visible={isVisible}
      animationType="slide"
      presentationStyle="fullScreen"
      transparent={false}
      statusBarTranslucent={false}
      onRequestClose={handleDismiss}
    >
      <View style={styles.screenContainer}>
        {/* BARRA DE NAVEGACIÓN SUPERIOR FIJA (sin gesto de cierre accidental al deslizar) */}
        <View style={[styles.topNavBar, { paddingTop: safeTop + 6 }]}>
          <TouchableOpacity
            style={styles.navBackBtn}
            onPress={handleDismiss}
            activeOpacity={0.75}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityLabel="Volver al santuario"
          >
            <TreegohIcon name="flecha_volver" size={16} color="#FFFFFF" glow={false} />
            <Text style={styles.navBackText}>Volver</Text>
          </TouchableOpacity>

          <Text style={styles.navCenterTitle} numberOfLines={1} ellipsizeMode="tail">
            Ficha botánica
          </Text>

          <View style={styles.navRightSpacer} />
        </View>

        <ScrollView
          style={styles.sheetScroll}
          contentContainerStyle={[
            styles.sheetScrollContent,
            { paddingBottom: safeBottom + 44 },
          ]}
          showsVerticalScrollIndicator={false}
          bounces={true}
          keyboardShouldPersistTaps="handled"
        >
          {/* HERO FOTOGRÁFICO LIMPIO (sin textos agolpados encima) */}
          <View style={styles.photoContainer}>
            <BotanicalImage
              uri={plant.imageUrl}
              style={styles.plantHeroImage}
              commonName={plant.commonName}
            />
            <GlassCardSheen />

            <TouchableOpacity
              style={styles.changePhotoFloatingBtn}
              onPress={() => {
                triggerHaptic();
                setIsPhotoMenuOpen(true);
              }}
              activeOpacity={0.85}
            >
              <TreegohIcon name="camara_diagnostica" size={13} color="#0B130E" glow={false} />
              <Text style={styles.changePhotoFloatingText}>Cambiar foto</Text>
            </TouchableOpacity>
          </View>

          {/* BLOQUE DE IDENTIDAD CON AIRE + PILLS COMPACTAS QUE NUNCA SE SALEN DE PANTALLA */}
          <View style={styles.identityBlock}>
            <Text style={styles.heroCommonName}>{plant.commonName}</Text>
            <Text style={styles.heroScientificName}>
              {plant.scientificName}
              {plant.family ? ` · ${plant.family}` : ''}
            </Text>

            {isNicknameEditing ? (
              <View style={styles.nicknameEditRow}>
                <TextInput
                  style={styles.nicknameInput}
                  value={nicknameDraft}
                  onChangeText={setNicknameDraft}
                  placeholder="Apodo cariñoso..."
                  placeholderTextColor="rgba(255, 255, 255, 0.4)"
                  autoFocus
                  returnKeyType="done"
                  onSubmitEditing={handleSaveNickname}
                />
                <TouchableOpacity style={styles.nicknameSaveBtn} onPress={handleSaveNickname}>
                  <Text style={styles.nicknameSaveText}>Guardar</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity
                style={styles.nicknameDisplayRow}
                onPress={() => setIsNicknameEditing(true)}
                activeOpacity={0.7}
              >
                <Text style={styles.heroNickname}>
                  {plant.nickname ? `«${plant.nickname}»` : 'Añadir apodo a esta planta...'}
                </Text>
              </TouchableOpacity>
            )}

            {/* PILLS SUPERIORES COMPACTAS CON FLEX-WRAP (100% contenidas dentro de pantalla) */}
            <View style={styles.metaPillsWrap}>
              <TouchableOpacity
                style={styles.metaPillSpace}
                onPress={() => {
                  if (onRelocatePlant) {
                    triggerHaptic();
                    onClose();
                    setTimeout(() => onRelocatePlant(plant), 200);
                  }
                }}
                activeOpacity={onRelocatePlant ? 0.78 : 1}
              >
                <TreegohIcon name="espacios_microclimas" size={12} color="#E6E8C4" glow={false} />
                <Text style={styles.metaPillSpaceText} numberOfLines={1} ellipsizeMode="tail">
                  {plant.spaceName}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.metaPillAction}
                onPress={() => {
                  triggerHaptic();
                  setIsCorrectSpeciesOpen(true);
                }}
                activeOpacity={0.78}
              >
                <TreegohIcon name="biblia_plantas" size={12} color="#E6E8C4" glow={false} />
                <Text style={styles.metaPillActionText} numberOfLines={1}>
                  Corregir especie
                </Text>
              </TouchableOpacity>

              <View style={styles.metaPillStatus}>
                <TreegohIcon
                  name="escudo_fitosanitario"
                  size={12}
                  color={plant.isPetSafe ? '#86EFAC' : '#FDE68A'}
                  glow={false}
                />
                <Text
                  style={[
                    styles.metaPillStatusText,
                    { color: plant.isPetSafe ? '#86EFAC' : '#FDE68A' },
                  ]}
                  numberOfLines={1}
                >
                  {plant.isPetSafe ? 'Apta mascotas' : 'Precaución mascotas'}
                </Text>
              </View>
            </View>
          </View>

          {/* BARRA DE PESTAÑAS CLÍNICAS */}
          <View style={styles.clinicalTabsContainer}>
            {[
              { id: 'historia', label: 'Historia' },
              { id: 'cuidados', label: 'Luz y Salud' },
              { id: 'bitacora', label: `Bitácora (${(plant.clinicalLog || []).length})` },
            ].map(t => {
              const isSel = activeTab === t.id;
              return (
                <TouchableOpacity
                  key={t.id}
                  style={[styles.clinicalTabItem, isSel && styles.clinicalTabItemActive]}
                  onPress={() => {
                    triggerHaptic();
                    setActiveTab(t.id as ClinicalTab);
                  }}
                  activeOpacity={0.8}
                >
                  <Text
                    style={[styles.clinicalTabText, isSel && styles.clinicalTabTextActive]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.85}
                  >
                    {t.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

            {/* ======================================================== */}
            {/* PESTAÑA 1: HISTORIA CLÍNICA & PARÁMETROS VITALES */}
            {/* ======================================================== */}
            {activeTab === 'historia' && (
              <View style={styles.tabSection}>
                {/* 1.0 Acceso rápido a Notas de Tratamiento y Seguimiento */}
                <View style={styles.clinicalCard}>
                  <GlassCardSheen />
                  <View style={styles.cardHeaderRow}>
                    <View style={[styles.iconCircleSmall, { backgroundColor: 'rgba(134, 239, 172, 0.16)' }]}>
                      <TreegohIcon name="escudo_fitosanitario" size={17} color="#86EFAC" glow={false} />
                    </View>
                    <View style={styles.cardTitleCol}>
                      <Text style={styles.cardTitle}>Notas y Tratamientos</Text>
                      <Text style={styles.cardSubTitle}>
                        {plant.notes
                          ? `Última nota: ${plant.notes}`
                          : 'Registra jabón potásico, neem, podas o cualquier observación'}
                      </Text>
                    </View>
                  </View>

                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.treatmentChipsRow}
                  >
                    {TYPICAL_TREATMENT_PRESETS.slice(0, 5).map(preset => (
                      <TouchableOpacity
                        key={preset.id}
                        style={styles.treatmentQuickChip}
                        onPress={() => {
                          setActiveTab('bitacora');
                          handleSelectTreatmentPreset(preset.id);
                        }}
                        activeOpacity={0.8}
                      >
                        <Text style={styles.treatmentQuickChipText}>{preset.label}</Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>

                  <TouchableOpacity
                    style={styles.cardSecondaryActionBtn}
                    onPress={() => {
                      triggerHaptic();
                      setActiveTab('bitacora');
                      setIsAddingNote(true);
                    }}
                    activeOpacity={0.8}
                  >
                    <TreegohIcon name="mas" size={13} color="#E6E8C4" glow={false} />
                    <Text style={styles.cardSecondaryActionText}>
                      Escribir nota y programar seguimiento
                    </Text>
                  </TouchableOpacity>
                </View>

                {/* 1.1 Tarjeta Fecha de Adopción / Compra */}
                <View style={styles.clinicalCard}>
                  <GlassCardSheen />
                  <View style={styles.cardHeaderRow}>
                    <View style={styles.iconCircleSmall}>
                      <TreegohIcon name="calendario_agenda" size={17} color="#E6E8C4" glow={false} />
                    </View>
                    <View style={styles.cardTitleCol}>
                      <Text style={styles.cardTitle}>Fecha de Adopción / Compra</Text>
                      <Text style={styles.cardSubTitle}>
                        {plant.purchasedAt
                          ? `${formatShortDate(plant.purchasedAt)} (${formatRelative(plant.purchasedAt)})`
                          : `Registrada el ${formatShortDate(plant.addedAt)}`}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.cardActionRow}>
                    <TouchableOpacity
                      style={styles.cardSecondaryActionBtn}
                      onPress={() => {
                        triggerHaptic();
                        setDatePickTarget('compra');
                        setIsDatePickModalOpen(true);
                      }}
                      activeOpacity={0.8}
                    >
                      <Text style={styles.cardSecondaryActionText}>Modificar fecha de compra</Text>
                    </TouchableOpacity>
                  </View>
                </View>

                {/* 1.2 Tarjeta Último Riego & Hidratación */}
                <View style={styles.clinicalCard}>
                  <GlassCardSheen />
                  <View style={styles.cardHeaderRow}>
                    <View style={[styles.iconCircleSmall, { backgroundColor: 'rgba(56, 189, 248, 0.15)' }]}>
                      <TreegohIcon name="riego_hidratacion" size={17} color="#38BDF8" glow={false} />
                    </View>
                    <View style={styles.cardTitleCol}>
                      <Text style={styles.cardTitle}>Riego Hidrodinámico</Text>
                      <Text style={styles.cardSubTitle}>
                        Último aporte: {formatRelative(plant.lastWateredDate)} {plant.lastWateredDate ? `· ${formatShortDate(plant.lastWateredDate)}` : ''}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.metricRow}>
                    <Text style={styles.metricLabel}>Próximo riego recomendado:</Text>
                    <Text
                      style={[
                        styles.metricValue,
                        plant.daysUntilNextWatering <= 1 ? styles.metricValueUrgent : styles.metricValueOk,
                      ]}
                    >
                      {plant.daysUntilNextWatering <= 0
                        ? 'Urgente hoy'
                        : plant.daysUntilNextWatering === 1
                        ? 'Mañana'
                        : `En ${plant.daysUntilNextWatering} días`}
                    </Text>
                  </View>

                  {overwateringCooldown.isProtected && (
                    <View style={styles.colmenaShieldBanner}>
                      <TreegohIcon name="escudo_fitosanitario" size={14} color="#86EFAC" glow={false} />
                      <Text style={styles.colmenaShieldBannerText}>
                        Escudo Colmena activo ({overwateringCooldown.hoursRemaining} h restantes) · Hidratada hoy a las {overwateringCooldown.formattedTime} h por {overwateringCooldown.wateredBy}
                      </Text>
                    </View>
                  )}

                  <View style={styles.cardButtonsDoubleRow}>
                    <TouchableOpacity
                      style={styles.btnLogPrimary}
                      onPress={handleLogWateringNow}
                      activeOpacity={0.85}
                    >
                      <TreegohIcon name="tarea_completada" size={15} color="#0B130E" glow={false} />
                      <Text style={styles.btnLogPrimaryText}>Marcar regada hoy</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.btnLogSecondary}
                      onPress={() => {
                        triggerHaptic();
                        setDatePickTarget('riego');
                        setIsDatePickModalOpen(true);
                      }}
                      activeOpacity={0.8}
                    >
                      <Text style={styles.btnLogSecondaryText}>Otra fecha</Text>
                    </TouchableOpacity>
                  </View>
                </View>

                {/* 1.3 Tarjeta Nutrición Mineral (Fertilización) */}
                <View style={styles.clinicalCard}>
                  <GlassCardSheen />
                  <View style={styles.cardHeaderRow}>
                    <View style={[styles.iconCircleSmall, { backgroundColor: 'rgba(251, 191, 36, 0.15)' }]}>
                      <TreegohIcon name="fertilizante_nutricion" size={17} color="#FBBF24" glow={false} />
                    </View>
                    <View style={styles.cardTitleCol}>
                      <Text style={styles.cardTitle}>Nutrición Mineral (Fertilizante)</Text>
                      <Text style={styles.cardSubTitle}>
                        Última aplicación: {formatRelative(plant.lastFertilizedDate)} {plant.lastFertilizedDate ? `· ${formatShortDate(plant.lastFertilizedDate)}` : ''}
                      </Text>
                    </View>
                  </View>

                  <Text style={styles.cardDescriptionText}>
                    {plant.fertilizationNote || 'Aplicación quincenal en primavera/verano con microelementos quelatados.'}
                  </Text>

                  <View style={styles.cardButtonsDoubleRow}>
                    <TouchableOpacity
                      style={styles.btnLogPrimary}
                      onPress={handleLogFertilizationNow}
                      activeOpacity={0.85}
                    >
                      <TreegohIcon name="fertilizante_nutricion" size={15} color="#0B130E" glow={false} />
                      <Text style={styles.btnLogPrimaryText}>Fertilizar hoy</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.btnLogSecondary}
                      onPress={() => {
                        triggerHaptic();
                        setDatePickTarget('fertilizacion');
                        setIsDatePickModalOpen(true);
                      }}
                      activeOpacity={0.8}
                    >
                      <Text style={styles.btnLogSecondaryText}>Otra fecha</Text>
                    </TouchableOpacity>
                  </View>
                </View>

                {/* 1.4 Tarjeta Trasplante & Maceta */}
                <View style={styles.clinicalCard}>
                  <GlassCardSheen />
                  <View style={styles.cardHeaderRow}>
                    <View style={[styles.iconCircleSmall, { backgroundColor: 'rgba(230, 232, 196, 0.15)' }]}>
                      <TreegohIcon name="maceta_trasplante" size={17} color="#E6E8C4" glow={false} />
                    </View>
                    <View style={styles.cardTitleCol}>
                      <Text style={styles.cardTitle}>Maceta y Sustrato</Text>
                      <Text style={styles.cardSubTitle}>
                        {plant.potDiameterCm ? `Diámetro: ${plant.potDiameterCm} cm` : 'Diámetro sin registrar'} · {plant.substrateType || 'Sustrato aireado'}
                      </Text>
                    </View>
                  </View>

                  <Text style={styles.cardDescriptionText}>
                    Último trasplante: {formatRelative(plant.lastRepottedDate)} {plant.lastRepottedDate ? `· ${formatShortDate(plant.lastRepottedDate)}` : ''}
                  </Text>

                  <TouchableOpacity
                    style={styles.cardSecondaryActionBtn}
                    onPress={() => {
                      triggerHaptic();
                      setIsRepotModalOpen(true);
                    }}
                    activeOpacity={0.8}
                  >
                    <TreegohIcon name="maceta_trasplante" size={14} color="#E6E8C4" glow={false} />
                    <Text style={styles.cardSecondaryActionText}>Registrar trasplante / maceta</Text>
                  </TouchableOpacity>
                </View>

                {/* 1.5 Higiene Foliar y Estomas */}
                <View style={styles.clinicalCard}>
                  <GlassCardSheen />
                  <View style={styles.cardHeaderRow}>
                    <View style={[styles.iconCircleSmall, { backgroundColor: 'rgba(134, 239, 172, 0.15)' }]}>
                      <TreegohIcon name="limpieza_foliar" size={17} color="#86EFAC" glow={false} />
                    </View>
                    <View style={styles.cardTitleCol}>
                      <Text style={styles.cardTitle}>Higiene de Estomas</Text>
                      <Text style={styles.cardSubTitle}>
                        Última limpieza foliar: {formatRelative(plant.lastCleanedDate)}
                      </Text>
                    </View>
                  </View>

                  <TouchableOpacity
                    style={styles.cardSecondaryActionBtn}
                    onPress={handleLogFoliarCleaningNow}
                    activeOpacity={0.8}
                  >
                    <TreegohIcon name="check_verificado" size={14} color="#86EFAC" glow={false} />
                    <Text style={styles.cardSecondaryActionText}>Marcar estomas limpios hoy</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {/* ======================================================== */}
            {/* PESTAÑA 2: BIOMETRÍA Y CUIDADOS DEL ESPACIO */}
            {/* ======================================================== */}
            {activeTab === 'cuidados' && (
              <View style={styles.tabSection}>
                {/* 2.1 Compatibilidad Lumínica */}
                <View style={styles.clinicalCard}>
                  <GlassCardSheen />
                  <View style={styles.cardHeaderRow}>
                    <View style={styles.iconCircleSmall}>
                      <TreegohIcon name="luz_natural" size={17} color="#FDE68A" glow={false} />
                    </View>
                    <View style={styles.cardTitleCol}>
                      <Text style={styles.cardTitle}>Biométrica de Luz Natural</Text>
                      <Text style={styles.cardSubTitle}>
                        ~{spaceLux.toLocaleString()} Lux en {plant.spaceName}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.badgeRow}>
                    <View style={styles.lightStatusBadge}>
                      <Text style={styles.lightStatusBadgeText}>
                        {plant.lightCompatibility === 'optima'
                          ? 'Luz Óptima'
                          : plant.lightCompatibility === 'buena'
                          ? 'Buena Adaptación'
                          : 'Luz Límite'}
                      </Text>
                    </View>
                  </View>

                  <Text style={styles.cardDescriptionText}>
                    {plant.lightCompatibilityNote ||
                      `Esta especie se desarrolla con vitalidad bajo la radiación filtrada de ${plant.spaceName}.`}
                  </Text>
                </View>

                {/* 2.2 Seguridad Doméstica y Mascotas */}
                <View style={styles.clinicalCard}>
                  <GlassCardSheen />
                  <View style={styles.cardHeaderRow}>
                    <View style={styles.iconCircleSmall}>
                      <TreegohIcon name="escudo_fitosanitario" size={17} color="#FFFFFF" glow={false} />
                    </View>
                    <View style={styles.cardTitleCol}>
                      <Text style={styles.cardTitle}>Seguridad y Toxicidad</Text>
                      <Text style={styles.cardSubTitle}>
                        {plant.isPetSafe ? 'Apta para perros y gatos' : 'Precaución con mascotas'}
                      </Text>
                    </View>
                  </View>

                  <Text style={styles.cardDescriptionText}>
                    {plant.toxicityNote ||
                      (plant.isPetSafe
                        ? 'Especie certificada no tóxica según la ASPCA.'
                        : 'Contiene compuestos oxálicos o savia irritante. Colocar en maceta elevada.')}
                  </Text>
                </View>

                {/* 2.3 Diagnóstico y Fisiología Visual */}
                {(plant.trait || plant.healthAssessment) && (
                  <View style={styles.clinicalCard}>
                    <GlassCardSheen />
                    <View style={styles.cardHeaderRow}>
                      <View style={styles.iconCircleSmall}>
                        <TreegohIcon name="camara_diagnostica" size={17} color="#93C5FD" glow={false} />
                      </View>
                      <View style={styles.cardTitleCol}>
                        <Text style={styles.cardTitle}>Fisiología & Diagnóstico Visual</Text>
                        <Text style={styles.cardSubTitle}>Evaluación fenológica</Text>
                      </View>
                    </View>

                    {plant.trait ? <Text style={styles.traitCallout}>«{plant.trait}»</Text> : null}
                    {plant.healthAssessment ? (
                      <Text style={styles.cardDescriptionText}>{plant.healthAssessment}</Text>
                    ) : null}

                    {onReScanPlantWithCamera && (
                      <TouchableOpacity
                        style={styles.cardSecondaryActionBtn}
                        onPress={() => {
                          triggerHaptic();
                          onClose();
                          setTimeout(() => {
                            onReScanPlantWithCamera(plant);
                          }, 240);
                        }}
                        activeOpacity={0.82}
                      >
                        <TreegohIcon name="camara_diagnostica" size={14} color="#E6E8C4" glow={false} />
                        <Text style={styles.cardSecondaryActionText}>Escanear de nuevo con cámara</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                )}
              </View>
            )}

            {/* ======================================================== */}
            {/* PESTAÑA 3: BITÁCORA CRONOLÓGICA Y NOTAS CLÍNICAS */}
            {/* ======================================================== */}
            {activeTab === 'bitacora' && (
              <View style={styles.tabSection}>
                <View style={styles.bitacoraHeaderRow}>
                  <Text style={styles.bitacoraSectionTitle}>Notas, Tratamientos y Bitácora</Text>
                  <TouchableOpacity
                    style={styles.addNoteBtn}
                    onPress={() => setIsAddingNote(prev => !prev)}
                    activeOpacity={0.75}
                  >
                    <TreegohIcon name="mas" size={12} color="#0B130E" glow={false} />
                    <Text style={styles.addNoteBtnText}>Nueva nota</Text>
                  </TouchableOpacity>
                </View>

                {/* Chips rápidos de tratamientos típicos (jabón potásico, neem, fungicida, etc.) */}
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.treatmentChipsRow}
                >
                  {TYPICAL_TREATMENT_PRESETS.map(preset => {
                    const isSel = selectedPresetId === preset.id;
                    return (
                      <TouchableOpacity
                        key={preset.id}
                        style={[
                          styles.treatmentQuickChip,
                          isSel && styles.treatmentQuickChipSelected,
                        ]}
                        onPress={() => handleSelectTreatmentPreset(preset.id)}
                        activeOpacity={0.8}
                      >
                        <Text
                          style={[
                            styles.treatmentQuickChipText,
                            isSel && styles.treatmentQuickChipTextSelected,
                          ]}
                        >
                          {preset.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>

                {/* Editor para nueva nota / tratamiento con selector de fecha de aplicación */}
                {isAddingNote && (
                  <View style={styles.newNoteBox}>
                    <Text style={styles.noteDateLabel}>Fecha de aplicación:</Text>
                    <View style={styles.noteDateChipsRow}>
                      {[
                        { days: 0, label: 'Hoy' },
                        { days: 1, label: 'Ayer' },
                        { days: 2, label: 'Hace 2d' },
                        { days: 3, label: 'Hace 3d' },
                        { days: 7, label: 'Hace 7d' },
                      ].map(opt => (
                        <TouchableOpacity
                          key={opt.days}
                          style={[
                            styles.noteDateChip,
                            noteDaysAgo === opt.days && styles.noteDateChipActive,
                          ]}
                          onPress={() => {
                            triggerHaptic();
                            setNoteDaysAgo(opt.days);
                          }}
                          activeOpacity={0.8}
                        >
                          <Text
                            style={[
                              styles.noteDateChipText,
                              noteDaysAgo === opt.days && styles.noteDateChipTextActive,
                            ]}
                          >
                            {opt.label}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>

                    <TextInput
                      style={styles.newNoteInput}
                      value={newClinicalNote}
                      onChangeText={setNewClinicalNote}
                      placeholder="Ej: Apliqué jabón potásico en el envés de las hojas, podé hoja seca..."
                      placeholderTextColor="rgba(255, 255, 255, 0.4)"
                      multiline
                    />
                    <View style={styles.newNoteActionsRow}>
                      <TouchableOpacity
                        style={styles.cancelNoteBtn}
                        onPress={() => {
                          setIsAddingNote(false);
                          setNewClinicalNote('');
                          setSelectedPresetId(null);
                        }}
                      >
                        <Text style={styles.cancelNoteText}>Cancelar</Text>
                      </TouchableOpacity>

                      <TouchableOpacity style={styles.saveNoteBtn} onPress={handleAddCustomNote}>
                        <Text style={styles.saveNoteText}>Guardar nota</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                )}

                {/* Sugerencia inteligente de recordatorio tras guardar nota o tratamiento */}
                {pendingSuggestion && (
                  <View style={styles.followUpSuggestCard}>
                    <GlassCardSheen selected={true} />
                    <View style={styles.followUpSuggestHeader}>
                      <TreegohIcon name="calendario_agenda" size={16} color="#86EFAC" glow={false} />
                      <Text style={styles.followUpSuggestTag}>
                        Seguimiento sugerido · {pendingSuggestion.treatmentLabel}
                      </Text>
                    </View>
                    <Text style={styles.followUpSuggestTitle}>{pendingSuggestion.title}</Text>
                    <Text style={styles.followUpSuggestBody}>{pendingSuggestion.notes}</Text>

                    <View style={styles.noteDateChipsRow}>
                      {[3, 5, 7, 10, 14].map(d => (
                        <TouchableOpacity
                          key={d}
                          style={[
                            styles.noteDateChip,
                            customFollowUpDays === d && styles.noteDateChipActive,
                          ]}
                          onPress={() => {
                            triggerHaptic();
                            setCustomFollowUpDays(d);
                          }}
                          activeOpacity={0.8}
                        >
                          <Text
                            style={[
                              styles.noteDateChipText,
                              customFollowUpDays === d && styles.noteDateChipTextActive,
                            ]}
                          >
                            En {d} días
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>

                    <View style={styles.followUpActionsRow}>
                      <TouchableOpacity
                        style={styles.cancelNoteBtn}
                        onPress={() => setPendingSuggestion(null)}
                      >
                        <Text style={styles.cancelNoteText}>Ahora no</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={styles.followUpConfirmBtn}
                        onPress={handleConfirmSuggestedReminder}
                        disabled={isSavingReminder}
                        activeOpacity={0.85}
                      >
                        <TreegohIcon name="calendario_agenda" size={14} color="#0B130E" glow={false} />
                        <Text style={styles.followUpConfirmBtnText}>
                          {isSavingReminder
                            ? 'Vinculando...'
                            : 'Crear en Agenda y Recordatorios'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                )}

                {/* Recordatorios programados de esta planta */}
                {plantReminders.length > 0 && (
                  <View style={styles.plantRemindersBlock}>
                    <Text style={styles.plantRemindersHeading}>
                      Seguimientos programados ({plantReminders.filter(r => !r.completed).length})
                    </Text>
                    {plantReminders.map(rem => (
                      <View
                        key={rem.id}
                        style={[
                          styles.plantReminderRowCard,
                          rem.completed && styles.plantReminderRowDone,
                        ]}
                      >
                        <TouchableOpacity
                          style={[
                            styles.reminderCheckCircle,
                            rem.completed && styles.reminderCheckCircleDone,
                          ]}
                          onPress={() => handleToggleReminderDone(rem.id)}
                          activeOpacity={0.8}
                        >
                          {rem.completed && (
                            <TreegohIcon name="check_verificado" size={12} color="#0B130E" glow={false} />
                          )}
                        </TouchableOpacity>

                        <View style={styles.reminderInfoCol}>
                          <Text
                            style={[
                              styles.reminderTitleText,
                              rem.completed && styles.reminderTitleTextDone,
                            ]}
                          >
                            {rem.title}
                          </Text>
                          <Text style={styles.reminderMetaText}>
                            {formatShortDate(rem.dueDateIso)}
                            {rem.syncedToCalendar || rem.syncedToReminders
                              ? ' · Sincronizado con iPhone'
                              : ' · En Treegoh'}
                          </Text>
                        </View>

                        <TouchableOpacity
                          style={styles.reminderDeleteBtn}
                          onPress={() => handleDeleteReminderItem(rem.id)}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        >
                          <TreegohIcon name="menos" size={12} color="rgba(255,255,255,0.45)" glow={false} />
                        </TouchableOpacity>
                      </View>
                    ))}
                  </View>
                )}

                {/* Timeline vertical */}
                {(!plant.clinicalLog || plant.clinicalLog.length === 0) ? (
                  <View style={styles.emptyBitacoraCard}>
                    <TreegohIcon name="calendario_agenda" size={20} color="#E6E8C4" glow={false} />
                    <Text style={styles.emptyBitacoraTitle}>Bitácora iniciada</Text>
                    <Text style={styles.emptyBitacoraSub}>
                      Los riegos, fertilizaciones, trasplantes y fotos que registres se archivarán aquí automáticamente en orden cronológico.
                    </Text>
                  </View>
                ) : (
                  <View style={styles.timelineList}>
                    {plant.clinicalLog.map((event, idx) => {
                      const iconName: IconName =
                        event.type === 'riego'
                          ? 'riego_hidratacion'
                          : event.type === 'fertilizacion'
                          ? 'fertilizante_nutricion'
                          : event.type === 'trasplante'
                          ? 'maceta_trasplante'
                          : event.type === 'limpieza'
                          ? 'limpieza_foliar'
                          : event.type === 'foto'
                          ? 'camara_diagnostica'
                          : event.type === 'correccion_especie'
                          ? 'biblia_plantas'
                          : 'check_verificado';

                      return (
                        <View key={event.id || idx} style={styles.timelineItem}>
                          <View style={styles.timelineLeftColumn}>
                            <View style={styles.timelineDot}>
                              <TreegohIcon name={iconName} size={11} color="#0B130E" glow={false} />
                            </View>
                            {idx < (plant.clinicalLog || []).length - 1 && (
                              <View style={styles.timelineLine} />
                            )}
                          </View>

                          <View style={styles.timelineContentCard}>
                            <View style={styles.timelineMetaRow}>
                              <Text style={styles.timelineDateText}>{formatShortDate(event.date)}</Text>
                              <Text style={styles.timelineRelativeText}>{formatRelative(event.date)}</Text>
                            </View>
                            <Text style={styles.timelineTitleText}>{event.title}</Text>
                            {event.notes ? (
                              <Text style={styles.timelineNotesText}>{event.notes}</Text>
                            ) : null}
                          </View>
                        </View>
                      );
                    })}
                  </View>
                )}

                {/* Galería de evolución histórica */}
                {plant.photoGallery && plant.photoGallery.length > 0 && (
                  <View style={styles.gallerySection}>
                    <Text style={styles.galleryTitle}>Evolución Fotográfica ({plant.photoGallery.length})</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.galleryScroll}>
                      {plant.photoGallery.map((uri, gIdx) => (
                        <View key={`gal_${gIdx}`} style={styles.galleryThumbWrap}>
                          <Image source={{ uri }} style={styles.galleryThumb} />
                        </View>
                      ))}
                    </ScrollView>
                  </View>
                )}
              </View>
            )}

            {/* ACCIONES DEL SISTEMA AL FINAL */}
            <View style={styles.systemActionsSection}>
              {/* Enlace a monografía científica */}
              {onOpenScientificMonograph && (
                <TouchableOpacity
                  style={styles.systemActionRowBtn}
                  onPress={() => {
                    triggerHaptic();
                    onOpenScientificMonograph(plant);
                  }}
                  activeOpacity={0.8}
                >
                  <TreegohIcon name="biblia_plantas" size={16} color="#86EFAC" glow={false} />
                  <Text style={styles.systemActionRowText}>Ver monografía científica completa</Text>
                </TouchableOpacity>
              )}

              {/* Reubicar en otro microclima */}
              {onRelocatePlant && (
                <TouchableOpacity
                  style={styles.systemActionRowBtn}
                  onPress={() => {
                    triggerHaptic();
                    onClose();
                    setTimeout(() => onRelocatePlant(plant), 200);
                  }}
                  activeOpacity={0.8}
                >
                  <TreegohIcon name="espacios_microclimas" size={16} color="#93C5FD" glow={false} />
                  <Text style={styles.systemActionRowText}>Reubicar en otra estancia</Text>
                </TouchableOpacity>
              )}

              {/* Botón explícito para volver al santuario al final */}
              <TouchableOpacity
                style={styles.closeSheetBottomBtn}
                onPress={handleDismiss}
                activeOpacity={0.8}
              >
                <TreegohIcon name="flecha_volver" size={14} color="#E6E8C4" glow={false} />
                <Text style={styles.closeSheetBottomText}>Volver al santuario</Text>
              </TouchableOpacity>

              {/* Retirar planta */}
              <TouchableOpacity
                style={styles.deletePlantBtn}
                onPress={() => {
                  triggerHaptic(true);
                  onDeletePlant(plant.id);
                  handleDismiss();
                }}
                activeOpacity={0.8}
              >
                <Text style={styles.deletePlantBtnText}>Retirar planta del santuario</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>

        {/* ======================================================== */}
        {/* SUB-MODAL 1: CORREGIR ESPECIE (PANTALLA COMPLETA DEDICADA) */}
        {/* ======================================================== */}
        {isCorrectSpeciesOpen && (
          <Modal
            visible={isCorrectSpeciesOpen}
            animationType="slide"
            presentationStyle="fullScreen"
            transparent={false}
            onRequestClose={() => setIsCorrectSpeciesOpen(false)}
          >
            <View style={[styles.subModalFullScreen, { paddingTop: safeTop + 8, paddingBottom: safeBottom + 12 }]}>
              <View style={styles.subModalHeader}>
                <View style={styles.subModalHeaderTextCol}>
                  <Text style={styles.subModalTitle}>Corregir especie</Text>
                  <Text style={styles.subModalSubtitle}>
                    Selecciona la especie correcta de nuestro catálogo botánico
                  </Text>
                </View>
                <TouchableOpacity
                  style={styles.subModalCloseBtn}
                  onPress={() => setIsCorrectSpeciesOpen(false)}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <TreegohIcon name="cierre" size={15} color="#FFFFFF" glow={false} />
                </TouchableOpacity>
              </View>

              {/* Buscador de especies */}
              <View style={styles.searchBarBox}>
                <TreegohIcon name="busqueda_typesense" size={15} color="#94A3B8" glow={false} />
                <TextInput
                  style={styles.searchBarInput}
                  value={speciesSearchQuery}
                  onChangeText={setSpeciesSearchQuery}
                  placeholder="Buscar nombre común o científico..."
                  placeholderTextColor="rgba(255, 255, 255, 0.4)"
                  autoCapitalize="none"
                />
              </View>

              <ScrollView
                style={styles.speciesListScroll}
                contentContainerStyle={styles.speciesListContent}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
              >
                {matchingSpecies.map(sp => (
                  <TouchableOpacity
                    key={sp.id}
                    style={styles.speciesItemRow}
                    onPress={() => handleSelectCorrectSpecies(sp)}
                    activeOpacity={0.8}
                  >
                    <Image source={{ uri: sp.imageUrl }} style={styles.speciesItemThumb} />
                    <View style={styles.speciesItemInfoCol}>
                      <Text style={styles.speciesItemCommon} numberOfLines={1}>
                        {sp.commonName}
                      </Text>
                      <Text style={styles.speciesItemScientific} numberOfLines={1}>
                        {sp.scientificName} · {sp.family}
                      </Text>
                      <Text style={styles.speciesItemTrait} numberOfLines={1}>
                        {sp.trait}
                      </Text>
                    </View>
                    <TreegohIcon
                      name="flecha_adelante"
                      size={14}
                      color="rgba(255, 255, 255, 0.5)"
                      glow={false}
                    />
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          </Modal>
        )}

        {/* ======================================================== */}
        {/* SUB-MODAL 2: GESTIÓN FOTOGRÁFICA (CARGA DIFERIDA BAJO DEMANDA) */}
        {/* ======================================================== */}
        {isPhotoMenuOpen && (
          <Modal
            visible={isPhotoMenuOpen}
            animationType="fade"
            transparent={true}
            onRequestClose={() => setIsPhotoMenuOpen(false)}
          >
            <View style={styles.subModalOverlay}>
              <TouchableOpacity
                style={StyleSheet.absoluteFill}
                activeOpacity={1}
                onPress={() => setIsPhotoMenuOpen(false)}
              />
              <View style={[styles.photoActionCard, { paddingBottom: safeBottom + 18 }]}>
                <Text style={styles.photoActionTitle}>Actualizar fotografía</Text>
                <Text style={styles.photoActionSub}>
                  Elige el origen para registrar el estado visual de tu especie:
                </Text>

                <TouchableOpacity style={styles.photoOptionBtn} onPress={handlePickFromCamera} activeOpacity={0.8}>
                  <TreegohIcon name="camara_diagnostica" size={17} color="#E6E8C4" glow={false} />
                  <View style={styles.photoOptionTexts}>
                    <Text style={styles.photoOptionLabel}>Hacer foto con la cámara</Text>
                    <Text style={styles.photoOptionDesc}>Captura el estado actual de tus hojas en vivo</Text>
                  </View>
                </TouchableOpacity>

                <TouchableOpacity style={styles.photoOptionBtn} onPress={handlePickFromGallery} activeOpacity={0.8}>
                  <TreegohIcon name="galeria_evolucion" size={17} color="#E6E8C4" glow={false} />
                  <View style={styles.photoOptionTexts}>
                    <Text style={styles.photoOptionLabel}>Elegir foto de la galería</Text>
                    <Text style={styles.photoOptionDesc}>Selecciona una imagen guardada en tu dispositivo</Text>
                  </View>
                </TouchableOpacity>

                <TouchableOpacity style={styles.photoOptionBtn} onPress={handleApplyOfficialPhoto} activeOpacity={0.8}>
                  <TreegohIcon name="biblia_plantas" size={17} color="#86EFAC" glow={false} />
                  <View style={styles.photoOptionTexts}>
                    <Text style={styles.photoOptionLabel}>Seleccionar foto oficial automática</Text>
                    <Text style={styles.photoOptionDesc}>Asigna la fotografía de alta resolución del catálogo</Text>
                  </View>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.cancelPhotoBtn}
                  onPress={() => setIsPhotoMenuOpen(false)}
                >
                  <Text style={styles.cancelPhotoText}>Cancelar</Text>
                </TouchableOpacity>
              </View>
            </View>
          </Modal>
        )}

        {/* ======================================================== */}
        {/* SUB-MODAL 3: SELECTOR DE FECHAS RELATIVAS (CON SCROLL SEGURO) */}
        {/* ======================================================== */}
        {isDatePickModalOpen && (
          <Modal
            visible={isDatePickModalOpen}
            animationType="fade"
            transparent={true}
            onRequestClose={() => setIsDatePickModalOpen(false)}
          >
            <View style={styles.subModalOverlay}>
              <TouchableOpacity
                style={StyleSheet.absoluteFill}
                activeOpacity={1}
                onPress={() => setIsDatePickModalOpen(false)}
              />
              <View style={[styles.photoActionCard, styles.datePickCardMax, { paddingBottom: safeBottom + 16 }]}>
                <Text style={styles.photoActionTitle}>
                  {datePickTarget === 'compra'
                    ? '¿Cuándo compraste o adoptaste la planta?'
                    : datePickTarget === 'riego'
                    ? '¿Cuándo realizaste el último riego?'
                    : '¿Cuándo aplicaste fertilizante?'}
                </Text>

                <ScrollView
                  showsVerticalScrollIndicator={false}
                  contentContainerStyle={styles.dateOptionsScrollContent}
                >
                  {[
                    { label: 'Hoy', days: 0 },
                    { label: 'Ayer', days: 1 },
                    { label: 'Hace 3 días', days: 3 },
                    { label: 'Hace 1 semana', days: 7 },
                    { label: 'Hace 2 semanas', days: 14 },
                    { label: 'Hace 1 mes', days: 30 },
                    { label: 'Hace 3 meses', days: 90 },
                    { label: 'Hace 6 meses', days: 180 },
                    { label: 'Hace 1 año', days: 365 },
                  ].map(opt => (
                    <TouchableOpacity
                      key={opt.label}
                      style={styles.dateOptionBtn}
                      onPress={() => handleSetPurchasedRelative(opt.days, opt.label)}
                      activeOpacity={0.8}
                    >
                      <Text style={styles.dateOptionLabel}>{opt.label}</Text>
                      <TreegohIcon name="check_verificado" size={13} color="#E6E8C4" glow={false} />
                    </TouchableOpacity>
                  ))}
                </ScrollView>

                <TouchableOpacity
                  style={styles.cancelPhotoBtn}
                  onPress={() => setIsDatePickModalOpen(false)}
                >
                  <Text style={styles.cancelPhotoText}>Cerrar</Text>
                </TouchableOpacity>
              </View>
            </View>
          </Modal>
        )}

        {/* ======================================================== */}
        {/* SUB-MODAL 4: REGISTRAR TRASPLANTE (PANTALLA COMPLETA DEDICADA) */}
        {/* ======================================================== */}
        {isRepotModalOpen && (
          <Modal
            visible={isRepotModalOpen}
            animationType="slide"
            presentationStyle="fullScreen"
            transparent={false}
            onRequestClose={() => setIsRepotModalOpen(false)}
          >
            <View style={[styles.subModalFullScreen, { paddingTop: safeTop + 8, paddingBottom: safeBottom + 16 }]}>
              <View style={styles.subModalHeader}>
                <View style={styles.subModalHeaderTextCol}>
                  <Text style={styles.subModalTitle}>Registrar trasplante</Text>
                  <Text style={styles.subModalSubtitle}>
                    Indica el diámetro de la nueva maceta y el sustrato empleado
                  </Text>
                </View>
                <TouchableOpacity
                  style={styles.subModalCloseBtn}
                  onPress={() => setIsRepotModalOpen(false)}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <TreegohIcon name="cierre" size={15} color="#FFFFFF" glow={false} />
                </TouchableOpacity>
              </View>

              <ScrollView
                style={{ flex: 1 }}
                contentContainerStyle={styles.repotScrollContent}
                showsVerticalScrollIndicator={false}
              >
                <Text style={styles.formSectionLabel}>Diámetro de la nueva maceta</Text>
                <View style={styles.potChipsRow}>
                  {[12, 14, 16, 18, 20, 22, 25, 30].map(dia => (
                    <TouchableOpacity
                      key={dia}
                      style={[
                        styles.potChip,
                        plant.potDiameterCm === dia && styles.potChipActive,
                      ]}
                      onPress={() => {
                        handleApplyRepot(dia, plant.substrateType || 'Sustrato Universal Aireado con Perlita');
                      }}
                    >
                      <Text style={[styles.potChipText, plant.potDiameterCm === dia && styles.potChipTextActive]}>
                        {dia} cm
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <Text style={[styles.formSectionLabel, { marginTop: 28 }]}>Tipo de sustrato utilizado</Text>
                {[
                  'Sustrato Universal Aireado con Perlita',
                  'Mezcla Aroid (Corteza de pino + Perlita + Arlita)',
                  'Fibra de Coco con Humus de Lombriz',
                  'Sustrato Drenante para Cactus y Suculentas',
                  'Musgo Sphagnum Vivo para Epífitas',
                ].map(subName => (
                  <TouchableOpacity
                    key={subName}
                    style={styles.substrateOptionBtn}
                    onPress={() => {
                      handleApplyRepot(plant.potDiameterCm || 16, subName);
                    }}
                    activeOpacity={0.8}
                  >
                    <TreegohIcon name="sustrato_aireacion" size={15} color="#E6E8C4" glow={false} />
                    <Text style={styles.substrateOptionText}>{subName}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          </Modal>
        )}
      </View>
    </Modal>
  );
});

const styles = StyleSheet.create({
  // PANTALLA DEDICADA FULL-SCREEN (sin desplegable top ni cierre accidental al deslizar)
  screenContainer: {
    flex: 1,
    width: '100%',
    backgroundColor: '#0B120E',
  },
  topNavBar: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 14,
    backgroundColor: '#0B120E',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.07)',
    gap: 10,
  },
  navBackBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingVertical: 8,
    paddingHorizontal: 13,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    flexShrink: 0,
  },
  navBackText: {
    fontFamily: Fonts.regular,
    fontSize: 13.5,
    fontWeight: '400',
    color: '#FFFFFF',
    letterSpacing: 0.1,
  },
  navCenterTitle: {
    flex: 1,
    minWidth: 0,
    textAlign: 'center',
    fontFamily: Fonts.light,
    fontSize: 13.5,
    fontWeight: '300',
    color: 'rgba(255, 255, 255, 0.62)',
    letterSpacing: 0.3,
  },
  navRightSpacer: {
    width: 78,
    flexShrink: 0,
  },
  sheetScroll: {
    flex: 1,
    width: '100%',
  },
  sheetScrollContent: {
    paddingHorizontal: 20,
    paddingTop: 20,
    gap: 24,
  },
  // HERO PHOTO (limpio, sin texto agolpado encima)
  photoContainer: {
    width: '100%',
    height: 256,
    borderRadius: 26,
    overflow: 'hidden',
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.09)',
    position: 'relative',
  },
  plantHeroImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  changePhotoFloatingBtn: {
    position: 'absolute',
    top: 14,
    right: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(230, 232, 196, 0.94)',
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 999,
    zIndex: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 4,
  },
  changePhotoFloatingText: {
    fontFamily: Fonts.regular,
    fontSize: 11.5,
    fontWeight: '400',
    color: '#0B130E',
  },
  // BLOQUE DE IDENTIDAD + PILLS COMPACTAS ENVOLVENTES (100% contenidas dentro de pantalla)
  identityBlock: {
    width: '100%',
    paddingHorizontal: 4,
    gap: 8,
  },
  heroCommonName: {
    fontFamily: Fonts.regular,
    fontSize: 26,
    fontWeight: '400',
    color: '#FFFFFF',
    letterSpacing: -0.4,
    lineHeight: 32,
  },
  heroScientificName: {
    fontFamily: Fonts.light,
    fontSize: 14,
    fontWeight: '300',
    color: 'rgba(230, 232, 196, 0.85)',
    fontStyle: 'italic',
    letterSpacing: 0.15,
    lineHeight: 20,
  },
  nicknameDisplayRow: {
    alignSelf: 'flex-start',
    paddingVertical: 3,
  },
  heroNickname: {
    fontFamily: Fonts.light,
    fontSize: 13.5,
    fontWeight: '300',
    color: '#86EFAC',
    letterSpacing: 0.2,
  },
  nicknameEditRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 4,
    width: '100%',
  },
  nicknameInput: {
    flex: 1,
    minWidth: 0,
    backgroundColor: 'rgba(255, 255, 255, 0.09)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontFamily: Fonts.regular,
    fontSize: 13.5,
    fontWeight: '400',
    color: '#FFFFFF',
  },
  nicknameSaveBtn: {
    backgroundColor: '#86EFAC',
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 10,
    flexShrink: 0,
  },
  nicknameSaveText: {
    fontFamily: Fonts.regular,
    fontSize: 13,
    fontWeight: '400',
    color: '#0B130E',
  },
  metaPillsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
    width: '100%',
  },
  metaPillSpace: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: '100%',
    flexShrink: 1,
    backgroundColor: 'rgba(230, 232, 196, 0.11)',
    borderWidth: 1,
    borderColor: 'rgba(230, 232, 196, 0.24)',
    borderRadius: 999,
    paddingVertical: 7,
    paddingHorizontal: 12,
  },
  metaPillSpaceText: {
    fontFamily: Fonts.regular,
    fontSize: 12,
    fontWeight: '400',
    color: '#E6E8C4',
    letterSpacing: 0.15,
    flexShrink: 1,
  },
  metaPillAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: '100%',
    flexShrink: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
    borderRadius: 999,
    paddingVertical: 7,
    paddingHorizontal: 12,
  },
  metaPillActionText: {
    fontFamily: Fonts.regular,
    fontSize: 12,
    fontWeight: '400',
    color: '#FFFFFF',
    letterSpacing: 0.1,
    flexShrink: 1,
  },
  metaPillStatus: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: '100%',
    flexShrink: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.10)',
    borderRadius: 999,
    paddingVertical: 7,
    paddingHorizontal: 12,
  },
  metaPillStatusText: {
    fontFamily: Fonts.light,
    fontSize: 12,
    fontWeight: '300',
    letterSpacing: 0.1,
    flexShrink: 1,
  },
  // TABS CLÍNICAS
  clinicalTabsContainer: {
    flexDirection: 'row',
    width: '100%',
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderRadius: 18,
    padding: 5,
    gap: 4,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  clinicalTabItem: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 11,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
  },
  clinicalTabItemActive: {
    backgroundColor: '#E6E8C4',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 2,
  },
  clinicalTabText: {
    fontFamily: Fonts.regular,
    fontSize: 12.5,
    fontWeight: '400',
    color: 'rgba(255, 255, 255, 0.68)',
    letterSpacing: 0.1,
  },
  clinicalTabTextActive: {
    color: '#0B130E',
    fontWeight: '400',
  },
  tabSection: {
    width: '100%',
    gap: 20,
  },
  // CLINICAL CARDS — AIREADAS, CON GENEROSO PADDING INTERNO Y CERO DESBORDAMIENTO
  clinicalCard: {
    width: '100%',
    backgroundColor: 'rgba(255, 255, 255, 0.045)',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.085)',
    paddingVertical: 22,
    paddingHorizontal: 22,
    gap: 18,
    overflow: 'hidden',
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
    width: '100%',
  },
  iconCircleSmall: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  cardTitleCol: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  cardTitle: {
    fontFamily: Fonts.regular,
    fontSize: 16,
    fontWeight: '400',
    color: '#FFFFFF',
    letterSpacing: -0.1,
    lineHeight: 22,
  },
  cardSubTitle: {
    fontFamily: Fonts.light,
    fontSize: 13,
    fontWeight: '300',
    color: 'rgba(255, 255, 255, 0.68)',
    lineHeight: 19,
  },
  metricRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
  },
  metricLabel: {
    fontFamily: Fonts.light,
    fontSize: 13.5,
    fontWeight: '300',
    color: 'rgba(255, 255, 255, 0.76)',
    flexShrink: 1,
  },
  metricValue: {
    fontFamily: Fonts.regular,
    fontSize: 13.5,
    fontWeight: '400',
  },
  metricValueOk: {
    color: '#86EFAC',
  },
  metricValueUrgent: {
    color: '#F87171',
  },
  cardDescriptionText: {
    fontFamily: Fonts.light,
    fontSize: 13.5,
    fontWeight: '300',
    color: 'rgba(255, 255, 255, 0.74)',
    lineHeight: 21,
    letterSpacing: 0.1,
  },
  cardActionRow: {
    flexDirection: 'row',
    justifyContent: 'flex-start',
    width: '100%',
  },
  cardSecondaryActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    maxWidth: '100%',
    backgroundColor: 'rgba(255, 255, 255, 0.065)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    paddingVertical: 13,
    paddingHorizontal: 16,
    borderRadius: 16,
  },
  cardSecondaryActionText: {
    fontFamily: Fonts.regular,
    fontSize: 13,
    fontWeight: '400',
    color: '#E6E8C4',
    letterSpacing: 0.1,
    flexShrink: 1,
  },
  cardButtonsDoubleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    width: '100%',
  },
  btnLogPrimary: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: '#86EFAC',
    paddingVertical: 14,
    paddingHorizontal: 14,
    borderRadius: 16,
  },
  btnLogPrimaryText: {
    fontFamily: Fonts.regular,
    fontSize: 13.5,
    fontWeight: '400',
    color: '#0B130E',
    flexShrink: 1,
  },
  btnLogSecondary: {
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    flexShrink: 0,
  },
  btnLogSecondaryText: {
    fontFamily: Fonts.regular,
    fontSize: 13,
    fontWeight: '400',
    color: '#FFFFFF',
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  lightStatusBadge: {
    backgroundColor: 'rgba(253, 230, 138, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(253, 230, 138, 0.25)',
    borderRadius: 999,
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  lightStatusBadgeText: {
    fontFamily: Fonts.regular,
    fontSize: 12,
    fontWeight: '400',
    color: '#FDE68A',
  },
  traitCallout: {
    fontFamily: Fonts.light,
    fontSize: 13.5,
    fontWeight: '300',
    color: '#86EFAC',
    fontStyle: 'italic',
    lineHeight: 20,
    backgroundColor: 'rgba(134, 239, 172, 0.07)',
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 16,
    borderLeftWidth: 3,
    borderLeftColor: '#86EFAC',
  },
  // BITÁCORA TIMELINE
  bitacoraHeaderRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 2,
    marginBottom: 4,
    width: '100%',
  },
  bitacoraSectionTitle: {
    flex: 1,
    minWidth: 150,
    fontFamily: Fonts.regular,
    fontSize: 13.5,
    fontWeight: '400',
    color: '#E6E8C4',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  addNoteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#E6E8C4',
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: 999,
    flexShrink: 0,
  },
  addNoteBtnText: {
    fontFamily: Fonts.regular,
    fontSize: 12.5,
    fontWeight: '400',
    color: '#0B130E',
  },
  newNoteBox: {
    width: '100%',
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.11)',
    borderRadius: 22,
    padding: 20,
    gap: 14,
  },
  newNoteInput: {
    fontFamily: Fonts.regular,
    fontSize: 14,
    fontWeight: '400',
    color: '#FFFFFF',
    minHeight: 76,
    lineHeight: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderRadius: 14,
    padding: 14,
    textAlignVertical: 'top',
  },
  newNoteActionsRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 10,
  },
  cancelNoteBtn: {
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  cancelNoteText: {
    fontFamily: Fonts.regular,
    fontSize: 13,
    fontWeight: '400',
    color: 'rgba(255, 255, 255, 0.65)',
  },
  saveNoteBtn: {
    backgroundColor: '#86EFAC',
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 14,
  },
  saveNoteText: {
    fontFamily: Fonts.regular,
    fontSize: 13,
    fontWeight: '400',
    color: '#0B130E',
  },
  emptyBitacoraCard: {
    width: '100%',
    backgroundColor: 'rgba(255, 255, 255, 0.035)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
    borderRadius: 24,
    padding: 30,
    alignItems: 'center',
    gap: 12,
  },
  emptyBitacoraTitle: {
    fontFamily: Fonts.regular,
    fontSize: 15.5,
    fontWeight: '400',
    color: '#FFFFFF',
  },
  emptyBitacoraSub: {
    fontFamily: Fonts.light,
    fontSize: 13.5,
    fontWeight: '300',
    color: 'rgba(255, 255, 255, 0.65)',
    textAlign: 'center',
    lineHeight: 20,
  },
  timelineList: {
    width: '100%',
    gap: 6,
  },
  timelineItem: {
    flexDirection: 'row',
    gap: 14,
    width: '100%',
  },
  timelineLeftColumn: {
    alignItems: 'center',
    width: 24,
    flexShrink: 0,
  },
  timelineDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#86EFAC',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#86EFAC',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.3,
    shadowRadius: 3,
  },
  timelineLine: {
    width: 1.5,
    flex: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    marginVertical: 4,
  },
  timelineContentCard: {
    flex: 1,
    minWidth: 0,
    backgroundColor: 'rgba(255, 255, 255, 0.045)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: 20,
    padding: 18,
    marginBottom: 16,
    gap: 8,
  },
  timelineMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 6,
  },
  timelineDateText: {
    fontFamily: Fonts.regular,
    fontSize: 12,
    fontWeight: '400',
    color: '#E6E8C4',
    letterSpacing: 0.2,
  },
  timelineRelativeText: {
    fontFamily: Fonts.light,
    fontSize: 11.5,
    fontWeight: '300',
    color: 'rgba(255, 255, 255, 0.55)',
  },
  timelineTitleText: {
    fontFamily: Fonts.regular,
    fontSize: 14.5,
    fontWeight: '400',
    color: '#FFFFFF',
    lineHeight: 20,
  },
  timelineNotesText: {
    fontFamily: Fonts.light,
    fontSize: 13,
    fontWeight: '300',
    color: 'rgba(255, 255, 255, 0.72)',
    lineHeight: 19,
  },
  gallerySection: {
    marginTop: 18,
    gap: 14,
  },
  galleryTitle: {
    fontFamily: Fonts.regular,
    fontSize: 13,
    fontWeight: '400',
    color: '#E6E8C4',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  galleryScroll: {
    flexDirection: 'row',
  },
  galleryThumbWrap: {
    width: 88,
    height: 88,
    borderRadius: 18,
    overflow: 'hidden',
    marginRight: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  galleryThumb: {
    width: '100%',
    height: '100%',
  },
  // TRATAMIENTOS Y RECORDATORIOS DE SEGUIMIENTO
  treatmentChipsRow: {
    flexDirection: 'row',
    gap: 9,
    paddingVertical: 4,
    paddingRight: 8,
  },
  treatmentQuickChip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  treatmentQuickChipSelected: {
    backgroundColor: 'rgba(134, 239, 172, 0.20)',
    borderColor: '#86EFAC',
  },
  treatmentQuickChipText: {
    fontFamily: Fonts.light,
    fontSize: 12.5,
    fontWeight: '300',
    color: 'rgba(255, 255, 255, 0.88)',
  },
  treatmentQuickChipTextSelected: {
    fontFamily: Fonts.regular,
    fontWeight: '400',
    color: '#86EFAC',
  },
  noteDateLabel: {
    fontFamily: Fonts.light,
    fontSize: 12.5,
    fontWeight: '300',
    color: 'rgba(255, 255, 255, 0.72)',
    marginBottom: 4,
  },
  noteDateChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 6,
    width: '100%',
  },
  noteDateChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  noteDateChipActive: {
    backgroundColor: '#E6E8C4',
    borderColor: '#E6E8C4',
  },
  noteDateChipText: {
    fontFamily: Fonts.light,
    fontSize: 12,
    fontWeight: '300',
    color: 'rgba(255, 255, 255, 0.8)',
  },
  noteDateChipTextActive: {
    fontFamily: Fonts.regular,
    fontWeight: '400',
    color: '#0B130E',
  },
  followUpSuggestCard: {
    width: '100%',
    backgroundColor: 'rgba(134, 239, 172, 0.10)',
    borderWidth: 1,
    borderColor: 'rgba(134, 239, 172, 0.36)',
    borderRadius: 22,
    padding: 22,
    gap: 14,
    overflow: 'hidden',
  },
  followUpSuggestHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    width: '100%',
  },
  followUpSuggestTag: {
    flex: 1,
    minWidth: 0,
    fontFamily: Fonts.regular,
    fontSize: 12.5,
    fontWeight: '400',
    color: '#86EFAC',
    letterSpacing: 0.2,
  },
  followUpSuggestTitle: {
    fontFamily: Fonts.regular,
    fontSize: 15.5,
    fontWeight: '400',
    color: '#FFFFFF',
    lineHeight: 21,
  },
  followUpSuggestBody: {
    fontFamily: Fonts.light,
    fontSize: 13.5,
    fontWeight: '300',
    color: 'rgba(255, 255, 255, 0.80)',
    lineHeight: 20,
  },
  followUpActionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 4,
    width: '100%',
  },
  followUpConfirmBtn: {
    flex: 1,
    minWidth: 190,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: '#86EFAC',
    borderRadius: 16,
    paddingVertical: 13,
    paddingHorizontal: 16,
  },
  followUpConfirmBtnText: {
    fontFamily: Fonts.regular,
    fontSize: 13,
    fontWeight: '400',
    color: '#0B130E',
    flexShrink: 1,
  },
  plantRemindersBlock: {
    width: '100%',
    gap: 10,
    marginBottom: 4,
  },
  plantRemindersHeading: {
    fontFamily: Fonts.regular,
    fontSize: 13.5,
    fontWeight: '400',
    color: 'rgba(255, 255, 255, 0.82)',
    marginBottom: 2,
  },
  plantReminderRowCard: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    borderRadius: 18,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  plantReminderRowDone: {
    opacity: 0.55,
  },
  reminderCheckCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.4,
    borderColor: '#86EFAC',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  reminderCheckCircleDone: {
    backgroundColor: '#86EFAC',
  },
  reminderInfoCol: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  reminderTitleText: {
    fontFamily: Fonts.regular,
    fontSize: 14,
    fontWeight: '400',
    color: '#FFFFFF',
    lineHeight: 19,
  },
  reminderTitleTextDone: {
    textDecorationLine: 'line-through',
    color: 'rgba(255, 255, 255, 0.6)',
  },
  reminderMetaText: {
    fontFamily: Fonts.light,
    fontSize: 12,
    fontWeight: '300',
    color: 'rgba(255, 255, 255, 0.62)',
  },
  reminderDeleteBtn: {
    padding: 6,
    flexShrink: 0,
  },
  // SYSTEM ACTIONS
  systemActionsSection: {
    width: '100%',
    gap: 14,
    marginTop: 12,
    paddingTop: 22,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.07)',
  },
  systemActionRowBtn: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.045)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.09)',
    borderRadius: 18,
    paddingVertical: 16,
    paddingHorizontal: 18,
  },
  systemActionRowText: {
    flex: 1,
    minWidth: 0,
    fontFamily: Fonts.regular,
    fontSize: 13.5,
    fontWeight: '400',
    color: '#FFFFFF',
    letterSpacing: 0.1,
  },
  closeSheetBottomBtn: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.065)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    borderRadius: 18,
    paddingVertical: 15,
    paddingHorizontal: 18,
    marginTop: 4,
  },
  closeSheetBottomText: {
    fontFamily: Fonts.regular,
    fontSize: 13.5,
    fontWeight: '400',
    color: '#E6E8C4',
    letterSpacing: 0.2,
  },
  deletePlantBtn: {
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: 2,
  },
  deletePlantBtnText: {
    fontFamily: Fonts.regular,
    fontSize: 13,
    fontWeight: '400',
    color: '#F87171',
    letterSpacing: 0.3,
  },
  // SUB-MODALS (pantalla completa para Corregir Especie y Trasplante; diálogo aireado para Foto y Fechas)
  subModalFullScreen: {
    flex: 1,
    width: '100%',
    backgroundColor: '#0B120E',
    paddingHorizontal: 20,
    gap: 18,
  },
  subModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(5, 10, 7, 0.78)',
    justifyContent: 'flex-end',
  },
  subModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
    width: '100%',
  },
  subModalHeaderTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  subModalTitle: {
    fontFamily: Fonts.regular,
    fontSize: 20,
    fontWeight: '400',
    color: '#FFFFFF',
    letterSpacing: -0.2,
  },
  subModalSubtitle: {
    fontFamily: Fonts.light,
    fontSize: 13,
    fontWeight: '300',
    color: 'rgba(255, 255, 255, 0.65)',
    lineHeight: 18,
  },
  subModalCloseBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.09)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  searchBarBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  searchBarInput: {
    flex: 1,
    minWidth: 0,
    fontFamily: Fonts.regular,
    fontSize: 14,
    fontWeight: '400',
    color: '#FFFFFF',
  },
  speciesListScroll: {
    flex: 1,
  },
  speciesListContent: {
    gap: 10,
    paddingBottom: 28,
  },
  speciesItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.045)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
    borderRadius: 18,
    padding: 13,
  },
  speciesItemThumb: {
    width: 54,
    height: 54,
    borderRadius: 14,
    backgroundColor: '#1E293B',
    flexShrink: 0,
  },
  speciesItemInfoCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  speciesItemCommon: {
    fontFamily: Fonts.regular,
    fontSize: 14.5,
    fontWeight: '400',
    color: '#FFFFFF',
  },
  speciesItemScientific: {
    fontFamily: Fonts.light,
    fontSize: 12,
    fontWeight: '300',
    color: 'rgba(255, 255, 255, 0.7)',
    fontStyle: 'italic',
  },
  speciesItemTrait: {
    fontFamily: Fonts.light,
    fontSize: 11.5,
    fontWeight: '300',
    color: 'rgba(255, 255, 255, 0.52)',
    marginTop: 2,
  },
  // PHOTO & DATE ACTION SHEET
  photoActionCard: {
    backgroundColor: '#131C15',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 22,
    paddingTop: 22,
    gap: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
  datePickCardMax: {
    maxHeight: '78%',
  },
  dateOptionsScrollContent: {
    gap: 10,
    paddingVertical: 4,
  },
  photoActionTitle: {
    fontFamily: Fonts.regular,
    fontSize: 17,
    fontWeight: '400',
    color: '#FFFFFF',
    lineHeight: 23,
  },
  photoActionSub: {
    fontFamily: Fonts.light,
    fontSize: 13,
    fontWeight: '300',
    color: 'rgba(255, 255, 255, 0.65)',
    marginBottom: 4,
    lineHeight: 19,
  },
  photoOptionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.055)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: 18,
    padding: 16,
  },
  photoOptionTexts: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  photoOptionLabel: {
    fontFamily: Fonts.regular,
    fontSize: 14,
    fontWeight: '400',
    color: '#FFFFFF',
  },
  photoOptionDesc: {
    fontFamily: Fonts.light,
    fontSize: 12,
    fontWeight: '300',
    color: 'rgba(255, 255, 255, 0.58)',
    lineHeight: 17,
  },
  cancelPhotoBtn: {
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 4,
  },
  cancelPhotoText: {
    fontFamily: Fonts.regular,
    fontSize: 14,
    fontWeight: '400',
    color: 'rgba(255, 255, 255, 0.72)',
  },
  dateOptionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 18,
  },
  dateOptionLabel: {
    fontFamily: Fonts.regular,
    fontSize: 14,
    fontWeight: '400',
    color: '#FFFFFF',
  },
  // REPOT
  repotScrollContent: {
    paddingBottom: 32,
  },
  formSectionLabel: {
    fontFamily: Fonts.regular,
    fontSize: 12.5,
    fontWeight: '400',
    color: '#E6E8C4',
    marginBottom: 12,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  potChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  potChip: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
  potChipActive: {
    backgroundColor: '#E6E8C4',
    borderColor: '#E6E8C4',
  },
  potChipText: {
    fontFamily: Fonts.regular,
    fontSize: 13,
    fontWeight: '400',
    color: '#E6E8C4',
  },
  potChipTextActive: {
    color: '#0B130E',
    fontWeight: '400',
  },
  substrateOptionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: 16,
    padding: 15,
    marginBottom: 10,
  },
  substrateOptionText: {
    flex: 1,
    minWidth: 0,
    fontFamily: Fonts.regular,
    fontSize: 13.5,
    fontWeight: '400',
    color: '#FFFFFF',
    lineHeight: 19,
  },
  colmenaShieldBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: 'rgba(134, 239, 172, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(134, 239, 172, 0.34)',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 16,
  },
  colmenaShieldBannerText: {
    flex: 1,
    minWidth: 0,
    fontFamily: Fonts.light,
    fontSize: 12.5,
    fontWeight: '300',
    color: '#E6E8C4',
    lineHeight: 18,
  },
});
