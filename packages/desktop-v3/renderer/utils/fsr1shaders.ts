// WebGL port of AMD's FP32 FSR 1 EASU and RCAS reference passes.
// https://github.com/GPUOpen-Effects/FidelityFX-FSR/blob/a21ffb8f6c13233ba336352bdff293894c706575/ffx-fsr/ffx_fsr1.h
// Keep the notice with the shader so it ships in the compiled renderer.
const header = `
/*
Copyright (c) 2021 Advanced Micro Devices, Inc. All rights reserved.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
*/
precision highp float;
uniform sampler2D source;
uniform vec2 size;
varying vec2 uv;

float luma(vec3 rgb) {
    return dot(rgb, vec3(0.5, 1.0, 0.5));
}
`;

export const fsrEasuFragment = header + `
vec3 readSource(vec2 pixel) {
    return texture2D(source, (pixel + 0.5) / size).rgb;
}

// Each cross contributes a gradient and its strength at a bilinear weight.
vec3 edgeEstimate(float above, float left, float center, float right, float below) {
    vec2 difference = vec2(right - left, below - above);
    vec2 peak = max(abs(vec2(right, below) - center), abs(center - vec2(left, above)));
    vec2 strength = min(abs(difference) / max(peak, vec2(0.00001)), 1.0);
    return vec3(difference, dot(strength, strength));
}

vec4 weightedTap(vec3 rgb, vec2 offset, vec2 direction, vec2 stretch, float lobe) {
    vec2 perpendicular = vec2(-direction.y, direction.x);
    vec2 rotated = vec2(dot(offset, direction), dot(offset, perpendicular)) * stretch;
    float distanceSquared = min(dot(rotated, rotated), 1.0 / lobe);
    float base = 0.4 * distanceSquared - 1.0;
    float window = lobe * distanceSquared - 1.0;
    float weight = (1.5625 * base * base - 0.5625) * window * window;
    return vec4(rgb, 1.0) * weight;
}

void main() {
    vec2 sourcePixel = uv * size - 0.5;
    vec2 base = floor(sourcePixel);
    vec2 fraction = fract(sourcePixel);

    //    b c
    //  e f g h
    //  i j k l
    //    n o
    vec3 b = readSource(base + vec2(0.0, -1.0));
    vec3 c = readSource(base + vec2(1.0, -1.0));
    vec3 e = readSource(base + vec2(-1.0, 0.0));
    vec3 f = readSource(base);
    vec3 g = readSource(base + vec2(1.0, 0.0));
    vec3 h = readSource(base + vec2(2.0, 0.0));
    vec3 i = readSource(base + vec2(-1.0, 1.0));
    vec3 j = readSource(base + vec2(0.0, 1.0));
    vec3 k = readSource(base + vec2(1.0, 1.0));
    vec3 l = readSource(base + vec2(2.0, 1.0));
    vec3 n = readSource(base + vec2(0.0, 2.0));
    vec3 o = readSource(base + vec2(1.0, 2.0));

    vec3 top = mix(edgeEstimate(luma(b), luma(e), luma(f), luma(g), luma(j)),
                   edgeEstimate(luma(c), luma(f), luma(g), luma(h), luma(k)), fraction.x);
    vec3 bottom = mix(edgeEstimate(luma(f), luma(i), luma(j), luma(k), luma(n)),
                      edgeEstimate(luma(g), luma(j), luma(k), luma(l), luma(o)), fraction.x);
    vec3 edge = mix(top, bottom, fraction.y);
    float directionLengthSquared = dot(edge.xy, edge.xy);
    vec2 direction = directionLengthSquared < 1.0 / 32768.0
        ? vec2(1.0, 0.0) : edge.xy * inversesqrt(directionLengthSquared);
    float strength = 0.25 * edge.z * edge.z;
    float diagonal = 1.0 / max(abs(direction.x), abs(direction.y));
    vec2 stretch = mix(vec2(1.0), vec2(diagonal, 0.5), strength);
    float lobe = mix(0.5, 0.21, strength);

    vec4 sum = weightedTap(b, vec2(0.0, -1.0) - fraction, direction, stretch, lobe)
             + weightedTap(c, vec2(1.0, -1.0) - fraction, direction, stretch, lobe)
             + weightedTap(e, vec2(-1.0, 0.0) - fraction, direction, stretch, lobe)
             + weightedTap(f, -fraction, direction, stretch, lobe)
             + weightedTap(g, vec2(1.0, 0.0) - fraction, direction, stretch, lobe)
             + weightedTap(h, vec2(2.0, 0.0) - fraction, direction, stretch, lobe)
             + weightedTap(i, vec2(-1.0, 1.0) - fraction, direction, stretch, lobe)
             + weightedTap(j, vec2(0.0, 1.0) - fraction, direction, stretch, lobe)
             + weightedTap(k, vec2(1.0, 1.0) - fraction, direction, stretch, lobe)
             + weightedTap(l, vec2(2.0, 1.0) - fraction, direction, stretch, lobe)
             + weightedTap(n, vec2(0.0, 2.0) - fraction, direction, stretch, lobe)
             + weightedTap(o, vec2(1.0, 2.0) - fraction, direction, stretch, lobe);

    vec3 minColor = min(min(f, g), min(j, k));
    vec3 maxColor = max(max(f, g), max(j, k));
    gl_FragColor = vec4(clamp(sum.rgb / max(sum.a, 0.00001), minColor, maxColor), 1.0);
}
`;

export const fsrRcasFragment = header + `
void main() {
    vec2 texel = 1.0 / size;
    vec3 center = texture2D(source, uv).rgb;
    vec3 left = texture2D(source, uv - vec2(texel.x, 0.0)).rgb;
    vec3 right = texture2D(source, uv + vec2(texel.x, 0.0)).rgb;
    vec3 below = texture2D(source, uv - vec2(0.0, texel.y)).rgb;
    vec3 above = texture2D(source, uv + vec2(0.0, texel.y)).rgb;

    vec3 ringMin = min(min(left, right), min(below, above));
    vec3 ringMax = max(max(left, right), max(below, above));
    vec3 lowerLimit = -min(ringMin, center) / max(4.0 * ringMax, vec3(0.00001));
    vec3 upperLimit = (max(ringMax, center) - 1.0) / max(4.0 * (1.0 - ringMin), vec3(0.00001));
    vec3 limit = max(lowerLimit, upperLimit);
    float lobe = clamp(max(max(limit.r, limit.g), limit.b), -0.1875, 0.0);

    // One stop of sharpening, with RCAS noise attenuation for compressed video.
    float centerLuma = luma(center);
    float minLuma = min(centerLuma, min(min(luma(left), luma(right)), min(luma(below), luma(above))));
    float maxLuma = max(centerLuma, max(max(luma(left), luma(right)), max(luma(below), luma(above))));
    vec3 ring = left + right + below + above;
    float noise = abs(0.25 * luma(ring) - centerLuma) / max(maxLuma - minLuma, 0.00001);
    lobe *= 0.5 * (1.0 - 0.5 * min(noise, 1.0));

    vec3 color = (center + lobe * ring) / (1.0 + 4.0 * lobe);
    gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}
`;
