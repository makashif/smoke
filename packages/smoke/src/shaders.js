export const VERTEX_SHADER = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

attribute vec2 aPosition;
varying vec2 vUv;

void main() {
    vUv = 0.5 * aPosition + 0.5;
    gl_Position = vec4(aPosition, 0.0, 1.0);
}
`;

export const DISPLAY_FRAGMENT_SHADER = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

varying vec2 vUv;
uniform float uTime;
uniform vec2 uResolution;
// Logo frame in canvas uv: centre, and signed size (y negative: textures are top-down)
uniform vec2 uLogoCenter;
uniform vec2 uLogoSize;
uniform vec2 uOffset;
// Optional tint (linear RGB) replacing the default blue/red palette, 0–1 mix
uniform vec3 uTint;
uniform float uTintMix;
// 1 = write alpha (premultiplied, alpha = brightest channel) instead of opaque black
uniform float uTransparent;
uniform float uAngle;
// Runtime alpha fade: unit axis (already rotated with the light), the two
// pointers along it, and how much of it to apply.
uniform vec2 uFadeDir;
uniform vec2 uFadeRange;
uniform float uFadeMix;
// 0 = fade positions in canvas units, 1 = in logo-frame units (−1 … 1 across the logo)
uniform float uFadeSpace;
uniform sampler2D uNoiseTexture;
uniform sampler2D uLogoTexture;
uniform sampler2D uTrailTexture;
uniform float uLogoRatio;
uniform float uLogoOpacity;
// Share of the turbulence layers to run, 0–1 (1 = full detail; lower is calmer and cheaper)
uniform float uDetail;
// With a tint: how far the star's hottest core blooms towards white, 0–1 (0 = keep the hue)
uniform float uCore;

//Star brightness
#define STAR 5.0
//Flare brightness
#define FLARE 4.0
// Star color
#define COLOR mix(vec3(0.2, 0.3, 0.8), uTint, uTintMix)

// Star turbulence parameters
#define STAR_NUM 12.0
#define STAR_AMP 0.5
#define STAR_SPEED 0.01
#define STAR_VEL vec2(1.0, 0.0)
#define STAR_FREQ 8.0
#define STAR_EXP 1.5

// Logo size (relative to screen-y)
// Set in both shaders!
#define LOGO_SCALE 0.5
// Aspect ratio (w / h)
// #define LOGO_RATIO 2.08

// Glow strength
#define GLOW_STRENGTH 12.0
// Glow colors
#define GLOW_RED mix(vec3(0.5, 0.2, 0.2), uTint, uTintMix)
#define GLOW_BLUE mix(vec3(0.3, 0.3, 0.6), uTint, uTintMix)
// Glow turbulence strength
#define GLOW_TURBULENCE 0.4
// Glow chromatic aberration
#define GLOW_TINT 3.0

// Light vertical falloff exponent (higher = narrower)
#define LIGHT_EXP 30.0

// Trail RGB falloff exponents (higher = darker)
#define TRAIL_EXP vec3(1.4, 1.2, 1.0)
// Trail strength (0.0 = no trail, 1.0 = full strength)
#define TRAIL_STRENGTH 0.4

// Dither intensity
#define DITHER 0.01
// Dither texture resolution
#define DITHER_RES 64.0

// Gamma encoding (with Gamma = 2.0)
vec3 gamma_encode(vec3 lrgb) {
    return sqrt(lrgb);
}

// Rotate a signed uv around the center. The star field, the vignette and the
// light gradient are all built around a source at +x, so rotating the space they
// are evaluated in swings the whole light around the logo. Identity at uAngle = 0.
vec2 rotate(vec2 v, float a) {
    if (a == 0.0) return v; // bit-exact with the original at the default angle
    float c = cos(a);
    float s = sin(a);
    return vec2(c * v.x - s * v.y, s * v.x + c * v.y);
}

// Turbulence waves
vec2 turbulence(vec2 p, float freq, float num) {
    mat2 rot = mat2(0.6, -0.8, 0.8, 0.6);
    vec2 turb = vec2(0.0);
    for (float i = 0.0; i < STAR_NUM; i++) {
        if (i >= num * uDetail) break;

        vec2 pos = p + turb + STAR_SPEED * i * uTime * STAR_VEL;
        float phase = freq * (pos * rot).y + STAR_SPEED * uTime * freq;
        turb += rot[0] * sin(phase) / freq;
        rot *= mat2(0.6, -0.8, 0.8, 0.6);
        freq *= STAR_EXP;
    }
    return turb;
}

// Star background
vec3 star(inout vec2 p) {

    //Horizontal stretching factor (1 / scale)
    #define STAR_STRETCH 0.7
    #define STAR_CURVE 0.5

    // Signed range [-1, 1], rotated into the light's frame
    vec2 suv = rotate(p * 2.0 - 1.0, -uAngle);
    // Coordinates relative to right side
    vec2 right = suv - vec2(1.0, 0.0);

    // Aspect corrected
    right.x *= STAR_STRETCH * uResolution.x / uResolution.y;
    // Apply turbulence
    // Variable turbulence intensity
    float factor = 1.0 + 0.4 * sin(9.0 * suv.y) * sin(5.0 * (suv.x + 5.0 * uTime * STAR_SPEED));
    vec2 turb = right + factor * STAR_AMP * turbulence(right, STAR_FREQ, STAR_NUM);
    // Shift top and bottom edges
    turb.x -= STAR_CURVE * suv.y * suv.y;

    // Attenuate slower inside
    float fade = max(4.0 * suv.y * suv.y - suv.x + 1.2, 0.001);
    float atten = fade * max(0.5 * turb.x, -turb.x);

    // Flare time
    float ft = 0.4 * uTime;
    // Flare position
    vec2 fp = 8.0 * (turb + 0.5 * STAR_VEL * ft);
    fp *= mat2(0.4, -0.3, 0.3, 0.4);
    // Flare
    float f = cos(fp.x) * sin(fp.y) - 0.5;
    // Flare brightness
    float flare = f * f + 0.5 * suv.y * suv.y - 1.5 * turb.x + 0.6 * cos(0.42 * ft + 1.6 * turb.y) * cos(0.31 * ft - turb.y);

    // Star brightness
    vec3 col = 0.1 * COLOR * (STAR / (atten * atten) + FLARE / (flare * flare));

    // Chroma phase shift
    const vec3 chrom = vec3(0.0, 0.1, 0.2);
    // Color rays (0.5 + 0.5 * suv.x is p.x in the rotated frame)
    col *= exp((uAngle == 0.0 ? p.x : 0.5 + 0.5 * suv.x) *
                cos(turb.y * 5.0 + 0.4 * (uTime + turb.x * 1.0) + chrom) *
                cos(turb.y * 7.0 - 0.5 * (uTime - turb.x * 1.5) + chrom) *
                cos(turb.y * 9.0 + 0.6 * (uTime + turb.x * 2.0) + chrom)
        );

    return col;
}

void main() {
    // Dither uv
    vec2 duv = 0.9 * gl_FragCoord.xy / DITHER_RES * mat2(0.8, -0.6, 0.6, 0.8);
    // Sample signed dithering [-0.5, +0.5]
    float dither = texture2D(uNoiseTexture, duv).r - 0.5;

    // Capped aspect ratio
    vec2 ratio = min(uResolution.yx / uResolution.xy, 1.0);
    // Sample trail texture
    vec4 trailTex = texture2D(uTrailTexture, vUv);

    // Signed screen uvs [-1, +1]
    vec2 suv = vUv * 2.0 - 1.0;

    // Normalized logo uvs (frame placement is computed on the CPU)
    vec2 logoUv = 0.5 + (vUv - uLogoCenter) / uLogoSize;

    // Logo texture + turbulent samples
    vec4 logo = vec4(0);
    vec4 logoTurb = vec4(0);
    // Signed direction vector from logo
    vec2 dir = vec2(0);
    // Glow intensity
    float glow = 0.0;
    // UV distortions. uOffset pushes the source away from the frame edge, so it
    // has to swing with the light or the source drifts on screen and blows out.
    vec2 distort = rotate(uOffset, uAngle);

    // Bounding box check
    if (logoUv.x >= 0.0 && logoUv.x <= 1.0 && logoUv.y >= 0.0 && logoUv.y <= 1.0) {
        // Sample logo
        logo = texture2D(uLogoTexture, logoUv);
        logo.b *= uLogoOpacity;
        logo.a *= uLogoOpacity;

        // Dissolve the logo along the light axis. uFadeDir is handed in already
        // rotated, so the fade tracks the smoke direction instead of being baked
        // into the texture's alpha. Only the drawn mask fades — b is untouched,
        // so the dissolved part still stirs the smoke.
        vec2 frameUv = vec2(logoUv.x * 2.0 - 1.0, 1.0 - logoUv.y * 2.0);
        float fadeT = dot(mix(suv, frameUv, uFadeSpace), uFadeDir);
        logo.a *= mix(
            1.0,
            smoothstep(uFadeRange.x, uFadeRange.y, fadeT),
            uFadeMix
        );

        // Direction vector (flipped x)
        dir = (logo.rg - 0.6);
        dir.x = -dir.x;

        // Twist around logo
        vec2 shift = -2.0 * vec2(dir.y, -dir.x) * dir.y * logo.b;
        // Trail distortion (0.1 seems reasonable)
        shift += 0.1 * (1.0 - logo.b) * (trailTex.rg - 0.5) * trailTex.b * ratio;
        // Correct for ratio and shift
        vec2 logoT = (logoUv) * vec2(uLogoRatio, 1.0) + shift;
        // Add turbulence
        logoT += (1.0 - logo.b) * turbulence(logoT, 40.0, 6.0);
        // Convert back to normalized uvs
        logoUv = (logoT - shift) / vec2(uLogoRatio, 1.0);

        // Sample logo turbulence
        logoTurb = texture2D(uLogoTexture, logoUv);
        // Mix with logo alpha
        logoTurb.b = mix(logo.b, logoTurb.b, GLOW_TURBULENCE);

        // Glow
        // Horizontal fade
        float xx = logoUv.x;
        // Vertical fade
        float yy = (logoUv.y - 0.5);
        // Glow intensity
        glow = max(logoTurb.b - (xx * xx + 8.0 * yy * yy) * logoTurb.b, 0.0);

        // Distort round logo
        distort += dir * logo.b * (1.0 - logo.b);
    }

    // Star
    vec2 starUv = vUv + distort;
    // Add trail distortion
    starUv += 0.3 * (trailTex.rg - 0.5) * trailTex.b * ratio;
    // Get star color
    vec3 col = star(starUv);

    // Screen and star uvs in the light's frame, for every term below that fades
    // towards the source
    vec2 rsuv = rotate(suv, -uAngle);
    float rStarX = uAngle == 0.0 ? starUv.x : 0.5 + 0.5 * rotate(starUv * 2.0 - 1.0, -uAngle).x;

    // Vertical vignette
    float vig = 1.0 - abs(rsuv.y);
    // Horizontal fade
    vig *= 0.5 + 0.5 * rsuv.x;
    // Apply vignette
    col *= vig * vig;

    // Tonemap and gamma encode. A custom tint compresses by the peak channel
    // instead, so the hue survives rather than bleaching towards white.
    // Untinted, this is exactly the original Reinhard per channel.
    if (uTintMix > 0.0) {
        col = min(col, vec3(1e4));
        float peak = max(col.r, max(col.g, col.b));
        col = mix(col / (1.0 + col), col / (1.0 + peak), uTintMix);
        // A tint keeps its hue even in the hottest core; uCore lets that core bloom to white
        col = mix(col, vec3(peak / (1.0 + peak)), uCore * uTintMix * smoothstep(3.0, 14.0, peak));
    } else {
        col /= 1.0 + col;
    }
    col = clamp(col, 0.0, 1.0);
    col = gamma_encode(col);

    // Light gradient
    float yy = rsuv.y + 0.03;
    yy = max(1.0 - 1e1 * yy * yy / max(0.5 + 1.5 * rStarX, 0.1), 0.0);
    float light = max(0.5 + 0.5 * rStarX, 0.0) * yy;
    light += 2.0 * (1.0 - light) * glow;

    // Rim
    float tint = GLOW_TINT * dir.x * glow;
    vec3 hue = mix(GLOW_RED, GLOW_BLUE, 1.0 + rsuv.x + tint);
    float alpha = 1.0 - (1.0 - pow(yy, LIGHT_EXP)) * glow;
    vec3 rim = GLOW_STRENGTH * light * light * light * light * alpha * (0.5 + 0.5 * rsuv.x) * hue;

    // Rim tone mapping
    if (uTintMix > 0.0) {
        rim = mix(rim / (1.0 + rim), rim / (1.0 + max(rim.r, max(rim.g, rim.b))), uTintMix);
    } else {
        rim /= (1.0 + rim);
    }
    // Add rim glow
    col += (1.0 - col) * rim * rim;
    // Add trail
    col += TRAIL_STRENGTH * hue * pow(trailTex.aaa, TRAIL_EXP);
    // Logo mask
    float a = smoothstep(1.0, 0.2, logo.a);
    col.rgb = a * col.rgb + (1.0 - a);

    // Apply dithering
    col += DITHER * dither;

    if (uTransparent > 0.5) {
        // Premultiplied: black is fully clear, the logo and the bright core opaque
        col = clamp(col, 0.0, 1.0);
        gl_FragColor = vec4(col, max(col.r, max(col.g, col.b)));
    } else {
        gl_FragColor = vec4(col, 1.0);
    }
}
`;

