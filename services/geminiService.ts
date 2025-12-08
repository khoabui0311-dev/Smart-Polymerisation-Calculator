import { GoogleGenAI, Type } from "@google/genai";
import { Material, FunctionalGroupType } from "../types";

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

export const lookupChemical = async (name: string): Promise<Partial<Material> | null> => {
  try {
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: `Provide physical and chemical properties for the polymer reagent: "${name}". 
      Estimate bulk cost (USD/kg) reasonably. 
      Identify functional groups relevant to thermoset chemistry.
      
      CRITICAL: Return industrial parameters if available/applicable:
      - For Epoxies: EEW (g/eq)
      - For Amines: AHEW (g/eq) or Amine Value (mg KOH/g)
      - For Acids/Anhydrides: Acid Value (mg KOH/g)
      - For Polyols: Hydroxyl Value (mg KOH/g)
      - For Isocyanates: NCO Content (%)
      
      Return JSON only.`,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            mw: { type: Type.NUMBER, description: "Molecular weight in g/mol" },
            density: { type: Type.NUMBER, description: "Density in g/cm3" },
            cost_per_kg: { type: Type.NUMBER, description: "Estimated cost in USD per kg" },
            industrial_standards: {
              type: Type.OBJECT,
              properties: {
                eew: { type: Type.NUMBER, description: "Epoxy Equivalent Weight" },
                ahew: { type: Type.NUMBER, description: "Amine Hydrogen Equivalent Weight" },
                amine_value: { type: Type.NUMBER, description: "Amine Value (mg KOH/g)" },
                acid_value: { type: Type.NUMBER, description: "Acid Value (mg KOH/g)" },
                oh_value: { type: Type.NUMBER, description: "Hydroxyl Value (mg KOH/g)" },
                isocyanate_percent: { type: Type.NUMBER, description: "NCO content %" }
              }
            },
            functional_groups: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  type: { 
                    type: Type.STRING, 
                    description: "One of: amine_primary, amine_secondary, hydroxyl, epoxy, carboxyl, isocyanate, thiol, anhydride, acrylate, other" 
                  },
                  count: { type: Type.NUMBER, description: "Number of groups per molecule" }
                }
              }
            }
          }
        }
      }
    });

    if (response.text) {
      const data = JSON.parse(response.text);
      // Map string types to enum safely
      const mappedGroups = data.functional_groups.map((g: any) => ({
        type: Object.values(FunctionalGroupType).includes(g.type) ? g.type : FunctionalGroupType.OTHER,
        count: g.count
      }));

      // Logic to calculate AHEW if only Amine Value is provided
      if (data.industrial_standards) {
        if (!data.industrial_standards.ahew && data.industrial_standards.amine_value) {
          // Formula: AHEW = 56100 / AmineValue
          data.industrial_standards.ahew = parseFloat((56100 / data.industrial_standards.amine_value).toFixed(2));
        }
      }

      return {
        mw: data.mw,
        density: data.density,
        cost_per_kg: data.cost_per_kg,
        groups: mappedGroups,
        industrial_standards: data.industrial_standards,
        purity_percent: 98 // Default assumption
      };
    }
    return null;
  } catch (error) {
    console.error("Gemini Lookup Error:", error);
    return null;
  }
};