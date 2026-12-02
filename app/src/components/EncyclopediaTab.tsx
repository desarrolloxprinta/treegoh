/**
 * EncyclopediaTab.tsx — Enciclopedia Botánica Virtualizada — Treegoh
 *
 * Componente modular e independiente (aislado de los re-renders del Home):
 * - Virtualización nativa con FlatList para navegar las 173+ especies a 60/120Hz con mínima RAM.
 * - Buscador inmediato en cabecera con tolerancia a erratas y sin bloques técnicos intrusivos.
 * - Filtro inteligente "Ideal para [tu espacio]" calibrado con los Lux reales y mascotas del hogar.
 * - Tarjetas aireadas con protección anti-desbordamiento (minWidth: 0, flexShrink: 1, flexWrap).
 * - Cero emojis; tipografía estricta Fonts.light (300) y Fonts.regular (400).
 */

import React, { useState, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  TextInput,
  ScrollView,
  Platform,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { Fonts } from '../constants/theme';
import { TreegohIcon } from './TreegohIcon';
import { GlassCardSheen } from './BlobAnimatedCard';
import { BotanicalImage } from './BotanicalImage';
import { BOTANICAL_DATABASE, ComprehensiveSpecies } from '../constants/botanicalDatabase';
import { searchBotanicalSync } from '../services/typesenseService';

export interface EncyclopediaTabProps {
  safeTop: number;
  safeBottom: number;
  activeSpaceName: string;
  activeSpaceLux: number;
  hasPets?: boolean;
  onSelectSpecies: (species: ComprehensiveSpecies) => void;
  onAddSpecies: (species: ComprehensiveSpecies) => void;
}

interface SpeciesCardRowProps {
  species: ComprehensiveSpecies;
  isCompatibleWithSpace: boolean;
  onPressCard: (sp: ComprehensiveSpecies) => void;
  onPressAdd: (sp: ComprehensiveSpecies) => void;
}

const SpeciesCardRow: React.FC<SpeciesCardRowProps> = React.memo(
  ({ species, isCompatibleWithSpace, onPressCard, onPressAdd }) => {
    const minL = Number(species.minLux) || 800;
    const maxL = Number(species.maxLux) || 2500;

    return (
      <TouchableOpacity
        style={styles.speciesCard}
        onPress={() => onPressCard(species)}
        activeOpacity={0.86}
      >
        <GlassCardSheen />

        <BotanicalImage
          uri={species.imageUrl}
          scientificName={species.scientificName}
          commonName={species.commonName}
          showRepositoryBadge={false}
          style={styles.speciesThumb}
          containerStyle={styles.speciesThumbWrap}
        />

        <View style={styles.speciesInfoCol}>
          <View style={styles.speciesTopRow}>
            <Text style={styles.speciesCommonName} numberOfLines={1} ellipsizeMode="tail">
              {species.commonName}
            </Text>
            {species.isPetSafe ? (
              <View style={styles.petSafeBadge}>
                <Text style={styles.petSafeBadgeText}>Segura</Text>
              </View>
            ) : (
              <View style={styles.petCautionBadge}>
                <Text style={styles.petCautionBadgeText}>Precaución</Text>
              </View>
            )}
          </View>

          <Text style={styles.speciesScientificName} numberOfLines={1} ellipsizeMode="tail">
            {species.scientificName}
            {species.family ? ` · ${species.family}` : ''}
          </Text>

          {species.trait ? (
            <Text style={styles.speciesTraitText} numberOfLines={2}>
              {species.trait}
            </Text>
          ) : null}

          <View style={styles.speciesFooterRow}>
            <View style={styles.luxPill}>
              <TreegohIcon name="luz_natural" size={11} color="#FDE68A" glow={false} />
              <Text style={styles.luxPillText} numberOfLines={1}>
                {minL.toLocaleString()}–{maxL.toLocaleString()} lx
              </Text>
            </View>

            {isCompatibleWithSpace && (
              <View style={styles.compatiblePill}>
                <Text style={styles.compatiblePillText} numberOfLines={1}>
                  Ideal aquí
                </Text>
              </View>
            )}

            <TouchableOpacity
              style={styles.addBtn}
              onPress={e => {
                e.stopPropagation?.();
                onPressAdd(species);
              }}
              activeOpacity={0.82}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            >
              <TreegohIcon name="mas" size={11} color="#0B130E" glow={false} />
              <Text style={styles.addBtnText}>Añadir</Text>
            </TouchableOpacity>
          </View>
        </View>
      </TouchableOpacity>
    );
  }
);

export const EncyclopediaTab: React.FC<EncyclopediaTabProps> = React.memo(
  ({
    safeTop,
    safeBottom,
    activeSpaceName,
    activeSpaceLux,
    hasPets = false,
    onSelectSpecies,
    onAddSpecies,
  }) => {
    const [searchQuery, setSearchQuery] = useState<string>('');
    const [activeCategory, setActiveCategory] = useState<string>('todas');

    const triggerLightHaptic = useCallback(() => {
      try {
        if (Platform.OS !== 'web') {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        }
      } catch (_e) {}
    }, []);

    const isSpeciesCompatibleWithSpace = useCallback(
      (sp: ComprehensiveSpecies): boolean => {
        const minL = Number(sp.minLux) || 600;
        const maxL = Number(sp.maxLux) || 6000;
        return activeSpaceLux >= minL * 0.72 && activeSpaceLux <= maxL * 1.35;
      },
      [activeSpaceLux]
    );

    const filterChips = useMemo(
      () => [
        { id: 'todas', label: `Todas (${BOTANICAL_DATABASE.length})` },
        { id: 'mi_espacio', label: `Ideal para ${activeSpaceName}` },
        { id: 'mascotas', label: 'Apta mascotas' },
        { id: 'tropical', label: 'Tropicales' },
        { id: 'suculenta', label: 'Suculentas y cactus' },
        { id: 'helecho', label: 'Helechos y calatheas' },
        { id: 'flor', label: 'Flores y orquídeas' },
        { id: 'palmera', label: 'Palmeras' },
        { id: 'trepadora', label: 'Trepadoras' },
        { id: 'baja_luz', label: 'Baja luz' },
        { id: 'indirecta', label: 'Luz indirecta' },
        { id: 'faciles', label: 'Riego espaciado' },
        { id: 'principiantes', label: 'Principiantes' },
      ],
      [activeSpaceName]
    );

    const filteredSpecies = useMemo<ComprehensiveSpecies[]>(() => {
      const engineCategory = activeCategory === 'mi_espacio' ? 'todas' : activeCategory;
      const res = searchBotanicalSync(searchQuery, {
        category: engineCategory,
        typoTolerance: true,
        perPage: BOTANICAL_DATABASE.length,
      });

      const baseList = (res?.hits || [])
        .map(h => h?.document)
        .filter((doc): doc is ComprehensiveSpecies => Boolean(doc && doc.commonName));

      if (activeCategory === 'mi_espacio') {
        const compatible = baseList.filter(sp => {
          const lightOk = isSpeciesCompatibleWithSpace(sp);
          if (!lightOk) return false;
          return hasPets ? sp.isPetSafe : true;
        });
        return compatible;
      }

      return baseList;
    }, [searchQuery, activeCategory, isSpeciesCompatibleWithSpace, hasPets]);

    const handleSelectSpecies = useCallback(
      (sp: ComprehensiveSpecies) => {
        triggerLightHaptic();
        onSelectSpecies(sp);
      },
      [triggerLightHaptic, onSelectSpecies]
    );

    const handleAddSpecies = useCallback(
      (sp: ComprehensiveSpecies) => {
        triggerLightHaptic();
        onAddSpecies(sp);
      },
      [triggerLightHaptic, onAddSpecies]
    );

    const renderItem = useCallback(
      ({ item }: { item: ComprehensiveSpecies }) => (
        <SpeciesCardRow
          species={item}
          isCompatibleWithSpace={isSpeciesCompatibleWithSpace(item)}
          onPressCard={handleSelectSpecies}
          onPressAdd={handleAddSpecies}
        />
      ),
      [isSpeciesCompatibleWithSpace, handleSelectSpecies, handleAddSpecies]
    );

    const keyExtractor = useCallback(
      (item: ComprehensiveSpecies, index: number) => `${item.id || item.scientificName}_${index}`,
      []
    );

    const summaryText = useMemo(() => {
      const count = filteredSpecies.length;
      const noun = count === 1 ? 'especie' : 'especies';
      if (activeCategory === 'mi_espacio') {
        return `${count} ${noun} compatibles con ${activeSpaceName} (~${activeSpaceLux.toLocaleString()} lx${
          hasPets ? ', aptas mascotas' : ''
        })`;
      }
      if (searchQuery.trim().length > 0) {
        return `${count} ${noun} encontradas para «${searchQuery.trim()}»`;
      }
      return `${count} ${noun} en la biblioteca botánica`;
    }, [filteredSpecies.length, activeCategory, activeSpaceName, activeSpaceLux, hasPets, searchQuery]);

    const listSummaryHeader = useMemo(
      () => (
        <View style={styles.summaryRow}>
          <View style={styles.summaryDot} />
          <Text style={styles.summaryText} numberOfLines={2}>
            {summaryText}
          </Text>
        </View>
      ),
      [summaryText]
    );

    const listEmpty = useMemo(
      () => (
        <View style={styles.emptyCard}>
          <TreegohIcon name="biblia_plantas" size={24} color="#E6E8C4" glow={false} />
          <Text style={styles.emptyTitle}>No hay coincidencias con este filtro</Text>
          <Text style={styles.emptySubtitle}>
            Prueba con otro nombre o explora todo el catálogo botánico disponible.
          </Text>
          <TouchableOpacity
            style={styles.resetFilterBtn}
            onPress={() => {
              triggerLightHaptic();
              setSearchQuery('');
              setActiveCategory('todas');
            }}
            activeOpacity={0.82}
          >
            <Text style={styles.resetFilterBtnText}>Ver todas las especies</Text>
          </TouchableOpacity>
        </View>
      ),
      [triggerLightHaptic]
    );

    const listFooter = useMemo(
      () =>
        filteredSpecies.length > 0 ? (
          <View style={styles.sourcesFooterCard}>
            <View style={styles.sourcesFooterTop}>
              <TreegohIcon name="galeria_evolucion" size={14} color="#86EFAC" glow={false} />
              <Text style={styles.sourcesFooterTitle}>Fuentes botánicas y fotografía abierta</Text>
            </View>
            <Text style={styles.sourcesFooterText}>
              Taxonomía, seguridad ASPCA e imágenes reales verificadas de Wikimedia Commons,
              Pl@ntNet-300K, USDA ARS (AgIR), PlantVillage y PhyloPic.
            </Text>
          </View>
        ) : null,
      [filteredSpecies.length]
    );

    return (
      <View style={styles.rootContainer}>
        {/* Cabecera fija con buscador y filtros (evita pérdida de foco del teclado al escribir) */}
        <View style={[styles.stickyHeaderContainer, { paddingTop: safeTop + 10 }]}>
          <View style={styles.titleBlock}>
            <Text style={styles.screenTitle}>Enciclopedia Botánica</Text>
            <Text style={styles.screenSubtitle}>
              Fichas científicas, luz recomendada y cuidados calibrados para tu hogar.
            </Text>
          </View>

          <View style={styles.searchBox}>
            <TreegohIcon
              name="busqueda_typesense"
              size={16}
              color="rgba(255, 255, 255, 0.78)"
              glow={false}
            />
            <TextInput
              style={styles.searchInput}
              placeholder="Buscar por nombre común, científico o familia..."
              placeholderTextColor="rgba(255, 255, 255, 0.45)"
              value={searchQuery}
              onChangeText={setSearchQuery}
              autoCorrect={false}
              returnKeyType="search"
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity
                style={styles.clearBtn}
                onPress={() => setSearchQuery('')}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <TreegohIcon name="cierre" size={12} color="#FFFFFF" glow={false} />
              </TouchableOpacity>
            )}
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filtersRow}
          >
            {filterChips.map(chip => {
              const isSelected = activeCategory === chip.id;
              return (
                <TouchableOpacity
                  key={chip.id}
                  style={[styles.filterChip, isSelected && styles.filterChipActive]}
                  onPress={() => {
                    triggerLightHaptic();
                    setActiveCategory(chip.id);
                  }}
                  activeOpacity={0.82}
                >
                  <Text
                    style={[styles.filterChipText, isSelected && styles.filterChipTextActive]}
                    numberOfLines={1}
                  >
                    {chip.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        <FlatList
          data={filteredSpecies}
          renderItem={renderItem}
          keyExtractor={keyExtractor}
          ListHeaderComponent={listSummaryHeader}
          ListEmptyComponent={listEmpty}
          ListFooterComponent={listFooter}
          style={styles.listRoot}
          contentContainerStyle={[
            styles.listContent,
            { paddingTop: 10, paddingBottom: safeBottom + 104 },
          ]}
          ItemSeparatorComponent={() => <View style={styles.itemSeparator} />}
          showsVerticalScrollIndicator={false}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          initialNumToRender={8}
          maxToRenderPerBatch={8}
          windowSize={7}
          updateCellsBatchingPeriod={40}
          removeClippedSubviews={Platform.OS === 'android'}
        />
      </View>
    );
  }
);

const styles = StyleSheet.create({
  rootContainer: {
    flex: 1,
    width: '100%',
  },
  stickyHeaderContainer: {
    width: '100%',
    paddingHorizontal: 20,
    paddingBottom: 12,
    gap: 14,
  },
  listRoot: {
    flex: 1,
    width: '100%',
  },
  listContent: {
    paddingHorizontal: 20,
  },
  titleBlock: {
    gap: 6,
    paddingHorizontal: 2,
  },
  screenTitle: {
    fontFamily: Fonts.light,
    fontSize: 30,
    fontWeight: '300',
    color: '#FFFFFF',
    letterSpacing: -0.5,
  },
  screenSubtitle: {
    fontFamily: Fonts.light,
    fontSize: 13.5,
    fontWeight: '300',
    color: 'rgba(255, 255, 255, 0.72)',
    lineHeight: 20,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(11, 18, 14, 0.42)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: Platform.OS === 'ios' ? 13 : 9,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    fontFamily: Fonts.regular,
    fontSize: 14,
    fontWeight: '400',
    color: '#FFFFFF',
    padding: 0,
  },
  clearBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  filtersRow: {
    flexDirection: 'row',
    gap: 8,
    paddingVertical: 2,
    paddingRight: 8,
  },
  filterChip: {
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: 'rgba(11, 18, 14, 0.34)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
  },
  filterChipActive: {
    backgroundColor: '#E6E8C4',
    borderColor: '#E6E8C4',
  },
  filterChipText: {
    fontFamily: Fonts.regular,
    fontSize: 12.5,
    fontWeight: '400',
    color: 'rgba(255, 255, 255, 0.86)',
    letterSpacing: 0.1,
  },
  filterChipTextActive: {
    color: '#0B130E',
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 4,
    marginBottom: 14,
  },
  summaryDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#86EFAC',
    flexShrink: 0,
  },
  summaryText: {
    flex: 1,
    minWidth: 0,
    fontFamily: Fonts.light,
    fontSize: 12.5,
    fontWeight: '300',
    color: 'rgba(255, 255, 255, 0.72)',
    lineHeight: 18,
  },
  itemSeparator: {
    height: 14,
  },
  speciesCard: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
    backgroundColor: 'rgba(11, 18, 14, 0.42)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    borderRadius: 22,
    padding: 15,
    overflow: 'hidden',
  },
  speciesThumbWrap: {
    width: 86,
    height: 86,
    borderRadius: 16,
    flexShrink: 0,
  },
  speciesThumb: {
    width: 86,
    height: 86,
    borderRadius: 16,
  },
  speciesInfoCol: {
    flex: 1,
    minWidth: 0,
    gap: 5,
  },
  speciesTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    width: '100%',
  },
  speciesCommonName: {
    flex: 1,
    minWidth: 0,
    fontFamily: Fonts.regular,
    fontSize: 15.5,
    fontWeight: '400',
    color: '#FFFFFF',
    letterSpacing: -0.1,
  },
  petSafeBadge: {
    backgroundColor: 'rgba(134, 239, 172, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(134, 239, 172, 0.34)',
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 999,
    flexShrink: 0,
  },
  petSafeBadgeText: {
    fontFamily: Fonts.regular,
    fontSize: 10.5,
    fontWeight: '400',
    color: '#86EFAC',
  },
  petCautionBadge: {
    backgroundColor: 'rgba(253, 230, 138, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(253, 230, 138, 0.30)',
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 999,
    flexShrink: 0,
  },
  petCautionBadgeText: {
    fontFamily: Fonts.regular,
    fontSize: 10.5,
    fontWeight: '400',
    color: '#FDE68A',
  },
  speciesScientificName: {
    fontFamily: Fonts.light,
    fontSize: 12,
    fontWeight: '300',
    fontStyle: 'italic',
    color: 'rgba(230, 232, 196, 0.82)',
  },
  speciesTraitText: {
    fontFamily: Fonts.light,
    fontSize: 12.5,
    fontWeight: '300',
    color: 'rgba(255, 255, 255, 0.72)',
    lineHeight: 18,
  },
  speciesFooterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 7,
    marginTop: 4,
    width: '100%',
  },
  luxPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    paddingVertical: 5,
    paddingHorizontal: 9,
    borderRadius: 999,
    maxWidth: '100%',
  },
  luxPillText: {
    fontFamily: Fonts.light,
    fontSize: 11,
    fontWeight: '300',
    color: 'rgba(255, 255, 255, 0.86)',
  },
  compatiblePill: {
    backgroundColor: 'rgba(134, 239, 172, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(134, 239, 172, 0.30)',
    paddingVertical: 5,
    paddingHorizontal: 9,
    borderRadius: 999,
  },
  compatiblePillText: {
    fontFamily: Fonts.regular,
    fontSize: 11,
    fontWeight: '400',
    color: '#86EFAC',
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#E6E8C4',
    paddingVertical: 6,
    paddingHorizontal: 11,
    borderRadius: 999,
    marginLeft: 'auto',
  },
  addBtnText: {
    fontFamily: Fonts.regular,
    fontSize: 11.5,
    fontWeight: '400',
    color: '#0B130E',
  },
  emptyCard: {
    width: '100%',
    backgroundColor: 'rgba(11, 18, 14, 0.42)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    borderRadius: 24,
    padding: 28,
    alignItems: 'center',
    gap: 10,
    marginTop: 8,
  },
  emptyTitle: {
    fontFamily: Fonts.regular,
    fontSize: 15.5,
    fontWeight: '400',
    color: '#FFFFFF',
    textAlign: 'center',
  },
  emptySubtitle: {
    fontFamily: Fonts.light,
    fontSize: 13,
    fontWeight: '300',
    color: 'rgba(255, 255, 255, 0.68)',
    textAlign: 'center',
    lineHeight: 19,
  },
  resetFilterBtn: {
    marginTop: 6,
    backgroundColor: '#E6E8C4',
    paddingVertical: 11,
    paddingHorizontal: 18,
    borderRadius: 999,
  },
  resetFilterBtnText: {
    fontFamily: Fonts.regular,
    fontSize: 13,
    fontWeight: '400',
    color: '#0B130E',
  },
  sourcesFooterCard: {
    marginTop: 22,
    backgroundColor: 'rgba(11, 18, 14, 0.34)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.10)',
    borderRadius: 20,
    padding: 18,
    gap: 8,
  },
  sourcesFooterTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sourcesFooterTitle: {
    flex: 1,
    minWidth: 0,
    fontFamily: Fonts.regular,
    fontSize: 12.5,
    fontWeight: '400',
    color: '#E6E8C4',
  },
  sourcesFooterText: {
    fontFamily: Fonts.light,
    fontSize: 12,
    fontWeight: '300',
    color: 'rgba(255, 255, 255, 0.62)',
    lineHeight: 18,
  },
});
