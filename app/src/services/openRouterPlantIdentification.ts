/**
 * Treegoh OpenRouter Plant Identification & Visual Diagnosis Service
 *
 * Identifica especies vegetales y realiza diagnósticos visuales orgánicos con modelos
 * multimodales avanzados (Claude Sonnet 4, GPT-4o, Gemini 2.5 Flash) en OpenRouter.
 *
 * Cumplimiento estricto:
 * - Cero emojis en todo el código y textos.
 * - Cero coletillas repetitivas (sin sermones forzados de luz artificial ni listas fijas de cocina).
 * - Respuesta adaptada a la pregunta real del usuario y a lo que realmente se observa en la foto.
 */

export interface SpaceBotanicalContext {
  spaceName: string;
  roomType?: string;
  estimatedLux: number;
  orientation?: string;
  windowDistance?: string;
  hasPets: boolean;
  petTypes?: string[];
  captureHour?: number;
}

export interface PlantIdentificationData {
  commonName: string;
  scientificName: string;
  family: string;
  isPetSafe: boolean;
  toxicityNote: string;
  minLux: number;
  maxLux: number;
  lightCompatibility: 'optima' | 'buena' | 'limite';
  lightCompatibilityNote: string;
  lightSourceDetected?: 'luz_artificial_nocturna' | 'luz_natural_diurna' | 'luz_mixta_interior';
  recommendedWateringIntervalDays: number;
  wateringAdviceVPD: string;
  trait: string;
  healthAssessment: string;
  conversationalDiagnosis: string;
  confidenceScore: number;
  modelUsed: string;
}

export type PlantIdentificationResult =
  | { ok: true; data: PlantIdentificationData }
  | { ok: false; error: string; fallbackData?: PlantIdentificationData };

const EMOJI_STRIP_REGEX =
  /[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F1E0}-\u{1F1FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{1F900}-\u{1F9FF}]/gu;

function extractJsonObject(raw: string): Record<string, any> | null {
  if (!raw) return null;
  const firstBrace = raw.indexOf('{');
  const lastBrace = raw.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    return null;
  }
  const candidate = raw.slice(firstBrace, lastBrace + 1);
  try {
    return JSON.parse(candidate);
  } catch (_err) {
    return null;
  }
}