export const TRAIL_FRAGMENT_SHADER = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

varying vec2 vUv;
uniform float uTime;
uniform float uDeltaTime;
uniform vec2 uLogoCenter;
uniform vec2 uLogoSize;
uniform vec2 uMouse;
uniform vec2 uMouseVelocity;
uniform vec2 uResolution;
uniform float uAngle;
uniform sampler2D uNoiseTexture;
uniform sampler2D uPreviousFrame;
uniform sampler2D uLogoTexture;
uniform float uLogoRatio;
uniform float uLogoOpacity;
// Share of the turbulence layers to run, 0–1 (1 = full detail)
uniform float uDetail;

// Trail falloff (higher = narrower)
#define TRAIL_FALLOFF 9000.0
// Fade exponents (velocity x, velocity y, motion, alpha)
#define FADE_EXP vec4(0.02, 0.02, 0.1, 0.1)

// Base scrolling speed
#define SCROLL_SPEED 0.0005
// Turbulent distortion speed
#define DISTORT_SPEED 0.02

// Logo twirl strength
#define LOGO_TWIRL 0.4
// Logo pull strength
#define LOGO_PULL 0.1

// Logo size (relative to screen-y)
// Set in both shaders!
#define LOGO_SCALE 0.5
// Aspect ratio (w / h)
// #define LOGO_RATIO 2.08

