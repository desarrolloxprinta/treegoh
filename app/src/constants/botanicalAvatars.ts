export interface BotanicalAvatar {
  id: string;
  alias: string;
  species: string;
  scientificName: string;
  imageUrl: string;
  trait: string;
}

export const BOTANICAL_AVATARS: BotanicalAvatar[] = [
  {
    id: 'monstera_rincon',
    alias: 'Monstera del Rincón',
    species: 'Costilla de Adán',
    scientificName: 'Monstera deliciosa',
    imageUrl:
      'https://images.unsplash.com/photo-1614594975525-e45190c55d0b?auto=format&fit=crop&w=600&q=80',
    trait: 'Hojas fenestradas amplias y crecimiento vigoroso con luz indirecta',
  },
  {
    id: 'pothos_sereno',
    alias: 'Poto Sereno',
    species: 'Poto Dorado',
    scientificName: 'Epipremnum aureum',
    imageUrl:
      'https://images.unsplash.com/photo-1596547609652-9cf5d8d76921?auto=format&fit=crop&w=600&q=80',
    trait: 'Crecimiento constante y gran adaptación a luz media',
  },
  {
    id: 'calathea_nocturna',
    alias: 'Calathea del Alba',
    species: 'Calathea Orbifolia',
    scientificName: 'Goeppertia orbifolia',
    imageUrl:
      'https://images.unsplash.com/photo-1545241047-6083a3684587?auto=format&fit=crop&w=600&q=80',
    trait: 'Movimiento foliar rítmico que sigue la luz del día',
  },
  {
    id: 'sansevieria_noble',
    alias: 'Sansevieria Noble',
    species: 'Lengua de Suegra',
    scientificName: 'Dracaena trifasciata',
    imageUrl:
      'https://images.unsplash.com/photo-1509423350716-97f9360b4e09?auto=format&fit=crop&w=600&q=80',
    trait: 'Silueta arquitectónica y resistencia excepcional a la sequía',
  },
  {
    id: 'ficus_escultorico',
    alias: 'Ficus Escultórico',
    species: 'Higuera Hoja de Violín',
    scientificName: 'Ficus lyrata',
    imageUrl:
      'https://images.unsplash.com/photo-1597055181300-e3633a917c9c?auto=format&fit=crop&w=600&q=80',
    trait: 'Porte elegante y preferencia por ventanales muy luminosos',
  },
  {
    id: 'zamioculca_eterna',
    alias: 'Zamioculca Serena',
    species: 'Planta ZZ',
    scientificName: 'Zamioculcas zamiifolia',
    imageUrl:
      'https://images.unsplash.com/photo-1632207691143-643e2a9a9361?auto=format&fit=crop&w=600&q=80',
    trait: 'Rizomas de reserva hídrica ideales para rincones tranquilos',
  },
  {
    id: 'begonia_maculata_lunar',
    alias: 'Begonia Lunar',
    species: 'Begonia Lunares',
    scientificName: 'Begonia maculata',
    imageUrl:
      'https://images.unsplash.com/photo-1617173944883-6ffbd35d584d?auto=format&fit=crop&w=600&q=80',
    trait: 'Destellos plateados en el haz y envés burdeos',
  },
  {
    id: 'maranta_calma',
    alias: 'Maranta de la Calma',
    species: 'Planta de la Oración',
    scientificName: 'Maranta leuconeura',
    imageUrl:
      'https://images.unsplash.com/photo-1501004318641-b39e6451bec6?auto=format&fit=crop&w=600&q=80',
    trait: 'Pliega suavemente sus hojas al atardecer',
  },
  {
    id: 'helecho_sombra',
    alias: 'Helecho de Sombra',
    species: 'Helecho Nido de Ave',
    scientificName: 'Asplenium nidus',
    imageUrl:
      'https://images.unsplash.com/photo-1485955900006-10f4d324d411?auto=format&fit=crop&w=600&q=80',
    trait: 'Frondas onduladas amantes de ambientes húmedos',
  },
  {
    id: 'pilea_sol',
    alias: 'Pilea Botánica',
    species: 'Planta China del Dinero',
    scientificName: 'Pilea peperomioides',
    imageUrl:
      'https://images.unsplash.com/photo-1512428813834-c702c7702b78?auto=format&fit=crop&w=600&q=80',
    trait: 'Hojas circulares luminosas que giran buscando el sol',
  },
];

export const getRandomBotanicalAvatar = (): BotanicalAvatar => {
  const index = Math.floor(Math.random() * BOTANICAL_AVATARS.length);
  return BOTANICAL_AVATARS[index];
};
