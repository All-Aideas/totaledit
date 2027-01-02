// @funcion Umbral de audio
// @criterio Reconoce el umbral finito, la falta de medida y la salida vacía
// @riesgo alto
// @archivos src/lib/silencios.ts
import {test} from "node:test"
import assert from "node:assert/strict"
import {parsearUmbralLoudnorm as umbral} from "../src/lib/silencios.ts"
test("nivel decimal",()=>assert.equal(umbral('{"input_thresh":"-31.25"}'),-31.25))
test("menos infinito",()=>assert.equal(umbral('{"input_thresh":"-inf"}'),null))
test("sin medición",()=>assert.equal(umbral(""),null))
