import { Video } from '../types';

const COMMON_STOPWORDS = new Set([
  'a', 'about', 'above', 'after', 'again', 'against', 'all', 'am', 'an', 'and', 'any', 'are', 'aren',
  'as', 'at', 'be', 'because', 'been', 'before', 'being', 'below', 'between', 'both', 'but', 'by',
  'can', 'cannot', 'could', 'did', 'do', 'does', 'doing', 'down', 'during', 'each', 'few', 'for',
  'from', 'further', 'had', 'has', 'have', 'having', 'he', 'her', 'here', 'hers', 'herself', 'him',
  'himself', 'his', 'how', 'i', 'if', 'in', 'into', 'is', 'it', 'its', 'itself', 'just', 'me', 'more',
  'most', 'my', 'myself', 'no', 'nor', 'not', 'now', 'of', 'off', 'on', 'once', 'only', 'or', 'other',
  'our', 'ours', 'ourselves', 'out', 'over', 'own', 'same', 'she', 'should', 'so', 'some', 'such',
  'than', 'that', 'the', 'their', 'theirs', 'them', 'themselves', 'then', 'there', 'these', 'they',
  'this', 'those', 'through', 'to', 'too', 'under', 'until', 'up', 'very', 'was', 'we', 'were', 'what',
  'when', 'where', 'which', 'while', 'who', 'whom', 'why', 'with', 'would', 'you', 'your', 'yours',
  'yourself', 'yourselves', 'video', 'youtube', 'official', 'channel', 'episode', 'part', 'full',
]);

/**
 * Extracts normalized keyword tokens from text, removing stopwords and punctuation.
 */
export function extractContentTokens(text: string): string[] {
  if (!text || typeof text !== 'string') return [];

  return text
    .toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 2 && !COMMON_STOPWORDS.has(token));
}

/**
 * Builds term frequency vector map from tokens.
 */
export function buildTermFrequencyMap(tokens: string[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const t of tokens) {
    map.set(t, (map.get(t) || 0) + 1);
  }
  return map;
}

export interface ContentSimilarityResult {
  similarity: number; // 0.0 to 1.0
  matchedTokens: string[];
}

/**
 * Computes Cosine-like normalized term overlap similarity between two text corpuses.
 */
export function computeTextSimilarity(textA: string, textB: string): ContentSimilarityResult {
  const tokensA = extractContentTokens(textA);
  const tokensB = extractContentTokens(textB);

  if (tokensA.length === 0 || tokensB.length === 0) {
    return { similarity: 0, matchedTokens: [] };
  }

  const tfA = buildTermFrequencyMap(tokensA);
  const tfB = buildTermFrequencyMap(tokensB);

  let dotProduct = 0;
  const matchedTokens: string[] = [];

  for (const [term, freqA] of tfA.entries()) {
    const freqB = tfB.get(term);
    if (freqB) {
      dotProduct += freqA * freqB;
      matchedTokens.push(term);
    }
  }

  // Calculate Euclidean magnitudes
  let magA = 0;
  for (const val of tfA.values()) magA += val * val;
  let magB = 0;
  for (const val of tfB.values()) magB += val * val;

  const denominator = Math.sqrt(magA) * Math.sqrt(magB);
  const similarity = denominator > 0 ? dotProduct / denominator : 0;

  return {
    similarity: Math.min(1.0, Math.round(similarity * 1000) / 1000),
    matchedTokens,
  };
}

/**
 * Measures semantic topical alignment of a candidate video against a reference set of user videos
 * (e.g. recently completed or saved videos).
 */
export function computeCandidateSimilarity(
  candidate: Video,
  referenceVideos: Video[]
): ContentSimilarityResult {
  if (!candidate || !referenceVideos || referenceVideos.length === 0) {
    return { similarity: 0, matchedTokens: [] };
  }

  const candidateText = `${candidate.title} ${candidate.description || ''}`;
  let maxSimilarity = 0;
  let bestMatchedTokens: string[] = [];

  // Compare against up to 8 recent reference videos
  for (const ref of referenceVideos.slice(0, 8)) {
    if (ref.id === candidate.id) continue;
    const refText = `${ref.title} ${ref.description || ''}`;
    const result = computeTextSimilarity(candidateText, refText);
    if (result.similarity > maxSimilarity) {
      maxSimilarity = result.similarity;
      bestMatchedTokens = result.matchedTokens;
    }
  }

  return {
    similarity: maxSimilarity,
    matchedTokens: bestMatchedTokens,
  };
}

