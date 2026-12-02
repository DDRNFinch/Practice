// Geometry helpers for image calibration.

/** Similarity transform (scale + rotation + translation) mapping image points p1,p2 onto map points q1,q2. */
export function similarity(p1, p2, q1, q2) {
  const dp = [p2[0] - p1[0], p2[1] - p1[1]];
  const dq = [q2[0] - q1[0], q2[1] - q1[1]];
  const den = dp[0] * dp[0] + dp[1] * dp[1] || 1;
  const ar = (dq[0] * dp[0] + dq[1] * dp[1]) / den;
  const ai = (dq[1] * dp[0] - dq[0] * dp[1]) / den;
  const br = q1[0] - (ar * p1[0] - ai * p1[1]);
  const bi = q1[1] - (ai * p1[0] + ar * p1[1]);
  return [ar, ai, -ai, ar, br, bi].map((n) => +n.toFixed(6));
}

/** Apply an SVG-style matrix [a,b,c,d,e,f] to a point. */
export function apply(m, [x, y]) {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

/**
 * Root-mean-square distance (map units) between where a matrix places image points and where they
 * should be. With exactly two points a similarity fit is always 0 by construction, so a third,
 * independent check point is needed to measure real calibration error.
 */
export function rmsResidual(m, pairs) {
  if (!pairs.length) return 0;
  const s = pairs.reduce((acc, { img, map }) => { const [x, y] = apply(m, img); return acc + (x - map[0]) ** 2 + (y - map[1]) ** 2; }, 0);
  return Math.sqrt(s / pairs.length);
}
