// W1 brand artwork: the dial, the sweep and the lens of the code entry, in the same drawing language as the
// iris dial. Units are the box of the drawing, centred on 0 0. Both platforms draw these shapes.

export const codeArt = {
  box: "-72 -72 144 144",
  ticks: { r: 69, dash: "1 3.819", width: 4 },
  rim: 71.5,
  orbit: { r: 48, dash: "1.5 4.784" },
  marks: "M0-72v9M72 0h-9M0 72v-9M-72 0h9",
  lens: { rim: 19, iris: 13, dash: "2.5 1.584", pupil: 5.5 },
  tick: "M-7.5 .5-2.5 5.5 7.5-5",
};

function at(radius: number, degrees: number) {
  const angle = (degrees - 90) * Math.PI / 180;
  return (radius * Math.cos(angle)).toFixed(2) + " " + (radius * Math.sin(angle)).toFixed(2);
}

// The light trails behind the leading edge, which points up. Steps of opacity stand in for a cone gradient,
// which the phone cannot draw.
const steps = 9;
export const codeSweep = Array.from({ length: steps }, (_, index) => {
  const from = -(index + 1) * 10;
  const to = -index * 10;
  const strength = (1 - index / steps) ** 1.6;
  return {
    arc: `M${at(69, from)}A69 69 0 0 1 ${at(69, to)}`, arcOpacity: strength.toFixed(3),
    fan: `M${at(22, from)}L${at(66, from)}A66 66 0 0 1 ${at(66, to)}L${at(22, to)}A22 22 0 0 0 ${at(22, from)}`, fanOpacity: (strength * 0.3).toFixed(3),
    // On the phone the fan itself lights the blades it passes.
    lightOpacity: (strength * 0.55).toFixed(3),
  };
});
