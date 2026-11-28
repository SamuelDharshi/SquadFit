/**
 * Rough body estimates from the profile. These are general screening formulas,
 * not medical advice.
 */

export interface BodyStats {
  bmi: number;
  /** Adult WHO band. Null under 18, where adult bands do not apply. */
  category: 'Underweight' | 'Healthy range' | 'Overweight' | 'Obese' | null;
  /** Weight range, in kg, giving a BMI of 18.5 to 24.9 at this height. */
  healthyKg: [number, number] | null;
  waterLitres: number;
}

export function bodyStats(profile: {
  age: number | null;
  height_cm: number | null;
  weight_kg: number | null;
}): BodyStats | null {
  const height = Number(profile.height_cm) / 100;
  const weight = Number(profile.weight_kg);
  if (!height || !weight) return null;
  const adult = profile.age === null || profile.age >= 18;
  const bmi = Math.round((weight / (height * height)) * 10) / 10;
  return {
    bmi,
    category: !adult
      ? null
      : bmi < 18.5
        ? 'Underweight'
        : bmi < 25
          ? 'Healthy range'
          : bmi < 30
            ? 'Overweight'
            : 'Obese',
    healthyKg: adult
      ? [Math.round(18.5 * height * height), Math.round(24.9 * height * height)]
      : null,
    // A common rule of thumb: about 35 ml per kg.
    waterLitres: Math.round(weight * 0.35) / 10,
  };
}

/** Walking distance and energy estimated from a step count. */
export function fromSteps(steps: number, heightCm: number | null, weightKg: number | null) {
  // Stride is roughly 41.5% of height.
  const stride = ((Number(heightCm) || 170) * 0.415) / 100;
  const km = (steps * stride) / 1000;
  // Walking costs roughly 0.75 kcal per kg per km.
  const kcal = km * (Number(weightKg) || 65) * 0.75;
  return { km: Math.round(km * 10) / 10, kcal: Math.round(kcal) };
}
