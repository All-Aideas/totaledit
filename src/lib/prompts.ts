import type { PostForm } from "./types";

export function buildPostPrompt(form: PostForm): string {
  const objectiveMap = {
    virality: "máxima viralidad y engagement — usa hooks fuertes, datos sorprendentes, preguntas",
    educational: "educar al público — información clara, pasos concretos, ejemplos",
    promotional: "promocionar servicios de All Aideas — beneficios claros, CTA directa",
    inspirational: "inspirar y motivar — frases poderosas, historias, transformación",
  };

  const toneMap = {
    formal: "profesional y corporativo",
    conversational: "cercano, directo, como hablarle a un colega",
    motivational: "energético, empoderador, que mueva a la acción",
  };

  return `Sos el asistente de contenido de All Aideas, una consultora de IA en Argentina.
El manual de marca de All Aideas define: tono ${toneMap[form.tone]}, valores Lovable, Scalable, Ethical, Honest.

El usuario escribió este texto base:
"""
${form.text}
"""

Tu tarea es generar un carrusel de redes sociales optimizado para: ${objectiveMap[form.objective]}

Devolvé ÚNICAMENTE un JSON válido con esta estructura exacta:
{
  "improvedText": "versión mejorada del texto original con mejor redacción y tono",
  "slides": [
    {
      "type": "hook",
      "title": "título impactante (máx 8 palabras)",
      "body": "subtítulo que genera curiosidad (máx 20 palabras)"${form.noEmoji ? "" : ',\n      "emoji": "emoji relevante"'}
    },
    {
      "type": "content",
      "title": "título de la slide",
      "body": "contenido principal (máx 40 palabras)",${form.noEmoji ? "" : '\n      "emoji": "emoji",'}
      "imageQuery": "2-4 keywords en inglés para buscar foto de fondo en Unsplash"
    }
  ],
  "hashtags": ["hashtag1", "hashtag2", "hashtag3", "hashtag4", "hashtag5"],
  "caption": "caption completo para el post con la historia y CTA (100-150 palabras)"
}

Reglas para los slides:
- Siempre empezar con type "hook" (la portada)
- Siempre terminar con type "cta"
- Generar entre ${form.slideCount.min} y ${form.slideCount.max} slides en total (respetá este rango)
- Usar type "stat" cuando hay datos/cifras destacables (poner el dato en "highlight")
- Usar type "quote" cuando hay una frase clave que va sola en grande
- Los demás slides son type "content"
- En "imageQuery" de CADA slide: 2-4 palabras en inglés que describan una foto de fondo visual e impactante (ej: "argentina coast sunset", "team meeting office", "technology data visualization")
- El foco es ${form.objective === "virality" ? "VIRALIDAD: primer slide que pare el scroll, datos que sorprendan" : form.objective}
${form.hashtagMode === "auto" ? "- Generar 5-8 hashtags relevantes en español e inglés mezclados" : "- El campo hashtags puede ser array vacío []"}

Importante: el contenido tiene que sonar como All Aideas — no genérico, sino específico de IA aplicada a empresas.
${form.noEmoji ? "\nIMPORTANTE: NO incluyas emojis en NINGÚN campo (ni title, ni body, ni caption, ni hashtags, ni en ningún slide). Texto plano sin emoji ni iconos." : ""}
${form.extraPrompt ? `\nInstrucción adicional del usuario: ${form.extraPrompt}` : ""}`;
}