// Turbulence parameters
#define TURB_NUM 8.0
#define TURB_AMP 0.6
#define TURB_SPEED 0.5
#define TURB_VEL vec2(0.1, 0.0)
#define TURB_FREQ 50.0
#define TURB_EXP 1.3

// Rotate a vector. Identity at uAngle = 0.
vec2 rotate(vec2 v, float a) {
    if (a == 0.0) return v; // bit-exact with the original at the default angle
    float c = cos(a);
    float s = sin(a);
    return vec2(c * v.x - s * v.y, s * v.x + c * v.y);
}

vec2 turbulence(vec2 p) {
    mat2 rot = mat2(0.6, -0.8, 0.8, 0.6);
    vec2 turb = vec2(0.0);
    float freq = TURB_FREQ;
    vec2 turbVel = rotate(TURB_VEL, uAngle);
    for (float i = 0.0; i < TURB_NUM; i++) {
        if (i >= TURB_NUM * uDetail) break;
        vec2 pos = p + TURB_SPEED * i * uTime * turbVel;
        float phase = freq * (pos * rot).y + TURB_SPEED * uTime * freq * 0.1;
        turb += rot[0] * sin(phase) / freq;
        rot *= mat2(0.6, -0.8, 0.8, 0.6);
        freq *= TURB_EXP;
    }
    return turb;
}

