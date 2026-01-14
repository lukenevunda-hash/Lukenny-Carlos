
import { GoogleGenAI, Type, FunctionDeclaration } from "@google/genai";
import { FLASH_MODEL, PRO_IMAGE_MODEL, CURRENCY } from "../constants";

const getAIClient = () => new GoogleGenAI({ apiKey: process.env.API_KEY });

export const inventoryFunctions: FunctionDeclaration[] = [
  {
    name: "add_product",
    description: "Adiciona um novo produto ao inventário ou aumenta o estoque de um existente.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING, description: "Nome do produto (ex: Arroz, Feijão)." },
        category: { type: Type.STRING, description: "Categoria do produto." },
        quantity: { type: Type.NUMBER, description: "Quantidade inicial ou a ser adicionada." },
        price: { type: Type.NUMBER, description: `Preço unitário em ${CURRENCY}.` },
        minStock: { type: Type.NUMBER, description: "Nível mínimo de estoque para alerta." }
      },
      required: ["name", "quantity", "price"]
    }
  },
  {
    name: "record_sale",
    description: "Registra uma venda de um produto existente, diminuindo o estoque.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        productName: { type: Type.STRING, description: "Nome aproximado do produto vendido." },
        quantity: { type: Type.NUMBER, description: "Quantidade vendida." }
      },
      required: ["productName", "quantity"]
    }
  },
  {
    name: "get_help",
    description: "Fornece ajuda sobre como usar o aplicativo ou explica funcionalidades.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        topic: { type: Type.STRING, description: "Tópico sobre o qual o usuário tem dúvida." }
      }
    }
  }
];

export async function processInventoryCommand(prompt: string, context: any) {
  const ai = getAIClient();
  const response = await ai.models.generateContent({
    model: FLASH_MODEL,
    contents: prompt,
    config: {
      systemInstruction: `Você é o Assistente SmartInventory AI focado no mercado Angolano.
      Você ajuda a gerir estoques em Kwanzas (${CURRENCY}).
      Você pode adicionar produtos, registrar vendas e compras.
      Contexto Atual: Inventário "${context.activeInventoryName}".
      Se o usuário pedir ajuda sobre como usar o sistema, use a função get_help ou responda diretamente se for simples.
      Sempre seja cordial e use termos locais se apropriado.`,
      tools: [{ functionDeclarations: inventoryFunctions }]
    }
  });

  return response;
}

export async function generateProductImage(prompt: string, size: '1K' | '2K' | '4K') {
  const ai = getAIClient();
  const response = await ai.models.generateContent({
    model: PRO_IMAGE_MODEL,
    contents: { parts: [{ text: `A professional product studio photograph of ${prompt} on a clean neutral background, high resolution, commercial quality.` }] },
    config: {
      imageConfig: {
        aspectRatio: "1:1",
        imageSize: size
      }
    }
  });

  for (const part of response.candidates?.[0]?.content?.parts || []) {
    if (part.inlineData) {
      return `data:image/png;base64,${part.inlineData.data}`;
    }
  }
  return null;
}