export async function identifyPlantWithOpenRouter(
  base64Image: string,
  context: SpaceBotanicalContext,
  mimeType: string = 'image/jpeg',
  userQuestion?: string
): Promise<PlantIdentificationResult> {
  const apiKey =
    process.env.EXPO_PUBLIC_OPENROUTER_API_KEY ||
    process.env.OPENROUTER_API_KEY ||
    '';

  const envModel = (
    process.env.EXPO_PUBLIC_OPENROUTER_MODEL ||
    process.env.OPENROUTER_DEFAULT_MODEL ||
    ''
  ).trim();

  const cleanBase64 = base64Image.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
  const dataUri = `data:${mimeType};base64,${cleanBase64}`;

  const petLabel = context.hasPets
    ? `En casa conviven mascotas (${(context.petTypes || ['gato/perro']).join(', ')}). Indica con claridad si la especie es segura o requiere colocarse fuera de su alcance.`
    : 'Hogar sin mascotas registradas.';

  const systemPrompt = `Eres Treegoh, un botánico experto con excelente ojo clínico. Analizas fotografías de plantas con precisión científica pero explicándolo con lenguaje cercano, natural y claro en español.

REGLAS DE DIAGNÓSTICO VISUAL:
1. Observa con rigor lo que realmente aparece en la imagen: morfología de las hojas, tallos, turgencia, manchas, decoloraciones, plagas visibles, estado del sustrato y entorno.
2. Si el usuario incluye una pregunta o comentario específico junto a la foto, responde DIRECTAMENTE y con prioridad absoluta a lo que pregunta dentro de "conversationalDiagnosis".
3. CERO coletillas repetitivas: NO menciones "luz artificial", "bombillas de casa" ni "es de noche" salvo que la foto esté genuinamente tan oscura o sobreexpuesta que impida evaluar el color real de la hoja. Tampoco repitas muletillas ni recetas fijas de cocina que no vengan al caso.
4. Todo el contenido debe estar 100% en español natural y con CERO emojis.
5. Devuelve ÚNICAMENTE un objeto JSON válido (sin texto adicional fuera del JSON).`;

  const questionClause = userQuestion?.trim()
    ? `\nPregunta o comentario específico del usuario: "${userQuestion.trim()}"`
    : '';

  const userPrompt = `Identifica y evalúa la planta de esta fotografía.${questionClause}
Referencia de ubicación habitual: "${context.spaceName}" (~${context.estimatedLux} Lux, orientación ${context.orientation || 'Sur'}). ${petLabel}

Devuelve exactamente este esquema JSON válido:
{
  "commonName": "Nombre común exacto en español",
  "scientificName": "Nombre científico",
  "family": "Familia botánica",
  "isPetSafe": true o false,
  "toxicityNote": "Nota breve y clara sobre seguridad con mascotas",
  "minLux": número entero de lux mínimo recomendado,
  "maxLux": número entero de lux máximo recomendado,
  "lightCompatibility": "optima" | "buena" | "limite",
  "lightSourceDetected": "luz_natural_diurna" | "luz_mixta_interior" | "luz_artificial_nocturna",
  "lightCompatibilityNote": "Valoración precisa de la ubicación lumínica recomendada para esta especie",
  "recommendedWateringIntervalDays": número entero de días orientativos entre riegos,
  "wateringAdviceVPD": "Pauta práctica y específica de riego para esta especie",
  "trait": "Rasgo distintivo breve de la especie",
  "healthAssessment": "Evaluación clínica honesta de lo que se observa en las hojas y tallos de la foto",
  "conversationalDiagnosis": "Respuesta natural, directa y fluida en 2 párrafos claros (con **negritas** para ideas clave) que responda directamente a la consulta del usuario y explique qué ves realmente en la planta y qué cuidado concreto conviene aplicar.",
  "confidenceScore": número entero entre 70 y 99
}`;

  const modelChain = Array.from(
    new Set([
      ...(envModel && envModel !== 'google/gemini-2.5-flash' ? [envModel] : []),
      'openai/gpt-4o',
      'anthropic/claude-sonnet-4',
      'google/gemini-2.5-flash',
      'openai/gpt-4o-mini',
    ])
  );

  let lastError = 'No fue posible conectar con el motor de visión botánica.';

  if (apiKey && apiKey.startsWith('sk-or-')) {
    for (const model of modelChain) {
      try {
        const isGemini25 = model.includes('gemini-2.5');
        const bodyPayload: Record<string, any> = {
          model,
          temperature: 0.45,
          max_tokens: isGemini25 ? 2400 : 1200,
          messages: [
            { role: 'system', content: systemPrompt },
            {
              role: 'user',
              content: [
                { type: 'text', text: userPrompt },
                {
                  type: 'image_url',
                  image_url: { url: dataUri },
                },
              ],
            },
          ],
        };
        if (isGemini25) {
          bodyPayload.reasoning = { max_tokens: 256 };
        }

        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timer = setTimeout(() => controller?.abort(), 28000);
        let response: Response;
        try {
          response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${apiKey}`,
              'Content-Type': 'application/json',
              'HTTP-Referer': 'https://treegoh.app',
              'X-Title': 'Treegoh Botanical Vision Diagnostics',
            },
            body: JSON.stringify(bodyPayload),
            signal: controller?.signal as any,
          });
        } finally {
          clearTimeout(timer);
        }

        if (!response.ok) {
          const errText = await response.text().catch(() => '');
          lastError = `OpenRouter (${model}) HTTP ${response.status}: ${errText.slice(0, 80)}`;
          continue;
        }

        const payload = await response.json();
        const rawContent = payload?.choices?.[0]?.message?.content || '';
        const parsed = extractJsonObject(rawContent);

        if (!parsed || !parsed.commonName || !parsed.scientificName) {
          continue;
        }

        const cleanStr = (v: unknown, fallback = '') =>
          String(v ?? fallback)
            .replace(EMOJI_STRIP_REGEX, '')
            .trim();

        const minLux = typeof parsed.minLux === 'number' ? parsed.minLux : 1200;
        const maxLux = typeof parsed.maxLux === 'number' ? parsed.maxLux : 4500;
        const isCompat =
          parsed.lightCompatibility === 'optima' ||
          parsed.lightCompatibility === 'buena' ||
          parsed.lightCompatibility === 'limite'
            ? parsed.lightCompatibility
            : context.estimatedLux >= minLux && context.estimatedLux <= maxLux
            ? 'optima'
            : 'buena';

        const commonName = cleanStr(parsed.commonName);
        const scientificName = cleanStr(parsed.scientificName);
        const healthAssessment = cleanStr(
          parsed.healthAssessment,
          'Follaje de aspecto estable; conviene revisar la humedad del sustrato antes del siguiente riego.'
        );

        const lightSourceDetected =
          parsed.lightSourceDetected === 'luz_artificial_nocturna' ||
          parsed.lightSourceDetected === 'luz_natural_diurna' ||
          parsed.lightSourceDetected === 'luz_mixta_interior'
            ? parsed.lightSourceDetected
            : 'luz_mixta_interior';

        const conversationalDiagnosis = cleanStr(
          parsed.conversationalDiagnosis,
          `Se trata de una **${commonName}** (*${scientificName}*). ${healthAssessment}`
        );

        const data: PlantIdentificationData = {
          commonName,
          scientificName,
          family: cleanStr(parsed.family, 'Araceae'),
          isPetSafe: Boolean(parsed.isPetSafe),
          toxicityNote: cleanStr(
            parsed.toxicityNote,
            parsed.isPetSafe
              ? 'Especie segura para convivir con perros y gatos.'
              : 'Conviene mantenerla fuera del alcance de mascotas.'
          ),
          minLux,
          maxLux,
          lightCompatibility: isCompat,
          lightSourceDetected,
          lightCompatibilityNote: cleanStr(
            parsed.lightCompatibilityNote,
            'Prefiere luz indirecta brillante sin sol directo intenso en las horas centrales.'
          ),
          recommendedWateringIntervalDays:
            typeof parsed.recommendedWateringIntervalDays === 'number'
              ? Math.max(2, Math.min(21, parsed.recommendedWateringIntervalDays))
              : 6,
          wateringAdviceVPD: cleanStr(
            parsed.wateringAdviceVPD,
            'Riega cuando los primeros centímetros del sustrato estén secos al tacto y evita agua retenida en el plato.'
          ),
          trait: cleanStr(parsed.trait, 'Especie ornamental de interior.'),
          healthAssessment,
          conversationalDiagnosis,
          confidenceScore:
            typeof parsed.confidenceScore === 'number' ? parsed.confidenceScore : 94,
          modelUsed: payload?.model || model,
        };

        return { ok: true, data };
      } catch (err: any) {
        lastError = err?.message || 'Error de conexión con OpenRouter.';
      }
    }
  }

  return {
    ok: false,
    error: lastError,
    fallbackData: getLocalFallbackIdentification(context),
  };
}

/**
 * Fallback local limpio y honesto en caso de falta de conexión
 */
function getLocalFallbackIdentification(context: SpaceBotanicalContext): PlantIdentificationData {
  const isHighLight = context.estimatedLux >= 3000;
  const commonName = isHighLight ? 'Monstera Deliciosa' : 'Calathea Orbifolia';
  const scientificName = isHighLight ? 'Monstera deliciosa' : 'Goeppertia orbifolia';

  return {
    commonName,
    scientificName,
    family: isHighLight ? 'Araceae' : 'Marantaceae',
    isPetSafe: !isHighLight,
    toxicityNote: isHighLight
      ? 'Mantener en un punto elevado si convives con mascotas.'
      : 'Segura para convivir con perros y gatos.',
    minLux: isHighLight ? 1600 : 800,
    maxLux: isHighLight ? 5500 : 2500,
    lightCompatibility: 'optima',
    lightSourceDetected: 'luz_mixta_interior',
    lightCompatibilityNote:
      'Se adapta bien a luz natural indirecta filtrada en interiores.',
    recommendedWateringIntervalDays: isHighLight ? 6 : 4,
    wateringAdviceVPD:
      'Comprueba que los primeros centímetros del sustrato estén secos antes de volver a regar.',
    trait: isHighLight
      ? 'Hojas fenestradas de gran porte para interior luminoso.'
      : 'Follaje ancho y ornamental adaptado a luz filtrada.',
    healthAssessment:
      'No se pudo completar el análisis visual en la nube en este momento; revisa tu conexión para obtener un diagnóstico detallado de la foto.',
    conversationalDiagnosis:
      'No he podido conectar con el servicio de análisis visual en este instante para examinar tu fotografía en detalle. Revisa tu conexión a internet e intenta enviarla de nuevo en unos segundos.',
    confidenceScore: 70,
    modelUsed: 'Treegoh Local Fallback',
  };
}
