"use strict";

function decode(model, point) {
  // Undo the display rotation and translation before running the decoder.
  const { origin, basis } = model;
  const [x, y] = point;
  let values = origin.map((offset, i) => offset + x * basis[0][i] + y * basis[1][i]);
  for (const layer of model.decoder) {
    values = layer.weight.map((row, i) => {
      const sum = row.reduce(
        (total, weight, j) => total + weight * values[j],
        layer.bias[i]
      );
      return layer.activation === "tanh" ? Math.tanh(sum) : 1 / (1 + Math.exp(-sum));
    });
  }
  return values;
}
