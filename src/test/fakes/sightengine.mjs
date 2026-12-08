import fake from "./state.mjs";
const verdict = () => ({ riskLevel: "low", rawData: {}, ...fake.imageVerdict });
export async function moderateImage() { return verdict(); }
export async function moderateImageBuffer() { return verdict(); }