void main() {
    // Capped aspect ratio
    vec2 ratio = min(uResolution.yx / uResolution.xy, 1.0);

    // Normalized logo uvs (frame placement is computed on the CPU)
    vec2 logoUV = 0.5 + (vUv - uLogoCenter) / uLogoSize;
    // Sample logo
    vec4 logo = vec4(0);
    if (logoUV.x >= 0.0 && logoUV.x <= 1.0 && logoUV.y >= 0.0 && logoUV.y <= 1.0) {
        logo = texture2D(uLogoTexture, logoUV);
        logo.b *= uLogoOpacity;
        logo.a *= uLogoOpacity;
    }

    // Delta rate
    float delta = 144.0 * uDeltaTime;
    // Scroll velocity (drifts away from the light, so it turns with it)
    vec2 scroll = SCROLL_SPEED * rotate(vec2(1.0, vUv.y - 0.5), uAngle) * ratio;
    // Turbulent distortion vector
    vec2 turb = turbulence((vUv + scroll) / ratio);
    // Distortion velocity
    vec2 distort = DISTORT_SPEED * turb;
    // Add logo twirl and pull
    distort -= LOGO_TWIRL * (logo.rg - 0.6) * mat2(0, -1, 1, 0) * (logo.g - 0.5) * logo.b;
    distort -= LOGO_PULL * (logo.rg - 0.6) * logo.b * logo.b;
    // Distorted UVs
    vec2 distortedUv = vUv + delta * scroll + delta * distort * ratio;

    // Sample previous frame with distortion
    vec4 prev = texture2D(uPreviousFrame, distortedUv);

    // Create trail effect based on mouse velocity and position
    // Mouse trail start and end points
    vec2 trailA = vUv + 0.01 * delta * turb * ratio - uMouse;
    vec2 trailB = -uMouseVelocity;
    // Trail distance squared
    float trailD = dot(trailB, trailB);
    // Vector to nearest trail point
    vec2 trailDif = trailA / ratio;
    // Falloff
    float falloff = 0.0;
    if (trailD > 0.0) {
        // Normalized segment factor
        float f = clamp(dot(trailA, trailB) / trailD, 0.0, 1.0);
        // Trail difference to uvs
        trailDif -= f * trailB / ratio;
        // Falloff
        falloff = (1.0 - logo.b) / (1.0 + TRAIL_FALLOFF * dot(trailDif, trailDif));
        // Normalize falloff
        falloff *= min(trailD / (0.001 + trailD), 1.0);
    }

    // Compute brightness value (in the light's frame)
    vec2 suv = rotate((uMouse - uMouseVelocity) * 2.0 - 1.0, -uAngle);
    // Vignette
    float vig = 1.0 - abs(suv.y);
    // Horizontal fade
    vig *= 0.5 + 0.5 * suv.x;

    // Sample noise for dithered falloff
    vec2 nuv = gl_FragCoord.xy / 64.0 + uTime * vec2(7.1, 9.1);
    float noise = texture2D(uNoiseTexture, nuv).r;

    // Falloff exponents
    vec4 fade = pow(vec4(noise), FADE_EXP);
    // Delta timed decay
    fade = exp(-2.0 * fade * uDeltaTime);
    // Mix previous frame with current trail
    vec4 decay = mix(vec4(0.5, 0.5, 0.0, 0.0), prev, fade);

    //Set output color
    vec4 col = decay;

    //Trail velocity
    vec2 vel = (-trailB) / (0.01 + length(trailB));
    //Add trail velocity (smooth blended)
    col.rg -= (0.5 - abs(decay.rg - 0.5)) * (falloff * vel);
    //Add trail falloff (smooth blended)
    col.ba += falloff * (1.0 - decay.ba) * vec2(1.0, vig * vig);

    //Stochastic dithering
    col += (noise - 0.5) / 255.0;
    gl_FragColor = col;
}
`;

export const FALLBACK_VERTEX_SHADER = `
                attribute vec2 aPosition;
                void main() {
                    gl_Position = vec4(aPosition, 0.0, 1.0);
                }
            `;

export const FALLBACK_FRAGMENT_SHADER = `
                precision mediump float;
                void main() {
                    gl_FragColor = vec4(0.5, 0.5, 0.0, 1.0);
                }
            `;
